import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { olvidarAcceso } from "@/lib/auth/acceso";
import { getDb, schema } from "@/lib/db";
import { cancelarSuscripcion, esDefinitivo, leerSuscripcion, mpConfigurado } from "@/lib/mercadopago";

// Webhook de Clerk. Cuando alguien borra su cuenta (desde el perfil de la app, "Eliminar cuenta",
// o nosotros desde el panel de Clerk), borra lo que el servidor guarda de esa cuenta:
// el registro de lecturas y las plantillas privadas, y da de baja sus suscripciones de Mercado Pago (web). Las compartidas quedan porque las usa todo el mundo.
// En Clerk (Webhooks) se suscribe al evento user.deleted; la firma se controla con CLERK_WEBHOOK_SIGNING_SECRET.
// Si responde con error, Clerk reintenta.

export async function POST(req: NextRequest) {
  if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET) {
    return Response.json({ error: "Falta CLERK_WEBHOOK_SIGNING_SECRET" }, { status: 503 });
  }

  let evento;
  try {
    evento = await verifyWebhook(req);
  } catch {
    return Response.json({ error: "Firma inválida" }, { status: 400 });
  }

  if (evento.type !== "user.deleted") return Response.json({ ok: true, ignorado: evento.type });
  const userId = evento.data.id;
  if (!userId) return Response.json({ ok: true, ignorado: "sin usuario" });

  const db = getDb();
  const { lecturas, plantillas, suscripcionesMp } = schema;

  // Primero las suscripciones de MP: si esto falla, Clerk reintenta y no se le sigue cobrando a nadie.
  const subs = await db.select().from(suscripcionesMp).where(eq(suscripcionesMp.usuario, userId));
  if (subs.length && mpConfigurado()) {
    for (const { preapproval } of subs) {
      try {
        const s = await leerSuscripcion(preapproval);
        if (s.status !== "cancelled") await cancelarSuscripcion(preapproval);
      } catch (e) {
        if (!esDefinitivo(e)) throw e;
      }
    }
  }
  await db.delete(suscripcionesMp).where(eq(suscripcionesMp.usuario, userId));
  await db.delete(lecturas).where(eq(lecturas.usuario, userId));
  await db.delete(plantillas).where(and(eq(plantillas.creadaPor, userId), eq(plantillas.compartida, false)));
  olvidarAcceso(userId);

  console.info(`[clerk] cuenta borrada ${userId}: se borraron sus lecturas y plantillas privadas`);
  return Response.json({ ok: true });
}
