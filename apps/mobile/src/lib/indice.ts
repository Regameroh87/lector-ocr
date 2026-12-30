// Guardar y leer los índices del teléfono (documentos, papelera, fotos, carpetas y Caja) sin perder nada
// si la escritura falla o se corta: primero una copia temporal, después el cambio de lugar.
import { File } from "expo-file-system";

/** Para mostrar cuando no se pudo escribir. */
export const NO_SE_GUARDO = "Fijate si queda espacio libre en el teléfono y volvé a intentar.";

export const esLista = (d: unknown): boolean => Array.isArray(d);
export const esObjeto = (d: unknown): boolean => !!d && typeof d === "object" && !Array.isArray(d);

/** El contenido del archivo, o null si no está, está cortado o no es lo que se espera. */
function leerValido<T>(archivo: File, sirve: (d: unknown) => boolean): T | null {
  if (!archivo.exists) return null;
  try {
    const d: unknown = JSON.parse(archivo.textSync());
    if (sirve(d)) return d as T;
  } catch (e) {
    console.warn("[indice] no se pudo leer", archivo.uri, e);
  }
  return null;
}

const respaldoDe = (archivo: File) => new File(archivo.uri + ".anterior");

/** Si se interrumpió el reemplazo, el respaldo tiene el último índice válido. null si no hay ninguno que sirva. */
export function leerJson<T>(archivo: File, sirve: (d: unknown) => boolean): T | null {
  return leerValido<T>(archivo, sirve) ?? leerValido<T>(respaldoDe(archivo), sirve);
}

/** Escribe primero una copia temporal; nunca trunca un índice que ya está guardado. Devuelve si quedó guardado. */
export function escribirJson(archivo: File, datos: unknown, sirve: (d: unknown) => boolean): boolean {
  const temporal = new File(archivo.uri + ".nuevo");
  const respaldo = respaldoDe(archivo);
  try {
    const contenido = JSON.stringify(datos);
    temporal.create({ overwrite: true });
    temporal.writeSync(contenido);
    if (temporal.textSync() !== contenido) throw new Error("El índice quedó incompleto");

    // moveSync cambia la URI del objeto: usar otro File, no el índice compartido.
    if (archivo.exists) {
      if (leerValido(archivo, sirve) !== null) new File(archivo.uri).moveSync(respaldo, { overwrite: true });
      // Dañado, pero el respaldo de la vez anterior sirve: se conserva ese.
      else if (leerValido(respaldo, sirve) !== null) archivo.delete();
      // Dañado y sin respaldo: se aparta con otro nombre y se sigue. Negarse a escribir dejaría la app sin guardar nunca más.
      else new File(archivo.uri).moveSync(new File(`${archivo.uri}.danado-${Date.now()}`), { overwrite: true });
    }
    temporal.moveSync(archivo);
  } catch (e) {
    console.warn("[indice] no se pudo guardar", archivo.uri, e);
    // El principal anterior, o su respaldo si llegó a moverse, queda disponible.
    return false;
  }
  // Una vez escrito el principal, el respaldo ya no hace falta. Si no se puede borrar,
  // al abrir se prefiere siempre el índice principal.
  try {
    if (respaldo.exists) respaldo.delete();
  } catch (e) {
    console.warn("[indice] no se pudo borrar el respaldo", e);
  }
  return true;
}

// ---- Aviso de que algo no se guardó ----
// Para los cambios chicos que quedan en pantalla aunque falle el guardado (se vuelven a escribir con el
// próximo cambio). Lo que se deshace al fallar devuelve false y lo avisa cada pantalla.

const CADA_MS = 20_000;
let alFallar: (() => void) | null = null;
let ultimoAviso = 0;

/** Quién muestra el aviso (el layout raíz). Devuelve cómo dejar de escuchar. */
export function alFallarGuardado(f: () => void): () => void {
  alFallar = f;
  return () => {
    if (alFallar === f) alFallar = null;
  };
}

/** Avisa que un cambio no se guardó. De a uno cada 20 segundos: leer un remito guarda muchas veces seguidas. */
export function avisarFallo() {
  if (!alFallar || Date.now() - ultimoAviso < CADA_MS) return;
  ultimoAviso = Date.now();
  alFallar();
}
