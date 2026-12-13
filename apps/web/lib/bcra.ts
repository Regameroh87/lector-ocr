import "server-only";
import { cacheLife } from "next/cache";
import type { InformeLibrador } from "@lector/core/cheque";
import { normalizarDenuncia, normalizarDeudas, normalizarHistoria, normalizarRechazados, type RespDenunciado, type RespDeudas, type RespRechazados } from "./bcra-datos";

// API pública del BCRA (sin clave). Limita por IP, así que cada consulta se cachea unas horas:
// los bancos informan una vez por mes y los rechazos una vez por día.
const BASE = "https://api.bcra.gob.ar";
const TIMEOUT_MS = 12_000;

class ErrorBcra extends Error {}

/** GET con timeout. null si el BCRA no tiene datos (404); lanza si falla (así no se cachea el error). */
async function pedir<T>(ruta: string): Promise<T | null> {
  const res = await fetch(`${BASE}/${ruta}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new ErrorBcra(`El BCRA respondió ${res.status}`);
  const json = (await res.json()) as { results?: T };
  return json.results ?? null;
}

async function deudas(cuit: string) {
  "use cache";
  cacheLife("hours");
  return pedir<RespDeudas>(`CentralDeDeudores/v1.0/Deudas/${cuit}`);
}

async function historicas(cuit: string) {
  "use cache";
  cacheLife("hours");
  return pedir<RespDeudas>(`CentralDeDeudores/v1.0/Deudas/Historicas/${cuit}`);
}

async function rechazados(cuit: string) {
  "use cache";
  cacheLife("hours");
  return pedir<RespRechazados>(`CentralDeDeudores/v1.0/Deudas/ChequesRechazados/${cuit}`);
}

async function denunciado(codigoBanco: number, numero: number) {
  "use cache";
  cacheLife("hours");
  return pedir<RespDenunciado>(`cheques/v1.0/denunciados/${codigoBanco}/${numero}`);
}

/** Las cuatro consultas en paralelo. Si una falla, el informe sale igual y la anota en `faltan`. */
export async function informeLibrador(cuit: string, cheque?: { codigoBanco: number; numero: number } | null): Promise<InformeLibrador> {
  const [d, h, r, den] = await Promise.allSettled([
    deudas(cuit),
    historicas(cuit),
    rechazados(cuit),
    cheque ? denunciado(cheque.codigoBanco, cheque.numero) : Promise.resolve(undefined),
  ]);
  const faltan: InformeLibrador["faltan"] = [];
  const valor = <T,>(x: PromiseSettledResult<T>, parte: InformeLibrador["faltan"][number]): T | null => {
    if (x.status === "fulfilled") return x.value;
    console.error(`[bcra] ${parte}`, x.reason);
    faltan.push(parte);
    return null;
  };
  const rd = valor(d, "deudas");
  const rh = valor(h, "historia");
  const rr = valor(r, "rechazados");
  const rden = cheque ? valor(den, "denuncia") : null;
  if (faltan.length === (cheque ? 4 : 3)) throw new ErrorBcra("No pudimos consultar al Banco Central. Probá de nuevo en un rato.");

  const { deudas: lista, periodo } = normalizarDeudas(rd);
  return {
    cuit,
    denominacion: rd?.denominacion ?? rh?.denominacion ?? rr?.denominacion ?? null,
    periodo,
    deudas: lista,
    historia: normalizarHistoria(rh),
    rechazados: normalizarRechazados(rr),
    denuncia: cheque && !faltan.includes("denuncia") ? normalizarDenuncia(rden as RespDenunciado | null, cheque.numero) : null,
    faltan,
    consultadoEn: new Date().toISOString(),
  };
}

export { ErrorBcra };
