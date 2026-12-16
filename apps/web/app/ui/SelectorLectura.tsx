"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, LayoutTemplate, Package, Plus, Receipt, type LucideIcon } from "lucide-react";
import { nombreTipo, type PlantillaCliente } from "@/lib/plantillas";

interface Opcion {
  /** null = Factura, la lectura común sin plantilla. */
  id: string | null;
  nombre: string;
  detalle: string;
  Icono: LucideIcon;
  propia: boolean;
}

const FACTURA: Opcion = { id: null, nombre: "Factura", detalle: "CUIT, importes, IVA por alícuota y CAE.", Icono: Receipt, propia: false };

function detallePropia(p: PlantillaCliente): string {
  const que = p.cuitsEmisor.length
    ? "se elige sola por el CUIT"
    : p.campos.length
      ? p.campos.map((c) => c.nombre).join(", ")
      : "sin campos extra";
  return `${nombreTipo(p.tipoDocumento)} · ${que}`;
}

function aOpcion(p: PlantillaCliente): Opcion {
  return p.fija
    ? { id: p.id, nombre: p.nombre, detalle: p.descripcion, Icono: p.tipoDocumento === "remito" ? Package : LayoutTemplate, propia: false }
    : { id: p.id, nombre: p.nombre, detalle: detallePropia(p), Icono: LayoutTemplate, propia: true };
}

const ITEMS = '[role="menuitemradio"],[role="menuitem"]';

/**
 * "Leer como": Factura (la lectura común), las de fábrica (Remito) y debajo las plantillas de la cuenta,
 * cada una con lo que hace. `sobre="tapa"` es el botón de la barra azul (para todo el lote);
 * `sobre="hoja"` es el del cajón de cada comprobante.
 */
export default function SelectorLectura({ plantillas, elegida, onElegir, sobre = "hoja", nota }: {
  plantillas: PlantillaCliente[];
  /** id de la plantilla elegida, o null = Factura. */
  elegida: string | null;
  onElegir: (id: string | null) => void;
  sobre?: "tapa" | "hoja";
  /** Aclaración arriba del menú (en la tapa: a qué comprobantes se aplica). */
  nota?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [arriba, setArriba] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const idGrupo = useId();

  const base = [FACTURA, ...plantillas.filter((p) => p.fija).map(aOpcion)];
  const propias = plantillas.filter((p) => !p.fija).map(aOpcion);
  const actual = [...base, ...propias].find((o) => o.id === elegida) ?? FACTURA;

  const abrir = () => {
    // En el cajón el selector puede quedar al pie: si abajo no entra, el menú abre para arriba.
    const r = boton.current?.getBoundingClientRect();
    if (r && sobre === "hoja") {
      const abajo = window.innerHeight - r.bottom;
      setArriba(abajo < 380 && r.top > abajo);
    } else setArriba(false);
    setAbierto(true);
  };
  const cerrar = (volverAlBoton: boolean) => {
    setAbierto(false);
    if (volverAlBoton) boton.current?.focus();
  };

  // Al abrir, el foco va a la opción elegida. Se cierra al tocar afuera.
  useEffect(() => {
    if (!abierto) return;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const afuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", afuera);
    return () => document.removeEventListener("pointerdown", afuera);
  }, [abierto]);

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cerrar(true);
      return;
    }
    if (e.key === "Tab") {
      setAbierto(false);
      return;
    }
    const items = [...(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const ir = (n: number) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    if (e.key === "ArrowDown") ir(i + 1);
    else if (e.key === "ArrowUp") ir(i - 1);
    else if (e.key === "Home") ir(0);
    else if (e.key === "End") ir(items.length - 1);
  };

  const item = (o: Opcion) => {
    const on = o.id === actual.id;
    return (
      <button
        key={o.id ?? "factura"}
        type="button"
        role="menuitemradio"
        aria-checked={on}
        tabIndex={-1}
        onClick={() => {
          onElegir(o.id);
          cerrar(true);
        }}
        className="flex w-full cursor-pointer items-start gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-elegido focus-visible:bg-elegido focus-visible:outline-none"
      >
        <o.Icono className={`mt-0.5 size-5 shrink-0 ${o.propia ? "text-lapiz" : "text-tapa"}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={`block text-[15px] ${on ? "font-semibold text-tapa" : "font-medium text-tinta"}`}>{o.nombre}</span>
          <span className="block text-[13px] leading-snug text-lapiz">{o.detalle}</span>
        </span>
        {on && <Check className="mt-1 size-4 shrink-0 text-tapa" strokeWidth={2.25} aria-hidden />}
      </button>
    );
  };

  const claseEnlace =
    "inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 transition-colors duration-150 hover:bg-elegido focus-visible:bg-elegido focus-visible:outline-none";

  return (
    <div ref={caja} className="relative">
      <button
        ref={boton}
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => (abierto ? cerrar(false) : abrir())}
        onKeyDown={(e) => {
          if (!abierto && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            abrir();
          }
        }}
        className={
          sobre === "tapa"
            ? `inline-flex h-10 max-w-80 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] pr-3 pl-3.5 text-sm text-white transition-colors duration-150 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                abierto ? "border-white bg-white/10" : "border-tapa-borde"
              }`
            : `flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg border bg-papel px-3 py-1.5 text-left transition-colors duration-150 hover:border-tapa focus-visible:border-tapa focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapa/20 ${
                abierto ? "border-tapa" : "border-renglon"
              }`
        }
      >
        {sobre === "tapa" ? (
          <>
            <span className="shrink-0 text-tapa-clara">Leer como</span>
            <span className="truncate font-semibold">{actual.nombre}</span>
          </>
        ) : (
          <>
            <actual.Icono className={`size-5 shrink-0 ${actual.propia ? "text-lapiz" : "text-tapa"}`} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="sr-only">Leer como: </span>
              <span className="block truncate text-sm font-medium text-tinta">{actual.nombre}</span>
              <span className="block truncate text-xs text-lapiz">{actual.detalle}</span>
            </span>
          </>
        )}
        <ChevronDown className={`size-4 shrink-0 transition-transform duration-200 ${sobre === "hoja" ? "text-tapa" : ""} ${abierto ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {abierto && (
        <div
          ref={menu}
          role="menu"
          aria-label="Leer como"
          onKeyDown={teclas}
          className={`absolute left-0 z-50 overflow-hidden rounded-xl border-[1.5px] border-tapa bg-papel text-tinta ${arriba ? "bottom-full mb-2" : "top-full mt-2"} ${
            sobre === "hoja" ? "right-0" : "w-[23rem] max-w-[calc(100vw-2rem)]"
          }`}
        >
          {nota && <p className="border-b border-renglon px-4 py-2 text-xs leading-snug text-lapiz">{nota}</p>}
          <div className="py-1">{base.map(item)}</div>
          {propias.length > 0 && (
            <div role="group" aria-labelledby={idGrupo} className="border-t border-renglon pb-1">
              <p id={idGrupo} className="px-4 pt-3 pb-1 font-cond text-xs font-bold uppercase tracking-[0.05em] text-tapa">
                Tus plantillas
              </p>
              {propias.map(item)}
            </div>
          )}
          {/* En otra pestaña, para no dejar el lote; al volver, la plantilla nueva ya aparece acá. */}
          <div className="flex items-center justify-between gap-3 border-t border-renglon px-1.5 py-1">
            <a role="menuitem" tabIndex={-1} href="/plantillas/nueva" target="_blank" rel="noopener" className={`${claseEnlace} text-sm font-semibold text-tapa`}>
              <Plus className="size-4" aria-hidden />
              Armar una plantilla
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
            {propias.length > 0 && (
              <a role="menuitem" tabIndex={-1} href="/configuracion#plantillas" target="_blank" rel="noopener" className={`${claseEnlace} text-[13px] text-lapiz underline underline-offset-4 hover:text-tinta`}>
                Ver todas
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
