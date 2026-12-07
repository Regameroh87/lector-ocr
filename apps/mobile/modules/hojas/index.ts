// Hojas que vienen de afuera (fotos de la galería, PDF): lo que el escáner hace con la cámara.
// Módulo nativo propio (PdfRenderer / PDFKit, Vision, Core Image): las librerías publicadas
// renderizan los PDF a 595 px de ancho, poco para leer una factura, y ninguna endereza fotos sueltas.
import { requireNativeModule, requireNativeViewManager } from "expo-modules-core";
import type { ComponentType, Ref } from "react";
import { Platform, type ViewProps } from "react-native";

export type Filtro = "fotocopia" | "color" | "original";

/** Esquinas del papel en proporción de la imagen (0 a 1): arriba-izq, arriba-der, abajo-der, abajo-izq, como [x, y, x, y, …]. */
export type Esquinas = number[];

interface HojasNativo {
  paginasDePdf(uri: string, ancho: number, clave?: string): Promise<string[]>;
  paginasDePdfTramo?(uri: string, ancho: number, clave: string | null, desde: number, hasta: number): Promise<{ paginas: string[]; total: number }>;
  detectarBordes(uri: string): Promise<{ puntos: Esquinas; confianza: number }>;
  procesar(uri: string, puntos: Esquinas | null, filtro: Filtro): Promise<string>;
  leerTexto(uri: string): Promise<string>;
  camaraEnVivo?: boolean;
  compartirVarios?(uris: string[], tipo: string, titulo: string): Promise<void>;
  armarPdf?(uris: string[], destino: string, maxLado: number | null, calidad: number | null): Promise<string>;
}

const Hojas = requireNativeModule<HojasNativo>("Hojas");

/**
 * La cámara de escanear con las puntas del papel en vivo (solo Android, y solo en un APK que la
 * traiga). Si no está, la pantalla Escanear usa la cámara común, sin puntas.
 */
export const camaraEnVivo = Platform.OS === "android" && Hojas.camaraEnVivo === true;

export interface CamaraHojasRef {
  /** Saca la foto, recortada a lo que se ve, y devuelve el JPG en la caché. */
  sacar(): Promise<string>;
}

export interface CamaraHojasProps extends ViewProps {
  ref?: Ref<CamaraHojasRef>;
  linterna?: boolean;
  /** Dónde está el papel en el visor (0 a 1), unas 10 veces por segundo. */
  onBordes?: (e: { nativeEvent: { puntos: Esquinas; confianza: number } }) => void;
  onLista?: () => void;
  onFalla?: (e: { nativeEvent: { mensaje: string } }) => void;
}

export const CamaraHojas: ComponentType<CamaraHojasProps> | null = camaraEnVivo ? requireNativeViewManager<CamaraHojasProps>("Hojas") : null;

export const ESQUINAS_TODA: Esquinas = [0, 0, 1, 0, 1, 1, 0, 1];

/** Cada página del PDF como JPG (en la caché), en orden. `clave`: la contraseña, si la tiene.
 * 2400 px de ancho: lo mismo que una hoja escaneada, para que el zoom del visor lea la letra chica. */
export function paginasDePdf(uri: string, clave?: string, ancho = 2400): Promise<string[]> {
  // Sin clave, dos argumentos: así sigue andando con un APK compilado antes de que existiera.
  return clave ? Hojas.paginasDePdf(uri, ancho, clave) : Hojas.paginasDePdf(uri, ancho);
}

/** De a cuántas páginas se convierte un PDF largo: cada tramo avisa el avance. */
const TRAMO = 10;

/**
 * Las primeras `maximo` páginas del PDF como JPG, de a tramos, avisando cuántas van (`onAvance`).
 * Las que pasan del máximo ni se convierten. `total`: cuántas páginas tiene el PDF entero.
 */
export async function paginasDePdfHasta(
  uri: string,
  clave: string | undefined,
  maximo: number,
  onAvance?: (hechas: number, de: number) => void,
  ancho = 2400,
): Promise<{ paginas: string[]; total: number }> {
  if (typeof Hojas.paginasDePdfTramo !== "function") {
    // Un APK compilado antes de que existiera: convierte todas de una y se cortan acá.
    const todas = await paginasDePdf(uri, clave, ancho);
    return { paginas: todas.slice(0, Math.max(0, maximo)), total: todas.length };
  }
  const paginas: string[] = [];
  let total = Infinity;
  for (let desde = 0; desde < Math.min(total, maximo); desde += TRAMO) {
    const r = await Hojas.paginasDePdfTramo(uri, ancho, clave ?? null, desde, Math.min(desde + TRAMO, maximo));
    total = r.total;
    paginas.push(...r.paginas);
    onAvance?.(Math.min(desde + TRAMO, total, maximo), Math.min(total, maximo));
  }
  if (total === Infinity) total = (await Hojas.paginasDePdfTramo(uri, ancho, clave ?? null, 0, 0)).total;
  return { paginas, total };
}

/** Si la hoja es una página de PDF recién convertida por este módulo (un JPG de 2400 px, lista para guardar). */
export function esPaginaDePdf(uri: string): boolean {
  return /\/pdf-\d+-\d+\.jpg$/.test(uri);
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

/** Si este APK sabe abrir el menú de compartir con varios archivos juntos (Android, APK nuevo). */
export const puedeCompartirVarios = Platform.OS === "android" && typeof Hojas.compartirVarios === "function";

/** Abre el menú de compartir del sistema con varios archivos de una (WhatsApp, mail, Drive…). */
export function compartirVarios(uris: string[], tipo: string, titulo: string): Promise<void> {
  return Hojas.compartirVarios!(uris, tipo, titulo);
}

/** Si este APK arma el PDF él mismo, con cada página del tamaño de su foto (Android, APK nuevo). */
export const pdfAjustado = Platform.OS === "android" && typeof Hojas.armarPdf === "function";

/**
 * Una página por foto, del tamaño de la foto. `destino`: el archivo .pdf a escribir. Sin `achicar`,
 * cada foto va tal cual; con él, se achica a `maxLado` px y se recomprime con `calidad` (0 a 100).
 */
export function armarPdfAjustado(fotos: string[], destino: string, achicar?: { maxLado: number; calidad: number }): Promise<string> {
  return Hojas.armarPdf!(fotos, destino, achicar?.maxLado ?? null, achicar?.calidad ?? null);
}
