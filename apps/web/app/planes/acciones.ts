"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clerkClient } from "@clerk/nextjs/server";
import { accesoDe, olvidarAcceso, usuarioConAcceso } from "@/lib/auth/acceso";
import { getDb, schema } from "@/lib/db";
import { cancelarSuscripcion, crearSuscripcion, ErrorMp, leerSuscripcion, mpConfigurado } from "@/lib/mercadopago";
import { esPlanWeb, GRACIA_WEB_DIAS, origenPro, planDeFrecuencia, type ProWeb } from "@/lib/planes";

export type ResultadoAccion = { error: string } | null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function guardarProWeb(userId: string, proWeb: ProWeb | null) {
  await (await clerkClient()).users.updateUserMetadata(userId, { publicMetadata: { proWeb } });
  olvidarAcceso(userId);
}

/**
 * Crea la suscripción en Mercado Pago y lleva al checkout de MP. Frena si ya hay algo cobrando:
 * MP no tiene "una suscripción por cliente" y dos suscripciones vivas debitan las dos.
 */
export async function suscribirme(_: ResultadoAccion, form: FormData): Promise<ResultadoAccion> {
  const { userId, admin } = await usuarioConAcceso();
  if (admin) return { error: "Sos administrador: ya leés sin límite." };
  if (!mpConfigurado()) return { error: "Los pagos por la web todavía no están habilitados." };

  const plan = form.get("plan");
  const email = String(form.get("email") ?? "").trim();
  if (!esPlanWeb(plan)) return { error: "Elegí un plan." };
  if (!EMAIL.test(email)) return { error: "Revisá el email de tu cuenta de Mercado Pago." };

  const acceso = await accesoDe(userId, { fresco: true });
  if (origenPro(acceso) === "tienda") return { error: "Ya sos Pro con la suscripción de Google Play o App Store." };

  const previo = acceso.proWeb;
  if (previo && previo.estado !== "cancelled") {
    // Lo guardado puede estar atrasado (un aviso que no llegó): se le pregunta a MP.
    let estado: string | null = null;
    try {
      estado = (await leerSuscripcion(previo.preapproval)).status;
    } catch (e) {
      if (!(e instanceof ErrorMp && e.status < 500)) return { error: "Mercado Pago no responde. Probá de nuevo en unos minutos." };
    }
    if (estado === "authorized" || estado === "paused") {
      if (estado !== previo.estado) await guardarProWeb(userId, { ...previo, estado });
      return { error: "Ya tenés una suscripción en Mercado Pago. Si la cancelaste recién, esperá unos minutos." };
    }
    // Pendiente (un checkout que quedó sin terminar): nunca cobró, se da de baja antes de crear otra.
    if (estado === "pending") await cancelarSuscripcion(previo.preapproval).catch(() => {});
  }

  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  // Si todavía le queda Pro pago (canceló y vuelve), el primer cobro va al terminar ese período.
  const empieza = previo?.vence ? new Date(Date.parse(previo.vence) - GRACIA_WEB_DIAS * 86_400_000) : null;

  let destino: string;
  try {
    const s = await crearSuscripcion({
      userId,
      email,
      plan,
      volverA: `${origen}/planes?volviste=1`,
      empieza: empieza && empieza.getTime() > Date.now() + 86_400_000 ? empieza : undefined,
    });
    if (!s.init_point) throw new Error("Mercado Pago no devolvió el link de pago");
    // Registro propio, para darla de baja si la cuenta se borra. Si no se puede anotar, no se sigue.
    await getDb().insert(schema.suscripcionesMp).values({ preapproval: s.id, usuario: userId }).onConflictDoNothing();
    await guardarProWeb(userId, {
      preapproval: s.id,
      plan: planDeFrecuencia(s.auto_recurring?.frequency, s.auto_recurring?.frequency_type),
      estado: "pending",
      vence: previo?.vence ?? null,
    });
    destino = s.init_point;
  } catch (e) {
    console.error("[planes] no se pudo crear la suscripción", e);
    return { error: "No pudimos abrir el pago en Mercado Pago. Probá de nuevo en un rato." };
  }
  redirect(destino);
}

/** Da de baja la suscripción de Mercado Pago. Lo pagado sigue valiendo hasta que vence. */
export async function cancelarMiSuscripcion(): Promise<ResultadoAccion> {
  const { userId } = await usuarioConAcceso();
  const previo = (await accesoDe(userId, { fresco: true })).proWeb;
  if (!previo || previo.estado === "cancelled") return { error: "No tenés una suscripción activa en Mercado Pago." };
  try {
    await cancelarSuscripcion(previo.preapproval);
  } catch (e) {
    console.error("[planes] no se pudo cancelar", e);
    return { error: "Mercado Pago no respondió. Probá de nuevo en unos minutos." };
  }
  await guardarProWeb(userId, { ...previo, estado: "cancelled" });
  refresh();
  return null;
}
