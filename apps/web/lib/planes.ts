// Planes y cupos de uso de la IA. Lógica pura (sin base ni Clerk) para poder testearla.
//
// Esquema (decidido 2026-12-09): lo que no usa IA es gratis para siempre; cada cuenta tiene
// REGALO_LECTURAS lecturas de regalo una sola vez; Pro (suscripción por RevenueCat) lee sin límite
// salvo un tope diario contra abusos. Además hay un tope de gasto mensual para todas las cuentas
// gratis juntas: al llegar, los regalos se pausan hasta el mes siguiente.

/** Lecturas con IA de regalo por cuenta, una sola vez (no se renuevan). */
export const REGALO_LECTURAS = 10;

/** Tope de comprobantes por día de una cuenta Pro, solo contra abusos. */
export const PRO_TOPE_DIARIO = 100;

/** Si el modelo no tiene precio cargado, se cuenta este costo por pedido para el tope del mes. */
export const COSTO_SIN_PRECIO_USD = 0.003;

/** Entitlement de RevenueCat que da Pro. */
export const ENTITLEMENT_PRO = "papelito_pro";

/** Tope de gasto por mes de todas las cuentas gratis juntas (PRESUPUESTO_GRATIS_USD, por defecto 10). */
export function presupuestoGratisUsd(env: Record<string, string | undefined> = process.env): number {
  const v = env.PRESUPUESTO_GRATIS_USD?.trim();
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 10;
}

export type Plan = "admin" | "pro" | "gratis";
export type TipoLectura = "extract" | "segmentar";

/** Lo que guarda el webhook de RevenueCat en Clerk (publicMetadata.pro). */
export interface ProGuardado {
  /** Hasta cuándo es Pro (ISO). Una cancelación no lo corta: dura hasta el fin del período pagado. */
  vence: string;
  /** event_timestamp_ms del último evento aplicado, para ignorar eventos viejos que llegan tarde. */
  evento: number;
  /** "PRODUCTION" o "SANDBOX" (compras de prueba). */
  entorno?: string;
}

export function leerPro(meta: Record<string, unknown> | undefined): ProGuardado | null {
  const v = meta?.pro as Partial<ProGuardado> | undefined;
  if (!v || typeof v.vence !== "string" || typeof v.evento !== "number") return null;
  return { vence: v.vence, evento: v.evento, entorno: typeof v.entorno === "string" ? v.entorno : undefined };
}

export function planDe(d: { admin: boolean; pro: ProGuardado | null }, ahora = new Date()): Plan {
  if (d.admin) return "admin";
  if (d.pro && new Date(d.pro.vence) > ahora) return "pro";
  return "gratis";
}

export interface EstadoCupo {
  plan: Plan;
  /** Comprobantes leídos con el plan gratis, desde siempre. */
  regaloUsado: number;
  /** Gasto del mes de todas las cuentas gratis juntas. */
  gastoGratisMes: number;
  presupuestoGratis: number;
  /** Comprobantes leídos por esta cuenta en las últimas 24 h. */
  lecturasHoy: number;
}

export type MotivoBloqueo = "regalo_agotado" | "pausa_gratis" | "tope_pro";

export type Decision = { ok: true } | { ok: false; motivo: MotivoBloqueo; mensaje: string };

export function regaloRestante(usado: number): number {
  return Math.max(0, REGALO_LECTURAS - usado);
}

/** ¿Puede hacer este pedido con IA? Separar páginas sigue las mismas reglas que leer. */
export function decidirCupo(e: EstadoCupo): Decision {
  if (e.plan === "admin") return { ok: true };
  if (e.plan === "pro") {
    return e.lecturasHoy >= PRO_TOPE_DIARIO
      ? { ok: false, motivo: "tope_pro", mensaje: `Llegaste al máximo de ${PRO_TOPE_DIARIO} comprobantes en 24 horas. Probá de nuevo más tarde.` }
      : { ok: true };
  }
  if (e.regaloUsado >= REGALO_LECTURAS) {
    return { ok: false, motivo: "regalo_agotado", mensaje: `Ya usaste tus ${REGALO_LECTURAS} lecturas de regalo. Pasate a Papelito Pro para seguir leyendo comprobantes.` };
  }
  if (e.gastoGratisMes >= e.presupuestoGratis) {
    return { ok: false, motivo: "pausa_gratis", mensaje: "Las lecturas de regalo están pausadas hasta el mes que viene. Con Papelito Pro podés seguir leyendo ahora." };
  }
  return { ok: true };
}

// --- Webhook de RevenueCat ---

/** Los campos del evento que se usan (https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields). */
export interface EventoRevenueCat {
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  entitlement_ids?: string[] | null;
  expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  environment?: string;
}

/** El userId de Clerk del evento (la app hace logIn con él; los anónimos empiezan con $RCAnonymousID). */
export function clerkIdDelEvento(ev: EventoRevenueCat): string | null {
  const ids = [ev.app_user_id, ev.original_app_user_id, ...(ev.aliases ?? [])];
  return ids.find((id): id is string => typeof id === "string" && id.startsWith("user_")) ?? null;
}

/**
 * Qué guardar como Pro después de este evento, o null si no cambia nada.
 * Compra, renovación, cancelación, vencimiento y reembolso traen la fecha de vencimiento del
 * entitlement: guardarla alcanza para todos (un reembolso la trae en el pasado).
 */
export function proDelEvento(ev: EventoRevenueCat, previo: ProGuardado | null): ProGuardado | null {
  if (ev.type === "TEST") return null;
  if (!ev.entitlement_ids?.includes(ENTITLEMENT_PRO)) return null;
  if (typeof ev.expiration_at_ms !== "number") return null;
  const evento = typeof ev.event_timestamp_ms === "number" ? ev.event_timestamp_ms : Date.now();
  if (previo && previo.evento > evento) return null;
  return { vence: new Date(ev.expiration_at_ms).toISOString(), evento, entorno: ev.environment };
}
