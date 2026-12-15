// Los documentos abiertos en Leer facturas, guardados en el navegador (IndexedDB) para volver a ellos: al salir
// a otra pantalla, recargar o cerrar el navegador. Quedan hasta «Quitar todos» o hasta cerrar sesión. No salen
// de la compu y al volver no se leen de nuevo (no gastan lecturas).
//
// Cada cuenta tiene lo suyo, con claves que empiezan con su id:
// - `<usuario>/filas`: los datos de cada documento (lo leído, lo corregido a mano, la plantilla…), sin archivos.
// - `<usuario>/archivo/<id>`: el archivo original, uno solo aunque el PDF se haya separado en varios comprobantes.
// - `<usuario>/papel/<fila>`: las páginas para el visor y las imágenes que se mandan al modelo.
// Los archivos y los papeles se escriben una sola vez; en cada cambio se reescriben solo los datos.
import { useSyncExternalStore } from "react";
import { LOTE, transaccion } from "@/lib/client/local";
import type { Estado, Fila } from "./comun";

type Datos = Omit<Fila, "archivo" | "original" | "paginas" | "pre" | "progreso" | "modeloEnCurso"> & { archivo: string; papel: boolean };
type Papel = { paginas: Blob[]; pre: NonNullable<Fila["pre"]> };
type Archivo = { nombre: string; tipo: string; modificado: number; datos: Blob };

// Cuántos documentos tiene guardados cada cuenta, para que la portada ofrezca seguir sin abrir la base.
const AVISO = "papelito-lote";
const EVENTO = "papelito-lote";

const idsArchivo = new WeakMap<File, string>();
function idDe(archivo: File): string {
  let id = idsArchivo.get(archivo);
  if (!id) {
    id = crypto.randomUUID();
    idsArchivo.set(archivo, id);
  }
  return id;
}

/** Claves que ya están en la base (archivos y papeles), para no volver a escribirlas. */
const enLaBase = new Set<string>();

/** Lo que estaba en curso cuando se guardó no sigue solo al volver: queda para leer (o con lo último leído). */
function estadoAlGuardar(f: Fila): Estado {
  if (f.estado === "en_cola" || f.estado === "extrayendo") return f.res ? "listo" : "esperando";
  return f.estado;
}

async function escribir(usuario: string, filas: Fila[]) {
  const prefijo = `${usuario}/`;
  const nuevas = new Map<string, unknown>();
  const usadas = new Set<string>();
  const datos: Datos[] = [];
  for (const f of filas) {
    const archivoId = idDe(f.archivo);
    const kArchivo = `${prefijo}archivo/${archivoId}`;
    usadas.add(kArchivo);
    if (!enLaBase.has(kArchivo) && !nuevas.has(kArchivo))
      nuevas.set(kArchivo, { nombre: f.archivo.name, tipo: f.archivo.type, modificado: f.archivo.lastModified, datos: f.archivo } satisfies Archivo);
    const papel = !!(f.pre && f.paginas);
    if (papel) {
      const kPapel = `${prefijo}papel/${f.id}`;
      usadas.add(kPapel);
      if (!enLaBase.has(kPapel)) nuevas.set(kPapel, { paginas: await Promise.all(f.paginas!.map((u) => fetch(u).then((r) => r.blob()))), pre: f.pre! } satisfies Papel);
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { archivo, original, paginas, pre, progreso, modeloEnCurso, ...resto } = f;
    datos.push({ ...resto, estado: estadoAlGuardar(f), archivo: archivoId, papel });
  }
  const sobran = [...enLaBase].filter((k) => k.startsWith(prefijo) && !usadas.has(k));
  await transaccion(LOTE, "readwrite", (s) => {
    for (const [k, v] of nuevas) s.put(v, k);
    for (const k of sobran) s.delete(k);
    if (datos.length) s.put(datos, `${prefijo}filas`);
    else s.delete(`${prefijo}filas`);
  });
  for (const k of nuevas.keys()) enLaBase.add(k);
  for (const k of sobran) enLaBase.delete(k);
  avisar(usuario, datos.length);
}

// Se escribe siempre lo último: si llegan cambios mientras se escribe, al terminar se escribe solo el más nuevo.
let pendiente: { usuario: string; filas: Fila[] } | null = null;
let escribiendo = false;

/** Guarda el lote de la cuenta (vacío = lo borra). */
export function guardarLote(usuario: string, filas: Fila[]) {
  pendiente = { usuario, filas };
  if (escribiendo) return;
  escribiendo = true;
  (async () => {
    while (pendiente) {
      const { usuario: u, filas: fs } = pendiente;
      pendiente = null;
      await escribir(u, fs).catch(() => {});
    }
    escribiendo = false;
  })();
}

/**
 * El lote guardado de la cuenta, listo para mostrar (null si el navegador no dejó leerlo). Los documentos que
 * estaban abriéndose vuelven como "preparando": hay que prepararlos de nuevo (no se había guardado su papel).
 */
export async function traerLote(usuario: string): Promise<Fila[] | null> {
  try {
    const prefijo = `${usuario}/`;
    const rango = IDBKeyRange.bound(prefijo, `${prefijo}￿`);
    const { claves, valores } = await transaccion(LOTE, "readonly", (s) => ({ claves: s.getAllKeys(rango), valores: s.getAll(rango) }));
    const guardado = new Map(claves.result.map((k, i): [string, unknown] => [String(k), valores.result[i]]));
    for (const k of guardado.keys()) if (!k.endsWith("/filas")) enLaBase.add(k);
    const datos = (guardado.get(`${prefijo}filas`) as Datos[] | undefined) ?? [];

    const archivos = new Map<string, { archivo: File; original: string }>();
    const filas: Fila[] = [];
    for (const { archivo: archivoId, papel: conPapel, ...resto } of datos) {
      let a = archivos.get(archivoId);
      if (!a) {
        const g = guardado.get(`${prefijo}archivo/${archivoId}`) as Archivo | undefined;
        if (!g) continue;
        const archivo = new File([g.datos], g.nombre, { type: g.tipo, lastModified: g.modificado });
        idsArchivo.set(archivo, archivoId);
        a = { archivo, original: URL.createObjectURL(archivo) };
        archivos.set(archivoId, a);
      }
      const papel = conPapel ? (guardado.get(`${prefijo}papel/${resto.id}`) as Papel | undefined) : undefined;
      filas.push({
        ...resto,
        ...a,
        ...(papel ? { pre: papel.pre, paginas: papel.paginas.map((b) => URL.createObjectURL(b)) } : { estado: resto.estado === "error" ? "error" : "preparando" }),
      });
    }
    return filas;
  } catch {
    return null;
  }
}

/** Al cerrar sesión: borra los lotes de todas las cuentas de este navegador. */
export function olvidarLotes() {
  if (localStorage.getItem(AVISO) === null) return;
  pendiente = null;
  enLaBase.clear();
  localStorage.removeItem(AVISO);
  window.dispatchEvent(new Event(EVENTO));
  transaccion(LOTE, "readwrite", (s) => s.clear()).catch(() => {});
}

function cantidades(): Record<string, number> {
  try {
    const x = JSON.parse(localStorage.getItem(AVISO) ?? "{}");
    return x && typeof x === "object" ? x : {};
  } catch {
    return {};
  }
}

function cantidadGuardada(usuario: string): number {
  const n = cantidades()[usuario];
  return typeof n === "number" ? n : 0;
}

function avisar(usuario: string, cantidad: number) {
  const c = cantidades();
  if (cantidad) c[usuario] = cantidad;
  else delete c[usuario];
  if (Object.keys(c).length) localStorage.setItem(AVISO, JSON.stringify(c));
  else localStorage.removeItem(AVISO);
  window.dispatchEvent(new Event(EVENTO));
}

function suscribir(cambio: () => void) {
  window.addEventListener("storage", cambio);
  window.addEventListener(EVENTO, cambio);
  return () => {
    window.removeEventListener("storage", cambio);
    window.removeEventListener(EVENTO, cambio);
  };
}

/** Cuántos documentos tiene guardados la cuenta (0 sin sesión). */
export function useCantidadGuardada(usuario: string | null | undefined): number {
  return useSyncExternalStore(suscribir, () => (usuario ? cantidadGuardada(usuario) : 0), () => 0);
}
