import { File } from "expo-file-system";
import { API_URL, MODELO } from "./config";
import type { PlantillaServidor, RespuestaExtraccion, TipoElegido } from "./tipos";
import type { SenalesPagina } from "@lector/core/segmentar";
import type { RespuestaChequeLeido, RespuestaConsulta } from "@lector/core/cheque";
import type { RespuestaRemito } from "@lector/core/remito";
import type { RespuestaMovimientos } from "@lector/core/movimientos";

export type ObtenerToken = () => Promise<string | null>;

/** Error que devolvió el servidor. `codigo` viene en los 402 de cupo: "regalo_agotado", "pausa_gratis" o "tope_pro". */
export class ErrorServidor extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
    readonly codigo: string | null,
  ) {
    super(mensaje);
  }
}

/** true si el servidor rechazó el pedido por falta de cupo (la app ofrece Pro). */
export const esSinCupo = (e: unknown) => e instanceof ErrorServidor && e.status === 402;

async function pedir<T>(ruta: string, getToken: ObtenerToken, init?: RequestInit): Promise<T> {
  const token = await getToken();
  let r: Response;
  try {
    r = await fetch(`${API_URL}${ruta}`, {
      ...init,
      headers: { ...(init?.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch (e) {
    console.warn("[api]", ruta, e);
    throw new Error(`No se pudo conectar con el servidor (${API_URL}): ${e instanceof Error ? e.message : String(e)}`);
  }
  const texto = await r.text();
  let json: unknown = null;
  try {
    json = JSON.parse(texto);
  } catch {
    // respuesta no JSON (p. ej. HTML de error)
  }
  if (!r.ok) {
    const { error: msg, codigo } = (json as { error?: string; codigo?: string } | null) ?? {};
    if (r.status === 413) throw new ErrorServidor("Las páginas pesan demasiado", 413, null);
    throw new ErrorServidor(msg ?? `Error del servidor (HTTP ${r.status})`, r.status, codigo ?? null);
  }
  return json as T;
}

/** Adjunta una imagen al FormData. El fetch global de Expo (expo/fetch) no acepta partes `{ uri }`
 * de React Native: hace falta un Blob, y el File de expo-file-system lo es. */
function adjuntar(fd: FormData, campo: string, uri: string, nombre: string) {
  fd.append(campo, new File(uri) as unknown as Blob, nombre);
}

/** Consulta al librador en el BCRA por CUIT. Gratis: no descuenta lecturas. */
export function consultarLibrador(cuit: string, cheque: { codigoBanco: number; numero: number } | null, getToken: ObtenerToken) {
  const q = new URLSearchParams({ cuit });
  if (cheque) {
    q.set("banco", String(cheque.codigoBanco));
    q.set("numero", String(cheque.numero));
  }
  return pedir<RespuestaConsulta>(`/api/cheque?${q}`, getToken);
}

/** Lee la foto de un cheque (descuenta una lectura) y consulta al librador si el CUIT se leyó bien. */
export function leerCheque(foto: string, getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("modelo", MODELO);
  adjuntar(fd, "imagen", foto, "cheque.jpg");
  return pedir<RespuestaChequeLeido>("/api/cheque", getToken, { method: "POST", body: fd });
}

export function listarPlantillas(getToken: ObtenerToken) {
  return pedir<PlantillaServidor[]>("/api/plantillas", getToken);
}

export async function segmentar(paginas: string[], getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("modelo", MODELO);
  paginas.forEach((uri, i) => adjuntar(fd, "imagenes", uri, `pagina-${i + 1}.jpg`));
  return pedir<{ senales: SenalesPagina[]; costoUsd: number | null }>("/api/segmentar", getToken, { method: "POST", body: fd });
}

export async function extraer(paginas: string[], tipo: TipoElegido, qr: string | null, getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("modelo", MODELO);
  if (qr) fd.append("qr", qr);
  if (tipo.plantilla) fd.append("plantilla", JSON.stringify(tipo.plantilla));
  if (tipo.campos.length) fd.append("campos", JSON.stringify(tipo.campos));
  paginas.forEach((uri, i) => adjuntar(fd, "imagenes", uri, `pagina-${i + 1}.jpg`));
  return pedir<RespuestaExtraccion>("/api/extract", getToken, { method: "POST", body: fd });
}

/**
 * Remito por el PDF original: el servidor saca el texto (todas las páginas en un pedido, barato).
 * Si es escaneado responde { escaneado: true } sin descontar nada.
 */
export function remitoDePdf(pdf: string, getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("pdf", new File(pdf) as unknown as Blob, "remito.pdf");
  return pedir<RespuestaRemito>("/api/remito", getToken, { method: "POST", body: fd });
}

/** Remito escaneado: hasta 5 hojas por pedido (una lectura). En la primera tanda va el total de hojas del documento. */
export function remitoDeImagenes(paginas: string[], paginasTotal: number | null, getToken: ObtenerToken) {
  const fd = new FormData();
  if (paginasTotal) fd.append("paginasTotal", String(paginasTotal));
  paginas.forEach((uri, i) => adjuntar(fd, "imagenes", uri, `pagina-${i + 1}.jpg`));
  return pedir<RespuestaRemito>("/api/remito", getToken, { method: "POST", body: fd });
}

/** Caja: un audio o un texto con gastos e ingresos. `hoy`: el día en que se dijo, en el teléfono. */
export function leerMovimientos(entrada: { audio: string } | { texto: string }, hoy: string, getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("hoy", hoy);
  if ("audio" in entrada) adjuntar(fd, "audio", entrada.audio, "nota.m4a");
  else fd.append("texto", entrada.texto);
  return pedir<RespuestaMovimientos>("/api/movimientos", getToken, { method: "POST", body: fd });
}

/** El plan de la cuenta y las lecturas de regalo que le quedan (GET /api/cupo). */
export interface Cupo {
  plan: "gratis" | "pro" | "admin";
  regaloTotal: number;
  /** null salvo en el plan gratis. */
  regaloRestante: number | null;
  /** Las lecturas de regalo de todos están en pausa hasta el mes que viene. */
  pausaGratis: boolean;
  proVence: string | null;
  /** Dónde se pagó el Pro: "tienda", "web" (Mercado Pago, se administra en la web) o "regalo". Falta en servidores viejos. */
  proOrigen?: "tienda" | "web" | "regalo" | null;
}

export function leerCupo(getToken: ObtenerToken) {
  return pedir<Cupo>("/api/cupo", getToken);
}
