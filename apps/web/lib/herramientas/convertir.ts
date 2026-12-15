// Word, planillas y texto a PDF, en el navegador (lo mismo que apps/mobile/src/lib/convertir.ts, que en el
// teléfono imprime HTML). Acá pdfmake arma el PDF: Word pasa por mammoth (HTML) y html-to-pdfmake; las
// planillas por SheetJS, una tabla por hoja en A4 apaisado. Se cargan solo al convertir: pesan.
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { ErrorHerramienta } from "./pdf";

/** Filas por hoja de una planilla: más que eso es una base de datos, no algo para imprimir (igual que la app). */
const MAX_FILAS = 2000;
const TINTA = "#1c2333";

async function pdfmake() {
  const [{ default: pdfMake }, { default: fuentes }] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
  pdfMake.addVirtualFileSystem(fuentes);
  return pdfMake;
}

async function armar(def: TDocumentDefinitions): Promise<Blob> {
  const pdfMake = await pdfmake();
  return pdfMake.createPdf({ defaultStyle: { font: "Roboto", fontSize: 10.5, color: TINTA, lineHeight: 1.25 }, ...def }).getBlob();
}

/**
 * El texto de un CSV o un .txt. Se decodifica como UTF-8; si los bytes no lo son (el Excel en castellano
 * guarda los CSV en Windows-1252), como Windows-1252 para no romper los acentos.
 */
async function leerTexto(archivo: File): Promise<string> {
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export async function wordAPdf(archivo: File): Promise<Blob> {
  const [{ default: mammoth }, { default: htmlToPdfmake }] = await Promise.all([import("mammoth"), import("html-to-pdfmake")]);
  let html: string;
  try {
    html = (await mammoth.convertToHtml({ arrayBuffer: await archivo.arrayBuffer() })).value;
  } catch {
    throw new ErrorHerramienta(`«${archivo.name}» no se pudo leer. Si es un .doc viejo, guardalo como .docx y probá de nuevo.`);
  }
  if (!html.trim()) throw new ErrorHerramienta("El documento está vacío.");
  const contenido = htmlToPdfmake(html, {
    defaultStyles: {
      h1: { fontSize: 20, bold: true, marginBottom: 6, marginTop: 10 },
      h2: { fontSize: 16, bold: true, marginBottom: 5, marginTop: 10 },
      h3: { fontSize: 13, bold: true, marginBottom: 4, marginTop: 8 },
      p: { margin: [0, 0, 0, 6] },
      table: { marginBottom: 8 },
      th: { bold: true, fillColor: "#eef2f8" },
    },
    tableAutoSize: true,
  });
  return armar({ pageSize: "A4", pageMargins: [46, 50, 46, 50], content: contenido as Content });
}

export async function textoAPdf(archivo: File): Promise<Blob> {
  const texto = await leerTexto(archivo);
  if (!texto.trim()) throw new ErrorHerramienta("El archivo está vacío.");
  return armar({ pageSize: "A4", pageMargins: [46, 46, 46, 46], content: { text: texto, fontSize: 9.5, preserveLeadingSpaces: true } });
}

export async function planillaAPdf(archivo: File): Promise<Blob> {
  const XLSX = await import("xlsx");
  const esTexto = /\.(csv|tsv)$/i.test(archivo.name) || /csv|tab-separated/.test(archivo.type);
  let libro: import("xlsx").WorkBook;
  try {
    libro = esTexto
      ? XLSX.read(await leerTexto(archivo), { type: "string", sheetRows: MAX_FILAS + 1 })
      : XLSX.read(new Uint8Array(await archivo.arrayBuffer()), { type: "array", sheetRows: MAX_FILAS + 1 });
  } catch {
    throw new ErrorHerramienta(`«${archivo.name}» no se pudo leer como planilla.`);
  }
  const hojas = libro.SheetNames.map((n) => ({ n, filas: XLSX.utils.sheet_to_json<string[]>(libro.Sheets[n], { header: 1, raw: false, defval: "", blankrows: false }) })).filter(
    (h) => h.filas.some((f) => f.some((c) => String(c).trim())),
  );
  if (!hojas.length) throw new ErrorHerramienta("La planilla está vacía.");

  const contenido: Content[] = hojas.map(({ n, filas }, i) => {
    const columnas = Math.max(...filas.map((f) => f.length));
    const cuerpo = filas.slice(0, MAX_FILAS).map((f) => Array.from({ length: columnas }, (_, c) => ({ text: String(f[c] ?? "") })));
    // Con muchas columnas la letra baja y las columnas se reparten el ancho, para que la tabla entre en la hoja.
    const fontSize = columnas <= 8 ? 9 : columnas <= 14 ? 7.5 : 6;
    const bloque: Content[] = [];
    if (hojas.length > 1) bloque.push({ text: n, fontSize: 12, bold: true, margin: [0, 0, 0, 8] });
    bloque.push({
      table: { headerRows: 1, widths: Array(columnas).fill(columnas <= 10 ? "auto" : "*"), body: cuerpo },
      layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => "#aab4c4", vLineColor: () => "#aab4c4", paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 2, paddingBottom: () => 2 },
      fontSize,
    });
    if (filas.length > MAX_FILAS) bloque.push({ text: `Se muestran las primeras ${MAX_FILAS} filas.`, fontSize: 8, color: "#5f6779", margin: [0, 6, 0, 0] });
    return { stack: bloque, pageBreak: i > 0 ? "before" : undefined };
  });
  return armar({ pageSize: "A4", pageOrientation: "landscape", pageMargins: [28, 28, 28, 28], content: contenido });
}
