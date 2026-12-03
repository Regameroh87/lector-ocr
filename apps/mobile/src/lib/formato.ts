import type { Documento } from "./almacen";
import type { Factura } from "./tipos";

export function importe(n: number | null | undefined, moneda?: string | null): string {
  if (n === null || n === undefined) return "—";
  const txt = n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda && moneda !== "ARS" ? `${moneda} ${txt}` : `$ ${txt}`;
}

export function numeroComprobante(f: Factura): string | null {
  if (f.puntoVenta === null && f.numero === null) return null;
  const pv = String(f.puntoVenta ?? 0).padStart(5, "0");
  const nro = String(f.numero ?? 0).padStart(8, "0");
  return `${f.letra && f.letra !== "otro" ? f.letra + " " : ""}${pv}-${nro}`;
}

/** Título corto para la lista: quién lo emitió, o el tipo si todavía no se leyó. */
export function tituloDocumento(d: Documento): string {
  const f = d.resultado?.factura;
  return f?.emisor.razonSocial ?? d.tipo.nombre;
}

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "";
  const [a, m, dia] = iso.slice(0, 10).split("-");
  return dia && m && a ? `${dia}/${m}/${a}` : iso;
}
