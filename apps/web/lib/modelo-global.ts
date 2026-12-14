import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { ajustes } from "./db/schema";
import { MODELOS, modeloPorDefecto } from "./models";

// El modelo de lectura de todas las cuentas (web y teléfono). Lo elige un admin en Configuración
// y se guarda en Neon (tabla `ajustes`, clave "modelo"). Sin dato, o si falla la base: DEFAULT_MODEL.

const CLAVE = "modelo";
// Cache corta por instancia para no ir a la base en cada lectura; al guardar se invalida en esta instancia.
const CACHE_MS = 30 * 1000;
let cache: { valor: string; hasta: number } | null = null;

export async function modeloGlobal(): Promise<string> {
  if (cache && cache.hasta > Date.now()) return cache.valor;
  let valor = modeloPorDefecto();
  try {
    const [fila] = await getDb().select({ valor: ajustes.valor }).from(ajustes).where(eq(ajustes.clave, CLAVE)).limit(1);
    // Si el modelo guardado salió de lib/models.ts, se usa el de por defecto.
    if (typeof fila?.valor === "string" && MODELOS.some((m) => m.id === fila.valor)) valor = fila.valor;
  } catch (err) {
    console.error("[modelo-global] no se pudo leer de la base, uso el de por defecto", err);
  }
  cache = { valor, hasta: Date.now() + CACHE_MS };
  return valor;
}

export async function guardarModeloGlobal(id: string, userId: string): Promise<void> {
  if (!MODELOS.some((m) => m.id === id)) throw new Error(`Modelo no registrado en lib/models.ts: ${id}`);
  await getDb()
    .insert(ajustes)
    .values({ clave: CLAVE, valor: id, actualizadoPor: userId })
    .onConflictDoUpdate({ target: ajustes.clave, set: { valor: id, actualizadoPor: userId, actualizadoEn: new Date() } });
  cache = { valor: id, hasta: Date.now() + CACHE_MS };
}
