import { clerkClient } from "@clerk/nextjs/server";
import { olvidarAcceso } from "@/lib/auth/acceso";
import { esDefinitivo, firmaValida, leerCobro, leerSuscripcion, type Preapproval } from "@/lib/mercadopago";
import { leerProWeb, planDeFrecuencia, venceTrasCobro, type EstadoProWeb, type ProWeb } from "@/lib/planes";

// Webhook de Mercado Pago: suscripciones a Papelito Pro hechas en la web.
// En la aplicación de MP de Papelito se configura esta URL con los eventos "Planes y suscripciones"
// (subscription_preapproval y subscription_authorized_payment). La firma se valida con MP_WEBHOOK_SECRET.
//
// Nunca se confía en el cuerpo del aviso: se consulta el recurso a MP y se guarda el estado actual en
// Clerk (publicMetadata.proWeb), que es lo que mira /api/extract.
// - subscription_preapproval: alta, baja o pausa de la suscripción. Cambia el estado, no la fecha.
// - subscription_authorized_payment: un cobro. Solo si el pago salió aprobado se extiende el vencimiento
//   (MP avisa también los rechazos mientras reintenta).
// Si responde 5xx, MP reintenta; los 4xx de MP (recurso inexistente, simulación del panel) se descartan.

const ESTADOS: readonly string[] = ["pending", "authorized", "paused", "cancelled"];

export async function POST(req: Request) {
  if (!process.env.MP_WEBHOOK_SECRET) return Response.json({ error: "Falta MP_WEBHOOK_SECRET" }, { status: 503 });

  const url = new URL(req.url);
  const body = (await req.json().catch(() => null)) as { type?: string; data?: { id?: string | number } } | null;
  const tipo = body?.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "";
  const dataId = url.searchParams.get("data.id") ?? (body?.data?.id != null ? String(body.data.id) : "");
  if (!dataId) return Response.json({ ok: true, ignorado: "sin id" });
  if (!firmaValida(req, dataId)) return Response.json({ error: "Firma inválida" }, { status: 401 });

  try {
    if (tipo === "subscription_preapproval") return await porSuscripcion(await leerSuscripcion(dataId), null);
    if (tipo === "subscription_authorized_payment") {
      const cobro = await leerCobro(dataId);
      if (!cobro.preapproval_id) return Response.json({ ok: true, ignorado: "cobro sin suscripción" });
      const aprobado = cobro.payment?.status === "approved";
      const fecha = new Date(cobro.debit_date ?? cobro.date_created ?? Date.now());
      return await porSuscripcion(await leerSuscripcion(cobro.preapproval_id), aprobado ? fecha : null);
    }
    return Response.json({ ok: true, ignorado: tipo || "evento" });
  } catch (e) {
    if (esDefinitivo(e)) {
      console.warn(`[mercadopago] ${tipo} ${dataId} descartado:`, e instanceof Error ? e.message : e);
      return Response.json({ ok: true, ignorado: "recurso inaccesible" });
    }
    throw e;
  }
}

/** Guarda en Clerk el estado de la suscripción y, si hubo un cobro aprobado, hasta cuándo es Pro. */
async function porSuscripcion(s: Preapproval, cobroAprobado: Date | null): Promise<Response> {
  const userId = s.external_reference ?? "";
  if (!userId.startsWith("user_")) return Response.json({ ok: true, ignorado: "sin usuario de Clerk" });
  if (!ESTADOS.includes(s.status)) return Response.json({ ok: true, ignorado: `estado ${s.status}` });

  const clerk = await clerkClient();
  const user = await clerk.users.getUser(userId).catch((e: { status?: number }) => {
    if (e?.status === 404) return null;
    throw e;
  });
  if (!user) return Response.json({ ok: true, ignorado: "el usuario no existe en Clerk" });

  const previo = leerProWeb(user.publicMetadata);
  const estado = s.status as EstadoProWeb;
  // Un aviso de otra suscripción (un checkout viejo que quedó abierto) solo reemplaza a la guardada si
  // quedó autorizada o cobró: si no, pisaría la que está vigente.
  if (previo && previo.preapproval !== s.id && estado !== "authorized" && !cobroAprobado) {
    return Response.json({ ok: true, ignorado: "suscripción vieja" });
  }

  const plan = planDeFrecuencia(s.auto_recurring?.frequency, s.auto_recurring?.frequency_type);
  const venceAntes = previo?.vence ?? null;
  const proWeb: ProWeb = {
    preapproval: s.id,
    plan,
    estado,
    vence: cobroAprobado ? venceTrasCobro(plan, cobroAprobado, venceAntes) : venceAntes,
  };

  await clerk.users.updateUserMetadata(userId, { publicMetadata: { proWeb } });
  olvidarAcceso(userId);
  console.info(`[mercadopago] ${userId}: suscripción ${s.id} ${estado}, Pro hasta ${proWeb.vence ?? "—"}`);
  return Response.json({ ok: true });
}
