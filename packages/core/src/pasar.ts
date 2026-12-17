// "Usar el teléfono": pasar fotos y PDF del teléfono a la compu escaneando un QR.
//
// La compu arma una clave al azar y la pone en el QR, después del "#" del link (esa parte nunca viaja al
// servidor). El teléfono cifra cada archivo con esa clave antes de mandarlo; el servidor guarda los pedazos
// cifrados unos minutos, la compu los retira (y se borran al retirarlos) y los descifra. Papelito nunca ve
// el contenido. Lo usan la web (compu y página del teléfono) y la app.
import { xchacha20poly1305 } from "@noble/ciphers/chacha";

/** Bytes de archivo por pedazo: cifrado y en base64 queda en ~2,7 MB, debajo del límite de 4,5 MB de Vercel. */
export const TAMANO_PARTE = 2_000_000;
/** Lo máximo que se puede mandar en una conexión, sumando todos los archivos. */
export const MAX_BYTES_SESION = 100_000_000;
/** Cuánto dura una conexión (y lo que no se retiró) antes de borrarse. */
export const MINUTOS_SESION = 15;

/** Lo que acompaña a cada archivo (va cifrado, como el contenido). */
export interface MetaArchivo {
  nombre: string;
  tipo: string;
  /** Bytes del archivo entero. */
  tamano: number;
}

/** Un pedazo de archivo tal como viaja al servidor. `meta` va solo en el pedazo 0. */
export interface ParteCifrada {
  /** Id al azar que elige el teléfono para cada archivo. */
  archivo: string;
  parte: number;
  total: number;
  meta?: string;
  datos: string;
}

const LARGO_NONCE = 24;

/** Bytes al azar. Hermes (la app) no siempre tiene `crypto`: para el nonce alcanza con que no se repita. */
function aleatorio(n: number): Uint8Array {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  const out = new Uint8Array(n);
  if (c?.getRandomValues) return c.getRandomValues(out);
  // Sin `crypto`: hora + contador + Math.random. No es secreto, pero en 24 bytes no se repite.
  const t = Date.now() * 1000 + (contador++ % 1000);
  for (let i = 0; i < n; i++) out[i] = (Math.floor(Math.random() * 256) ^ Math.floor(t / 2 ** (8 * (i % 6)))) & 0xff;
  return out;
}
let contador = 0;

/** La clave de una conexión. Solo la compu la crea, y necesita `crypto` (siempre está en el navegador). */
export function nuevaClave(): Uint8Array {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (!c?.getRandomValues) throw new Error("Este navegador no puede generar una clave segura");
  return c.getRandomValues(new Uint8Array(32));
}

/** Id corto al azar para un archivo (no es secreto). */
export function nuevoIdArchivo(): string {
  return aBase64Url(aleatorio(9));
}

function aBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  // btoa y atob existen en el navegador, en Node 22 y en Hermes.
  return btoa(bin);
}

function deBase64(texto: string): Uint8Array {
  const bin = atob(texto);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function aBase64Url(bytes: Uint8Array): string {
  return aBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deBase64Url(texto: string): Uint8Array {
  const b64 = texto.replace(/-/g, "+").replace(/_/g, "/");
  return deBase64(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}

/** Cifra y devuelve base64 de nonce + datos cifrados. */
export function cifrar(clave: Uint8Array, datos: Uint8Array): string {
  const nonce = aleatorio(LARGO_NONCE);
  const cifrado = xchacha20poly1305(clave, nonce).encrypt(datos);
  const out = new Uint8Array(nonce.length + cifrado.length);
  out.set(nonce);
  out.set(cifrado, nonce.length);
  return aBase64(out);
}

/** Descifra lo que armó `cifrar`. Tira error si la clave no es la misma o si alguien lo tocó. */
export function descifrar(clave: Uint8Array, texto: string): Uint8Array {
  const todo = deBase64(texto);
  if (todo.length <= LARGO_NONCE) throw new Error("Pedazo vacío");
  return xchacha20poly1305(clave, todo.subarray(0, LARGO_NONCE)).decrypt(todo.subarray(LARGO_NONCE));
}

/** Corta un archivo en los pedazos cifrados que se suben de a uno. */
export function cifrarArchivo(clave: Uint8Array, datos: Uint8Array, meta: MetaArchivo): ParteCifrada[] {
  const archivo = nuevoIdArchivo();
  const total = Math.max(1, Math.ceil(datos.length / TAMANO_PARTE));
  const partes: ParteCifrada[] = [];
  for (let parte = 0; parte < total; parte++) {
    partes.push({
      archivo,
      parte,
      total,
      meta: parte === 0 ? cifrar(clave, new TextEncoder().encode(JSON.stringify(meta))) : undefined,
      datos: cifrar(clave, datos.subarray(parte * TAMANO_PARTE, (parte + 1) * TAMANO_PARTE)),
    });
  }
  return partes;
}

export function descifrarMeta(clave: Uint8Array, meta: string): MetaArchivo {
  const m = JSON.parse(new TextDecoder().decode(descifrar(clave, meta))) as Partial<MetaArchivo>;
  return {
    nombre: typeof m.nombre === "string" && m.nombre ? m.nombre.slice(0, 200) : "Archivo del teléfono",
    tipo: typeof m.tipo === "string" ? m.tipo : "application/octet-stream",
    tamano: typeof m.tamano === "number" ? m.tamano : 0,
  };
}

/** El código de una conexión: lo da el servidor, 22 caracteres base64url. */
export const RE_CODIGO = /^[A-Za-z0-9_-]{22}$/;

/** El link del QR: la página del teléfono, con la clave después del "#". */
export function linkPasar(sitio: string, codigo: string, clave: Uint8Array): string {
  return `${sitio.replace(/\/$/, "")}/pasar/${codigo}#${aBase64Url(clave)}`;
}

/** Lee el link de un QR de "Usar el teléfono" (la app lo escanea). Null si no es uno. */
export function leerLinkPasar(texto: string): { codigo: string; clave: Uint8Array } | null {
  const m = /^https?:\/\/[^/\s]+\/pasar\/([A-Za-z0-9_-]{22})#([A-Za-z0-9_-]{43})$/.exec(texto.trim());
  if (!m) return null;
  try {
    const clave = deBase64Url(m[2]);
    return clave.length === 32 ? { codigo: m[1], clave } : null;
  } catch {
    return null;
  }
}
