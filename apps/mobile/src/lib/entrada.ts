// Cómo entran los papeles que no vienen de la cámara: fotos de la galería, archivos (PDF, Word,
// Excel, texto o imágenes) y lo que se comparte o se abre con Papelito desde otra app.
// - Los PDF entran directo, como documento, con su original guardado. Word, Excel y texto se
//   pasan antes a PDF (convertir.ts).
// - Las fotos pasan por la revisión (bordes, enderezar, fotocopia) antes de guardarse.
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useSyncExternalStore } from "react";
import { detectarBordes, paginasDePdf, procesarHoja, type Esquinas, type Filtro } from "../../modules/hojas";
import { TIPOS_CONVERTIBLES } from "./convertir";
import { achicar } from "./procesar";

export const MAX_HOJAS = 40;

/** Un archivo elegido o compartido. */
export interface Archivo {
  uri: string;
  nombre: string;
  mime: string | null;
}

export function esPdf(a: Archivo): boolean {
  return a.mime === "application/pdf" || a.nombre.toLowerCase().endsWith(".pdf");
}

export function esImagen(a: Archivo): boolean {
  return !!a.mime?.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(a.nombre);
}

/** "Factura_0001.pdf" → "Factura_0001". */
export function sinExtension(nombre: string): string {
  return nombre.replace(/\.[^.]+$/, "").trim();
}

/**
 * El nombre del documento a partir del archivo. Algunas apps (WhatsApp al "Abrir con") pasan el
 * archivo con un identificador interno como nombre ("1f1d1ff8-a7a3-…"): ese no sirve y queda el
 * nombre automático ("Escaneo 07/12 11:36").
 */
export function nombreDeArchivo(nombre: string): string | undefined {
  const base = sinExtension(nombre);
  if (!base || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(base)) return undefined;
  return base;
}

/** `limite`: cuántas se pueden elegir (al sumar a una revisión, las que faltan para el máximo). */
export async function elegirFotos(limite = MAX_HOJAS): Promise<string[]> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true, selectionLimit: limite, quality: 1 });
  return r.canceled ? [] : r.assets.map((a) => a.uri);
}

export async function elegirArchivos(): Promise<Archivo[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*", ...TIPOS_CONVERTIBLES], multiple: true, copyToCacheDirectory: true });
  return r.canceled ? [] : r.assets.map((a) => ({ uri: a.uri, nombre: a.name, mime: a.mimeType ?? null }));
}

export { paginasDePdf };

// ---- Revisión de fotos ----

export type EstadoHoja = "procesando" | "lista" | "error";

export interface HojaRevision {
  id: string;
  /** La foto normalizada (rotación aplicada, lado largo hasta 2400 px). Las esquinas se refieren a esta. */
  base: string;
  esquinas: Esquinas | null;
  /** Por debajo de 0,6 se marca con ⚠ para que la persona la mire. */
  confianza: number;
  /** null: usa el filtro de toda la tanda. */
  filtro: Filtro | null;
  /** La hoja ya enderezada y filtrada (lo que se guarda). */
  resultado: string | null;
  estado: EstadoHoja;
}

/** Adónde van las hojas cuando se toca "Listo". */
/**
 * Adónde van las hojas: documentos nuevos (en una carpeta, y con `clase` si se escaneó desde el chip
 * Facturas o Remitos: ya se sabe qué son) o sumadas a un documento que ya existe.
 */
export type Destino = { tipo: "nuevo"; carpeta: string | null; clase?: "factura" | "remito" } | { tipo: "agregar"; documento: string };

interface Revision {
  hojas: HojaRevision[];
  filtro: Filtro;
  destino: Destino;
}

let revision: Revision | null = null;
const oyentes = new Set<() => void>();

function avisarCambio() {
  oyentes.forEach((f) => f());
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

export function useRevision(): Revision | null {
  return useSyncExternalStore(suscribir, () => revision);
}

export function obtenerRevision(): Revision | null {
  return revision;
}

function cambiarHoja(id: string, cambios: Partial<HojaRevision>) {
  if (!revision) return;
  revision = { ...revision, hojas: revision.hojas.map((h) => (h.id === id ? { ...h, ...cambios } : h)) };
  avisarCambio();
}

export function filtroDe(h: HojaRevision): Filtro {
  return h.filtro ?? revision?.filtro ?? "fotocopia";
}

/** Vuelve a armar el resultado de una hoja con sus esquinas y su filtro. */
export async function rehacer(id: string) {
  const h = revision?.hojas.find((x) => x.id === id);
  if (!h) return;
  cambiarHoja(id, { estado: "procesando" });
  try {
    const resultado = await procesarHoja(h.base, h.esquinas, filtroDe(h));
    cambiarHoja(id, { resultado, estado: "lista" });
  } catch (e) {
    console.warn("[revision]", e);
    cambiarHoja(id, { estado: "error" });
  }
}

function hojasNuevas(fotos: string[]): HojaRevision[] {
  const marca = Date.now().toString(36);
  return fotos.map((base, i) => ({ id: `${marca}-${i}`, base, esquinas: null, confianza: 1, filtro: null, resultado: null, estado: "procesando" }));
}

/**
 * Prepara las hojas de a una: endereza la foto, busca los bordes y le pone el filtro.
 * `recortadas`: ya vienen recortadas (el escáner del iPhone); no se les buscan bordes.
 */
async function preparar(hojas: HojaRevision[], recortadas: boolean) {
  for (const h of hojas) {
    if (!revision?.hojas.some((x) => x.id === h.id)) continue; // la sacaron o se cerró la revisión
    try {
      const base = await achicar(h.base, 2400, 0.92); // aplica la rotación de la foto (EXIF)
      if (recortadas) cambiarHoja(h.id, { base });
      else {
        const { puntos, confianza } = await detectarBordes(base);
        cambiarHoja(h.id, { base, esquinas: puntos, confianza });
      }
      await rehacer(h.id);
    } catch (e) {
      console.warn("[revision]", e);
      cambiarHoja(h.id, { estado: "error" });
    }
  }
}

/**
 * Abre la pantalla de revisión con estas fotos y las va procesando de a una.
 * `reemplazar`: Revisar ocupa el lugar de la pantalla actual (la cámara), así "atrás" no vuelve a ella.
 */
export function revisarFotos(fotos: string[], destino: Destino, reemplazar = false) {
  const hojas = hojasNuevas(fotos.slice(0, MAX_HOJAS));
  revision = { hojas, filtro: "fotocopia", destino };
  avisarCambio();
  if (reemplazar) router.replace("/revisar");
  else router.push("/revisar");
  void preparar(hojas, false);
}

/** Cuántas hojas más entran en la revisión abierta. */
export function lugarEnRevision(): number {
  return revision ? Math.max(0, MAX_HOJAS - revision.hojas.length) : 0;
}

/** Suma fotos al final de la revisión abierta (las que entren hasta el máximo). Devuelve cuántas quedaron afuera. */
export function sumarARevision(fotos: string[], recortadas = false): number {
  if (!revision) return 0;
  const entran = fotos.slice(0, lugarEnRevision());
  const hojas = hojasNuevas(entran);
  revision = { ...revision, hojas: [...revision.hojas, ...hojas] };
  avisarCambio();
  void preparar(hojas, recortadas);
  return fotos.length - entran.length;
}

/**
 * El filtro de abajo de Revisar vale para todas las hojas: también las que se acomodaron una por una
 * (antes quedaban con el filtro que tenían al tocar Listo y no cambiaban). El último cambio gana.
 */
export function cambiarFiltroGeneral(filtro: Filtro) {
  if (!revision) return;
  revision = { ...revision, filtro, hojas: revision.hojas.map((h) => (h.filtro ? { ...h, filtro: null } : h)) };
  avisarCambio();
  revision.hojas.filter((h) => h.estado !== "procesando").forEach((h) => void rehacer(h.id));
}

export function editarHoja(id: string, cambios: { esquinas?: Esquinas | null; filtro?: Filtro | null; base?: string; confianza?: number }) {
  cambiarHoja(id, cambios);
  return rehacer(id);
}

export function sacarHoja(id: string) {
  if (!revision) return;
  revision = { ...revision, hojas: revision.hojas.filter((h) => h.id !== id) };
  avisarCambio();
}

/** Saca varias hojas de una vez (modo elegir de Revisar). */
export function sacarHojas(ids: Set<string>) {
  if (!revision) return;
  revision = { ...revision, hojas: revision.hojas.filter((h) => !ids.has(h.id)) };
  avisarCambio();
}

export function moverHoja(id: string, delta: number) {
  if (!revision) return;
  const hojas = [...revision.hojas];
  const i = hojas.findIndex((h) => h.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= hojas.length) return;
  [hojas[i], hojas[j]] = [hojas[j], hojas[i]];
  revision = { ...revision, hojas };
  avisarCambio();
}

export function cerrarRevision() {
  revision = null;
  avisarCambio();
}
