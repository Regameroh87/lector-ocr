// Caja: gastos e ingresos que se dictan, se escriben o salen de una factura leída.
// El servidor (/api/movimientos) entiende el audio o el texto; los movimientos se guardan solo en el teléfono.
import { z } from "zod";
import type { Uso } from "./types";

/** Más que esto no se graba ni se lee. */
export const MAX_SEGUNDOS_AUDIO = 120;
export const MAX_BYTES_AUDIO = 4 * 1024 * 1024;
export const MAX_TEXTO_MOVIMIENTO = 1000;

export const CATEGORIAS_GASTO = ["Mercadería", "Comida", "Transporte", "Servicios", "Alquiler", "Sueldos", "Impuestos", "Salud", "Hogar", "Salidas", "Otros"] as const;
export const CATEGORIAS_INGRESO = ["Ventas", "Cobros", "Sueldo", "Otros"] as const;
const CATEGORIAS = [...new Set<string>([...CATEGORIAS_GASTO, ...CATEGORIAS_INGRESO])] as [string, ...string[]];

export type TipoMovimiento = "gasto" | "ingreso";
export type Moneda = "ARS" | "USD";

export function categoriasDe(tipo: TipoMovimiento): readonly string[] {
  return tipo === "gasto" ? CATEGORIAS_GASTO : CATEGORIAS_INGRESO;
}

/** Un movimiento tal como lo entiende el modelo. */
export const MovimientoLeido = z.object({
  tipo: z.enum(["gasto", "ingreso"]).describe("gasto = salió plata; ingreso = entró plata"),
  monto: z.number().nullable().describe("Importe como número, sin signo; null si no se dijo o no se entiende"),
  moneda: z.enum(["ARS", "USD"]).describe("ARS salvo que diga dólares"),
  fecha: z.string().nullable().describe("YYYY-MM-DD; null si no dice cuándo fue"),
  categoria: z.enum(CATEGORIAS),
  detalle: z.string().describe("En qué se gastó o de quién se cobró, en pocas palabras"),
});
export type MovimientoLeido = z.infer<typeof MovimientoLeido>;

/** Lo que se le pide al modelo. */
export const LecturaMovimientos = z.object({
  texto: z.string().describe("Lo que se dijo, tal cual"),
  movimientos: z.array(MovimientoLeido),
});
export type LecturaMovimientos = z.infer<typeof LecturaMovimientos>;

/** Un movimiento ya revisado: siempre con fecha, y con una categoría de su tipo. */
export interface MovimientoListo extends Omit<MovimientoLeido, "fecha"> {
  fecha: string;
}

/** Lo que devuelve POST /api/movimientos. */
export interface RespuestaMovimientos {
  texto: string;
  movimientos: MovimientoListo[];
  uso: Uso;
}

/** ¿Es un día que existe, escrito YYYY-MM-DD? */
export function esFecha(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Centavos exactos y sin signo; null si no es un importe. */
export function limpiarMonto(n: number | null): number | null {
  if (n == null || !Number.isFinite(n)) return null;
  const m = Math.round(Math.abs(n) * 100) / 100;
  return m > 0 ? m : null;
}

/** Deja prolijo lo que devolvió el modelo. `hoy` es el día del teléfono (el servidor está en otro huso). */
export function normalizarMovimientos(leidos: MovimientoLeido[], hoy: string): MovimientoListo[] {
  return leidos
    .map((m) => ({
      ...m,
      monto: limpiarMonto(m.monto),
      fecha: esFecha(m.fecha) ? m.fecha : hoy,
      categoria: categoriasDe(m.tipo).includes(m.categoria) ? m.categoria : "Otros",
      detalle: m.detalle.trim().slice(0, 120),
    }))
    // Sin importe ni detalle no hay nada que anotar.
    .filter((m) => m.monto !== null || m.detalle);
}

/** "15.000", "15.000,50", "1500.5" o "$ 1.500" → número. null si no es un importe. */
export function leerImporte(texto: string): number | null {
  const s = texto.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  let limpio: string;
  if (s.includes(",")) limpio = s.replace(/\./g, "").replace(",", ".");
  // Sin coma, los puntos son de miles si separan grupos de tres.
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) limpio = s.replace(/\./g, "");
  else limpio = s;
  return /^\d*\.?\d*$/.test(limpio) ? limpiarMonto(Number(limpio)) : null;
}

export interface Totales {
  entro: number;
  salio: number;
  saldo: number;
}

const centavos = (n: number) => Math.round(n * 100);

/** Entró, salió y saldo de una moneda. Los que no tienen importe no suman. */
export function totalesDe(movs: Pick<MovimientoListo, "tipo" | "monto" | "moneda">[], moneda: Moneda): Totales {
  let entro = 0;
  let salio = 0;
  for (const m of movs) {
    if (m.moneda !== moneda || m.monto == null) continue;
    if (m.tipo === "ingreso") entro += centavos(m.monto);
    else salio += centavos(m.monto);
  }
  return { entro: entro / 100, salio: salio / 100, saldo: (entro - salio) / 100 };
}

/** Total por categoría de un tipo, de mayor a menor. */
export function porCategoria(movs: Pick<MovimientoListo, "tipo" | "monto" | "moneda" | "categoria">[], tipo: TipoMovimiento, moneda: Moneda): { categoria: string; total: number }[] {
  const suma = new Map<string, number>();
  for (const m of movs) if (m.tipo === tipo && m.moneda === moneda && m.monto != null) suma.set(m.categoria, (suma.get(m.categoria) ?? 0) + centavos(m.monto));
  return [...suma].map(([categoria, c]) => ({ categoria, total: c / 100 })).sort((a, b) => b.total - a.total);
}
