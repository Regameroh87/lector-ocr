import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PLANES_WEB, type EstadoProWeb, type PlanWeb } from "./planes";

// Suscripción a Papelito Pro por la web con Mercado Pago (preapproval sin plan asociado).
// Se crea en estado "pending" y la persona paga en el checkout de MP (init_point); MP avisa por webhook.
//
// Variables (en el .env.local de la web y en Vercel):
//   MP_ACCESS_TOKEN     access token de la aplicación de MP de Papelito (en pruebas, el del vendedor de prueba)
//   MP_WEBHOOK_SECRET   clave secreta de los webhooks de esa aplicación (firma x-signature)
//
// external_reference es el userId de Clerk: así el webhook sabe de quién es cada suscripción.
// Ojo: a MP no se le puede buscar por external_reference (lo ignora como filtro), por eso el id del
// preapproval se guarda en Clerk (publicMetadata.proWeb).

const MP_API = "https://api.mercadopago.com";

export class ErrorMp extends Error {
  constructor(
    readonly status: number,
    ruta: string,
    detalle = "",
  ) {
    super(`Mercado Pago respondió ${status} en ${ruta}${detalle ? `: ${detalle}` : ""}`);
    this.name = "ErrorMp";
  }
}

/** Un 4xx no se arregla reintentando (no existe, es de otra cuenta, la simulación del panel con id falso). */
export const esDefinitivo = (e: unknown) => e instanceof ErrorMp && e.status >= 400 && e.status < 500;

function token(): string {
  const t = process.env.MP_ACCESS_TOKEN;
  if (!t) throw new Error("Falta MP_ACCESS_TOKEN");
  return t;
}

export const mpConfigurado = () => !!process.env.MP_ACCESS_TOKEN;

async function mp<T>(metodo: "GET" | "POST" | "PUT", ruta: string, body?: unknown): Promise<T> {
  const r = await fetch(`${MP_API}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!r.ok) throw new ErrorMp(r.status, `${metodo} ${ruta.split("?")[0]}`, (await r.text().catch(() => "")).slice(0, 300));
  return (await r.json()) as T;
}

/** Lo que se usa de un preapproval. */
export interface Preapproval {
  id: string;
  status: EstadoProWeb | string;
  external_reference?: string | null;
  init_point?: string;
  auto_recurring?: { frequency?: number; frequency_type?: string; transaction_amount?: number };
}

/** Lo que se usa de un cobro de la suscripción (authorized_payment). */
export interface CobroMp {
  id: number | string;
  preapproval_id?: string;
  debit_date?: string;
  date_created?: string;
  payment?: { id?: number | string; status?: string; status_detail?: string } | null;
}

/** `empieza`: fecha del primer cobro (si no, cobra al suscribirse). */
export function crearSuscripcion(d: { userId: string; email: string; plan: PlanWeb; volverA: string; empieza?: Date }): Promise<Preapproval> {
  const p = PLANES_WEB[d.plan];
  return mp<Preapproval>("POST", "/preapproval", {
    reason: `Papelito Pro ${p.nombre.toLowerCase()}`,
    external_reference: d.userId,
    payer_email: d.email,
    back_url: d.volverA,
    status: "pending",
    auto_recurring: {
      frequency: p.meses,
      frequency_type: "months",
      transaction_amount: p.precioArs,
      currency_id: "ARS",
      ...(d.empieza ? { start_date: d.empieza.toISOString() } : {}),
    },
  });
}

export const leerSuscripcion = (id: string) => mp<Preapproval>("GET", `/preapproval/${encodeURIComponent(id)}`);

export const leerCobro = (id: string) => mp<CobroMp>("GET", `/authorized_payments/${encodeURIComponent(id)}`);

/** Da de baja la suscripción: MP deja de cobrar. Lo ya pagado sigue valiendo hasta su vencimiento. */
export const cancelarSuscripcion = (id: string) => mp<Preapproval>("PUT", `/preapproval/${encodeURIComponent(id)}`, { status: "cancelled" });

/**
 * Valida la firma del webhook (header x-signature: ts=...,v1=...).
 * Manifest: id:{data.id en minúsculas};request-id:{x-request-id};ts:{ts}; (se omite lo que no venga).
 * Sin MP_WEBHOOK_SECRET se rechaza: un aviso que no se puede validar no se procesa.
 */
export function firmaValida(req: Request, dataId: string): boolean {
  const secreto = process.env.MP_WEBHOOK_SECRET;
  if (!secreto) return false;
  const partes = Object.fromEntries(
    (req.headers.get("x-signature") ?? "").split(",").map((p) => p.trim().split("=") as [string, string]),
  );
  const ts = partes.ts ?? "";
  const v1 = partes.v1 ?? "";
  if (!ts || !v1) return false;
  const requestId = req.headers.get("x-request-id") ?? "";
  const manifest = [dataId && `id:${dataId.toLowerCase()}`, requestId && `request-id:${requestId}`, `ts:${ts}`].filter(Boolean).join(";") + ";";
  const calculada = Buffer.from(createHmac("sha256", secreto).update(manifest).digest("hex"));
  const recibida = Buffer.from(v1);
  return calculada.length === recibida.length && timingSafeEqual(calculada, recibida);
}
