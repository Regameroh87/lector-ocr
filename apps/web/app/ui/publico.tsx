// Tapa y pie de las páginas públicas (portada y herramientas PDF): la misma tapa azul de la app, sin la cuenta.
import Link from "next/link";
import { Plus } from "lucide-react";
import { HERRAMIENTAS } from "@/lib/herramientas/catalogo";
import { CONTACTO_EMAIL } from "@/lib/legal";
import { MarcaBarquito, claseBotonTapa } from "./libreta";

export const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.lectorocr.mobile";
export const APP_STORE = "https://apps.apple.com/ar/app/papelito/id6846379199";

const claseLinkTapa =
  "whitespace-nowrap rounded-lg px-3 py-2 text-sm text-tapa-clara transition-colors duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white";

export function TapaPublica({ activa }: { activa?: "herramientas" }) {
  return (
    <header className="shrink-0 bg-tapa text-white">
      <div className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
          <MarcaBarquito />
          <span className="font-cond text-2xl leading-none font-bold">Papelito</span>
        </Link>
        <nav aria-label="Secciones" className="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto md:order-none md:w-auto">
          <Link href="/herramientas#herramientas" aria-current={activa === "herramientas" ? "page" : undefined} className={`${claseLinkTapa} ${activa === "herramientas" ? "bg-white/15 font-semibold text-white" : ""}`}>
            Herramientas PDF
          </Link>
          <Link href="/herramientas#facturas" className={claseLinkTapa}>
            Leer facturas
          </Link>
          <Link href="/herramientas#app" className={claseLinkTapa}>
            La app
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/sign-up" className={claseBotonTapa("secundario", "hidden sm:inline-flex")}>
            Crear cuenta
          </Link>
          <Link href="/sign-in" className={claseBotonTapa("principal")}>
            Ingresar
          </Link>
        </div>
      </div>
    </header>
  );
}

const claseLinkPie = "rounded-sm text-tapa-clara underline-offset-4 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export function PiePublico() {
  return (
    <footer className="bg-tapa text-sm text-tapa-clara">
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:grid-cols-[1.2fr_1fr_1fr] sm:px-6">
        <div>
          <p className="flex items-center gap-2 font-cond text-xl font-bold text-white">
            <MarcaBarquito tam={24} />
            Papelito
          </p>
          <p className="mt-3 max-w-[34ch] leading-6">Herramientas PDF gratis y lectura de facturas, tickets y remitos argentinos.</p>
        </div>
        <nav aria-label="Herramientas PDF">
          <p className="font-cond text-xs font-bold tracking-[0.05em] text-white uppercase">Herramientas</p>
          <ul className="mt-3 grid gap-2">
            {HERRAMIENTAS.map((h) => (
              <li key={h.slug}>
                <Link href={`/${h.slug}`} className={claseLinkPie}>
                  {h.nombre}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Papelito">
          <p className="font-cond text-xs font-bold tracking-[0.05em] text-white uppercase">Papelito</p>
          <ul className="mt-3 grid gap-2">
            <li>
              <Link href="/herramientas#facturas" className={claseLinkPie}>
                Leer facturas con IA
              </Link>
            </li>
            <li>
              <a href={PLAY_STORE} className={claseLinkPie}>
                App para Android
              </a>
            </li>
            <li>
              <a href={APP_STORE} className={claseLinkPie}>
                App para iPhone
              </a>
            </li>
            <li>
              <Link href="/legal/privacidad" className={claseLinkPie}>
                Privacidad
              </Link>
            </li>
            <li>
              <a href={`mailto:${CONTACTO_EMAIL}`} className={claseLinkPie}>
                {CONTACTO_EMAIL}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

/** Preguntas frecuentes como renglones que se abren (también van en el JSON-LD de cada página). */
export function Preguntas({ lista }: { lista: { p: string; r: string }[] }) {
  return (
    <div className="mt-6 border-t border-renglon">
      {lista.map((q) => (
        <details key={q.p} className="group border-b border-renglon">
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-base font-medium text-tinta focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa [&::-webkit-details-marker]:hidden">
            {q.p}
            <Plus className="size-5 shrink-0 text-tapa transition-transform duration-200 group-open:rotate-45" aria-hidden />
          </summary>
          <p className="max-w-[62ch] pb-5 text-[15px] leading-7 text-lapiz">{q.r}</p>
        </details>
      ))}
    </div>
  );
}
