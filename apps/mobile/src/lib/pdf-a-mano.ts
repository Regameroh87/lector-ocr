// Un PDF escrito a mano en JS, para donde la app no lo arma en nativo (iPhone, APK viejo): una página
// por foto, del tamaño de la foto (lado largo 842 pt, como un A4), con el JPG adentro sin volver a
// comprimirlo. Es lo mismo que hace `escribirPdf` en el módulo Hojas de Android.
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export interface Jpg {
  bytes: Uint8Array;
  ancho: number;
  alto: number;
  componentes: number;
}

/** Medidas y canales de un JPG, leídos del encabezado (SOF). null si no es un JPG que se pueda usar así. */
export function leerSof(b: Uint8Array): Omit<Jpg, "bytes"> | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
      i++;
      continue;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { alto: (b[i + 5] << 8) | b[i + 6], ancho: (b[i + 7] << 8) | b[i + 8], componentes: b[i + 9] };
    }
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

/** El JPG de una foto, listo para el PDF. Si no es un JPG gris o color (p. ej. CMYK o PNG), se pasa a JPG. */
async function jpgDe(uri: string): Promise<Jpg> {
  const bytes = await new File(uri).bytes();
  const sof = leerSof(bytes);
  if (sof && (sof.componentes === 1 || sof.componentes === 3)) return { bytes, ...sof };
  const img = await ImageManipulator.manipulate(uri).renderAsync();
  const otro = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  const rehecho = await new File(otro.uri).bytes();
  return { bytes: rehecho, ...(leerSof(rehecho) ?? { ancho: img.width, alto: img.height, componentes: 3 }) };
}

/** Texto ASCII a bytes (todo lo que no es imagen en el PDF es ASCII). */
function ascii(t: string): Uint8Array {
  const b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  return b;
}

/** Arma el PDF con estas fotos (en orden) y lo escribe en `destino`. */
export async function escribirPdf(fotos: string[], destino: File): Promise<void> {
  const paginas = [];
  for (const uri of fotos) paginas.push(await jpgDe(uri));
  const todo = bytesPdf(paginas);
  if (destino.exists) destino.delete();
  await destino.write(todo);
}

/** Los bytes del PDF: una página por JPG, del tamaño del JPG. */
export function bytesPdf(paginas: Jpg[]): Uint8Array {
  const partes: Uint8Array[] = [];
  let pos = 0;
  const lugares: number[] = [];
  const poner = (p: Uint8Array) => {
    partes.push(p);
    pos += p.length;
  };
  const w = (t: string) => poner(ascii(t));
  const obj = (n: number) => {
    lugares[n - 1] = pos;
    w(`${n} 0 obj\n`);
  };
  const num = (v: number) => v.toFixed(2);

  w("%PDF-1.4\n");
  poner(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1);
  w("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  obj(2);
  w(`<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] >>\nendobj\n`);
  paginas.forEach((p, i) => {
    const k = 842 / Math.max(p.ancho, p.alto);
    const ancho = num(p.ancho * k);
    const alto = num(p.alto * k);
    obj(3 + 3 * i);
    w(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ancho} ${alto}] /Resources << /XObject << /Im0 ${5 + 3 * i} 0 R >> >> /Contents ${4 + 3 * i} 0 R >>\nendobj\n`);
    const dibujo = `q ${ancho} 0 0 ${alto} 0 0 cm /Im0 Do Q`;
    obj(4 + 3 * i);
    w(`<< /Length ${dibujo.length} >>\nstream\n${dibujo}\nendstream\nendobj\n`);
    obj(5 + 3 * i);
    const color = p.componentes === 1 ? "/DeviceGray" : "/DeviceRGB";
    w(`<< /Type /XObject /Subtype /Image /Width ${p.ancho} /Height ${p.alto} /ColorSpace ${color} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
    poner(p.bytes);
    w("\nendstream\nendobj\n");
  });
  const xref = pos;
  w(`xref\n0 ${lugares.length + 1}\n0000000000 65535 f \n`);
  for (const l of lugares) w(`${String(l).padStart(10, "0")} 00000 n \n`);
  w(`trailer\n<< /Size ${lugares.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const todo = new Uint8Array(pos);
  let o = 0;
  for (const p of partes) {
    todo.set(p, o);
    o += p.length;
  }
  return todo;
}
