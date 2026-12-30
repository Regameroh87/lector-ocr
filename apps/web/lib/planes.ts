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

/** Tope de audios (o textos) de Caja por día de una cuenta Pro, aparte de los comprobantes. */
export const PRO_TOPE_MOVIMIENTOS = 100;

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
/** Lo que se cuenta por separado en el tope diario de Pro. */
export type TipoCupo = "extract" | "movimiento";
export type TipoLectura = TipoCupo | "segmentar";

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

/**
 * Pro regalado desde /admin (publicMetadata.proRegalado). Va aparte de `pro` para que el webhook
 * de RevenueCat no lo pise ni lo borre. `vence: null` es sin vencimiento.
 */
export interface ProRegalado {
  vence: string | null;
  /** Cuándo se regaló (ISO). */
  desde: string;
}

export function leerProRegalado(meta: Record<string, unknown> | undefined): ProRegalado | null {
  const v = meta?.proRegalado as Partial<ProRegalado> | undefined;
  if (!v || typeof v.desde !== "string" || (v.vence !== null && typeof v.vence !== "string")) return null;
  return { vence: v.vence, desde: v.desde };
}

export function regaloVigente(r: ProRegalado | null, ahora = new Date()): boolean {
  return !!r && (r.vence === null || new Date(r.vence) > ahora);
}

/** Duraciones que ofrece el panel: meses, o null para sin vencimiento. */
export const DURACIONES_REGALO = { "1": 1, "3": 3, "6": 6, "12": 12, siempre: null } as const;
export type DuracionRegalo = keyof typeof DURACIONES_REGALO;

export function esDuracionRegalo(v: string): v is DuracionRegalo {
  return Object.hasOwn(DURACIONES_REGALO, v);
}

/** El regalo a guardar: vence a los N meses de `desde` (o nunca). */
export function armarRegalo(duracion: DuracionRegalo, desde = new Date()): ProRegalado {
  const meses = DURACIONES_REGALO[duracion];
  if (meses === null) return { vence: null, desde: desde.toISOString() };
  const vence = new Date(desde);
  vence.setUTCMonth(vence.getUTCMonth() + meses);
  return { vence: vence.toISOString(), desde: desde.toISOString() };
}

export function planDe(
  d: { admin: boolean; pro: ProGuardado | null; regalo?: ProRegalado | null; proWeb?: ProWeb | null },
  ahora = new Date(),
): Plan {
  if (d.admin) return "admin";
  if (d.pro && new Date(d.pro.vence) > ahora) return "pro";
  if (regaloVigente(d.regalo ?? null, ahora)) return "pro";
  if (proWebVigente(d.proWeb ?? null, ahora)) return "pro";
  return "gratis";
}

export interface EstadoCupo {
  plan: Plan;
  /** Lecturas de regalo usadas (comprobantes y audios de Caja), desde siempre. */
  regaloUsado: number;
  /** Gasto del mes de todas las cuentas gratis juntas. */
  gastoGratisMes: number;
  presupuestoGratis: number;
  /** Lo que leyó esta cuenta en las últimas 24 h, del tipo que se pide (comprobantes o audios de Caja). */
  lecturasHoy: number;
}

export type MotivoBloqueo = "regalo_agotado" | "pausa_gratis" | "tope_pro";

export type Decision = { ok: true } | { ok: false; motivo: MotivoBloqueo; mensaje: string };

export function regaloRestante(usado: number): number {
  return Math.max(0, REGALO_LECTURAS - usado);
}

/**
 * ¿Puede hacer este pedido con IA? Separar páginas sigue las mismas reglas que leer.
 * `lecturas`: cuántas descuenta el pedido (un remito largo descuenta una cada 5 páginas).
 */
export function decidirCupo(e: EstadoCupo, lecturas = 1, tipo: TipoCupo = "extract"): Decision {
  if (e.plan === "admin") return { ok: true };
  const n = Math.max(1, lecturas);
  if (tipo === "movimiento") {
    if (e.plan === "pro") {
      if (e.lecturasHoy + n <= PRO_TOPE_MOVIMIENTOS) return { ok: true };
      return { ok: false, motivo: "tope_pro", mensaje: `Llegaste al máximo de ${PRO_TOPE_MOVIMIENTOS} anotaciones en 24 horas. Probá de nuevo más tarde.` };
    }
    if (e.regaloUsado + n > REGALO_LECTURAS)
      return { ok: false, motivo: "regalo_agotado", mensaje: `Ya usaste tus ${REGALO_LECTURAS} lecturas de regalo. Pasate a Papelito Pro para seguir anotando en Caja.` };
  }
  if (e.plan === "pro") {
    if (e.lecturasHoy >= PRO_TOPE_DIARIO)
      return { ok: false, motivo: "tope_pro", mensaje: `Llegaste al máximo de ${PRO_TOPE_DIARIO} comprobantes en 24 horas. Probá de nuevo más tarde.` };
    if (e.lecturasHoy + n > PRO_TOPE_DIARIO)
      return {
        ok: false,
        motivo: "tope_pro",
        mensaje: `Este documento usa ${n} lecturas y en estas 24 horas te quedan ${PRO_TOPE_DIARIO - e.lecturasHoy}. Probá de nuevo más tarde.`,
      };
    return { ok: true };
  }
  if (e.regaloUsado >= REGALO_LECTURAS) {
    return { ok: false, motivo: "regalo_agotado", mensaje: `Ya usaste tus ${REGALO_LECTURAS} lecturas de regalo. Pasate a Papelito Pro para seguir leyendo comprobantes.` };
  }
  if (e.regaloUsado + n > REGALO_LECTURAS) {
    const quedan = REGALO_LECTURAS - e.regaloUsado;
    return {
      ok: false,
      motivo: "regalo_agotado",
      mensaje: `Este documento usa ${n} lecturas (una cada 5 páginas) y te ${quedan === 1 ? "queda 1" : `quedan ${quedan}`}. Pasate a Papelito Pro para leerlo.`,
    };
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

// --- Suscripción por la web (Mercado Pago) ---
// En la web no hay tienda: se cobra con una suscripción de Mercado Pago (preapproval sin plan, se paga en
// el checkout de MP). El webhook guarda el resultado en Clerk (publicMetadata.proWeb), aparte de `pro`
// para que los webhooks de RevenueCat y de MP no se pisen.

/** Planes que se venden en la web: mismos precios que Google Play en Argentina. */
export const PLANES_WEB = {
  mensual: { meses: 1, precioArs: 8150, nombre: "Mensual" },
  anual: { meses: 12, precioArs: 65100, nombre: "Anual" },
} as const;
export type PlanWeb = keyof typeof PLANES_WEB;

export function esPlanWeb(v: unknown): v is PlanWeb {
  return typeof v === "string" && Object.hasOwn(PLANES_WEB, v);
}

/** Días de gracia después del fin del período pagado: MP reintenta el cobro rechazado durante unos días. */
export const GRACIA_WEB_DIAS = 3;

/** Estados de una suscripción de MP (preapproval). */
export type EstadoProWeb = "pending" | "authorized" | "paused" | "cancelled";

export interface ProWeb {
  /** id del preapproval de Mercado Pago. */
  preapproval: string;
  plan: PlanWeb;
  estado: EstadoProWeb;
  /** Hasta cuándo es Pro (ISO), según el último cobro aprobado; null si todavía no se cobró nada. */
  vence: string | null;
}

const ESTADOS_WEB: readonly string[] = ["pending", "authorized", "paused", "cancelled"];

export function leerProWeb(meta: Record<string, unknown> | undefined): ProWeb | null {
  const v = meta?.proWeb as Partial<ProWeb> | undefined;
  if (!v || typeof v.preapproval !== "string" || !esPlanWeb(v.plan)) return null;
  if (typeof v.estado !== "string" || !ESTADOS_WEB.includes(v.estado)) return null;
  if (v.vence !== null && typeof v.vence !== "string") return null;
  return { preapproval: v.preapproval, plan: v.plan, estado: v.estado as EstadoProWeb, vence: v.vence };
}

export function proWebVigente(p: ProWeb | null, ahora = new Date()): boolean {
  return !!p?.vence && new Date(p.vence) > ahora;
}

/** Fin del período que paga un cobro aprobado (con la gracia), sin achicar lo que ya estaba pago. */
export function venceTrasCobro(plan: PlanWeb, fechaCobro: Date, venceAntes: string | null): string {
  const fin = new Date(fechaCobro);
  fin.setUTCMonth(fin.getUTCMonth() + PLANES_WEB[plan].meses);
  fin.setUTCDate(fin.getUTCDate() + GRACIA_WEB_DIAS);
  const antes = venceAntes ? new Date(venceAntes) : null;
  return (antes && antes > fin ? antes : fin).toISOString();
}

/** El plan web de un preapproval, según su frecuencia (12 meses = anual). */
export function planDeFrecuencia(frecuencia: unknown, tipo: unknown): PlanWeb {
  return tipo === "months" && Number(frecuencia) === 12 ? "anual" : "mensual";
}

/** Desde dónde es Pro, para saber dónde se administra. */
export type OrigenPro = "tienda" | "web" | "regalo";

export function origenPro(
  d: { pro: ProGuardado | null; regalo?: ProRegalado | null; proWeb?: ProWeb | null },
  ahora = new Date(),
): OrigenPro | null {
  if (d.pro && new Date(d.pro.vence) > ahora) return "tienda";
  if (proWebVigente(d.proWeb ?? null, ahora)) return "web";
  if (regaloVigente(d.regalo ?? null, ahora)) return "regalo";
  return null;
}
