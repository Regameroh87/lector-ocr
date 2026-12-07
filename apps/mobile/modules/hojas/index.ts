// Hojas que vienen de afuera (fotos de la galería, PDF): lo que el escáner hace con la cámara.
// Módulo nativo propio (PdfRenderer / PDFKit, Vision, Core Image): las librerías publicadas
// renderizan los PDF a 595 px de ancho, poco para leer una factura, y ninguna endereza fotos sueltas.
import { requireNativeModule } from "expo-modules-core";

export type Filtro = "fotocopia" | "color" | "original";

/** Esquinas del papel en proporción de la imagen (0 a 1): arriba-izq, arriba-der, abajo-der, abajo-izq, como [x, y, x, y, …]. */
export type Esquinas = number[];

interface HojasNativo {
  paginasDePdf(uri: string, ancho: number, clave?: string): Promise<string[]>;
  detectarBordes(uri: string): Promise<{ puntos: Esquinas; confianza: number }>;
  procesar(uri: string, puntos: Esquinas | null, filtro: Filtro): Promise<string>;
  leerTexto(uri: string): Promise<string>;
}

const Hojas = requireNativeModule<HojasNativo>("Hojas");

export const ESQUINAS_TODA: Esquinas = [0, 0, 1, 0, 1, 1, 0, 1];

/** Cada página del PDF como JPG (en la caché), en orden. `clave`: la contraseña, si la tiene. */
export function paginasDePdf(uri: string, clave?: string, ancho = 1600): Promise<string[]> {
  // Sin clave, dos argumentos: así sigue andando con un APK compilado antes de que existiera.
  return clave ? Hojas.paginasDePdf(uri, ancho, clave) : Hojas.paginasDePdf(uri, ancho);
}

/**
 * Si el PDF no abrió por la contraseña: "pide" (falta o no es correcta) o "sin-soporte" (este
 * teléfono no abre PDF con contraseña). Se mira el código y también el texto, porque Expo envuelve
 * el error y un APK viejo solo dice "Password required".
 */
export function errorDeClave(err: unknown): "pide" | "sin-soporte" | null {
  const codigo = typeof err === "object" && err && "code" in err ? String(err.code) : "";
  const texto = `${codigo} ${err instanceof Error ? err.message : String(err)}`;
  if (/ERR_PDF_CLAVE_SIN_SOPORTE|este Android no puede/.test(texto)) return "sin-soporte";
  if (/ERR_PDF_CLAVE|contraseña|password/i.test(texto)) return "pide";
  return null;
}

/** Busca el papel en la foto. `confianza` va de 0 a 1: por debajo de ~0,6 conviene que la persona lo revise. */
export function detectarBordes(uri: string): Promise<{ puntos: Esquinas; confianza: number }> {
  return Hojas.detectarBordes(uri);
}

/** Endereza con las esquinas (o deja la foto entera con null) y aplica el filtro. Devuelve un JPG nuevo en la caché. */
export function procesarHoja(uri: string, puntos: Esquinas | null, filtro: Filtro): Promise<string> {
  return Hojas.procesar(uri, puntos, filtro);
}

/** El texto impreso de la hoja, leído en el teléfono: sin internet y sin costo. "" si no se pudo. */
export async function leerTexto(uri: string): Promise<string> {
  // Un APK compilado antes de que existiera (la app de desarrollo vieja) no la tiene: se sigue sin texto.
  if (typeof Hojas.leerTexto !== "function") return "";
  return Hojas.leerTexto(uri).catch(() => "");
}
