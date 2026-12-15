// La capa de texto de un PDF, en el servidor (la app manda el PDF original; la web ya la saca en el navegador).
// pdfjs-dist va como paquete externo (next.config: serverExternalPackages) para que Node lo cargue tal cual.
import { renglones, type Trozo } from "@lector/core/texto-pdf";

export { renglones, tieneTexto } from "@lector/core/texto-pdf";

/** El texto de cada página del PDF, en renglones. Lanza si el PDF no se puede abrir (dañado o con contraseña). */
export async function textoDePdf(data: Uint8Array, maxPaginas: number): Promise<{ paginas: number; textos: string[] }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // En Node, pdf.js corre el "worker" en el mismo hilo y lo busca con un import que arma en el momento, que Vercel
  // no ve al empaquetar la función. Cargado acá con nombre fijo, viaja con la función y pdf.js lo toma de globalThis.
  const g = globalThis as { pdfjsWorker?: unknown };
  g.pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const tarea = pdfjs.getDocument({ data, useSystemFonts: false, verbosity: 0 });
  try {
    const doc = await tarea.promise;
    const total = doc.numPages;
    if (total > maxPaginas) return { paginas: total, textos: [] };
    const textos: string[] = [];
    for (let n = 1; n <= total; n++) {
      const pagina = await doc.getPage(n);
      const contenido = await pagina.getTextContent();
      const trozos: Trozo[] = [];
      for (const it of contenido.items) {
        if (!("str" in it)) continue;
        trozos.push({ str: it.str, x: it.transform[4], y: it.transform[5], alto: it.height });
      }
      textos.push(renglones(trozos));
      pagina.cleanup();
    }
    return { paginas: total, textos };
  } finally {
    await tarea.destroy();
  }
}
