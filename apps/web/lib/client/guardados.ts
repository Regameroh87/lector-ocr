// Los archivos que alguien sin sesión mandó a «Leer documento con IA»: se guardan en el navegador (IndexedDB)
// mientras crea la cuenta o ingresa, porque el ingreso (Google, el código por mail) recarga la página y se
// pierde lo que estaba en memoria. No salen de la compu; se borran apenas Leer facturas los toma, y si
// nadie los toma en una hora se descartan.

const BASE = "papelito";
const ALMACEN = "para-leer";
const CLAVE = "archivos";
const VENCE_MS = 60 * 60 * 1000;

type Guardado = { cuando: number; archivos: { nombre: string; tipo: string; modificado: number; datos: ArrayBuffer }[] };

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN);
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => mal(pedido.error);
  });
}

function hacer<T>(modo: IDBTransactionMode, paso: (almacen: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return abrir().then(
    (db) =>
      new Promise<T>((ok, mal) => {
        const tx = db.transaction(ALMACEN, modo);
        const pedido = paso(tx.objectStore(ALMACEN));
        tx.oncomplete = () => {
          db.close();
          ok(pedido.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          mal(tx.error);
        };
      }),
  );
}

/** Guarda los archivos hasta que Leer facturas los tome. Devuelve false si el navegador no deja guardarlos. */
export async function guardarHastaIngresar(archivos: File[]): Promise<boolean> {
  try {
    // Como bytes y no como File: algunos Safari no guardan bien los File en IndexedDB.
    const guardado: Guardado = {
      cuando: Date.now(),
      archivos: await Promise.all(archivos.map(async (a) => ({ nombre: a.name, tipo: a.type, modificado: a.lastModified, datos: await a.arrayBuffer() }))),
    };
    await hacer("readwrite", (s) => s.put(guardado, CLAVE));
    return true;
  } catch {
    return false;
  }
}

/** Los archivos guardados (si no vencieron), y los borra del navegador. */
export async function tomarGuardados(): Promise<File[]> {
  try {
    const guardado = await hacer<Guardado | undefined>("readonly", (s) => s.get(CLAVE));
    if (!guardado) return [];
    await hacer("readwrite", (s) => s.delete(CLAVE));
    if (Date.now() - guardado.cuando > VENCE_MS) return [];
    return guardado.archivos.map((a) => new File([a.datos], a.nombre, { type: a.tipo, lastModified: a.modificado }));
  } catch {
    return [];
  }
}
