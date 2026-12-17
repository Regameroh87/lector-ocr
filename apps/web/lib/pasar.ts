import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, gte, lt, sql } from "drizzle-orm";
import { MAX_BYTES_SESION, MINUTOS_SESION, RE_CODIGO, TAMANO_PARTE, type ParteCifrada } from "@lector/core/pasar";
import { getDb } from "@/lib/db";
import { pasarPartes, pasarSesiones } from "@/lib/db/schema";

// "Usar el teléfono" del lado del servidor: solo guarda por unos minutos pedazos cifrados que no puede leer
// (la clave va en el QR, después del "#"). Ver @lector/core/pasar.

/** Conexiones por IP y por hora: alcanza de sobra para una persona y frena a quien quiera usarlo de depósito. */
const MAX_SESIONES_POR_HORA = 30;
/** Un pedazo de TAMANO_PARTE cifrado y en base64, con margen. */
const MAX_LARGO_PARTE = Math.ceil((TAMANO_PARTE + 64) / 3) * 4 + 16;
const MAX_PARTES = Math.ceil(MAX_BYTES_SESION / TAMANO_PARTE);

export class ErrorPasar extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function codigoValido(codigo: string) {
  return RE_CODIGO.test(codigo);
}

/** Hash de la IP de quien pide (no se guarda la IP). */
export function huellaIp(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "sin-ip";
  return createHash("sha256").update(`papelito-pasar:${ip}`).digest("base64url").slice(0, 22);
}

export async function crearSesion(ip: string): Promise<{ codigo: string; expira: string }> {
  const db = getDb();
  // De paso se limpia lo vencido (con sus pedazos, por la cascada).
  await db.delete(pasarSesiones).where(lt(pasarSesiones.expira, sql`now()`));
  const [{ n }] = await db
    .select({ n: count() })
    .from(pasarSesiones)
    .where(and(eq(pasarSesiones.ip, ip), gte(pasarSesiones.creadaEn, sql`now() - interval '1 hour'`)));
  if (n >= MAX_SESIONES_POR_HORA) throw new ErrorPasar("Abriste demasiadas conexiones en la última hora. Probá de nuevo en un rato.", 429);
  const codigo = randomBytes(16).toString("base64url");
  const [fila] = await db
    .insert(pasarSesiones)
    .values({ codigo, ip, expira: sql`now() + make_interval(mins => ${MINUTOS_SESION})` })
    .returning({ expira: pasarSesiones.expira });
  return { codigo, expira: fila.expira.toISOString() };
}

/** El teléfono abrió el link. False si la conexión ya no existe. */
export async function marcarConectado(codigo: string): Promise<boolean> {
  const filas = await getDb()
    .update(pasarSesiones)
    .set({ conectado: sql`now()` })
    .where(and(eq(pasarSesiones.codigo, codigo), gt(pasarSesiones.expira, sql`now()`)))
    .returning({ codigo: pasarSesiones.codigo });
  return filas.length > 0;
}

export function validarParte(x: unknown): ParteCifrada {
  const p = x as Partial<ParteCifrada> | null;
  const ok =
    p &&
    typeof p.archivo === "string" &&
    /^[A-Za-z0-9_-]{1,32}$/.test(p.archivo) &&
    Number.isInteger(p.total) &&
    Number.isInteger(p.parte) &&
    p.total! >= 1 &&
    p.total! <= MAX_PARTES &&
    p.parte! >= 0 &&
    p.parte! < p.total! &&
    typeof p.datos === "string" &&
    p.datos.length > 0 &&
    p.datos.length <= MAX_LARGO_PARTE &&
    (p.parte === 0 ? typeof p.meta === "string" && p.meta.length <= 4000 : p.meta === undefined || p.meta === null);
  if (!ok) throw new ErrorPasar("Pedazo de archivo inválido", 400);
  return { archivo: p.archivo!, parte: p.parte!, total: p.total!, meta: p.meta ?? undefined, datos: p.datos! };
}

export async function guardarParte(codigo: string, parte: ParteCifrada) {
  const db = getDb();
  // Suma los bytes solo si la conexión sigue y no se pasa del tope: así no hay carrera entre dos pedidos.
  const largo = parte.datos.length + (parte.meta?.length ?? 0);
  const filas = await db
    .update(pasarSesiones)
    .set({ bytes: sql`${pasarSesiones.bytes} + ${largo}` })
    .where(
      and(eq(pasarSesiones.codigo, codigo), gt(pasarSesiones.expira, sql`now()`), sql`${pasarSesiones.bytes} + ${largo} <= ${Math.ceil(MAX_BYTES_SESION * 1.4)}`),
    )
    .returning({ codigo: pasarSesiones.codigo });
  if (!filas.length) {
    const [s] = await db.select({ expira: pasarSesiones.expira }).from(pasarSesiones).where(eq(pasarSesiones.codigo, codigo));
    if (!s || s.expira < new Date()) throw new ErrorPasar("La conexión se cerró. Escaneá el código de nuevo.", 410);
    throw new ErrorPasar("Llegaste al máximo de 100 MB por conexión. Cerrá y abrí otra en la compu.", 413);
  }
  await db.insert(pasarPartes).values({ codigo, ...parte, meta: parte.meta ?? null });
}

/**
 * La compu retira el pedazo más viejo (y se borra en el mismo paso). `parte` es null si no llegó nada;
 * `cerrada` si la conexión venció o no existe.
 */
export async function tomarParte(codigo: string): Promise<{ cerrada: boolean; conectado: boolean; parte: ParteCifrada | null }> {
  const db = getDb();
  const [s] = await db
    .select({ conectado: pasarSesiones.conectado })
    .from(pasarSesiones)
    .where(and(eq(pasarSesiones.codigo, codigo), gt(pasarSesiones.expira, sql`now()`)));
  if (!s) return { cerrada: true, conectado: false, parte: null };
  const filas = await db
    .delete(pasarPartes)
    .where(eq(pasarPartes.id, sql`(select ${pasarPartes.id} from ${pasarPartes} where ${pasarPartes.codigo} = ${codigo} order by ${pasarPartes.creadaEn} limit 1)`))
    .returning({ archivo: pasarPartes.archivo, parte: pasarPartes.parte, total: pasarPartes.total, meta: pasarPartes.meta, datos: pasarPartes.datos });
  const p = filas[0];
  return { cerrada: false, conectado: !!s.conectado, parte: p ? { ...p, meta: p.meta ?? undefined } : null };
}

/** Cierra la conexión y borra lo que haya quedado. */
export async function cerrarSesion(codigo: string) {
  await getDb().delete(pasarSesiones).where(eq(pasarSesiones.codigo, codigo));
}

/** Respuesta JSON de error para las rutas. */
export function respuestaError(e: unknown) {
  if (e instanceof ErrorPasar) return Response.json({ error: e.message }, { status: e.status });
  console.error("[pasar]", e);
  return Response.json({ error: "No se pudo completar. Probá de nuevo." }, { status: 500 });
}
