import { File } from "expo-file-system";
import { API_URL, MODELO } from "./config";
import type { PlantillaServidor, RespuestaExtraccion, TipoElegido } from "./tipos";
import type { SenalesPagina } from "@lector/core/segmentar";

export type ObtenerToken = () => Promise<string | null>;

async function pedir<T>(ruta: string, getToken: ObtenerToken, init?: RequestInit): Promise<T> {
  const token = await getToken();
  let r: Response;
  try {
    r = await fetch(`${API_URL}${ruta}`, {
      ...init,
      headers: { ...(init?.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch (e) {
    console.warn("[api]", ruta, e);
    throw new Error(`No se pudo conectar con el servidor (${API_URL}): ${e instanceof Error ? e.message : String(e)}`);
  }
  const texto = await r.text();
  let json: unknown = null;
  try {
    json = JSON.parse(texto);
  } catch {
    // respuesta no JSON (p. ej. HTML de error)
  }
  if (!r.ok) {
    const msg = (json as { error?: string } | null)?.error;
    if (r.status === 413) throw new Error("Las páginas pesan demasiado");
    throw new Error(msg ?? `Error del servidor (HTTP ${r.status})`);
  }
  return json as T;
}

/** Adjunta una imagen al FormData. El fetch global de Expo (expo/fetch) no acepta partes `{ uri }`
 * de React Native: hace falta un Blob, y el File de expo-file-system lo es. */
function adjuntar(fd: FormData, campo: string, uri: string, nombre: string) {
  fd.append(campo, new File(uri) as unknown as Blob, nombre);
}

export function listarPlantillas(getToken: ObtenerToken) {
  return pedir<PlantillaServidor[]>("/api/plantillas", getToken);
}

export async function segmentar(paginas: string[], getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("modelo", MODELO);
  paginas.forEach((uri, i) => adjuntar(fd, "imagenes", uri, `pagina-${i + 1}.jpg`));
  return pedir<{ senales: SenalesPagina[]; costoUsd: number }>("/api/segmentar", getToken, { method: "POST", body: fd });
}

export async function extraer(paginas: string[], tipo: TipoElegido, qr: string | null, getToken: ObtenerToken) {
  const fd = new FormData();
  fd.append("modelo", MODELO);
  if (qr) fd.append("qr", qr);
  if (tipo.plantilla) fd.append("plantilla", JSON.stringify(tipo.plantilla));
  if (tipo.campos.length) fd.append("campos", JSON.stringify(tipo.campos));
  paginas.forEach((uri, i) => adjuntar(fd, "imagenes", uri, `pagina-${i + 1}.jpg`));
  return pedir<RespuestaExtraccion>("/api/extract", getToken, { method: "POST", body: fd });
}
