// Bajar el resultado: un archivo tal cual, o varios juntos en un .zip. Y el pase de archivos de la portada
// a una herramienta (se quedan en memoria del navegador; nunca se suben).
import { zipSync } from "fflate";

export function sinExtension(nombre: string): string {
  return nombre.replace(/\.[^.]+$/, "").trim() || "archivo";
}

export function descargar(datos: Blob | Uint8Array, nombre: string, tipo = "application/pdf") {
  const blob = datos instanceof Blob ? datos : new Blob([datos as BlobPart], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Varios archivos en un .zip (sin volver a comprimir: PDF y JPG ya vienen comprimidos). */
export async function zip(archivos: { nombre: string; datos: Blob | Uint8Array }[]): Promise<Blob> {
  const entradas: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const a of archivos) {
    const bytes = a.datos instanceof Blob ? new Uint8Array(await a.datos.arrayBuffer()) : a.datos;
    entradas[a.nombre] = [bytes, { level: 0 }];
  }
  return new Blob([zipSync(entradas) as BlobPart], { type: "application/zip" });
}

export function textoPeso(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("es-AR", { maximumFractionDigits: 1 })} MB`;
}

/** Lo que se soltó en la portada, para la herramienta que eligieron (vive mientras no se recargue la página). */
let pendientes: File[] = [];
export function dejarArchivos(archivos: File[]) {
  pendientes = archivos;
}
export function verArchivos(): File[] {
  return pendientes;
}
export function olvidarArchivos() {
  pendientes = [];
}
