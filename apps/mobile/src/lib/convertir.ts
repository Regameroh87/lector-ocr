// Archivos que no son PDF ni foto pero entran igual: se pasan a un PDF en el teléfono, sin internet
// ni cuenta, y siguen como cualquier PDF.
// - Word (.docx): a HTML con mammoth. Queda el texto, las tablas y las imágenes; el diseño fino
//   (columnas, cuadros de texto, encabezados de página) no siempre se respeta.
// - Planillas (Excel .xlsx/.xls, LibreOffice .ods, .csv, .tsv): cada hoja como una tabla, en A4 apaisado.
// - Texto (.txt): tal cual, en letra de máquina.
// Los formatos viejos o cerrados (.doc, PowerPoint) no se pueden leer acá: se avisa qué hacer.
import { File, Paths } from "expo-file-system";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import type { Archivo } from "./entrada";
import { imprimirAArchivo } from "./pdf";

const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroenabled.12",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
};

/** Lo que se ofrece en el selector de archivos, además de PDF e imágenes. El .doc va para poder avisar. */
export const TIPOS_CONVERTIBLES = [
  MIME.docx,
  MIME.doc,
  MIME.xlsx,
  MIME.xlsm,
  MIME.xls,
  MIME.ods,
  "text/csv",
  "text/comma-separated-values",
  "text/x-csv",
  "application/csv",
  "application/x-csv",
  "text/tab-separated-values",
  "text/plain",
];

/** Filas por hoja de una planilla: más que eso es una base de datos, no un comprobante. */
const MAX_FILAS = 2000;

export type Clase = "word" | "planilla" | "texto" | "viejo";

/** Qué es el archivo, si hay que convertirlo. null: es PDF, imagen o algo desconocido. */
export function claseDe(a: Archivo): Clase | null {
  const m = a.mime?.toLowerCase() ?? "";
  const ext = /\.([a-z0-9]+)$/i.exec(a.nombre)?.[1]?.toLowerCase() ?? "";
  if (m === MIME.docx || ext === "docx") return "word";
  if ([MIME.xlsx, MIME.xlsm, MIME.xls, MIME.ods].includes(m) || ["xlsx", "xlsm", "xls", "ods", "csv", "tsv"].includes(ext) || m.includes("csv") || m.includes("tab-separated")) return "planilla";
  if (m === "text/plain" || ext === "txt") return "texto";
  if ([MIME.doc, MIME.ppt, MIME.pptx].includes(m) || ["doc", "ppt", "pptx", "odt", "rtf", "pages", "numbers", "key"].includes(ext)) return "viejo";
  return null;
}

/** "Ventas.xlsx" → "Ventas". (Repetida de entrada.ts para no importarse en círculo.) */
function sinExtension(nombre: string): string {
  return nombre.replace(/\.[^.]+$/, "").trim();
}

function escapar(t: string): string {
  return t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function pagina(nombre: string, cuerpo: string, estilo: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapar(nombre)}</title><style>
    body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #111; }
    table { border-collapse: collapse; }
    tr { page-break-inside: avoid; }
    img { max-width: 100%; height: auto; }
    ${estilo}
  </style></head><body>${cuerpo}</body></html>`;
}

async function leerBytes(uri: string): Promise<ArrayBuffer> {
  const b = await new File(uri).bytes();
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

async function htmlDeWord(a: Archivo, nombre: string): Promise<string> {
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await leerBytes(a.uri) });
  if (!value.trim()) throw new Error("El documento está vacío.");
  return pagina(
    nombre,
    value,
    `@page { size: A4; margin: 18mm 16mm; }
    body { font-size: 11pt; line-height: 1.4; }
    h1, h2, h3 { line-height: 1.2; margin: 1em 0 0.4em; }
    p { margin: 0 0 0.6em; }
    table { width: 100%; margin: 0.6em 0; }
    td, th { border: 1px solid #999; padding: 4px 6px; vertical-align: top; }`,
  );
}

/**
 * El texto de un CSV o un .txt. Se decodifica como UTF-8; si los bytes no lo son (el Excel en
 * castellano guarda los CSV en Windows-1252), se lee byte a byte como Latin-1 para no romper los acentos.
 */
async function leerTexto(uri: string): Promise<string> {
  const bytes = new Uint8Array(await leerBytes(uri));
  let crudo = "";
  for (let i = 0; i < bytes.length; i += 8192) crudo += String.fromCharCode(...bytes.subarray(i, i + 8192));
  try {
    // escape() pasa cada byte a %XX y decodeURIComponent los arma como UTF-8; falla si no lo son.
    return decodeURIComponent(escape(crudo)).replace(/^\uFEFF/, "");
  } catch {
    return crudo;
  }
}

async function htmlDePlanilla(a: Archivo, nombre: string): Promise<string> {
  const csv = /csv|tab-separated/.test(a.mime?.toLowerCase() ?? "") || /\.(csv|tsv)$/i.test(a.nombre);
  const libro = csv
    ? XLSX.read(await leerTexto(a.uri), { type: "string", sheetRows: MAX_FILAS + 1 })
    : XLSX.read(await leerBytes(a.uri), { type: "array", sheetRows: MAX_FILAS + 1 });
  const hojas = libro.SheetNames.map((n) => ({ n, hoja: libro.Sheets[n] })).filter(({ hoja }) => hoja?.["!ref"]);
  if (!hojas.length) throw new Error("La planilla está vacía.");
  const cuerpo = hojas
    .map(({ n, hoja }) => {
      const cortada = XLSX.utils.decode_range(hoja["!ref"]!).e.r >= MAX_FILAS;
      const titulo = hojas.length > 1 ? `<h2>${escapar(n)}</h2>` : "";
      const aviso = cortada ? `<p class="aviso">Se muestran las primeras ${MAX_FILAS} filas.</p>` : "";
      return `<section>${titulo}${XLSX.utils.sheet_to_html(hoja, { header: "", footer: "" })}${aviso}</section>`;
    })
    .join("");
  return pagina(
    nombre,
    cuerpo,
    `@page { size: A4 landscape; margin: 10mm; }
    body { font-size: 8pt; }
    section + section { page-break-before: always; }
    h2 { font-size: 11pt; margin: 0 0 4mm; }
    td { border: 0.5pt solid #aaa; padding: 2px 4px; white-space: nowrap; }
    .aviso { color: #666; margin-top: 3mm; }`,
  );
}

async function htmlDeTexto(a: Archivo, nombre: string): Promise<string> {
  const texto = await leerTexto(a.uri);
  if (!texto.trim()) throw new Error("El archivo está vacío.");
  return pagina(nombre, `<pre>${escapar(texto)}</pre>`, `@page { size: A4; margin: 16mm; } pre { font-family: monospace; font-size: 9.5pt; white-space: pre-wrap; word-wrap: break-word; }`);
}

/** Pasa un Word, una planilla o un texto a un PDF en la caché, con el mismo nombre. */
export async function aPdf(a: Archivo, clase: Exclude<Clase, "viejo">): Promise<Archivo> {
  const nombre = sinExtension(a.nombre);
  const html = clase === "word" ? await htmlDeWord(a, nombre) : clase === "planilla" ? await htmlDePlanilla(a, nombre) : await htmlDeTexto(a, nombre);
  const apaisado = clase === "planilla";
  const { uri } = await imprimirAArchivo({ html, width: apaisado ? 842 : 595, height: apaisado ? 595 : 842 });
  const destino = new File(Paths.cache, `${nombre.replace(/[\\/:*?"<>|]/g, "-")}.pdf`);
  if (destino.exists) destino.delete();
  new File(uri).moveSync(destino);
  return { uri: destino.uri, nombre: `${nombre}.pdf`, mime: "application/pdf" };
}
