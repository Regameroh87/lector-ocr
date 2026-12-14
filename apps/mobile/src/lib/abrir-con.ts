// "Abrir con Papelito" en el iPhone: un PDF, un Word, una planilla o un texto que se abre desde otra
// app (Archivos, Mail, WhatsApp…) llega como un file:// (copia en Inbox), que expo-router recibe como
// si fuera una ruta. +native-intent lo intercepta, lo deja acá y manda al inicio, que lo importa.
// (En Android, "Abrir con" y Compartir los maneja expo-share-intent.)
import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import type { Archivo } from "./entrada";

let pendiente: string | null = null;
const oyentes = new Set<() => void>();

/** ¿Es un archivo abierto con Papelito (y no un enlace a una pantalla)? */
export function esArchivoAbierto(path: string): boolean {
  return /^(content|file):\/\//i.test(path);
}

export function recibirAbierto(uri: string) {
  pendiente = uri;
  oyentes.forEach((f) => f());
}

export function useAbiertoPendiente(): string | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => pendiente,
  );
}

/**
 * Copia el archivo a la caché con su nombre de verdad. El permiso para leer el content:// dura
 * poco (lo que viva la pantalla que lo recibió), así que se copia enseguida.
 */
export async function tomarAbierto(uri: string): Promise<Archivo> {
  if (pendiente === uri) pendiente = null;
  const origen = new File(uri);
  const nombre = (origen.name || "Documento").replace(/[\\/:*?"<>|]/g, "-");
  const destino = new File(Paths.cache, `abierto-${Date.now().toString(36)}-${nombre}`);
  await origen.copy(destino);
  return { uri: destino.uri, nombre, mime: origen.type || null };
}
