"use client";

import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { Esquina } from "./libreta";
import { esOtroDocumento } from "@lector/core/schema";
import { soloArticulos, totalUnidades } from "@lector/core/remito";

const fmtCantidad = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 3 });
import { TIPO_TXT, fmtCuit, fmtNum, marcaDe, nombreFila, numeroComprobante, paginasTxt, type Fila } from "./comun";

export type Filtro = "todos" | "revisar" | "sin_leer" | "error";

const FILTROS: { id: Filtro; txt: string }[] = [
  { id: "todos", txt: "Todos" },
  { id: "revisar", txt: "Para revisar" },
  { id: "sin_leer", txt: "Sin leer" },
  { id: "error", txt: "No se pudieron leer" },
];

/** ¿El comprobante entra en el filtro y en la búsqueda? */
export function pasaFiltro(f: Fila, filtro: Filtro, busqueda: string): boolean {
  const m = marcaDe(f).marca;
  if (filtro === "revisar" && m !== "revisar") return false;
  if (filtro === "sin_leer" && m !== "sin_leer") return false;
  if (filtro === "error" && m !== "error") return false;
  const q = busqueda.trim().toLowerCase();
  if (!q) return true;
  const fa = f.res?.factura;
  const soloDigitos = q.replace(/\D/g, "");
  const texto = [f.archivo.name, fa?.documento, fa?.emisor.razonSocial, fa?.receptor.razonSocial, ...(fa?.datos ?? []).map((d) => d.valor)].filter(Boolean).join(" ").toLowerCase();
  if (texto.includes(q)) return true;
  if (!soloDigitos) return false;
  const numeros = [fa?.emisor.idFiscal, fa?.receptor.idFiscal, numeroComprobante(fa?.puntoVenta ?? null, fa?.numero ?? null)].filter(Boolean).join(" ").replace(/\D/g, "");
  return numeros.includes(soloDigitos);
}

export function contarFiltros(filas: Fila[]): Record<Filtro, number> {
  const c: Record<Filtro, number> = { todos: filas.length, revisar: 0, sin_leer: 0, error: 0 };
  for (const f of filas) {
    const m = marcaDe(f).marca;
    if (m === "revisar" || m === "sin_leer" || m === "error") c[m]++;
  }
  return c;
}

const fecha = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "—");
const importe = (n: number | null | undefined, moneda?: string | null) => fmtNum(n, moneda && moneda !== "ARS" ? moneda : null);

/** La planilla: un renglón por comprobante, con la libreta de la app (margen rojo, raya celeste). */
export default function ListaDocumentos({
  filas,
  numeros,
  total,
  seleccionada,
  onSeleccionar,
  filtro,
  onFiltro,
  busqueda,
  onBusqueda,
  conteo,
  angosta,
}: {
  filas: Fila[];
  /** Número de orden de cada comprobante en el lote (no cambia al filtrar). */
  numeros: Map<string, number>;
  total: number;
  seleccionada: string | null;
  onSeleccionar: (id: string) => void;
  filtro: Filtro;
  onFiltro: (f: Filtro) => void;
  busqueda: string;
  onBusqueda: (q: string) => void;
  conteo: Record<Filtro, number>;
  /** El cajón está abierto: la planilla muestra menos columnas. */
  angosta: boolean;
}) {
  // Angosta (teléfono o cajón abierto): el estado va debajo del importe, como en la app.
  const cols = angosta
    ? "grid-cols-[64px_minmax(0,1fr)_auto] @2xl:grid-cols-[64px_minmax(0,1fr)_108px_96px_120px_100px]"
    : "grid-cols-[64px_minmax(0,1fr)_auto] @3xl:grid-cols-[64px_minmax(0,1fr)_96px_128px_112px_136px_112px]";
  const anchos: Anchos = angosta
    ? { extra: "hidden @2xl:block", fecha: "hidden", estado: "hidden @2xl:flex", estadoAbajo: "@2xl:hidden" }
    : { extra: "hidden @3xl:block", fecha: "hidden @3xl:block", estado: "hidden @3xl:flex", estadoAbajo: "@3xl:hidden" };

  return (
    <section aria-label="Comprobantes" className="@container con-margen flex min-h-0 flex-col bg-hoja">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-renglon py-3 pl-20 pr-4">
        <label className="relative w-full max-w-80">
          <span className="sr-only">Buscar</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-lapiz" aria-hidden />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => onBusqueda(e.target.value)}
            placeholder="Buscar"
            title="Buscá por nombre, proveedor, CUIT o número"
            className="h-10 w-full rounded-lg border border-renglon bg-papel pr-3 pl-9 text-sm text-tinta placeholder:text-lapiz focus-visible:border-tapa focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapa/20"
          />
        </label>
        <div role="group" aria-label="Filtrar" className="flex flex-wrap gap-1.5">
          {FILTROS.map((x) => {
            const n = conteo[x.id];
            if (x.id !== "todos" && n === 0 && filtro !== x.id) return null;
            const on = filtro === x.id;
            return (
              <button
                key={x.id}
                onClick={() => onFiltro(x.id)}
                aria-pressed={on}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa ${
                  on ? "border-[1.5px] border-tapa bg-papel font-semibold text-tapa" : "border-renglon bg-papel text-lapiz hover:border-tapa hover:text-tapa"
                }`}
              >
                {x.txt}
                <span className="tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto max-lg:max-h-[70dvh]">
        <div aria-hidden className={`sticky top-0 z-[2] grid h-9 items-center border-b border-renglon bg-hoja pr-4 font-cond text-xs font-bold uppercase tracking-[0.05em] text-tapa ${cols}`}>
          <span className="pl-4">N°</span>
          <span className="pl-4">Documento</span>
          <span className={`text-right ${anchos.fecha}`}>Fecha</span>
          <span className={`text-right ${anchos.extra}`}>Neto</span>
          <span className={`text-right ${anchos.extra}`}>IVA</span>
          <span className="text-right">Total</span>
          <span className={`justify-end ${anchos.estado}`}>Estado</span>
        </div>
        <ul aria-label="Comprobantes del lote">
          {filas.map((f) => (
            <li key={f.id}>
              <Renglon fila={f} numero={numeros.get(f.id) ?? 0} activa={f.id === seleccionada} onClick={() => onSeleccionar(f.id)} cols={cols} anchos={anchos} />
            </li>
          ))}
        </ul>
        {filas.length === 0 && (
          <div className="py-12 pl-20 pr-4">
            <p className="font-cond text-lg font-bold uppercase text-tapa">Nada con ese filtro</p>
            <p className="mt-1 text-sm text-lapiz">
              {total} {total === 1 ? "comprobante" : "comprobantes"} en el lote.{" "}
              <button
                onClick={() => {
                  onFiltro("todos");
                  onBusqueda("");
                }}
                className="inline-flex items-center gap-1 rounded font-medium text-tapa underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-tapa"
              >
                <X className="size-3.5" aria-hidden />
                Ver todos
              </button>
            </p>
          </div>
        )}
      </div>
      <p className="hidden shrink-0 border-t border-renglon py-2 pl-20 text-xs text-lapiz lg:block">
        <kbd className="rounded border border-renglon bg-papel px-1 font-sans">↑</kbd> <kbd className="rounded border border-renglon bg-papel px-1 font-sans">↓</kbd> para moverte entre comprobantes
      </p>
    </section>
  );
}

type Anchos = { extra: string; fecha: string; estado: string; estadoAbajo: string };

function Renglon({ fila, numero, activa, onClick, cols, anchos }: { fila: Fila; numero: number; activa: boolean; onClick: () => void; cols: string; anchos: Anchos }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (activa) ref.current?.scrollIntoView({ block: "nearest" });
  }, [activa]);
  const leida = fila.res?.factura;
  // Un CV o un contrato: el renglón muestra qué es y sus primeros datos, sin importes.
  const otro = leida && esOtroDocumento(leida) ? leida : null;
  const f = otro ? undefined : leida;
  const { marca, txt, cls } = marcaDe(fila);
  const iva = f?.iva.length ? f.iva.reduce((s, a) => s + a.importe, 0) : null;
  // Un remito leído para controlar stock: solo artículos, sin número ni proveedor.
  const remito = f && f.documento === "Remito" && soloArticulos(f) ? f : null;
  const titulo = remito
    ? "Remito"
    : otro
    ? otro.documento || "Documento"
    : f
    ? `${TIPO_TXT[f.tipoDocumento] ?? "Comprobante"}${f.letra && f.letra !== "otro" ? ` ${f.letra}` : ""} ${numeroComprobante(f.puntoVenta, f.numero) ?? ""}`.trim()
    : nombreFila(fila);
  const detalle = remito
    ? `${remito.items.length} ${remito.items.length === 1 ? "artículo" : "artículos"} · ${fmtCantidad(totalUnidades(remito.items))} unidades`
    : otro
    ? (otro.datos ?? []).slice(0, 2).map((d) => d.valor).join(" · ") || fila.archivo.name
    : f
    ? [f.emisor.razonSocial, fmtCuit(f.emisor.idFiscal)].filter(Boolean).join(" · ") || "Sin proveedor"
    : (fila.progreso ?? (fila.paginas?.length ? `${fila.paginas.length} ${fila.paginas.length === 1 ? "página" : "páginas"}` : fila.archivo.name));

  return (
    <button
      ref={ref}
      onClick={onClick}
      aria-current={activa ? "true" : undefined}
      className={`grid min-h-16 w-full items-center border-b border-renglon pr-4 text-left tabular-nums transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa ${cols} ${
        activa ? "bg-elegido" : "hover:bg-elegido/60"
      }`}
    >
      <span className="pl-4 text-xs text-lapiz">{numero}</span>
      <span className="min-w-0 py-2.5 pl-4 pr-3">
        <span className={`block truncate text-[15px] font-medium ${leida ? "text-tinta" : "text-lapiz"}`}>{titulo}</span>
        <span className="block truncate text-[13px] text-lapiz">
          {detalle}
          {f && fila.paginasOrigen ? ` · ${paginasTxt(fila.paginasOrigen)}` : ""}
        </span>
      </span>
      <span className={`text-right text-sm ${anchos.fecha}`}>{f ? fecha(f.fechaEmision) : ""}</span>
      <span className={`text-right text-sm ${anchos.extra}`}>{f ? importe(f.netoGravado, f.moneda) : ""}</span>
      <span className={`text-right text-sm ${anchos.extra}`}>{f ? importe(iva, f.moneda) : ""}</span>
      <span className="flex flex-col items-end gap-0.5 text-right">
        {f && <span className={`text-base font-medium ${marca === "revisar" ? "doble-raya" : ""}`}>{importe(f.total, f.moneda)}</span>}
        <span className={`${anchos.estadoAbajo} flex items-center gap-1.5 text-xs font-medium ${cls}`}>
          {marca === "leyendo" && <Esquina />}
          {txt}
        </span>
      </span>
      <span className={`${anchos.estado} items-center justify-end gap-1.5 text-xs font-medium ${cls}`}>
        {marca === "leyendo" && <Esquina />}
        {txt}
      </span>
    </button>
  );
}
