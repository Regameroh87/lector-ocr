import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from ".";
import { plantillas, type Plantilla } from "./schema";
import type { PlantillaCliente } from "../plantillas";

// Las plantillas son personales: cada uno ve, usa y edita solo las que armó (en la web y en el teléfono).
// La columna `compartida` quedó de cuando la app era de un solo equipo; ya no se lee.

/** Plantillas de este usuario. */
export async function listarPlantillas(userId: string): Promise<PlantillaCliente[]> {
  const filas = await getDb()
    .select()
    .from(plantillas)
    .where(eq(plantillas.creadaPor, userId))
    .orderBy(desc(plantillas.actualizadaEn));
  return filas.map(aCliente);
}

export async function obtenerPlantilla(id: string, userId: string): Promise<PlantillaCliente | null> {
  const [p] = await getDb()
    .select()
    .from(plantillas)
    .where(and(eq(plantillas.id, id), eq(plantillas.creadaPor, userId)))
    .limit(1);
  return p ? aCliente(p) : null;
}

export async function creadorDe(id: string): Promise<string | null> {
  const [p] = await getDb().select({ creadaPor: plantillas.creadaPor }).from(plantillas).where(eq(plantillas.id, id)).limit(1);
  return p?.creadaPor ?? null;
}

function aCliente(p: Plantilla): PlantillaCliente {
  return {
    id: p.id,
    nombre: p.nombre,
    tipoDocumento: p.tipoDocumento,
    descripcion: p.descripcion,
    fiscal: p.fiscal,
    // El id de cada campo es solo para la interfaz: se deriva de la posición.
    campos: p.campos.map((c, i) => ({ id: `${p.id}-${i}`, nombre: c.nombre, descripcion: c.descripcion, tipo: c.tipo })),
    columnas: p.columnas,
    cuitsEmisor: p.reglas.cuitsEmisor ?? [],
    editable: true,
    actualizadaEn: p.actualizadaEn.toISOString(),
  };
}
