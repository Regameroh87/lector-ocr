// Las herramientas PDF, en el navegador: nada se sube. pdf-lib arma y corta los PDF; pdf.js dibuja las hojas
// cuando hace falta una imagen (miniaturas, comprimir, PDF a JPG). Mismos criterios que la app (apps/mobile/src/lib/pdf.ts).
import { PDFDocument, StandardFonts, degrees, rgb } from "@cantoo/pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { aPdf, normalizarGiro, recorteUtil, type Edicion } from "./edicion";

/** Lado largo de la hoja de una foto, en puntos: como un A4 (lo mismo que la app). */
const LADO_HOJA = 842;
const MAX_PAGINAS = 500;

/** Los niveles de "Comprimir": liviano es el mismo de la app al compartir (1200 px, JPG al 55 %). */
export const NIVELES = {
  liviano: { maxLado: 1200, calidad: 0.55 },
  medio: { maxLado: 1700, calidad: 0.7 },
} as const;
export type Nivel = keyof typeof NIVELES;

export class ErrorHerramienta extends Error {}

async function bytesDe(archivo: File | Blob): Promise<Uint8Array> {
  return new Uint8Array(await archivo.arrayBuffer());
}

/** Abre un PDF con pdf-lib; con contraseña o roto, un error que se puede mostrar tal cual. */
async function cargar(archivo: File): Promise<PDFDocument> {
  const bytes = await bytesDe(archivo);
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new ErrorHerramienta(`«${archivo.name}» no se pudo abrir: puede estar dañado o no ser un PDF.`);
  }
  if (doc.isEncrypted) {
    try {
      doc = await PDFDocument.load(bytes, { password: "", updateMetadata: false });
    } catch {
      throw new ErrorHerramienta(`«${archivo.name}» tiene contraseña. Abrilo, guardalo sin contraseña y probá de nuevo.`);
    }
  }
  if (doc.getPageCount() > MAX_PAGINAS) throw new ErrorHerramienta(`«${archivo.name}» tiene más de ${MAX_PAGINAS} hojas. Separalo en partes.`);
  return doc;
}

async function pdfjs() {
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return lib;
}

/** Un PDF abierto con pdf.js para dibujar sus hojas. Hay que cerrarlo con `cerrar()`. */
export interface PdfAbierto {
  doc: PDFDocumentProxy;
  cerrar: () => Promise<void>;
}

export async function abrirParaDibujar(archivo: File): Promise<PdfAbierto> {
  const lib = await pdfjs();
  const tarea = lib.getDocument({ data: await bytesDe(archivo), password: "" });
  try {
    return { doc: await tarea.promise, cerrar: () => tarea.destroy() };
  } catch (e) {
    void tarea.destroy();
    const nombre = (e as { name?: string })?.name;
    if (nombre === "PasswordException") throw new ErrorHerramienta(`«${archivo.name}» tiene contraseña. Abrilo, guardalo sin contraseña y probá de nuevo.`);
    throw new ErrorHerramienta(`«${archivo.name}» no se pudo abrir: puede estar dañado o no ser un PDF.`);
  }
}

function lienzo(ancho: number, alto: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(ancho));
  c.height = Math.max(1, Math.round(alto));
  return c;
}

function aBlob(c: HTMLCanvasElement, tipo: string, calidad?: number): Promise<Blob> {
  return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new ErrorHerramienta("No se pudo armar la imagen de una hoja."))), tipo, calidad));
}

/** Dibuja la hoja `n` (desde 1) con el lado largo en `maxLado` px. Devuelve el lienzo y el tamaño de la hoja en puntos. */
async function dibujar(doc: PDFDocumentProxy, n: number, maxLado: number, giroExtra = 0) {
  const hoja = await doc.getPage(n);
  const base = hoja.getViewport({ scale: 1, rotation: (hoja.rotate + giroExtra) % 360 });
  const escala = Math.min(4, maxLado / Math.max(base.width, base.height));
  const vista = hoja.getViewport({ scale: escala, rotation: (hoja.rotate + giroExtra) % 360 });
  const c = lienzo(vista.width, vista.height);
  await hoja.render({ canvas: c, viewport: vista, background: "#ffffff" }).promise;
  hoja.cleanup();
  return { lienzo: c, ancho: base.width, alto: base.height };
}

/** Miniatura de una hoja como object URL (revocarla al dejar de usarla). */
export async function miniatura(doc: PDFDocumentProxy, n: number, maxLado = 320): Promise<string> {
  return (await imagenHoja(doc, n, maxLado)).url;
}

/** Una hoja como object URL, con su tamaño en puntos tal como se ve (con el giro que trae el PDF). */
export async function imagenHoja(doc: PDFDocumentProxy, n: number, maxLado: number, calidad = 0.8): Promise<{ url: string; ancho: number; alto: number }> {
  const { lienzo: c, ancho, alto } = await dibujar(doc, n, maxLado);
  const b = await aBlob(c, "image/jpeg", calidad);
  c.width = c.height = 0;
  return { url: URL.createObjectURL(b), ancho, alto };
}

// ---------- Fotos ----------

/** Orientación EXIF de un JPG (1 = derecha). Las fotos del teléfono suelen venir de costado con la marca. */
function orientacionExif(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1;
    const marca = b[i + 1];
    const largo = (b[i + 2] << 8) | b[i + 3];
    if (marca === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10;
      const le = b[t] === 0x49;
      const u16 = (p: number) => (le ? b[p] | (b[p + 1] << 8) : (b[p] << 8) | b[p + 1]);
      const u32 = (p: number) => (le ? (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0 : ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0);
      const ifd = t + u32(t + 4);
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (u16(e) === 0x0112) return u16(e + 8);
      }
      return 1;
    }
    if (marca === 0xda) return 1;
    i += 2 + largo;
  }
  return 1;
}

/** Una foto lista para pdf-lib: el JPG o PNG tal cual si se puede; si no (WEBP, JPG girado por EXIF), redibujada. */
async function fotoParaPdf(archivo: File): Promise<{ bytes: Uint8Array; tipo: "jpg" | "png" }> {
  const bytes = await bytesDe(archivo);
  const esJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const esPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  if (esPng) return { bytes, tipo: "png" };
  if (esJpg && orientacionExif(bytes) === 1) return { bytes, tipo: "jpg" };
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    throw new ErrorHerramienta(`«${archivo.name}» no se pudo abrir como imagen.`);
  }
  const c = lienzo(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  const b = await aBlob(c, "image/jpeg", 0.92);
  c.width = c.height = 0;
  return { bytes: await bytesDe(b), tipo: "jpg" };
}

async function sumarFoto(destino: PDFDocument, archivo: File) {
  const { bytes, tipo } = await fotoParaPdf(archivo);
  const img = tipo === "png" ? await destino.embedPng(bytes) : await destino.embedJpg(bytes);
  const k = LADO_HOJA / Math.max(img.width, img.height);
  const hoja = destino.addPage([img.width * k, img.height * k]);
  hoja.drawImage(img, { x: 0, y: 0, width: img.width * k, height: img.height * k });
}

// ---------- Herramientas ----------

export type Entrada = { archivo: File; tipo: "pdf" | "imagen" };

/** Unir PDF (y fotos) en uno, en el orden dado. También es "Imágenes a PDF". */
export async function unir(entradas: Entrada[], onProgreso?: (hechos: number, total: number) => void): Promise<Uint8Array> {
  const destino = await PDFDocument.create();
  for (const [i, e] of entradas.entries()) {
    onProgreso?.(i, entradas.length);
    if (e.tipo === "imagen") await sumarFoto(destino, e.archivo);
    else {
      const origen = await cargar(e.archivo);
      const hojas = await destino.copyPages(origen, origen.getPageIndices());
      hojas.forEach((h) => destino.addPage(h));
    }
  }
  onProgreso?.(entradas.length, entradas.length);
  return destino.save();
}

/** Cuántas hojas tiene un PDF (para mostrar en el renglón). */
export async function contarHojas(archivo: File): Promise<number> {
  return (await cargar(archivo)).getPageCount();
}

/** Separar: un PDF por grupo de hojas (índices desde 0). */
export async function separar(archivo: File, grupos: number[][]): Promise<Uint8Array[]> {
  const origen = await cargar(archivo);
  const partes: Uint8Array[] = [];
  for (const grupo of grupos) {
    const parte = await PDFDocument.create();
    const hojas = await parte.copyPages(origen, grupo);
    hojas.forEach((h) => parte.addPage(h));
    partes.push(await parte.save());
  }
  return partes;
}

/**
 * Ordenar y girar: las hojas en el orden dado, cada una con su giro extra (0, 90, 180, 270), su recorte y sus textos.
 * Sin recomprimir: el recorte cambia la parte visible de la hoja (CropBox) y el texto se escribe encima.
 */
export async function reordenar(archivo: File, hojas: ({ indice: number; giro: number } & Partial<Edicion>)[]): Promise<Uint8Array> {
  const origen = await cargar(archivo);
  const destino = await PDFDocument.create();
  const copiadas = await destino.copyPages(origen, hojas.map((h) => h.indice));
  const hayTexto = hojas.some((h) => h.textos?.some((t) => t.texto.trim()));
  const fuente = hayTexto ? await destino.embedFont(StandardFonts.Helvetica) : null;
  const letras = fuente ? new Set(fuente.getCharacterSet()) : null;
  copiadas.forEach((hoja, i) => {
    const { giro, recorte, textos } = hojas[i];
    const rotacion = normalizarGiro(hoja.getRotation().angle);
    const caja = hoja.getCropBox();
    for (const t of textos ?? []) {
      // Helvetica no tiene todos los caracteres (emojis, flechas): los que no están se cambian por un espacio.
      const texto = [...t.texto].map((c) => (letras!.has(c.codePointAt(0)!) ? c : " ")).join("").trim();
      if (!texto) continue;
      const fi = ((rotacion + normalizarGiro(t.giro)) * Math.PI) / 180;
      const arriba = aPdf({ x: t.x, y: t.y }, caja, rotacion);
      const sube = fuente!.heightAtSize(t.tam, { descender: false });
      hoja.drawText(texto, {
        x: arriba.x + sube * Math.sin(fi),
        y: arriba.y - sube * Math.cos(fi),
        size: t.tam,
        font: fuente!,
        color: rgb(0.11, 0.14, 0.2),
        rotate: degrees(rotacion + normalizarGiro(t.giro)),
      });
    }
    if (recorteUtil(recorte)) {
      const a = aPdf({ x: recorte.x, y: recorte.y }, caja, rotacion);
      const b = aPdf({ x: recorte.x + recorte.w, y: recorte.y + recorte.h }, caja, rotacion);
      const nueva = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)] as const;
      // La hoja queda del tamaño del recorte: en pantalla (CropBox) y al imprimir (MediaBox).
      hoja.setMediaBox(...nueva);
      hoja.setCropBox(...nueva);
    }
    if (giro % 360) hoja.setRotation(degrees((rotacion + giro) % 360));
    destino.addPage(hoja);
  });
  return destino.save();
}

/**
 * Comprimir: cada hoja dibujada a `maxLado` px y guardada como JPG, en una hoja del mismo tamaño.
 * El texto deja de poder seleccionarse (se avisa en la pantalla).
 */
export async function comprimir(archivo: File, nivel: Nivel, onProgreso?: (hechas: number, total: number) => void): Promise<Uint8Array> {
  const { maxLado, calidad } = NIVELES[nivel];
  const { doc, cerrar } = await abrirParaDibujar(archivo);
  try {
    const destino = await PDFDocument.create();
    for (let n = 1; n <= doc.numPages; n++) {
      onProgreso?.(n - 1, doc.numPages);
      const { lienzo: c, ancho, alto } = await dibujar(doc, n, maxLado);
      const jpg = await aBlob(c, "image/jpeg", calidad);
      c.width = c.height = 0;
      const img = await destino.embedJpg(await bytesDe(jpg));
      destino.addPage([ancho, alto]).drawImage(img, { x: 0, y: 0, width: ancho, height: alto });
    }
    onProgreso?.(doc.numPages, doc.numPages);
    return await destino.save();
  } finally {
    await cerrar();
  }
}

/** PDF a JPG: una imagen por hoja, a 2000 px por el lado largo. */
export async function aJpg(archivo: File, onProgreso?: (hechas: number, total: number) => void): Promise<Blob[]> {
  const { doc, cerrar } = await abrirParaDibujar(archivo);
  try {
    const imagenes: Blob[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      onProgreso?.(n - 1, doc.numPages);
      const { lienzo: c } = await dibujar(doc, n, 2000);
      imagenes.push(await aBlob(c, "image/jpeg", 0.9));
      c.width = c.height = 0;
    }
    onProgreso?.(doc.numPages, doc.numPages);
    return imagenes;
  } finally {
    await cerrar();
  }
}
