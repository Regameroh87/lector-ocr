// PDF de las páginas escaneadas, para compartir (WhatsApp, mail, Bluetooth/AirDrop, Archivos…) o imprimir.
// No necesita los datos leídos: sale de las fotos.
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { uriOriginal, uriPagina, type Documento } from "./almacen";
import { titulo } from "./formato";
import { armarPdfAjustado, compartirVarios, pdfAjustado, puedeCompartirVarios } from "../../modules/hojas";

// A4 a 72 ppp.
const ANCHO = 595;
const ALTO = 842;

/** Lo que tarda como mucho en armarse un PDF. Uno normal tarda uno o dos segundos. */
const ESPERA_PDF_MS = 12_000;

/**
 * printToFileAsync con límite de tiempo y un reintento. En Android, expo-print arma el PDF en un
 * WebView que no guarda en ningún lado: si el recolector de basura lo limpia antes de que termine
 * de cargar (pasa con poca memoria, p. ej. importando varios archivos y fotos juntos), la promesa
 * no se resuelve nunca y la app quedaba colgada (en "Pasando… a PDF" o al compartir).
 */
export async function imprimirAArchivo(opciones: Print.FilePrintOptions): Promise<Print.FilePrintResult> {
  for (let intento = 1; intento <= 2; intento++) {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const vencido = new Promise<null>((resolver) => (reloj = setTimeout(() => resolver(null), ESPERA_PDF_MS)));
    const r = await Promise.race([Print.printToFileAsync(opciones), vencido]).finally(() => clearTimeout(reloj));
    if (r) return r;
    console.warn(`[convertir] el PDF no respondió (intento ${intento})`);
  }
  throw new Error("El teléfono no terminó de armar el PDF.");
}

/** HTML con una página por foto. Las fotos van en base64: en iOS el WebView de impresión no abre archivos locales. */
async function armarHtml(fotosUri: string[]): Promise<string> {
  const fotos = await Promise.all(fotosUri.map((uri) => new File(uri).base64()));
  const paginas = fotos.map((b64) => `<div class="pagina"><img src="data:image/jpeg;base64,${b64}"/></div>`).join("");
  // Medidas en mm (no en px): Android y iOS pasan los px a la hoja con escalas distintas
  // y la foto quedaba corrida y cortada. El margen chico evita que la impresora recorte el borde.
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
    @page { size: A4; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .pagina { width: 210mm; height: 296mm; padding: 6mm; box-sizing: border-box; page-break-after: always; break-after: page; overflow: hidden; }
    .pagina:last-child { page-break-after: auto; break-after: auto; }
    img { display: block; width: 100%; height: 100%; object-fit: contain; }
  </style></head><body>${paginas}</body></html>`;
}

/** Nombre del archivo: el del documento, sin caracteres que los sistemas de archivos no aceptan. */
function nombrePdf(doc: Documento): string {
  return `${titulo(doc).replace(/[\\/:*?"<>|]/g, "-").trim()}.pdf`;
}

/**
 * "normal": cada hoja como está guardada (o el PDF original). "liviano": las hojas achicadas y más
 * comprimidas, para mandar por WhatsApp. Solo se puede elegir donde el PDF lo arma la app (Android).
 */
export type Peso = "normal" | "liviano";
const LIVIANO = { maxLado: 1200, calidad: 55 };
/** Cuánto pesa más o menos una hoja liviana al lado de la guardada (medido en el teléfono). */
const PROPORCION_LIVIANA = 0.45;
export const puedeAlivianar = true;

/**
 * Las fotos de las hojas para un PDF armado con expo-print (iPhone, APK viejo). Liviano: cada una
 * achicada a 1200 px de lado largo (nunca agrandada) y recomprimida, igual que en Android.
 */
async function fotosPara(hojas: string[], peso: Peso): Promise<string[]> {
  const uris = hojas.map(uriPagina);
  if (peso === "normal") return uris;
  return Promise.all(
    uris.map(async (uri) => {
      const { width, height } = await ImageManipulator.manipulate(uri).renderAsync();
      const k = LIVIANO.maxLado / Math.max(width, height);
      const ctx = ImageManipulator.manipulate(uri);
      if (k < 1) ctx.resize({ width: Math.round(width * k) });
      return (await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: LIVIANO.calidad / 100 })).uri;
    }),
  );
}

/** El original si existe y sigue siendo el de las hojas (un PDF importado que no se tocó). */
function originalDe(doc: Documento): File | null {
  const original = doc.original ? new File(uriOriginal(doc.original)) : null;
  return original?.exists ? original : null;
}

/** Lo que va a pesar compartir estos documentos, en bytes: normal y liviano (aproximado). */
export function pesos(docs: Documento[]): { normal: number; liviano: number } {
  let normal = 0;
  let liviano = 0;
  for (const d of docs) {
    const hojas = d.paginas.reduce((t, nombre) => t + (new File(uriPagina(nombre)).size ?? 0), 0);
    normal += originalDe(d)?.size ?? hojas;
    liviano += hojas * PROPORCION_LIVIANA;
  }
  return { normal, liviano };
}

/** 183 KB, 1,4 MB. */
export function textoPeso(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** El PDF original si se importó y no se tocaron las hojas; si no, uno armado con las fotos. */
export async function armarPdf(doc: Documento, nombre = nombrePdf(doc), peso: Peso = "normal"): Promise<File> {
  const destino = new File(Paths.cache, nombre);
  if (destino.exists) destino.delete();
  if (peso === "liviano" && pdfAjustado) {
    await armarPdfAjustado(doc.paginas.map(uriPagina), destino.uri, LIVIANO);
    return destino;
  }
  if (peso === "liviano") {
    const { uri } = await imprimirAArchivo({ html: await armarHtml(await fotosPara(doc.paginas, peso)), width: ANCHO, height: ALTO, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    new File(uri).moveSync(destino);
    return destino;
  }
  const original = originalDe(doc);
  if (original) {
    await original.copy(destino);
    return destino;
  }
  // Cada página del tamaño de su foto: una factura apaisada no queda chiquita en un A4 parado.
  if (pdfAjustado) {
    await armarPdfAjustado(doc.paginas.map(uriPagina), destino.uri);
    return destino;
  }
  const { uri } = await imprimirAArchivo({ html: await armarHtml(doc.paginas.map(uriPagina)), width: ANCHO, height: ALTO, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  new File(uri).moveSync(destino);
  return destino;
}

export async function compartirPdf(doc: Documento, peso: Peso = "normal") {
  const pdf = await armarPdf(doc, nombrePdf(doc), peso);
  await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Compartir PDF" });
}

/** "Factura.pdf" → "Factura (2).pdf" si ya se usó ese nombre: dos documentos pueden llamarse igual. */
function nombreUnico(nombre: string, usados: Set<string>): string {
  let n = 1;
  let candidato = nombre;
  while (usados.has(candidato.toLowerCase())) candidato = nombre.replace(/\.pdf$/i, ` (${++n}).pdf`);
  usados.add(candidato.toLowerCase());
  return candidato;
}

/**
 * Varios documentos de una: un PDF por documento, todos en el mismo envío (WhatsApp, mail…).
 * Un teléfono que no sabe mandar varios archivos juntos (iPhone, APK viejo) recibe uno solo con todas las hojas.
 */
export async function compartirPdfs(docs: Documento[], avance?: (hechos: number, total: number) => void, peso: Peso = "normal") {
  if (docs.length === 1) return compartirPdf(docs[0], peso);
  if (!puedeCompartirVarios) {
    avance?.(0, 1);
    const destino = new File(Paths.cache, `${docs.length} documentos.pdf`);
    if (destino.exists) destino.delete();
    const { uri } = await imprimirAArchivo({ html: await armarHtml(await fotosPara(docs.flatMap((d) => d.paginas), peso)), width: ANCHO, height: ALTO, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    new File(uri).moveSync(destino);
    return Sharing.shareAsync(destino.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Compartir PDF" });
  }
  const usados = new Set<string>();
  const archivos: string[] = [];
  for (const [i, d] of docs.entries()) {
    avance?.(i, docs.length);
    archivos.push((await armarPdf(d, nombreUnico(nombrePdf(d), usados), peso)).uri);
  }
  await compartirVarios(archivos, "application/pdf", `Compartir ${docs.length} PDF`);
}

/** Abre el diálogo de impresión del sistema. Si el usuario lo cierra sin imprimir, no es un error. */
export async function imprimir(doc: Documento) {
  try {
    const original = doc.original ? new File(uriOriginal(doc.original)) : null;
    if (original?.exists) await Print.printAsync({ uri: original.uri });
    else await Print.printAsync({ html: await armarHtml(doc.paginas.map(uriPagina)), width: ANCHO, height: ALTO, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  } catch (err) {
    // iOS rechaza la promesa cuando se cierra el diálogo sin imprimir.
    if (err instanceof Error && /did not complete|cancel/i.test(err.message)) return;
    throw err;
  }
}
