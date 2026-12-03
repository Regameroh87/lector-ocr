// Del escaneo a los datos: comprimir páginas, leer QR, separar documentos y extraer.
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { scanFromURLAsync } from "expo-camera";
import { parseQrFiscal } from "@lector/core/qr";
import { agrupar, combinarSenales, necesitaModelo, senalesDeTexto, type SenalesPagina } from "@lector/core/segmentar";
import { extraer, segmentar, type ObtenerToken } from "./api";
import { MAX_PAGINAS_EXTRAER, MAX_PAGINAS_SEGMENTAR } from "./config";
import { actualizarDocumento, agregarDocumentos, guardarPagina, nuevoId, obtenerDocumentos, uriPagina, type Documento } from "./almacen";
import type { TipoElegido } from "./tipos";

/** Cómo se reparten las páginas de un escaneo en documentos. */
export type ModoSeparacion = "uno" | "cada" | "auto";

async function achicar(uri: string, ancho: number, calidad: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: ancho });
  const img = await ctx.renderAsync();
  const r = await img.saveAsync({ format: SaveFormat.JPEG, compress: calidad });
  return r.uri;
}

/** Texto del QR fiscal de ARCA en la imagen, o null. */
async function leerQr(uri: string): Promise<string | null> {
  try {
    const codigos = await scanFromURLAsync(uri, ["qr"]);
    return codigos.map((c) => c.data).find((d) => parseQrFiscal(d)) ?? null;
  } catch {
    return null;
  }
}

/** Si el documento tiene más de 5 páginas: las primeras 3 y las últimas 2 (los totales suelen ir al final). */
function paginasParaExtraer(paginas: string[]): string[] {
  if (paginas.length <= MAX_PAGINAS_EXTRAER) return paginas;
  return [...paginas.slice(0, 3), ...paginas.slice(-2)];
}

async function separarConModelo(paginas: string[], qrs: (string | null)[], getToken: ObtenerToken): Promise<number[][]> {
  const senales: SenalesPagina[] = qrs.map((qr) => senalesDeTexto("", qr ? parseQrFiscal(qr) : null));
  const faltan = senales.flatMap((s, i) => (necesitaModelo(s) ? [i] : []));
  for (let k = 0; k < faltan.length; k += MAX_PAGINAS_SEGMENTAR) {
    const tanda = faltan.slice(k, k + MAX_PAGINAS_SEGMENTAR);
    const minis = await Promise.all(tanda.map((i) => achicar(paginas[i], 1000, 0.6)));
    const r = await segmentar(minis, getToken);
    r.senales.forEach((s, j) => (senales[tanda[j]] = combinarSenales(senales[tanda[j]], s)));
  }
  return agrupar(senales).grupos;
}

/**
 * Toma las páginas de un escaneo, las guarda y arma los documentos (todavía sin extraer).
 * Devuelve cuántos documentos quedaron.
 */
export async function importarEscaneo(
  escaneadas: string[],
  tipo: TipoElegido,
  modo: ModoSeparacion,
  getToken: ObtenerToken,
  onProgreso?: (txt: string) => void,
): Promise<number> {
  const lote = nuevoId();
  onProgreso?.("Preparando páginas…");
  const nombres: string[] = [];
  for (let i = 0; i < escaneadas.length; i++) {
    const chica = await achicar(escaneadas[i], 1600, 0.7);
    nombres.push(await guardarPagina(chica, `${lote}-${i + 1}.jpg`));
  }
  const paginas = nombres.map(uriPagina);
  onProgreso?.("Buscando códigos QR…");
  const qrs = await Promise.all(paginas.map(leerQr));

  let grupos: number[][];
  if (modo === "uno" || paginas.length === 1) grupos = [paginas.map((_, i) => i)];
  else if (modo === "cada") grupos = paginas.map((_, i) => [i]);
  else {
    onProgreso?.("Separando documentos…");
    try {
      grupos = await separarConModelo(paginas, qrs, getToken);
    } catch (e) {
      console.warn("[separar]", e);
      grupos = paginas.map((_, i) => [i]); // si falla, una página por documento
    }
  }

  const creadoEn = new Date().toISOString();
  const docs: Documento[] = grupos.map((g) => ({
    id: nuevoId(),
    creadoEn,
    paginas: g.map((i) => nombres[i]),
    qr: g.map((i) => qrs[i]).find(Boolean) ?? null,
    tipo,
    estado: "pendiente",
  }));
  agregarDocumentos(docs);
  procesarPendientes(getToken);
  return docs.length;
}

let corriendo = false;

/** Extrae los documentos pendientes de a uno. Se puede llamar las veces que sea: corre una sola cola. */
export async function procesarPendientes(getToken: ObtenerToken) {
  if (corriendo) return;
  corriendo = true;
  try {
    for (;;) {
      const doc = obtenerDocumentos().find((d) => d.estado === "pendiente");
      if (!doc) break;
      actualizarDocumento(doc.id, { estado: "procesando", error: undefined });
      try {
        const resultado = await extraer(paginasParaExtraer(doc.paginas).map(uriPagina), doc.tipo, doc.qr, getToken);
        actualizarDocumento(doc.id, { estado: "listo", resultado });
      } catch (e) {
        actualizarDocumento(doc.id, { estado: "error", error: e instanceof Error ? e.message : String(e) });
      }
    }
  } finally {
    corriendo = false;
  }
}

export function reintentar(id: string, getToken: ObtenerToken) {
  actualizarDocumento(id, { estado: "pendiente", error: undefined });
  procesarPendientes(getToken);
}
