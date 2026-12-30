// Caja: los gastos e ingresos anotados, guardados en el teléfono (caja.json), y la cola de audios y textos
// que esperan que el servidor los entienda. Nada de esto queda en el servidor. El audio se borra después de leerlo.
import { useSyncExternalStore } from "react";
import { Directory, File, Paths } from "expo-file-system";
import { categoriasDe, esFecha, limpiarMonto, type Moneda, type MovimientoListo, type TipoMovimiento } from "@lector/core/movimientos";
import { DIAS_PAPELERA, nuevoId, type Documento } from "./almacen";
import { ErrorServidor, esSinCupo, leerMovimientos, type ObtenerToken } from "./api";
import { titulo } from "./formato";
import { avisarFallo, escribirJson, esObjeto, leerJson } from "./indice";

export type Origen = "audio" | "texto" | "factura";

export interface Movimiento extends MovimientoListo {
  id: string;
  /** Cuándo se anotó (ISO). La `fecha` es el día del gasto. */
  creadoEn: string;
  origen: Origen;
  /** Lo que se dijo o se escribió. Los movimientos del mismo audio comparten `nota`. */
  texto?: string;
  nota?: string;
  /** El documento del que salió, para no anotarlo dos veces. */
  documento?: string;
  /** Cuándo se borró (solo los de la papelera). */
  borradoEn?: string;
}

/** Un audio o un texto que todavía no se leyó. */
export interface Pendiente {
  id: string;
  creadoEn: string;
  /** El día en que se dijo: "ayer" se cuenta desde ahí aunque se lea después. */
  hoy: string;
  /** Nombre del archivo en `caja-audios/`. */
  audio?: string;
  texto?: string;
  estado: "espera" | "leyendo" | "error";
  error?: string;
  /** Espera porque se terminaron las lecturas de regalo, no por la conexión. */
  sinCupo?: boolean;
  /** Veces que falló el servidor (no la conexión): a la tercera deja de intentarse solo. */
  intentos?: number;
}

interface Datos {
  movimientos: Movimiento[];
  pendientes: Pendiente[];
  papelera: Movimiento[];
  /** Dijo que no quiere el widget: no se le ofrece más arriba de la lista. */
  sinWidget?: boolean;
}

const MAX_INTENTOS = 3;
const DIA_MS = 24 * 60 * 60 * 1000;
const indice = new File(Paths.document, "caja.json");
const audios = new Directory(Paths.document, "caja-audios");
const oyentes = new Set<() => void>();
let datos: Datos = cargar();

function cargar(): Datos {
  const d = leerJson<Partial<Datos>>(indice, esObjeto) ?? {};
  const vence = Date.now() - DIAS_PAPELERA * DIA_MS;
  return {
    sinWidget: d.sinWidget,
    movimientos: d.movimientos ?? [],
    // Lo que se estaba leyendo al cerrar la app vuelve a la cola.
    pendientes: (d.pendientes ?? []).map((p) => (p.estado === "leyendo" ? { ...p, estado: "espera" as const } : p)),
    papelera: (d.papelera ?? []).filter((m) => !m.borradoEn || Date.parse(m.borradoEn) > vence),
  };
}

/** Hay cambios en pantalla que todavía no se pudieron escribir. */
let sinGuardar = false;
/** Audios ya leídos: se borran recién cuando queda guardado lo que decían. */
const porBorrar = new Set<string>();

/** Lo que toca la persona (corregir, borrar, recuperar): si no se puede escribir, no cambia nada y devuelve false. */
function cambiar(cambios: Partial<Datos>): boolean {
  const nuevos = { ...datos, ...cambios };
  if (!escribirJson(indice, nuevos, esObjeto)) return false;
  datos = nuevos;
  sinGuardar = false;
  porBorrar.forEach(borrarAudio);
  porBorrar.clear();
  oyentes.forEach((f) => f());
  return true;
}

/** La cola y lo recién leído: aunque no se pueda escribir, queda en pantalla (se escribe con el próximo cambio) y se avisa. */
function cambiarIgual(cambios: Partial<Datos>) {
  if (cambiar(cambios)) return;
  datos = { ...datos, ...cambios };
  sinGuardar = true;
  oyentes.forEach((f) => f());
  avisarFallo();
}

export const cajaGuardada = () => !sinGuardar;

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

export const useMovimientos = () => useSyncExternalStore(suscribir, () => datos.movimientos);
export const usePendientes = () => useSyncExternalStore(suscribir, () => datos.pendientes);
export const usePapeleraCaja = () => useSyncExternalStore(suscribir, () => datos.papelera);

export const useSinWidget = () => useSyncExternalStore(suscribir, () => !!datos.sinWidget);
export const noOfrecerWidget = () => cambiarIgual({ sinWidget: true });

/** El día de hoy en el teléfono, YYYY-MM-DD (toISOString daría el de Londres: a la noche, mañana). */
export function hoyLocal(f = new Date()): string {
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

/** Del más nuevo al más viejo por día; en el mismo día, lo último anotado arriba. */
function ordenar(movs: Movimiento[]): Movimiento[] {
  return [...movs].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));
}

export type CambiosMovimiento = Partial<Pick<Movimiento, "tipo" | "monto" | "moneda" | "fecha" | "categoria" | "detalle">>;

export function corregirMovimiento(id: string, cambios: CambiosMovimiento): boolean {
  return cambiar({
    movimientos: ordenar(
      datos.movimientos.map((m) => {
        if (m.id !== id) return m;
        const n = { ...m, ...cambios };
        return {
          ...n,
          monto: limpiarMonto(n.monto),
          fecha: esFecha(n.fecha) ? n.fecha : m.fecha,
          // Al pasar de gasto a ingreso, la categoría del otro tipo ya no sirve.
          categoria: categoriasDe(n.tipo).includes(n.categoria) ? n.categoria : "Otros",
        };
      }),
    ),
  });
}

export function borrarMovimientos(ids: string[]): boolean {
  const borradoEn = new Date().toISOString();
  const salen = datos.movimientos.filter((m) => ids.includes(m.id)).map((m) => ({ ...m, borradoEn }));
  return !salen.length || cambiar({ movimientos: datos.movimientos.filter((m) => !ids.includes(m.id)), papelera: [...salen, ...datos.papelera] });
}

export function recuperarMovimientos(ids: string[]): boolean {
  const vuelven = datos.papelera.filter((m) => ids.includes(m.id)).map(({ borradoEn: _, ...m }) => m);
  return !vuelven.length || cambiar({ movimientos: ordenar([...vuelven, ...datos.movimientos]), papelera: datos.papelera.filter((m) => !ids.includes(m.id)) });
}

export function borrarCajaParaSiempre(ids: string[]): boolean {
  return cambiar({ papelera: datos.papelera.filter((m) => !ids.includes(m.id)) });
}

// ---- Desde una factura leída ----

export const movimientoDeDocumento = (idDocumento: string) => datos.movimientos.find((m) => m.documento === idDocumento);

/** Anota el total de una factura ya leída (no gasta otra lectura). null si no tiene total o ya estaba anotada; false si no se pudo guardar. */
export function anotarDocumento(d: Documento, tipo: TipoMovimiento): Movimiento | null | false {
  const f = d.resultado?.factura;
  const monto = limpiarMonto(f?.total ?? null);
  const moneda: Moneda | null = !f?.moneda || f.moneda === "ARS" ? "ARS" : f.moneda === "USD" ? "USD" : null;
  if (!f || monto === null || !moneda || movimientoDeDocumento(d.id)) return null;
  const m: Movimiento = {
    id: nuevoId(),
    creadoEn: new Date().toISOString(),
    origen: "factura",
    documento: d.id,
    tipo,
    monto,
    moneda,
    fecha: esFecha(f.fechaEmision) ? f.fechaEmision : hoyLocal(),
    categoria: tipo === "gasto" ? "Mercadería" : "Ventas",
    detalle: (tipo === "gasto" ? f.emisor.razonSocial : f.receptor.razonSocial) || titulo(d),
  };
  return cambiar({ movimientos: ordenar([m, ...datos.movimientos]) }) && m;
}

// ---- Cola de audios y textos ----

function borrarAudio(nombre: string | undefined) {
  if (!nombre) return;
  try {
    const f = new File(audios, nombre);
    if (f.exists) f.delete();
  } catch {
    // ya no estaba
  }
}

/** Guarda la grabación (o un audio compartido) en la cola: si no hay internet, no se pierde. */
export async function encolarAudio(uri: string): Promise<string> {
  if (!audios.exists) audios.create({ intermediates: true, idempotent: true });
  const id = nuevoId();
  const extension = /\.(\w{2,4})$/.exec(uri)?.[1] ?? "m4a";
  const audio = `${id}.${extension}`;
  await new File(uri).copy(new File(audios, audio));
  cambiarIgual({ pendientes: [...datos.pendientes, { id, creadoEn: new Date().toISOString(), hoy: hoyLocal(), audio, estado: "espera" }] });
  return id;
}

export function encolarTexto(texto: string): string {
  const id = nuevoId();
  cambiarIgual({ pendientes: [...datos.pendientes, { id, creadoEn: new Date().toISOString(), hoy: hoyLocal(), texto, estado: "espera" }] });
  return id;
}

export function descartarPendiente(id: string): boolean {
  const audio = datos.pendientes.find((p) => p.id === id)?.audio;
  if (!cambiar({ pendientes: datos.pendientes.filter((p) => p.id !== id) })) return false;
  borrarAudio(audio);
  return true;
}

const marcar = (id: string, cambios: Partial<Pendiente>) => cambiarIgual({ pendientes: datos.pendientes.map((p) => (p.id === id ? { ...p, ...cambios } : p)) });

export type ResultadoNota =
  | { estado: "anotado"; movimientos: Movimiento[] }
  /** Se entendió, pero no contaba ningún gasto ni ingreso. */
  | { estado: "nada"; texto: string }
  /** Sin internet o el servidor no contestó: queda en la cola. */
  | { estado: "espera"; fallo?: "servidor" }
  | { estado: "sin-cupo"; mensaje: string }
  | { estado: "error"; mensaje: string };

/** Lee un pendiente y anota lo que cuente. */
export async function leerPendiente(id: string, getToken: ObtenerToken): Promise<ResultadoNota> {
  const p = datos.pendientes.find((x) => x.id === id);
  if (!p || p.estado === "leyendo") return { estado: "espera" };
  marcar(id, { estado: "leyendo", error: undefined, sinCupo: undefined });
  try {
    const r = await leerMovimientos(p.audio ? { audio: new File(audios, p.audio).uri } : { texto: p.texto ?? "" }, p.hoy, getToken);
    // Lo descartaron mientras se leía.
    if (!datos.pendientes.some((x) => x.id === id)) return { estado: "nada", texto: r.texto };
    const movimientos = r.movimientos.map(
      (m): Movimiento => ({ ...m, id: nuevoId(), creadoEn: p.creadoEn, origen: p.audio ? "audio" : "texto", texto: r.texto || p.texto, nota: id }),
    );
    // Los movimientos y la cola se guardan juntos: si la app se cierra en el medio, no se anota dos veces.
    // El audio se va recién cuando eso quedó escrito: si no, al reabrir la app se vuelve a leer.
    if (p.audio) porBorrar.add(p.audio);
    cambiarIgual({ movimientos: ordenar([...movimientos, ...datos.movimientos]), pendientes: datos.pendientes.filter((x) => x.id !== id) });
    return movimientos.length ? { estado: "anotado", movimientos } : { estado: "nada", texto: r.texto };
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e);
    if (esSinCupo(e)) {
      marcar(id, { estado: "espera", sinCupo: true });
      return { estado: "sin-cupo", mensaje };
    }
    // Un pedido mal armado (audio dañado, muy largo) no se arregla reintentando; lo demás, sí.
    if (e instanceof ErrorServidor && (e.status === 400 || e.status === 413)) {
      marcar(id, { estado: "error", error: mensaje });
      return { estado: "error", mensaje };
    }
    // Falló el servidor (un 401 es la sesión, que se renueva sola): se reintenta, pero no para siempre.
    if (e instanceof ErrorServidor && e.status >= 500) {
      const intentos = (p.intentos ?? 0) + 1;
      if (intentos >= MAX_INTENTOS) {
        marcar(id, { estado: "error", error: "No se pudo leer. Tocá para probar de nuevo.", intentos: 0 });
        return { estado: "error", mensaje };
      }
      marcar(id, { estado: "espera", intentos });
      return { estado: "espera", fallo: "servidor" };
    }
    marcar(id, { estado: "espera" });
    return { estado: "espera" };
  }
}

let leyendoCola = false;

/** Lee lo que quedó esperando (al abrir la app o Caja). Se corta en el primero que no pueda: sin internet o sin cupo. */
export async function leerCola(getToken: ObtenerToken): Promise<void> {
  if (leyendoCola) return;
  leyendoCola = true;
  try {
    for (const p of datos.pendientes.filter((x) => x.estado === "espera")) {
      const r = await leerPendiente(p.id, getToken);
      if (r.estado === "espera" || r.estado === "sin-cupo") break;
    }
  } finally {
    leyendoCola = false;
  }
}
