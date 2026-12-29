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
  /** Cuándo se mandó a la papelera (solo los que están ahí). */
  borradoEn?: string;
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
    const lista = leerIndice(indice);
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

/** Si se interrumpió el reemplazo, el respaldo tiene el último índice válido. */
function leerIndice(archivo: File): Documento[] {
  const respaldo = new File(archivo.uri + ".anterior");
  for (const candidato of [archivo, respaldo]) {
    if (!candidato.exists) continue;
    try {
      const lista = JSON.parse(candidato.textSync());
      if (Array.isArray(lista)) return lista as Documento[];
    } catch (e) {
      console.warn("[almacen] no se pudo leer", candidato.uri, e);
    }
  }
  return [];
}

/** Escribe primero una copia temporal; nunca trunca un índice que ya está guardado. */
function escribirIndice(archivo: File, lista: Documento[]): boolean {
  const temporal = new File(archivo.uri + ".nuevo");
  const respaldo = new File(archivo.uri + ".anterior");
  const contenido = JSON.stringify(lista);
  try {
    temporal.create({ overwrite: true });
    temporal.writeSync(contenido);
    if (temporal.textSync() !== contenido) throw new Error("El índice quedó incompleto");

    if (archivo.exists) {
      // Si el índice principal quedó dañado, conservar el respaldo válido de la vez anterior.
      let valido = false;
      try { valido = Array.isArray(JSON.parse(archivo.textSync())); } catch { /* índice incompleto */ }
      if (valido) {
        // moveSync cambia la URI del objeto: usar otro File, no el índice compartido.
        new File(archivo.uri).moveSync(respaldo, { overwrite: true });
      } else if (respaldo.exists && Array.isArray(JSON.parse(respaldo.textSync()))) {
        archivo.delete();
      } else {
        throw new Error("No hay un índice válido para respaldar");
      }
    }
    temporal.moveSync(archivo);
  } catch (e) {
    console.warn("[almacen] no se pudo guardar", archivo.uri, e);
    // El principal anterior, o su respaldo si llegó a moverse, queda disponible.
    return false;
  }
  // Una vez escrito el principal, el respaldo ya no hace falta. Si no se puede borrar,
  // al abrir se prefiere siempre el índice principal.
  try { if (respaldo.exists) respaldo.delete(); } catch (e) {
    console.warn("[almacen] no se pudo borrar el respaldo", e);
  }
  return true;
}

function guardar() {
  escribirIndice(indice, documentos);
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
  // Lo borraron mientras se leía: la lectura ya se gastó, así que se anota igual en la papelera.
  if (papelera.some((d) => d.id === id)) {
    papelera = papelera.map((d) => (d.id === id ? { ...d, ...cambios } : d));
    return guardarPapelera();
  }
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

// ---- Papelera ----
// Lo que se borra va a una lista aparte (`papelera.json`) y sus archivos quedan donde estaban: así el
// resto de la app (buscar, leer, exportar, enviar) no lo ve, y recuperarlo es volver a ponerlo en la lista.
// Al mover, primero se escribe la lista que recibe: si la app se cierra en el medio, queda en las dos
// (y al abrir gana la de documentos), nunca en ninguna.

/** Días que un documento queda en la papelera antes de borrarse solo. */
export const DIAS_PAPELERA = 30;
const DIA_MS = 24 * 60 * 60 * 1000;

const indicePapelera = new File(Paths.document, "papelera.json");
let papelera: Documento[] = cargarPapelera();

function cargarPapelera(): Documento[] {
  try {
    const lista = leerIndice(indicePapelera);
    return lista
      .filter((d) => !documentos.some((x) => x.id === d.id))
      // Lo que se estaba leyendo cuando se cerró la app no se retoma solo.
      .map((d) => (d.estado === "procesando" ? { ...d, estado: "escaneado" as const, progreso: undefined } : d));
  } catch (e) {
    console.warn("[almacen] no se pudo leer papelera.json", e);
    return [];
  }
}

function guardarPapelera() {
  escribirIndice(indicePapelera, papelera);
  oyentes.forEach((f) => f());
}

/** Borrar, para el usuario: salen de la lista y quedan `DIAS_PAPELERA` días en la papelera. */
export function mandarAPapelera(ids: string[]): boolean {
  const borradoEn = new Date().toISOString();
  const salen = documentos
    .filter((d) => ids.includes(d.id))
    // Los que esperaban su turno para leerse vuelven a "sin leer": recuperarlos no gasta una lectura.
    .map((d): Documento => ({ ...d, borradoEn, estado: d.estado === "pendiente" ? "escaneado" : d.estado }));
  if (!salen.length) return true;
  const nuevaPapelera = [...salen, ...papelera];
  const nuevosDocumentos = documentos.filter((d) => !ids.includes(d.id));
  // Si no se guardó el destino, no tocar la lista de origen ni avisar que se borraron.
  if (!escribirIndice(indicePapelera, nuevaPapelera)) return false;
  if (!escribirIndice(indice, nuevosDocumentos)) {
    // Se mantiene la lista activa. Si tampoco se puede deshacer la copia, al abrir gana documentos.
    escribirIndice(indicePapelera, papelera);
    return false;
  }
  documentos = nuevosDocumentos;
  papelera = nuevaPapelera;
  oyentes.forEach((f) => f());
  return true;
}

/** Vuelven a la lista, al día en que se escanearon y a su carpeta (si todavía existe). */
export function recuperarDocumentos(ids: string[]): boolean {
  const vuelven = papelera.filter((d) => ids.includes(d.id));
  if (!vuelven.length) return true;
  const lista = [...documentos];
  // Del último al primero: los de la misma hora (partes de un documento separado) quedan en su orden.
  for (const { borradoEn: _, ...d } of [...vuelven].reverse()) {
    const i = lista.findIndex((x) => x.creadoEn <= d.creadoEn);
    lista.splice(i < 0 ? lista.length : i, 0, { ...d, carpeta: carpetas.some((c) => c.id === d.carpeta) ? d.carpeta : null });
  }
  const nuevaPapelera = papelera.filter((d) => !ids.includes(d.id));
  if (!escribirIndice(indice, lista)) return false;
  if (!escribirIndice(indicePapelera, nuevaPapelera)) {
    // Si falla el segundo guardado, volver al estado anterior si es posible.
    if (escribirIndice(indice, documentos)) return false;
    // Si también falla la vuelta, la lista activa ya se guardó y gana al reiniciar.
    // Mostrar ese mismo estado sin afirmar que se completaron ambos guardados.
    documentos = lista;
    papelera = nuevaPapelera;
    oyentes.forEach((f) => f());
    return false;
  }
  documentos = lista;
  papelera = nuevaPapelera;
  oyentes.forEach((f) => f());
  return true;
}

/** Saca de la papelera para siempre, con sus fotos y su PDF. */
export function borrarParaSiempre(ids: string[]): boolean {
  const salen = papelera.filter((d) => ids.includes(d.id));
  if (!salen.length) return true;
  const nuevaPapelera = papelera.filter((d) => !ids.includes(d.id));
  // No eliminar los archivos hasta que se haya guardado la lista sin esos documentos.
  if (!escribirIndice(indicePapelera, nuevaPapelera)) return false;
  papelera = nuevaPapelera;
  salen.forEach((d) => {
    d.paginas.forEach((nombre) => borrarArchivo(uriPagina(nombre)));
    if (d.original) borrarArchivo(uriOriginal(d.original));
  });
  borrarFuentes(salen.flatMap((d) => d.paginas));
  oyentes.forEach((f) => f());
  return true;
}

/** Cuántos días le quedan en la papelera (0 o menos: ya se cumplieron). */
export function diasEnPapelera(d: Documento, ahora = Date.now()): number {
  return Math.ceil((Date.parse(d.borradoEn ?? "") + DIAS_PAPELERA * DIA_MS - ahora) / DIA_MS);
}

/** Borra los que ya cumplieron sus días. Se llama al abrir la app y al entrar a la papelera. */
export function limpiarPapelera() {
  borrarParaSiempre(papelera.filter((d) => diasEnPapelera(d) <= 0).map((d) => d.id));
}

export function usePapelera(): Documento[] {
  return useSyncExternalStore(suscribir, () => papelera);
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
