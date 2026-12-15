// La base del navegador (IndexedDB) de Papelito. Lo que se guarda acá no sale de la compu.
// - "para-leer": lo que alguien sin sesión mandó a leer, mientras crea la cuenta o ingresa (guardados.ts).
// - "lote": los documentos abiertos en Leer facturas, para volver a ellos (app/ui/lote.ts).

const BASE = "papelito";
const VERSION = 2;
export const PARA_LEER = "para-leer";
export const LOTE = "lote";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const pedido = indexedDB.open(BASE, VERSION);
    pedido.onupgradeneeded = () => {
      for (const almacen of [PARA_LEER, LOTE]) if (!pedido.result.objectStoreNames.contains(almacen)) pedido.result.createObjectStore(almacen);
    };
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => mal(pedido.error);
  });
}

/**
 * Una transacción sobre un almacén. `paso` arma los pedidos y devuelve lo que haga falta leer después
 * (por ejemplo, el IDBRequest de un get): se devuelve recién cuando la transacción terminó bien.
 */
export function transaccion<T>(almacen: string, modo: IDBTransactionMode, paso: (s: IDBObjectStore) => T): Promise<T> {
  return abrir().then(
    (db) =>
      new Promise<T>((ok, mal) => {
        const tx = db.transaction(almacen, modo);
        const resultado = paso(tx.objectStore(almacen));
        tx.oncomplete = () => {
          db.close();
          ok(resultado);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          mal(tx.error);
        };
      }),
  );
}
