import type { RespuestaExtraccion } from "@lector/core/types";
import type { EstadoArca } from "@/lib/arca/verificar";
import { rangoPaginas } from "@lector/core/segmentar";

/**
 * preparando → esperando → en_cola → extrayendo → listo
 * "error" solo cuando no hay datos previos; si falla una re-extracción se conserva el resultado anterior.
 */
export type Estado = "preparando" | "esperando" | "en_cola" | "extrayendo" | "listo" | "error";

export interface Fila {
  id: string;
  archivo: File;
  /** object URL del archivo original (para "Abrir original") */
  original: string;
  estado: Estado;
  /** object URLs de las páginas renderizadas */
  paginas?: string[];
  /** imágenes listas para enviar al modelo + QR leído (se reutilizan al re-extraer) */
  pre?: { imagenes: Blob[]; qr: string | null; texto?: string | null; textos?: string[] };
  /** modelo elegido para la próxima extracción de este comprobante */
  modelo?: string;
  /** modelo con el que se está extrayendo ahora */
  modeloEnCurso?: string;
  error?: string;
  /** El último error fue por falta de cupo (402): se ofrece Papelito Pro. */
  sinCupo?: boolean;
  res?: RespuestaExtraccion;
  /** Si el comprobante salió de un PDF con varios: índices (base 0) de sus páginas en el PDF original. */
  paginasOrigen?: number[];
  /** Texto de progreso mientras se lee/separa el archivo. */
  progreso?: string;
  /** Aviso de la separación (copias descartadas, páginas dudosas, etc.). */
  nota?: string;
  /** Costo de identificar los comprobantes con el modelo (PDFs escaneados con varios). */
  costoSeparacion?: number;
  /** Plantilla elegida para este comprobante: id, null = ninguna, undefined = la elegida arriba. */
  plantillaId?: string | null;
  /** La plantilla se eligió sola por el CUIT del proveedor. */
  plantillaAuto?: boolean;
  /** Plantilla con la que se hizo la última extracción. */
  plantillaUsada?: { id: string; nombre: string } | null;
}

/** Nombre para mostrar: "lote.pdf · págs. 3-4" si salió de un PDF con varios comprobantes. */
export function nombreFila(f: Pick<Fila, "archivo" | "paginasOrigen">): string {
  return f.paginasOrigen ? `${f.archivo.name} · ${paginasTxt(f.paginasOrigen)}` : f.archivo.name;
}

export function paginasTxt(indices: number[]): string {
  return `${indices.length === 1 ? "pág." : "págs."} ${rangoPaginas(indices)}`;
}

export const ESTADO_TXT: Record<Estado, string> = {
  preparando: "Abriendo el archivo",
  esperando: "Sin leer",
  en_cola: "En cola",
  extrayendo: "Leyendo los datos",
  listo: "Lista",
  error: "No se pudo leer",
};

/** Cómo se anota ARCA en la libreta: palabra y color de estado, sin pastillas. */
export const ARCA_TXT: Record<EstadoArca["estado"], { txt: string; cls: string }> = {
  valido: { txt: "Verificada en ARCA", cls: "text-ok" },
  rechazado: { txt: "Rechazada por ARCA", cls: "text-error" },
  no_verificable: { txt: "No se puede verificar en ARCA", cls: "text-lapiz" },
  pendiente: { txt: "ARCA pendiente", cls: "text-aviso" },
  error: { txt: "ARCA no respondió", cls: "text-error" },
  desactivado: { txt: "ARCA desactivada", cls: "text-lapiz" },
};

export type Marca = "sin_leer" | "leyendo" | "lista" | "verificada" | "revisar" | "error";

/**
 * Estado de un comprobante como en la libreta de la app: "Sin leer" subrayado, "Leyendo" con la esquina,
 * "Revisar" con doble raya ámbar bajo el importe, verde lo listo, rojo lo que no se pudo leer.
 */
export function marcaDe(f: Fila): { marca: Marca; txt: string; cls: string } {
  if (f.estado === "preparando" || f.estado === "en_cola" || f.estado === "extrayendo")
    return { marca: "leyendo", txt: f.estado === "en_cola" ? "En cola" : "Leyendo", cls: "text-lapiz" };
  if (!f.res) {
    if (f.estado === "error") return { marca: "error", txt: "No se pudo leer", cls: "text-error" };
    return { marca: "sin_leer", txt: "Sin leer", cls: "text-lapiz underline underline-offset-4" };
  }
  if (f.res.arca.estado === "rechazado") return { marca: "revisar", txt: "Rechazada", cls: "text-error" };
  if (f.res.advertencias.length) return { marca: "revisar", txt: "Revisar", cls: "text-aviso" };
  if (f.res.arca.estado === "valido") return { marca: "verificada", txt: "Verificada", cls: "text-ok" };
  return { marca: "lista", txt: "Lista", cls: "text-ok" };
}

export const TIPO_TXT: Record<string, string> = {
  factura: "Factura",
  nota_credito: "Nota de crédito",
  nota_debito: "Nota de débito",
  recibo: "Recibo",
  ticket: "Ticket",
  factura_exterior: "Factura del exterior",
  otro: "Comprobante",
};

export function fmtNum(n: number | null | undefined, moneda?: string | null) {
  if (n === null || n === undefined) return "—";
  const v = n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda ? `${moneda} ${v}` : v;
}

/** "30714582136" → "30-71458213-6"; lo que no es un CUIT queda como vino. */
export function fmtCuit(id: string | null | undefined): string | null {
  if (!id) return null;
  const d = id.replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : id;
}

export function numeroComprobante(pv: number | null, nro: number | null) {
  if (pv === null && nro === null) return null;
  return `${pv !== null ? String(pv).padStart(5, "0") : "?????"}-${nro !== null ? String(nro).padStart(8, "0") : "????????"}`;
}

export function resumenAdvertencias(res?: RespuestaExtraccion) {
  const errores = res?.advertencias.filter((a) => a.nivel === "error").length ?? 0;
  const avisos = res?.advertencias.filter((a) => a.nivel === "aviso").length ?? 0;
  return { errores, avisos };
}

export function nombreModelo(modelos: { id: string; label: string }[], id?: string) {
  return modelos.find((m) => m.id === id)?.label ?? id ?? "";
}
