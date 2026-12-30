import "server-only";
import { auth } from "@clerk/nextjs/server";
import { and, count, eq, gte, inArray, sql, sum } from "drizzle-orm";
import { accesoDe } from "./auth/acceso";
import { getDb, schema } from "./db";
import {
  COSTO_SIN_PRECIO_USD,
  decidirCupo,
  origenPro,
  planDe,
  presupuestoGratisUsd,
  regaloRestante,
  REGALO_LECTURAS,
  type EstadoCupo,
  type Plan,
  type TipoCupo,
  type TipoLectura,
} from "./planes";

const { lecturas } = schema;

/** `tipo`: qué se cuenta en las últimas 24 h. El regalo es uno solo para los dos tipos. */
export async function estadoCupo(userId: string, plan: Plan, tipo: TipoCupo = "extract"): Promise<EstadoCupo> {
  const presupuestoGratis = presupuestoGratisUsd();
  if (plan === "admin") return { plan, regaloUsado: 0, gastoGratisMes: 0, presupuestoGratis, lecturasHoy: 0 };
  const db = getDb();
  const [[regalo], [gasto], [hoy]] = await Promise.all([
    db
      .select({ n: count() })
      .from(lecturas)
      .where(and(eq(lecturas.usuario, userId), inArray(lecturas.tipo, ["extract", "movimiento"]), eq(lecturas.plan, "gratis"))),
    db
      .select({ usd: sum(lecturas.costoUsd) })
      .from(lecturas)
      .where(and(eq(lecturas.plan, "gratis"), gte(lecturas.creadaEn, sql`date_trunc('month', now())`))),
    db
      .select({ n: count() })
      .from(lecturas)
      .where(and(eq(lecturas.usuario, userId), eq(lecturas.tipo, tipo), gte(lecturas.creadaEn, sql`now() - interval '1 day'`))),
  ]);
  return { plan, regaloUsado: regalo?.n ?? 0, gastoGratisMes: Number(gasto?.usd ?? 0), presupuestoGratis, lecturasHoy: hoy?.n ?? 0 };
}

/**
 * Para /api/extract, /api/segmentar, /api/remito y /api/movimientos, después de exigirAcceso: quién pide y con qué plan,
 * o la respuesta 402 si no le queda cupo (la app la usa para ofrecer Pro). `cuantas`: lecturas que va a descontar.
 */
export async function controlarCupo(cuantas = 1, tipo: TipoCupo = "extract"): Promise<{ userId: string; plan: Plan } | Response> {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Sesión vencida: volvé a iniciar sesión" }, { status: 401 });
  let acceso = await accesoDe(userId);
  let estado = await estadoCupo(userId, planDe(acceso), tipo);
  let decision = decidirCupo(estado, cuantas, tipo);
  if (!decision.ok && estado.plan === "gratis") {
    // Puede haber pagado recién y esta instancia tener el dato viejo: se vuelve a leer de Clerk.
    acceso = await accesoDe(userId, { fresco: true });
    const plan = planDe(acceso);
    if (plan !== "gratis") {
      estado = await estadoCupo(userId, plan, tipo);
      decision = decidirCupo(estado, cuantas, tipo);
    }
  }
  if (!decision.ok) return Response.json({ error: decision.mensaje, codigo: decision.motivo }, { status: 402 });
  return { userId, plan: estado.plan };
}

/**
 * Anota un pedido con IA. Si falla, se avisa en el log pero no se corta la respuesta.
 * `cuantas`: lecturas que descuenta (un remito largo, una cada 5 páginas); el costo se reparte entre ellas.
 */
export async function registrarLectura(userId: string, plan: Plan, tipo: TipoLectura, costoUsd: number | null, cuantas = 1) {
  const n = Math.max(1, Math.round(cuantas));
  const costo = (costoUsd ?? COSTO_SIN_PRECIO_USD * n) / n;
  try {
    await getDb()
      .insert(lecturas)
      .values(Array.from({ length: n }, () => ({ usuario: userId, tipo, plan, costoUsd: costo.toFixed(6) })));
  } catch (e) {
    console.error("[cupo] no se pudo anotar la lectura", e);
  }
}

/** Lo que ve la app: plan, lecturas de regalo que quedan y si los regalos están pausados. */
export async function resumenCupo(userId: string) {
  const acceso = await accesoDe(userId);
  const plan = planDe(acceso);
  const origen = origenPro(acceso);
  const estado = await estadoCupo(userId, plan);
  return {
    plan,
    regaloTotal: REGALO_LECTURAS,
    regaloRestante: plan === "gratis" ? regaloRestante(estado.regaloUsado) : null,
    pausaGratis: plan === "gratis" && estado.gastoGratisMes >= estado.presupuestoGratis,
    proVence: plan === "pro" ? (origen === "web" ? acceso.proWeb?.vence : origen === "tienda" ? acceso.pro?.vence : acceso.regalo?.vence) ?? null : null,
    /** Dónde se administra el Pro: "tienda" (Play/App Store), "web" (Mercado Pago) o "regalo". */
    proOrigen: plan === "pro" ? origen : null,
  };
}
