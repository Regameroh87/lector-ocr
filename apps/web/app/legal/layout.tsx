import Link from "next/link";
import { Roboto, Roboto_Condensed } from "next/font/google";
import { CONTACTO_EMAIL, RESPONSABLE } from "@/lib/legal";

// Mismo mundo que la app: tapa azul de cuaderno arriba y abajo, hoja fría con el margen rojo.
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-roboto" });
const condensada = Roboto_Condensed({ subsets: ["latin"], weight: ["700"], variable: "--font-condensada" });

const enlaceTapa =
  "rounded-sm px-1 py-0.5 text-[#dbe4ff] underline-offset-4 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/** El logo de la tapa de la app (MarcaBarquito en apps/mobile/src/ui/origami.tsx): casco rayado con margen rojo y vela. */
function MarcaBarquito() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden className="shrink-0">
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

export default function LayoutLegal({ children }: LayoutProps<"/legal">) {
  return (
    <div
      className={`${roboto.variable} ${condensada.variable} flex flex-1 flex-col bg-[#f6f8fb] font-[family-name:var(--font-roboto)] text-[#1c2333] selection:bg-[#1f3a93] selection:text-white`}
    >
      <header className="bg-[#1f3a93] text-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-5">
          <Link
            href="/legal/privacidad"
            className="flex items-center gap-2 rounded-sm font-[family-name:var(--font-condensada)] text-2xl font-bold tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <MarcaBarquito />
            Papelito
          </Link>
          <nav aria-label="Páginas legales" className="flex gap-3 text-sm font-medium sm:gap-5">
            <Link href="/legal/privacidad" className={enlaceTapa}>
              Privacidad
            </Link>
            <Link href="/legal/eliminar-cuenta" className={enlaceTapa}>
              Eliminar cuenta
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <div className="relative mx-auto max-w-3xl px-5 pt-10 pb-16 sm:pt-14 sm:pb-20">
          {/* El margen rojo del cuaderno */}
          <span aria-hidden className="absolute inset-y-0 left-[26px] w-0.5 bg-[#d6453b]/75 sm:left-[38px]" />
          <article
            className={[
              "relative max-w-[68ch] pl-6 text-base leading-[1.7] sm:pl-12",
              "[&_h1]:font-[family-name:var(--font-condensada)] [&_h1]:text-[2rem] [&_h1]:leading-[1.1] [&_h1]:font-bold [&_h1]:tracking-[-0.01em] [&_h1]:text-balance sm:[&_h1]:text-[2.5rem]",
              "[&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:font-[family-name:var(--font-condensada)] [&_h2]:text-[15px] [&_h2]:font-bold [&_h2]:tracking-[0.05em] [&_h2]:text-[#1f3a93] [&_h2]:uppercase",
              "[&_p]:mt-3 [&_ul]:mt-3 [&_ol]:mt-3",
              "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mt-2 [&_li]:pl-1 [&_li]:marker:text-[#5f6779]",
              "[&_strong]:font-medium [&_strong]:text-[#1c2333]",
              "[&_a]:font-medium [&_a]:text-[#1f3a93] [&_a]:underline [&_a]:decoration-[#1f3a93]/40 [&_a]:underline-offset-[3px] hover:[&_a]:decoration-[#1f3a93]",
              "[&_a]:rounded-sm focus-visible:[&_a]:outline-2 focus-visible:[&_a]:outline-offset-2 focus-visible:[&_a]:outline-[#1f3a93]",
            ].join(" ")}
          >
            {children}
          </article>
        </div>
      </main>

      <footer className="bg-[#1f3a93] text-sm text-[#dbe4ff]">
        <div className="mx-auto flex max-w-3xl flex-col gap-1 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p>Papelito · {RESPONSABLE}</p>
          <a href={`mailto:${CONTACTO_EMAIL}`} className={`${enlaceTapa} -mx-1 self-start`}>
            {CONTACTO_EMAIL}
          </a>
        </div>
      </footer>
    </div>
  );
}
