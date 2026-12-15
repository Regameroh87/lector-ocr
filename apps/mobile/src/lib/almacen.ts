// Documentos escaneados, guardados en el teléfono: un JSON con la lista, las páginas como JPG,
// los PDF originales de lo importado, la foto de la que salió cada hoja y las carpetas que crea el usuario.
import { useSyncExternalStore } from "react";
import { Directory, File, Paths } from "expo-file-system";
import type { Esquinas, Filtro } from "../../modules/hojas";
import type { ControlRecepcion } from "./control";
import { TIPO_DOCUMENTO } from "./tipos-documento";
import type { RespuestaExtraccion, TipoElegido } from "./tipos";

/** `escaneado`: solo las fotos; los datos se leen cuando hacen falta (Excel, CSV o "Leer datos"). */
export type EstadoDocumento = "escaneado" | "pendiente" | "procesando" | "listo" | "error";

export interface Documento {
  id: string;
  creadoEn: string;
  /** Nombre que le puso el usuario. Sin nombre: el de la factura leída o "Escaneo dd/mm hh:mm" (ver `titulo()`). */
  nombre?: string;
  /** Carpeta del usuario, o ninguna. */
  carpeta?: string | null;
  /** PDF tal como se importó (en `originales/`). Se comparte ese mientras las hojas no cambien. */
  original?: string;
  /** Nombres de archivo de las páginas (JPG en la carpeta `paginas/`). Se guarda solo el nombre:
   * iOS cambia la ruta de la carpeta de la app al reinstalar o actualizar. Para mostrarlas: `uriPagina()`. */
  paginas: string[];
  /** Texto crudo del QR fiscal, si alguna página tenía uno. */
  qr: string | null;
  tipo: TipoElegido;
  estado: EstadoDocumento;
  error?: string;
  /** Mientras se lee un remito largo: por qué hoja va ("Leyendo… 10 de 24 hojas"). */
  progreso?: string;
  resultado?: RespuestaExtraccion;
  /** Control de recepción de un remito (lo escaneado contra lo que dice el remito). */
  control?: ControlRecepcion;
  /** El usuario dijo "dejarlo así" cuando Papelito sospechó que el tipo estaba mal (ver `tipoSugerido`). */
  tipoConfirmado?: boolean;
}

export interface Carpeta {
  id: string;
  nombre: string;
}

const carpeta = new Directory(Paths.document, "paginas");
const originales = new Directory(Paths.document, "originales");
const indice = new File(Paths.document, "documentos.json");
const indiceCarpetas = new File(Paths.document, "carpetas.json");

let documentos: Documento[] = cargar();
const oyentes = new Set<() => void>();

function cargar(): Documento[] {
  try {
    if (!indice.exists) return [];
    const lista = JSON.parse(indice.textSync()) as Documento[];
    return lista.map((d) => ({
      ...d,
      // Versiones anteriores guardaban la ruta completa: quedarse con el nombre.
      paginas: d.paginas.map(nombreDe),
      // Lo que quedó a medio procesar al cerrar la app vuelve a la cola.
      estado: d.estado === "procesando" ? "pendiente" : d.estado,
      progreso: undefined,
    }));
  } catch (e) {
    console.warn("[almacen] no se pudo leer documentos.json", e);
    return [];
  }
}

function guardar() {
  try {
    if (!indice.exists) indice.create();
    indice.writeSync(JSON.stringify(documentos));
  } catch (e) {
    console.warn("[almacen] no se pudo guardar", e);
  }
  oyentes.forEach((f) => f());
}

export function nuevoId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nombreDe(rutaONombre: string): string {
  return rutaONombre.slice(rutaONombre.lastIndexOf("/") + 1);
}

/** URI actual de una página guardada. */
export function uriPagina(nombre: string): string {
  return new File(carpeta, nombreDe(nombre)).uri;
}

/** Copia una imagen temporal a la carpeta de la app y devuelve el nombre con el que quedó guardada. */
export async function guardarPagina(uri: string, nombre: string): Promise<string> {
  if (!carpeta.exists) carpeta.create({ intermediates: true, idempotent: true });
  const destino = new File(carpeta, nombre);
  if (destino.exists) destino.delete();
  await new File(uri).copy(destino);
  return nombre;
}

export function agregarDocumentos(nuevos: Documento[]) {
  documentos = [...nuevos, ...documentos];
  guardar();
}

export function actualizarDocumento(id: string, cambios: Partial<Documento>) {
  documentos = documentos.map((d) => (d.id === id ? { ...d, ...cambios } : d));
  guardar();
}

function borrarArchivo(uri: string) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // ya no estaba
  }
}

export function borrarDocumento(id: string) {
  const doc = documentos.find((d) => d.id === id);
  doc?.paginas.forEach((nombre) => borrarArchivo(uriPagina(nombre)));
  if (doc) borrarFuentes(doc.paginas);
  if (doc?.original) borrarArchivo(uriOriginal(doc.original));
  documentos = documentos.filter((d) => d.id !== id);
  guardar();
}

/** Guarda una copia del PDF importado y devuelve su nombre. */
export async function guardarOriginal(uri: string, nombre: string): Promise<string> {
  if (!originales.exists) originales.create({ intermediates: true, idempotent: true });
  const destino = new File(originales, nombre);
  if (destino.exists) destino.delete();
  await new File(uri).copy(destino);
  return nombre;
}

export function uriOriginal(nombre: string): string {
  return new File(originales, nombreDe(nombre)).uri;
}

/**
 * Cambia las hojas de un documento (agregar, sacar, ordenar, editar una).
 * Las hojas que ya no se usan se borran. El PDF original deja de valer: ya no son las mismas hojas.
 */
export function cambiarPaginas(id: string, paginas: string[]) {
  const doc = documentos.find((d) => d.id === id);
  if (!doc) return;
  const sacadas = doc.paginas.filter((p) => !paginas.includes(p));
  sacadas.forEach((p) => borrarArchivo(uriPagina(p)));
  borrarFuentes(sacadas);
  if (doc.original) borrarArchivo(uriOriginal(doc.original));
  actualizarDocumento(id, { paginas, original: undefined });
}

/**
 * Separa un documento en varios. `partes`: las hojas de cada uno (nombres) y su QR fiscal, en orden.
 * La primera parte queda en el mismo documento; las demás pasan a documentos nuevos del mismo tipo,
 * carpeta y hora. Los datos leídos y el PDF original se descartan (cada parte es otro papel); las
 * hojas se reusan, no se copian. Cada parte lleva el nombre de antes con "(1)", "(2)"…
 */
export function separarDocumento(id: string, partes: { paginas: string[]; qr: string | null }[], nombreBase: string): Documento[] {
  const doc = documentos.find((d) => d.id === id);
  const validas = partes.filter((p) => p.paginas.length);
  if (!doc || validas.length < 2) return [];
  if (doc.original) borrarArchivo(uriOriginal(doc.original));
  const limpio = { original: undefined, resultado: undefined, error: undefined, control: undefined, tipoConfirmado: undefined, estado: "escaneado" as const };
  const resultado = validas.map((p, k): Documento => ({
    ...doc,
    ...limpio,
    id: k === 0 ? doc.id : nuevoId(),
    nombre: `${nombreBase} (${k + 1})`,
    paginas: p.paginas,
    qr: p.qr,
  }));
  const i = documentos.findIndex((d) => d.id === id);
  documentos = [...documentos.slice(0, i), ...resultado, ...documentos.slice(i + 1)];
  guardar();
  return resultado;
}

/**
 * Junta varios documentos en uno nuevo, con las hojas en el orden de `ids`.
 * Los datos leídos se descartan (es otro documento); las hojas se reusan, no se copian.
 */
/**
 * Une varios documentos en uno nuevo, con las hojas en el orden de `ids`; los originales desaparecen.
 * Si son todos del mismo tipo lo conserva; si se mezclan (una factura con un remito), queda Documento.
 */
export function unirDocumentos(ids: string[], nombre?: string): Documento | null {
  const partes = ids.map((id) => documentos.find((d) => d.id === id)).filter((d): d is Documento => !!d);
  if (partes.length < 2) return null;
  const primero = partes[0];
  const mismoTipo = partes.every((d) => d.tipo.clave === primero.tipo.clave);
  const nuevo: Documento = {
    id: nuevoId(),
    creadoEn: new Date().toISOString(),
    nombre: nombre?.trim() || primero.nombre,
    carpeta: primero.carpeta ?? null,
    paginas: partes.flatMap((d) => d.paginas),
    qr: mismoTipo ? (partes.map((d) => d.qr).find(Boolean) ?? null) : null,
    tipo: mismoTipo ? primero.tipo : TIPO_DOCUMENTO,
    estado: "escaneado",
  };
  partes.forEach((d) => d.original && borrarArchivo(uriOriginal(d.original)));
  documentos = [nuevo, ...documentos.filter((d) => !ids.includes(d.id))];
  guardar();
  return nuevo;
}

// ---- La foto de cada hoja ----
// Una hoja hecha con una foto (cámara, galería) guarda también la foto como llegó y cómo se recortó:
// así "Acomodar" vuelve a recortar desde la foto entera y no se pierde lo que el recorte dejó afuera.
// Va por nombre de página, no por documento: al separar o unir, las hojas (y su foto) se reusan.

/** De dónde salió una hoja: la foto (en `fotos/`), sus puntas, el filtro y qué tan seguro estuvo el recorte. */
export interface Fuente {
  foto: string;
  esquinas: Esquinas | null;
  filtro: Filtro;
  /** Por debajo de `DUDOSA` (0,6) los bordes no se encontraron bien: la hoja se marca para mirarla. */
  confianza: number;
}

/** Hojas con confianza menor a esto se marcan para revisar los bordes. */
export const DUDOSA = 0.6;

const fotos = new Directory(Paths.document, "fotos");
const indiceFuentes = new File(Paths.document, "fuentes.json");
let fuentes: Record<string, Fuente> = cargarFuentes();

function cargarFuentes(): Record<string, Fuente> {
  try {
    return indiceFuentes.exists ? (JSON.parse(indiceFuentes.textSync()) as Record<string, Fuente>) : {};
  } catch (e) {
    console.warn("[almacen] no se pudo leer fuentes.json", e);
    return {};
  }
}

function guardarFuentes() {
  try {
    if (!indiceFuentes.exists) indiceFuentes.create();
    indiceFuentes.writeSync(JSON.stringify(fuentes));
  } catch (e) {
    console.warn("[almacen] no se pudieron guardar las fotos de las hojas", e);
  }
  oyentes.forEach((f) => f());
}

export function uriFoto(nombre: string): string {
  return new File(fotos, nombreDe(nombre)).uri;
}

/** Anota de qué foto salió la página: copia la foto (temporal) a `fotos/` con el nombre de la página. */
export async function ponerFuente(pagina: string, foto: string, datos: Omit<Fuente, "foto">) {
  if (!fotos.exists) fotos.create({ intermediates: true, idempotent: true });
  const nombre = `${pagina.replace(/\.[^.]+$/, "")}-foto.jpg`;
  const destino = new File(fotos, nombre);
  if (destino.exists) destino.delete();
  await new File(foto).copy(destino);
  fuentes = { ...fuentes, [pagina]: { ...datos, foto: nombre } };
  guardarFuentes();
}

function borrarFuentes(paginas: string[]) {
  const con = paginas.filter((p) => fuentes[p]);
  if (!con.length) return;
  const resto = { ...fuentes };
  con.forEach((p) => {
    borrarArchivo(uriFoto(resto[p].foto));
    delete resto[p];
  });
  fuentes = resto;
  guardarFuentes();
}

export function fuenteDe(pagina: string): Fuente | undefined {
  return fuentes[pagina];
}

export function useFuentes(): Record<string, Fuente> {
  return useSyncExternalStore(suscribir, () => fuentes);
}

/** Las hojas del documento cuyos bordes hay que mirar (índices). */
export function hojasDudosas(paginas: string[], f: Record<string, Fuente>): number[] {
  return paginas.flatMap((p, i) => (f[p] && f[p].confianza < DUDOSA ? [i] : []));
}

// ---- Carpetas ----

let carpetas: Carpeta[] = cargarCarpetas();

function cargarCarpetas(): Carpeta[] {
  try {
    return indiceCarpetas.exists ? (JSON.parse(indiceCarpetas.textSync()) as Carpeta[]) : [];
  } catch (e) {
    console.warn("[almacen] no se pudo leer carpetas.json", e);
    return [];
  }
}

function guardarCarpetas() {
  try {
    if (!indiceCarpetas.exists) indiceCarpetas.create();
    indiceCarpetas.writeSync(JSON.stringify(carpetas));
  } catch (e) {
    console.warn("[almacen] no se pudieron guardar las carpetas", e);
  }
  oyentes.forEach((f) => f());
}

export function crearCarpeta(nombre: string): Carpeta {
  const c = { id: nuevoId(), nombre: nombre.trim() };
  carpetas = [...carpetas, c];
  guardarCarpetas();
  return c;
}

export function renombrarCarpeta(id: string, nombre: string) {
  carpetas = carpetas.map((c) => (c.id === id ? { ...c, nombre: nombre.trim() } : c));
  guardarCarpetas();
}

/** Borra la carpeta; sus documentos quedan, sin carpeta. */
export function borrarCarpeta(id: string) {
  carpetas = carpetas.filter((c) => c.id !== id);
  documentos = documentos.map((d) => (d.carpeta === id ? { ...d, carpeta: null } : d));
  guardar();
  guardarCarpetas();
}

export function obtenerCarpetas(): Carpeta[] {
  return carpetas;
}

export function useCarpetas(): Carpeta[] {
  return useSyncExternalStore(suscribir, obtenerCarpetas);
}

export function obtenerDocumentos(): Documento[] {
  return documentos;
}

export function suscribir(f: () => void) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

export function useDocumentos(): Documento[] {
  return useSyncExternalStore(suscribir, obtenerDocumentos);
}

export function useDocumento(id: string): Documento | undefined {
  const lista = useDocumentos();
  return lista.find((d) => d.id === id);
}
