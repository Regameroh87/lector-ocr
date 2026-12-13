import type { ChequeRechazado, DeudaBanco, Denuncia, MesHistoria } from "@lector/core/cheque";

// Respuestas crudas de la API del BCRA y su traducción al informe (sin red: se testea).

export interface RespDeudas {
  denominacion?: string;
  periodos?: {
    periodo: string;
    entidades: { entidad: string; situacion: number; monto: number; diasAtrasoPago?: number; enRevision?: boolean; procesoJud?: boolean }[];
  }[];
}

export interface RespRechazados {
  denominacion?: string;
  causales?: {
    causal: string;
    entidades: { entidad: number; detalle: { nroCheque: number; fechaRechazo: string; monto: number; fechaPago: string | null; fechaPagoMulta: string | null }[] }[];
  }[];
}

export interface RespDenunciado {
  numeroCheque: number;
  denunciado: boolean;
  denominacionEntidad?: string;
  detalles?: Record<string, unknown>[];
}

/** El BCRA informa los montos de deuda en miles de pesos. */
const MILES = 1000;

export function normalizarDeudas(r: RespDeudas | null): { deudas: DeudaBanco[]; periodo: string | null } {
  const p = r?.periodos?.[0];
  if (!p) return { deudas: [], periodo: null };
  const deudas = p.entidades
    .map((e) => ({
      entidad: e.entidad,
      situacion: e.situacion,
      monto: e.monto * MILES,
      diasAtraso: e.diasAtrasoPago ?? 0,
      enRevision: !!e.enRevision,
      procesoJudicial: !!e.procesoJud,
    }))
    .sort((a, b) => b.situacion - a.situacion || b.monto - a.monto);
  return { deudas, periodo: p.periodo };
}

export function normalizarHistoria(r: RespDeudas | null): MesHistoria[] {
  return (r?.periodos ?? [])
    .map((p) => ({
      periodo: p.periodo,
      situacion: p.entidades.reduce((a, e) => Math.max(a, e.situacion), 0),
      monto: p.entidades.reduce((a, e) => a + e.monto, 0) * MILES,
    }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo));
}

export function normalizarRechazados(r: RespRechazados | null): ChequeRechazado[] {
  const lista: ChequeRechazado[] = [];
  for (const c of r?.causales ?? [])
    for (const e of c.entidades)
      for (const d of e.detalle)
        lista.push({ numero: d.nroCheque, causal: c.causal, fechaRechazo: d.fechaRechazo, monto: d.monto, fechaPago: d.fechaPago, multaPaga: !!d.fechaPagoMulta });
  return lista.sort((a, b) => b.fechaRechazo.localeCompare(a.fechaRechazo));
}

export function normalizarDenuncia(r: RespDenunciado | null, numero: number): Denuncia {
  const detalle = (r?.detalles ?? [])
    .map((d) => Object.values(d).filter((v) => typeof v === "string" && v.trim()).join(" · "))
    .filter(Boolean);
  return { numero, banco: r?.denominacionEntidad ?? null, denunciado: !!r?.denunciado, detalle };
}

