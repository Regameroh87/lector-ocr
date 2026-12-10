import { timingSafeEqual } from "node:crypto";
import { clerkClient } from "@clerk/nextjs/server";
import { olvidarAcceso } from "@/lib/auth/acceso";
import { clerkIdDelEvento, leerPro, proDelEvento, type EventoRevenueCat } from "@/lib/planes";

// Webhook de RevenueCat: compras, renovaciones, cancelaciones y vencimientos de Papelito Pro.
// Guarda hasta cuándo es Pro en Clerk (publicMetadata.pro), que es lo que mira /api/extract.
// En RevenueCat se configura con el header Authorization igual a REVENUECAT_WEBHOOK_AUTH.
// Si responde con error, RevenueCat reintenta.

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(req: Request) {
  const clave = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!clave) return Response.json({ error: "Falta REVENUECAT_WEBHOOK_AUTH" }, { status: 503 });
  const h = req.headers.get("authorization") ?? "";
  if (!igual(h, clave) && !igual(h, `Bearer ${clave}`)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { event?: EventoRevenueCat } | null;
  const ev = body?.event;
  if (!ev) return Response.json({ error: "Falta el evento" }, { status: 400 });

  const userId = clerkIdDelEvento(ev);
  if (!userId) return Response.json({ ok: true, ignorado: "sin usuario de Clerk" });

  const clerk = await clerkClient();
  const user = await clerk.users.getUser(userId).catch((e: { status?: number }) => {
    if (e?.status === 404) return null;
    throw e;
  });
  if (!user) return Response.json({ ok: true, ignorado: "el usuario no existe en Clerk" });

  const pro = proDelEvento(ev, leerPro(user.publicMetadata));
  if (!pro) return Response.json({ ok: true, ignorado: ev.type ?? "evento" });

  await clerk.users.updateUserMetadata(userId, { publicMetadata: { pro } });
  olvidarAcceso(userId);
  console.info(`[revenuecat] ${ev.type} ${userId}: Pro hasta ${pro.vence} (${pro.entorno ?? "?"})`);
  return Response.json({ ok: true });
}
