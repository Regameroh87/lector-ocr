// Documentos escaneados, guardados en el teléfono: un JSON con la lista y las páginas como JPG.
import { useSyncExternalStore } from "react";
import { Directory, File, Paths } from "expo-file-system";
import type { ControlRecepcion } from "./control";
import type { RespuestaExtraccion, TipoElegido } from "./tipos";

/** `escaneado`: solo las fotos; los datos se leen cuando hacen falta (Excel, CSV o "Leer datos"). */
export type EstadoDocumento = "escaneado" | "pendiente" | "procesando" | "listo" | "error";

export interface Documento {
  id: string;
  creadoEn: string;
  /** Nombres de archivo de las páginas (JPG en la carpeta `paginas/`). Se guarda solo el nombre:
   * iOS cambia la ruta de la carpeta de la app al reinstalar o actualizar. Para mostrarlas: `uriPagina()`. */
  paginas: string[];
  /** Texto crudo del QR fiscal, si alguna página tenía uno. */
  qr: string | null;
  tipo: TipoElegido;
  estado: EstadoDocumento;
  error?: string;
  resultado?: RespuestaExtraccion;
  /** Control de recepción de un remito (lo escaneado contra lo que dice el remito). */
  control?: ControlRecepcion;
}

const carpeta = new Directory(Paths.document, "paginas");
const indice = new File(Paths.document, "documentos.json");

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

export function borrarDocumento(id: string) {
  const doc = documentos.find((d) => d.id === id);
  doc?.paginas.forEach((nombre) => {
    try {
      const f = new File(uriPagina(nombre));
      if (f.exists) f.delete();
    } catch {
      // ya no estaba
    }
  });
  documentos = documentos.filter((d) => d.id !== id);
  guardar();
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
