import "server-only";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { leerPro, leerProRegalado, leerProWeb, type ProGuardado, type ProRegalado, type ProWeb } from "../planes";
import { leerAdmin, leerGuardado, resolverAcceso, type OrigenAcceso } from "./permitidos";
import { MODELOS } from "../models";
import { modeloGlobal } from "../modelo-global";

export { leerGuardado };

// Cache corta por usuario para no consultar la API de Clerk en cada request.
// Los cambios hechos desde /admin la invalidan al instante; en otros servidores tardan hasta CACHE_MS.
const CACHE_MS = 60 * 1000;
const cache = new Map<string, { valor: Acceso; hasta: number }>();

export interface Acceso {
  permitido: boolean;
  origen: OrigenAcceso;
  admin: boolean;
  /** Suscripción Pro guardada por el webhook de RevenueCat (null si nunca fue Pro). */
  pro: ProGuardado | null;
  /** Pro regalado desde /admin (null si no tiene). */
  regalo: ProRegalado | null;
  /** Suscripción por la web (Mercado Pago), guardada por su webhook (null si nunca se suscribió ahí). */
  proWeb: ProWeb | null;
}

/** Todo sale de la metadata pública del usuario en Clerk. `fresco`: saltea la cache (p. ej. alguien que recién se pasó a Pro y otra instancia lo tenía guardado). */
export async function accesoDe(userId: string, { fresco = false } = {}): Promise<Acceso> {
  const c = cache.get(userId);
  if (!fresco && c && c.hasta > Date.now()) return c.valor;
  const { publicMetadata: meta } = await (await clerkClient()).users.getUser(userId);
  const admin = leerAdmin(meta);
  const valor: Acceso = { ...resolverAcceso({ admin, guardado: leerGuardado(meta) }), admin, pro: leerPro(meta), regalo: leerProRegalado(meta), proWeb: leerProWeb(meta) };
  cache.set(userId, { valor, hasta: Date.now() + CACHE_MS });
  return valor;
}

export function olvidarAcceso(userId: string) {
  cache.delete(userId);
}

export async function usuarioPermitido(userId: string): Promise<boolean> {
  return (await accesoDe(userId)).permitido;
}

/**
 * Para route handlers: null si la persona inició sesión y tiene acceso;
 * si no, la respuesta de error a devolver. (El proxy ya filtra, esto es una segunda barrera.)
 */
export async function exigirAcceso(): Promise<Response | null> {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Sesión vencida: volvé a iniciar sesión" }, { status: 401 });
  if (!(await usuarioPermitido(userId))) return Response.json({ error: "Tu cuenta no tiene acceso a esta app" }, { status: 403 });
  return null;
}

/** Para el panel y sus acciones: el userId si es admin; si no, lanza. */
export async function exigirAdmin(): Promise<string> {
  const { userId } = await auth();
  if (!userId || !(await accesoDe(userId)).admin) throw new Error("Solo los administradores pueden hacer esto");
  return userId;
}

/** Para páginas y acciones: quién es y si es admin; lanza si no tiene acceso. */
export async function usuarioConAcceso(): Promise<{ userId: string; admin: boolean }> {
  const { userId } = await auth();
  if (!userId) throw new Error("Sesión vencida: volvé a iniciar sesión");
  const a = await accesoDe(userId);
  if (!a.permitido) throw new Error("Tu cuenta no tiene acceso a esta app");
  return { userId, admin: a.admin };
}

/**
 * Con qué modelo se lee: el global (elegido por un admin en Configuración) para todas las cuentas.
 * Solo un admin puede pedir otro para un comprobante puntual (`modeloAdmin`, al volver a leer en la web);
 * el campo `modelo` que manda la app del teléfono se ignora.
 */
export async function modeloPara(userId: string, pedidoAdmin: FormDataEntryValue | null): Promise<string> {
  if (typeof pedidoAdmin === "string" && MODELOS.some((m) => m.id === pedidoAdmin) && (await accesoDe(userId)).admin) return pedidoAdmin;
  return modeloGlobal();
}
