// Pie y piezas de las páginas públicas (portada y herramientas PDF). La tapa es la misma de toda la web (Tapa.tsx).
import Link from "next/link";
import { Plus } from "lucide-react";
import { HERRAMIENTAS } from "@/lib/herramientas/catalogo";
import { CONTACTO_EMAIL } from "@/lib/legal";
import { MarcaBarquito } from "./libreta";

export const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.lectorocr.mobile";
export const APP_STORE = "https://apps.apple.com/ar/app/papelito/id6846379199";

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
              <Link href="/#facturas" className={claseLinkPie}>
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
