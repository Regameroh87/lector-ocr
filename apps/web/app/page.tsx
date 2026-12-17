import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HERRAMIENTAS } from "@/lib/herramientas/catalogo";
import { SITIO } from "@/lib/sitio";
import { claseBotonTapa } from "@/app/ui/libreta";
import { APP_STORE, PLAY_STORE, PiePublico, Preguntas } from "@/app/ui/publico";
import ZonaPortada from "./ui/ZonaPortada";
import { Tapa } from "./ui/Tapa";
import { BotonLeerFacturas } from "./ui/BotonLeerFacturas";

// La portada: la misma para todos, con o sin sesión. Arriba las herramientas PDF gratis y "Leer documento con IA"
// (Pro, con 10 lecturas de regalo); abajo qué es leer facturas, la privacidad y las preguntas.

const TITULO = "Herramientas PDF gratis: unir, separar, comprimir y convertir · Papelito";
const DESCRIPCION =
  "Uní, separá y comprimí PDF, y pasá Word, Excel o fotos a PDF. Gratis, sin crear cuenta y sin subir tus archivos. Y si tenés facturas, Papelito lee los datos y arma el Excel.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: `${SITIO}/` },
  openGraph: { title: TITULO, description: DESCRIPCION, url: `${SITIO}/`, type: "website", siteName: "Papelito", locale: "es_AR", images: `${SITIO}/opengraph-image` },
};

const PREGUNTAS = [
  {
    p: "¿Las herramientas PDF son gratis?",
    r: "Sí, todas, sin límite y sin crear cuenta. No te pedimos mail ni tarjeta.",
  },
  {
    p: "¿Mis archivos se suben a algún lado?",
    r: "No. Papelito procesa los archivos en tu navegador: no salen de tu compu ni de tu teléfono y nadie más los ve. Por eso también funcionan rápido.",
  },
  {
    p: "¿Funciona en el celular?",
    r: "Sí, desde el navegador del teléfono. Y si escaneás papeles seguido, la app de Papelito para Android y iPhone hace lo mismo con la cámara.",
  },
  {
    p: "¿Puedo pasar una foto del teléfono a la compu?",
    r: "Sí. Tocá «Usar el teléfono», escaneá el código con la cámara y sacá la foto o elegí el archivo: aparece en la compu en unos segundos. Viaja cifrado con una clave que solo tiene tu compu, y se borra del servidor apenas llega.",
  },
  {
    p: "¿Qué es leer facturas con Papelito?",
    r: "Le pasás una foto o un PDF de una factura, un ticket o un remito argentino y Papelito saca los datos: CUIT, fechas, importes, IVA por alícuota y CAE. Verifica la factura en ARCA y arma el Excel o el CSV. Eso sí pide cuenta; las primeras 10 lecturas son de regalo.",
  },
];

/** Ejemplo inventado para mostrar cómo queda la planilla. */
const MUESTRA = [
  { n: 1, titulo: "Factura A 0003-00012845", quien: "Ferretería Mitre SRL · 30-71234567-9", total: "$ 148.230,50", estado: "Verificada en ARCA", color: "text-ok" },
  { n: 2, titulo: "Factura B 0001-00004410", quien: "Distribuidora Sur SA · 30-70987654-1", total: "$ 56.900,00", estado: "Verificada en ARCA", color: "text-ok" },
  { n: 3, titulo: "Ticket 0012-00087213", quien: "Corralón El Puente · 20-28765432-6", total: "$ 12.480,00", estado: "Revisar", color: "text-aviso" },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "Papelito",
      url: `${SITIO}/`,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Android, iOS",
      inLanguage: "es-AR",
      description: DESCRIPCION,
      offers: { "@type": "Offer", price: "0", priceCurrency: "ARS" },
      featureList: HERRAMIENTAS.map((h) => h.nombre),
    },
    {
      "@type": "FAQPage",
      mainEntity: PREGUNTAS.map((q) => ({ "@type": "Question", name: q.p, acceptedAnswer: { "@type": "Answer", text: q.r } })),
    },
  ],
};

const fondoRayado = "con-margen bg-hoja bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_63px,var(--color-renglon)_63px,var(--color-renglon)_64px)]";

export default function Portada() {
  return (
    <div className="flex min-h-dvh flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Tapa activa="/" />
      <main className="flex-1">
        <div className={`${fondoRayado} pb-16`}>
          <ZonaPortada />
        </div>

        <section id="facturas" aria-labelledby="titulo-facturas" className="scroll-mt-4 bg-tapa text-white">
          <span id="app" className="block scroll-mt-4" aria-hidden />
          <div className="grid max-w-7xl items-center gap-10 px-4 py-16 sm:pr-12 md:pl-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:py-24 lg:pr-28">
            <div>
              <h2 id="titulo-facturas" className="font-cond text-4xl leading-[1.05] font-bold tracking-[-0.01em] text-balance sm:text-5xl">
                ¿Facturas? Papelito lee los datos por vos
              </h2>
              <p className="mt-5 max-w-[52ch] text-base leading-7 text-tapa-clara">
                Sacale una foto o subí el PDF de una factura, un ticket o un remito. Papelito separa el CUIT, las fechas, los importes, el IVA por alícuota y el CAE, verifica la
                factura en ARCA y arma el Excel o el CSV para tu contador.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
                <BotonLeerFacturas />
                <span className="text-sm text-tapa-clara">Las primeras 10 lecturas son de regalo.</span>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <span className="w-full text-sm text-tapa-clara sm:w-auto">O bajá la app:</span>
                <a href={PLAY_STORE} className={claseBotonTapa("secundario")}>
                  Android
                </a>
                <a href={APP_STORE} className={claseBotonTapa("secundario")}>
                  iPhone
                </a>
              </div>
            </div>

            <figure className="overflow-hidden rounded-2xl bg-hoja text-tinta" aria-label="Ejemplo de comprobantes leídos por Papelito">
              <div className="flex h-9 items-center border-b border-renglon px-4 font-cond text-xs font-bold tracking-[0.05em] text-tapa uppercase">
                <span className="w-12">N°</span>
                <span className="flex-1">Comprobante y proveedor</span>
                <span className="hidden w-32 text-right sm:block">Total</span>
              </div>
              <div className="relative">
              <span aria-hidden className="absolute inset-y-0 left-16 w-0.5 bg-margen/75" />
              <ol>
                {MUESTRA.map((m) => (
                  <li key={m.n} className="flex min-h-16 items-center border-b border-renglon px-4 py-2">
                    <span className="w-12 text-xs text-lapiz tabular-nums">{m.n}</span>
                    <span className="min-w-0 flex-1 pl-3">
                      <span className="block truncate text-[15px] font-medium tabular-nums">{m.titulo}</span>
                      <span className="block truncate text-[13px] text-lapiz tabular-nums">{m.quien}</span>
                    </span>
                    <span className="w-32 shrink-0 text-right">
                      <span className={`block text-base font-medium tabular-nums ${m.estado === "Revisar" ? "doble-raya inline-block" : ""}`}>{m.total}</span>
                      <span className={`block text-xs font-medium ${m.color}`}>{m.estado}</span>
                    </span>
                  </li>
                ))}
              </ol>
              </div>
              <figcaption className="px-4 py-3 text-[13px] text-lapiz">Ejemplo: así quedan los comprobantes leídos, listos para exportar.</figcaption>
            </figure>
          </div>
        </section>

        <section aria-labelledby="titulo-privado" className="con-margen border-b border-renglon bg-hoja">
          <div className="max-w-4xl py-16 pr-4 pl-20 sm:py-20 sm:pr-12">
            <h2 id="titulo-privado" className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa">
              Tus archivos no salen de tu compu
            </h2>
            <p className="mt-4 max-w-[62ch] text-base leading-relaxed text-tinta">
              Otras páginas suben tus PDF a sus servidores para procesarlos. Papelito no: une, separa, comprime y convierte dentro de tu navegador. Tus contratos, recibos
              y facturas quedan donde estaban, y por eso no hace falta cuenta ni hay límite de archivos.
            </p>
          </div>
        </section>

        <section aria-labelledby="titulo-preguntas" className="con-margen bg-hoja">
          <div className="max-w-4xl py-16 pr-4 pl-20 sm:py-20 sm:pr-12">
            <h2 id="titulo-preguntas" className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa">
              Preguntas frecuentes
            </h2>
            <Preguntas lista={PREGUNTAS} />
            <p className="mt-10 text-[15px] text-tinta">
              <Link href="#herramientas" className="inline-flex items-center gap-2 rounded font-medium text-tapa underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-tapa">
                Volver a las herramientas
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </p>
          </div>
        </section>
      </main>
      <PiePublico />
    </div>
  );
}
