import type { Documento } from "./almacen";
import type { Factura } from "./tipos";

export function importe(n: number | null | undefined, moneda?: string | null): string {
  if (n === null || n === undefined) return "—";
  const txt = n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda && moneda !== "ARS" ? `${moneda} ${txt}` : `$ ${txt}`;
}

/** Para Caja: sin ",00" cuando son pesos justos ("$ 15.000", "US$ 1.200,50"). */
export function plata(n: number | null, moneda: "ARS" | "USD" = "ARS"): string {
  if (n === null) return "Sin importe";
  const justo = Number.isInteger(n);
  const txt = Math.abs(n).toLocaleString("es-AR", { minimumFractionDigits: justo ? 0 : 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "−" : ""}${moneda === "USD" ? "US$" : "$"} ${txt}`;
}

export function numeroComprobante(f: Factura): string | null {
  if (f.puntoVenta === null && f.numero === null) return null;
  const pv = String(f.puntoVenta ?? 0).padStart(5, "0");
  const nro = String(f.numero ?? 0).padStart(8, "0");
  return `${f.letra && f.letra !== "otro" ? f.letra + " " : ""}${pv}-${nro}`;
}

const dos = (n: number) => String(n).padStart(2, "0");

/** "Escaneo 05/12 16:40": el nombre de un papel que todavía no tiene otro. */
export function nombreAutomatico(creadoEn: string): string {
  const f = new Date(creadoEn);
  return `Escaneo ${dos(f.getDate())}/${dos(f.getMonth() + 1)} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

/**
 * Cómo se llama el documento: el nombre que le puso el usuario; si no, "Proveedor · Número"
 * cuando ya se leyó; si no, el automático.
 */
export function titulo(d: Documento): string {
  if (d.nombre) return d.nombre;
  const f = d.resultado?.factura;
  const numero = f ? numeroComprobante(f) : null;
  const quien = f?.emisor.razonSocial;
  if (quien && numero) return `${quien} · ${numero}`;
  if (quien || numero) return (quien ?? numero)!;
  return nombreAutomatico(d.creadoEn);
}

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "";
  const [a, m, dia] = iso.slice(0, 10).split("-");
  return dia && m && a ? `${dia}/${m}/${a}` : iso;
}
