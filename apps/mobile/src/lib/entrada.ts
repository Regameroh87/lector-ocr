// Cómo entran los papeles que no vienen de la cámara: fotos de la galería, archivos (PDF, Word,
// Excel, texto o imágenes) y lo que se comparte o se abre con Papelito desde otra app.
// - Los PDF entran directo, como documento, con su original guardado. Word, Excel y texto se
//   pasan antes a PDF (convertir.ts).
// - Las fotos se preparan solas (bordes, enderezar, fotocopia) y se guardan directo; si el recorte
//   quedó mal, se acomoda desde el documento (se guarda la foto entera).
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { paginasDePdfHasta } from "../../modules/hojas";
import { TIPOS_CONVERTIBLES } from "./convertir";

/** Hojas por vez con la cámara o la galería: cada foto se endereza y se filtra, uno o dos segundos por hoja. */
export const MAX_HOJAS = 40;
/** Hojas por vez de PDF: convertir una página es mucho más liviano (sin enderezar ni filtrar) y una
 * sentencia o un expediente pasan fácil de 100 hojas. */
export const MAX_HOJAS_PDF = 300;

/** Un archivo elegido o compartido. */
export interface Archivo {
  uri: string;
  nombre: string;
  mime: string | null;
}

export function esPdf(a: Archivo): boolean {
  return a.mime === "application/pdf" || a.nombre.toLowerCase().endsWith(".pdf");
}

export function esImagen(a: Archivo): boolean {
  return !!a.mime?.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(a.nombre);
}

/** "Factura_0001.pdf" → "Factura_0001". */
export function sinExtension(nombre: string): string {
  return nombre.replace(/\.[^.]+$/, "").trim();
}

/**
 * El nombre del documento a partir del archivo. Algunas apps (WhatsApp al "Abrir con") pasan el
 * archivo con un identificador interno como nombre ("1f1d1ff8-a7a3-…"): ese no sirve y queda el
 * nombre automático ("Escaneo 07/12 11:36").
 */
export function nombreDeArchivo(nombre: string): string | undefined {
  const base = sinExtension(nombre);
  if (!base || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(base)) return undefined;
  return base;
}

/** `limite`: cuántas se pueden elegir. */
export async function elegirFotos(limite = MAX_HOJAS): Promise<string[]> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true, selectionLimit: limite, quality: 1 });
  return r.canceled ? [] : r.assets.map((a) => a.uri);
}

export async function elegirArchivos(): Promise<Archivo[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*", ...TIPOS_CONVERTIBLES], multiple: true, copyToCacheDirectory: true });
  return r.canceled ? [] : r.assets.map((a) => ({ uri: a.uri, nombre: a.name, mime: a.mimeType ?? null }));
}

export { paginasDePdfHasta };

/**
 * Adónde van las hojas: documentos nuevos (en una carpeta, y con `clase` si se escaneó desde el chip
 * Facturas o Remitos: ya se sabe qué son) o sumadas a un documento que ya existe.
 */
export type Destino = { tipo: "nuevo"; carpeta: string | null; clase?: "factura" | "remito" } | { tipo: "agregar"; documento: string };
