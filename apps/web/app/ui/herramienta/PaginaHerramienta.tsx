// La página pública de una herramienta PDF: la tapa, la hoja rayada con la herramienta y, abajo, cómo se usa,
// las preguntas y las otras herramientas (texto para quien busca en Google).
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HERRAMIENTAS, porSlug } from "@/lib/herramientas/catalogo";
import { SITIO } from "@/lib/sitio";
import { PiePublico, Preguntas, TapaPublica } from "../publico";
import Herramienta from "./Herramienta";

export function metadataDe(slug: string): Metadata {
  const h = porSlug(slug)!;
  const titulo = `${h.titulo} · Papelito`;
  return {
    title: titulo,
    description: h.descripcion,
    alternates: { canonical: `${SITIO}/${slug}` },
    openGraph: { title: titulo, description: h.descripcion, url: `${SITIO}/${slug}`, type: "website", siteName: "Papelito", locale: "es_AR", images: `${SITIO}/opengraph-image` },
  };
}


export default function PaginaHerramienta({ slug }: { slug: string }) {
  const h = porSlug(slug)!;
  const otras = HERRAMIENTAS.filter((x) => x.slug !== slug);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: `${h.nombre} · Papelito`,
        url: `${SITIO}/${slug}`,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Web",
        inLanguage: "es-AR",
        description: h.descripcion,
        offers: { "@type": "Offer", price: "0", priceCurrency: "ARS" },
      },
      {
        "@type": "FAQPage",
        mainEntity: h.preguntas.map((q) => ({ "@type": "Question", name: q.p, acceptedAnswer: { "@type": "Answer", text: q.r } })),
      },
    ],
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <TapaPublica activa="herramientas" />
      <main className="flex-1">
        <div className="con-margen border-b border-renglon bg-hoja">
          <div className="pt-6 pr-4 pb-8 pl-20 sm:pr-12">
            <Link href="/herramientas#herramientas" className="inline-flex h-8 items-center gap-1.5 rounded text-sm text-lapiz underline-offset-4 hover:text-tapa hover:underline focus-visible:outline-2 focus-visible:outline-tapa">
              Herramientas PDF
            </Link>
            <h1 className="mt-1 max-w-4xl font-cond text-4xl leading-[1.1] font-bold tracking-[0.02em] text-balance text-tapa uppercase sm:text-5xl">{h.titulo}</h1>
            <p className="mt-3 max-w-[64ch] text-base leading-relaxed text-tinta">{h.descripcion}</p>
          </div>
          <Herramienta slug={slug} />
        </div>

        <section aria-labelledby="titulo-pasos" className="con-margen border-b border-renglon bg-hoja">
          <div className="max-w-4xl py-14 pr-4 pl-20 sm:pr-12">
            <h2 id="titulo-pasos" className="font-cond text-[28px] leading-tight font-bold tracking-[0.02em] text-tapa uppercase">
              Cómo se usa
            </h2>
            <ol className="mt-6 border-t border-renglon">
              {h.pasos.map((p, i) => (
                <li key={p} className="flex min-h-16 items-center gap-4 border-b border-renglon py-3">
                  <span className="w-6 shrink-0 font-cond text-lg font-bold text-tapa tabular-nums">{i + 1}</span>
                  <span className="text-base text-tinta">{p}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="titulo-preguntas" className="con-margen border-b border-renglon bg-hoja">
          <div className="max-w-4xl py-14 pr-4 pl-20 sm:pr-12">
            <h2 id="titulo-preguntas" className="font-cond text-[28px] leading-tight font-bold tracking-[0.02em] text-tapa uppercase">
              Preguntas frecuentes
            </h2>
            <Preguntas lista={h.preguntas} />
          </div>
        </section>

        <nav aria-labelledby="titulo-otras" className="con-margen bg-hoja">
          <div className="max-w-4xl py-14 pr-4 pl-20 sm:pr-12">
            <h2 id="titulo-otras" className="font-cond text-[28px] leading-tight font-bold tracking-[0.02em] text-tapa uppercase">
              Otras herramientas gratis
            </h2>
            <ul className="mt-6 grid border-t border-renglon sm:grid-cols-2 sm:gap-x-8">
              {otras.map((o) => (
                <li key={o.slug} className="border-b border-renglon">
                  <Link href={`/${o.slug}`} className="group flex min-h-16 items-center gap-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa">
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold text-tinta">{o.nombre}</span>
                      <span className="block truncate text-[13px] text-lapiz tabular-nums">{o.ejemplo}</span>
                    </span>
                    <ArrowRight className="size-5 shrink-0 text-tapa transition-transform duration-200 group-hover:translate-x-1" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-10 max-w-[60ch] text-[15px] leading-7 text-lapiz">
              ¿Tenés facturas, tickets o remitos? Papelito también{" "}
              <Link href="/herramientas#facturas" className="rounded font-medium text-tapa underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-tapa">
                lee los datos y arma el Excel
              </Link>
              .
            </p>
          </div>
        </nav>
      </main>
      <PiePublico />
    </div>
  );
}
