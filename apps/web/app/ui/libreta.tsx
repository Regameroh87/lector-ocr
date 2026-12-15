// Piezas de "La libreta del almacén" para la web (mismo mundo que apps/mobile/src/ui/libreta.tsx).
// Una pantalla nueva se arma con estas piezas, no con estilos sueltos.
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import MostrarSeccionActiva from "./MostrarSeccionActiva";

/** El barquito de papel de la marca (mismo dibujo que `MarcaBarquito` de la app). */
export function MarcaBarquito({ tam = 28 }: { tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <defs>
        <clipPath id="casco-barquito">
          <path d="M2.5 17.5h27l-5.5 9H8z" />
        </clipPath>
      </defs>
      <path d="M2.5 17.5h27l-5.5 9H8z" fill="#f6f8fb" />
      <g clipPath="url(#casco-barquito)">
        <path d="M0 21h32M0 24.5h32" stroke="#c9d8ee" strokeWidth={1.1} />
        <path d="M7 17v10" stroke="#d6453b" strokeWidth={1.4} />
      </g>
      <path d="M9.5 17.5 16 4.5l6.5 13z" fill="#dbe4ff" />
      <path d="M16 4.5v13" stroke="#c9d8ee" strokeWidth={0.9} />
      <path d="M5 29.5h22" stroke="rgba(255,255,255,0.45)" strokeWidth={1.4} strokeLinecap="round" />
    </svg>
  );
}

/** Esquina doblada: el "cargando" de Papelito. `clara` sobre la tapa, lápiz sobre la hoja. */
export function Esquina({ clara, tam = 14, etiqueta }: { clara?: boolean; tam?: number; etiqueta?: string }) {
  const color = clara ? "#ffffff" : "#5f6779";
  return (
    <svg width={tam} height={tam * 1.2} viewBox="0 0 20 24" role={etiqueta ? "img" : undefined} aria-label={etiqueta} aria-hidden={etiqueta ? undefined : true} className="shrink-0">
      <path d="M2 2h11l5 5v15H2z" fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <path className="esquina-punta" d="M13 2h5v5z" fill={color} />
    </svg>
  );
}

const SECCIONES = [
  { href: "/", txt: "Comprobantes" },
  { href: "/plantillas", txt: "Plantillas" },
  { href: "/cuit", txt: "Consultar CUIT" },
  { href: "/configuracion", txt: "Configuración" },
  { href: "/planes", txt: "Papelito Pro" },
  { href: "/herramientas", txt: "Herramientas PDF" },
] as const;

export type Seccion = (typeof SECCIONES)[number]["href"] | "/admin";

/**
 * La tapa azul del cuaderno: marca, secciones y la cuenta. `children` va a la derecha de las secciones
 * (las acciones de la pantalla); `debajo` es una segunda fila dentro de la tapa.
 */
export function Tapa({ activa, admin, children, debajo }: { activa?: Seccion; admin?: boolean; children?: React.ReactNode; debajo?: React.ReactNode }) {
  const secciones = admin ? [...SECCIONES, { href: "/admin" as const, txt: "Usuarios" }] : SECCIONES;
  return (
    <header className="shrink-0 bg-tapa text-white">
      <div className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
          <MarcaBarquito />
          <span className="font-cond text-2xl font-bold leading-none">Papelito</span>
        </Link>
        {/* En el teléfono las secciones bajan a su propia fila (con scroll); la cuenta queda junto a la marca. */}
        <nav aria-label="Secciones" className="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto pr-4 md:order-none md:w-auto md:pr-0">
          {secciones.map((s) => {
            const on = s.href === activa;
            return (
              <Link
                key={s.href}
                href={s.href}
                aria-current={on ? "page" : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
                  on ? "bg-white/15 font-semibold text-white" : "text-tapa-clara hover:bg-white/10 hover:text-white"
                }`}
              >
                {s.txt}
              </Link>
            );
          })}
          <MostrarSeccionActiva />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {children}
          <span className="ml-1 flex size-9 items-center justify-center rounded-full bg-white/10">
            <UserButton />
          </span>
        </div>
      </div>
      {debajo}
    </header>
  );
}

type Variante = "principal" | "secundario";

const CLASES_TAPA: Record<Variante, string> = {
  principal: "bg-white text-tapa hover:bg-tapa-clara",
  secundario: "border-[1.5px] border-tapa-borde text-white hover:bg-white/10",
};

/** Botón que vive sobre la tapa azul (como los del pie de la app). */
export function claseBotonTapa(variante: Variante = "secundario", extra = "") {
  return `inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 ${CLASES_TAPA[variante]} ${extra}`;
}

const CLASES_HOJA: Record<Variante, string> = {
  principal: "bg-tapa text-white hover:bg-tapa-hondo",
  secundario: "border-[1.5px] border-tapa text-tapa hover:bg-elegido",
};

/** Botón sobre la hoja: azul tapa lleno, o con contorno azul. */
export function claseBoton(variante: Variante = "principal", extra = "") {
  return `inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa disabled:cursor-not-allowed disabled:opacity-50 ${CLASES_HOJA[variante]} ${extra}`;
}

/** Campo de texto o select sobre la hoja. */
export const claseCampo =
  "h-10 w-full rounded-lg border border-renglon bg-papel px-3 text-sm text-tinta placeholder:text-lapiz focus-visible:border-tapa focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapa/20 disabled:opacity-60";

/** Rótulo de cuaderno: condensada en mayúsculas, azul tapa. */
export function Rotulo({ children, como: Como = "h2", className = "", id }: { children: React.ReactNode; como?: "h1" | "h2" | "h3" | "p" | "legend" | "span"; className?: string; id?: string }) {
  return (
    <Como id={id} className={`font-cond text-sm font-bold uppercase tracking-[0.05em] text-tapa ${className}`}>
      {children}
    </Como>
  );
}
