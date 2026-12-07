// Acciones de carpetas que se usan desde la lista y desde un documento.
import { actualizarDocumento, borrarCarpeta, crearCarpeta, obtenerCarpetas, obtenerDocumentos, renombrarCarpeta, type Carpeta } from "@/lib/almacen";
import { elegir, pedirTexto } from "./dialogos";

export async function nuevaCarpeta(): Promise<Carpeta | null> {
  const nombre = await pedirTexto("Nueva carpeta", "", "Crear");
  return nombre ? crearCarpeta(nombre) : null;
}

/** Elige carpeta (o ninguna, o una nueva) y mueve ahí los documentos. Devuelve false si se canceló. */
export async function moverACarpeta(ids: string[]): Promise<boolean> {
  const NUEVA = "__nueva";
  const SIN = "__sin";
  const docs = obtenerDocumentos();
  const cuantos = (carpeta: string | null) => docs.filter((d) => (d.carpeta ?? null) === carpeta).length;
  const texto = (n: number) => (n === 1 ? "1 documento" : `${n} documentos`);
  // Si todos los elegidos están en la misma carpeta, se marca: moverlos ahí no cambia nada.
  const elegidos = docs.filter((d) => ids.includes(d.id));
  const actual = elegidos.length && elegidos.every((d) => (d.carpeta ?? null) === (elegidos[0].carpeta ?? null)) ? (elegidos[0].carpeta ?? null) : undefined;
  const dest = await elegir(ids.length === 1 ? "Mover a carpeta" : `Mover ${ids.length} documentos`, [
    ...obtenerCarpetas().map((c) => ({
      texto: c.nombre,
      detalle: c.id === actual ? `${texto(cuantos(c.id))} · Están acá` : texto(cuantos(c.id)),
      icono: c.id === actual ? ("listo" as const) : ("carpeta" as const),
      valor: c.id,
    })),
    { texto: "Sin carpeta", detalle: actual === null ? `${texto(cuantos(null))} · Están acá` : texto(cuantos(null)), icono: actual === null ? ("listo" as const) : ("menos" as const), valor: SIN },
    { texto: "Nueva carpeta", icono: "mas" as const, valor: NUEVA },
  ]);
  if (!dest) return false;
  if ((dest === SIN ? null : dest) === actual) return true;
  let carpeta: string | null = dest === SIN ? null : dest;
  if (dest === NUEVA) {
    const c = await nuevaCarpeta();
    if (!c) return false;
    carpeta = c.id;
  }
  ids.forEach((id) => actualizarDocumento(id, { carpeta }));
  return true;
}

/** Menú de una carpeta (mantenerla apretada): renombrar o borrar. Devuelve true si se borró. */
export async function opcionesCarpeta(c: Carpeta): Promise<boolean> {
  const que = await elegir(c.nombre, [
    { texto: "Renombrar", valor: "renombrar" as const },
    { texto: "Borrar carpeta (los documentos quedan)", valor: "borrar" as const, peligro: true },
  ]);
  if (que === "renombrar") {
    const nombre = await pedirTexto("Renombrar carpeta", c.nombre);
    if (nombre) renombrarCarpeta(c.id, nombre);
  } else if (que === "borrar") {
    borrarCarpeta(c.id);
    return true;
  }
  return false;
}
