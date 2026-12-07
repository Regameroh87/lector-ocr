// PDF de las páginas escaneadas, para compartir (WhatsApp, mail, Bluetooth/AirDrop, Archivos…) o imprimir.
// No necesita los datos leídos: sale de las fotos.
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { uriOriginal, uriPagina, type Documento } from "./almacen";
import { titulo } from "./formato";

// A4 a 72 ppp.
const ANCHO = 595;
const ALTO = 842;

/** HTML con una página por foto. Las fotos van en base64: en iOS el WebView de impresión no abre archivos locales. */
async function armarHtml(doc: Documento): Promise<string> {
  const fotos = await Promise.all(doc.paginas.map((nombre) => new File(uriPagina(nombre)).base64()));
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

/** El PDF original si se importó y no se tocaron las hojas; si no, uno armado con las fotos. */
export async function armarPdf(doc: Documento): Promise<File> {
  const destino = new File(Paths.cache, nombrePdf(doc));
  if (destino.exists) destino.delete();
  const original = doc.original ? new File(uriOriginal(doc.original)) : null;
  if (original?.exists) {
    await original.copy(destino);
    return destino;
  }
  const { uri } = await Print.printToFileAsync({ html: await armarHtml(doc), width: ANCHO, height: ALTO, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  new File(uri).moveSync(destino);
  return destino;
}

export async function compartirPdf(doc: Documento) {
  const pdf = await armarPdf(doc);
  await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Compartir PDF" });
}

/** Abre el diálogo de impresión del sistema. Si el usuario lo cierra sin imprimir, no es un error. */
export async function imprimir(doc: Documento) {
  try {
    const original = doc.original ? new File(uriOriginal(doc.original)) : null;
    if (original?.exists) await Print.printAsync({ uri: original.uri });
    else await Print.printAsync({ html: await armarHtml(doc), width: ANCHO, height: ALTO, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  } catch (err) {
    // iOS rechaza la promesa cuando se cierra el diálogo sin imprimir.
    if (err instanceof Error && /did not complete|cancel/i.test(err.message)) return;
    throw err;
  }
}
