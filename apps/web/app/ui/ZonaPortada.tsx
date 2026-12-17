"use client";

// La hoja de la portada: la zona para soltar archivos y, debajo, la planilla de herramientas. Al soltar,
// los archivos quedan como renglones y la planilla marca las herramientas que sirven para ellos; al elegir
// una, la herramienta trabaja ahí mismo, dentro de la zona, sin cambiar de página.
import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileText, Upload, X } from "lucide-react";
import { HERRAMIENTAS, herramientasPara, resultadoCon, tipoDe, type Tipo } from "@/lib/herramientas/catalogo";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { dejarArchivos, textoPeso } from "@/lib/herramientas/descargar";
import { guardarHastaIngresar } from "@/lib/client/guardados";
import { useCantidadGuardada } from "@/app/ui/lote";
import Herramienta from "@/app/ui/herramienta/Herramienta";
import { claseBoton } from "@/app/ui/libreta";
import { useArrastre, CapaSoltar } from "@/app/ui/soltar";
import { BotonTelefono, PanelTelefono } from "@/app/ui/Telefono";

const TIPO_TXT: Record<Tipo, string> = { pdf: "PDF", imagen: "Imagen", word: "Word", planilla: "Planilla", texto: "Texto" };
const ACEPTA_TODO = "application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt";

export default function ZonaPortada() {
  const zona = useRef<HTMLElement>(null);
  const [elegida, setElegida] = useState<string | null>(null);
  const [archivos, setArchivos] = useState<{ archivo: File; tipo: Tipo }[]>([]);
  const [rechazados, setRechazados] = useState<string[]>([]);
  const [telefono, setTelefono] = useState(false);

  function sumar(lista: FileList | File[]) {
    const nuevos: { archivo: File; tipo: Tipo }[] = [];
    const malos: string[] = [];
    for (const archivo of Array.from(lista)) {
      const tipo = tipoDe(archivo);
      if (tipo) nuevos.push({ archivo, tipo });
      else malos.push(archivo.name);
    }
    setArchivos((a) => [...a, ...nuevos]);
    setRechazados(malos);
    setElegida(null);
  }

  const arrastre = useArrastre(sumar);
  const sirven = archivos.length ? herramientasPara(archivos.map((a) => a.tipo)) : null;
  const soltados = archivos.map((a) => ({ nombre: a.archivo.name, tipo: a.tipo }));

  function usar(slug: string) {
    setTelefono(false);
    setElegida(slug);
    zona.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const herramienta = elegida ? HERRAMIENTAS.find((x) => x.slug === elegida)! : null;

  return (
    <div {...arrastre.props}>
      <section ref={zona} aria-labelledby="titulo-soltar" className="scroll-mt-4 px-4 pt-8 sm:px-12 lg:px-28">
        <div className="relative z-[2] flex min-h-96 flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-tapa bg-papel px-5 py-10 text-center sm:bg-papel/85 sm:px-6">
          {herramienta ? (
            <div className="w-full max-w-3xl">
              <Herramienta
                key={herramienta.slug}
                slug={herramienta.slug}
                archivos={archivos.filter((a) => herramienta.acepta.includes(a.tipo)).map((a) => a.archivo)}
                enPortada={{
                  onVolver: () => setElegida(null),
                  // Lo que se elige dentro de la herramienta queda cargado para la siguiente.
                  onSumar: (lista) =>
                    setArchivos((a) => [
                      ...a,
                      ...lista.filter((f) => !a.some((x) => x.archivo === f)).flatMap((archivo) => {
                        const tipo = tipoDe(archivo);
                        return tipo ? [{ archivo, tipo }] : [];
                      }),
                    ]),
                  onQuitar: (lista) => setArchivos((a) => a.filter((x) => !lista.includes(x.archivo))),
                }}
              />
            </div>
          ) : telefono ? (
            <div className="w-full max-w-3xl">
              <PanelTelefono onArchivo={(f) => sumar([f])} onCerrar={() => setTelefono(false)} />
            </div>
          ) : archivos.length === 0 ? (
            <>
              <ul className="flex flex-wrap justify-center gap-2" aria-label="Archivos que acepta">
                {["PDF", "Word", "Excel · CSV", "JPG · PNG"].map((t) => (
                  <li key={t} className="inline-flex h-8 items-center rounded-full border border-renglon bg-papel px-3 text-[13px] text-lapiz">
                    {t}
                  </li>
                ))}
              </ul>
              <h1 id="titulo-soltar" className="mt-3 font-cond text-4xl leading-[48px] font-bold tracking-[-0.01em] text-balance text-tapa sm:text-5xl sm:leading-[64px]">
                Unir, separar y comprimir PDF
              </h1>
              <p className="mt-1 max-w-[52ch] text-base leading-7 text-balance text-lapiz">Arrastrá tus archivos acá o elegilos. También pasa Word, Excel y fotos a PDF.</p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <BotonElegir onElegir={sumar} />
                <BotonTelefono grande onClick={() => setTelefono(true)} />
              </div>
              <p className="mt-5 text-sm text-lapiz">
                <strong className="font-semibold text-ok">Gratis y sin cuenta.</strong> Tus archivos no salen de tu compu.
              </p>
            </>
          ) : (
            <div className="w-full max-w-2xl text-left">
              <div className="flex items-end justify-between gap-4 border-b border-renglon pb-3">
                <h1 id="titulo-soltar" className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa">
                  {archivos.length === 1 ? "Tu archivo" : `Tus ${archivos.length} archivos`}
                </h1>
                <button type="button" onClick={() => setArchivos([])} className="rounded text-sm text-lapiz underline-offset-4 hover:text-tapa hover:underline focus-visible:outline-2 focus-visible:outline-tapa">
                  Quitar todos
                </button>
              </div>
              <ul className="max-h-64 overflow-y-auto">
                {archivos.map((a, i) => (
                  <li key={`${a.archivo.name}-${i}`} className="flex min-h-14 items-center gap-3 border-b border-renglon">
                    <FileText className="size-5 shrink-0 text-tapa" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-tinta">{a.archivo.name}</span>
                      <span className="text-[13px] text-lapiz tabular-nums">
                        {TIPO_TXT[a.tipo]} · {textoPeso(a.archivo.size)}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Quitar ${a.archivo.name}`}
                      onClick={() => setArchivos((l) => l.filter((_, k) => k !== i))}
                      className="flex size-10 cursor-pointer items-center justify-center rounded-lg text-lapiz hover:bg-elegido hover:text-tapa focus-visible:outline-2 focus-visible:outline-tapa"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[15px] text-tinta">Elegí abajo qué hacer con {archivos.length === 1 ? "él" : "ellos"}. Las herramientas marcadas sirven para lo que soltaste.</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <BotonElegir onElegir={sumar} secundario />
                <BotonTelefono onClick={() => setTelefono(true)} />
              </div>
            </div>
          )}
          {rechazados.length > 0 && (
            <p role="alert" className="mt-4 max-w-[60ch] text-sm text-error">
              {rechazados.length === 1 ? `«${rechazados[0]}» no se puede usar` : `${rechazados.length} archivos no se pueden usar`}: Papelito acepta PDF, Word (.docx), Excel, CSV, texto y fotos JPG o PNG.
            </p>
          )}
        </div>
      </section>

      <section id="herramientas" aria-labelledby="titulo-herramientas" className="mt-8 scroll-mt-4 bg-hoja">
        <div className="flex min-h-16 items-end justify-between gap-4 pr-4 pb-3 pl-20 sm:pr-12 lg:pr-28">
          <h2 id="titulo-herramientas" className="font-cond text-sm font-bold tracking-[0.05em] text-tapa uppercase">
            {sirven ? "Elegí qué hacer" : "O elegí una herramienta"}
          </h2>
          <span className="hidden text-[13px] text-lapiz sm:inline">8 herramientas gratis</span>
        </div>
        <ol className="grid border-t border-renglon md:grid-flow-col md:grid-cols-2 md:grid-rows-4">
          {HERRAMIENTAS.map((h, i) => {
            const sirve = sirven?.has(h.slug);
            const activa = elegida === h.slug;
            const apagada = sirven && !sirve;
            const contenido = (
              <>
                <span className="w-16 shrink-0 text-center text-xs text-lapiz tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 pl-4 sm:flex sm:items-baseline sm:gap-4">
                  <span className={`block text-base font-semibold sm:w-44 sm:shrink-0 ${apagada ? "text-lapiz" : "text-tinta"}`}>{h.nombre}</span>
                  <span className={`block truncate text-sm tabular-nums ${sirve ? "font-medium text-tapa" : "text-lapiz"}`}>{sirve ? resultadoCon(h, soltados) : h.ejemplo}</span>
                </span>
                <ArrowRight
                  className={`mr-4 size-5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 sm:mr-12 ${i < 4 ? "md:mr-8" : "lg:mr-28"} ${apagada ? "text-renglon" : "text-tapa"}`}
                  aria-hidden
                />
              </>
            );
            const clase = `group flex min-h-16 w-full items-center border-b border-renglon text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa ${
              sirve ? "bg-elegido hover:bg-renglon/60" : "hover:bg-elegido/60"
            }`;
            return (
              <li key={h.slug} className={i < 4 ? "md:border-r md:border-renglon" : ""}>
                {/* El link queda para Google; al tocarlo, la herramienta se abre acá mismo con lo que ya cargaste. */}
                <Link
                  href={`/${h.slug}`}
                  aria-current={activa ? "true" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    usar(h.slug);
                  }}
                  className={`${clase} ${activa ? "bg-renglon/60" : ""}`}
                >
                  {contenido}
                </Link>
              </li>
            );
          })}
        </ol>
        <FilaLeerFacturas archivos={archivos} soltados={soltados} onEnviados={() => setArchivos([])} />
      </section>

      {arrastre.encima && <CapaSoltar texto="Soltá tus archivos" detalle="PDF, Word, Excel, CSV, texto o fotos" />}
    </div>
  );
}

/**
 * "Leer documento con IA" (no solo facturas: también un CV, un remito o lo que sea): la herramienta Pro (con 10 lecturas de regalo), en su propio renglón debajo de las
 * gratis. Es la única entrada a la lectura: con PDF o fotos ya soltados, se los lleva a /leer-facturas; sin
 * archivos, abre el selector y los lleva apenas los elegís. Sin sesión, primero a crear la cuenta.
 * Si quedaron documentos abiertos (guardados en el navegador), sin archivos nuevos lleva directo a seguir con
 * ellos, y los que se suelten se suman a esos.
 */
function FilaLeerFacturas({ archivos, soltados, onEnviados }: { archivos: { archivo: File; tipo: Tipo }[]; soltados: { nombre: string; tipo: Tipo }[]; onEnviados: () => void }) {
  const router = useRouter();
  const { isSignedIn, userId } = useAuth();
  const guardados = useCantidadGuardada(userId);
  const facturas = archivos.filter((a) => a.tipo === "pdf" || a.tipo === "imagen");
  const sirve = facturas.length > 0;
  const apagada = archivos.length > 0 && !sirve;
  // Sin archivos nuevos y con documentos abiertos: el renglón lleva a seguir con ellos (no abre el selector).
  const seguir = !!isSignedIn && guardados > 0 && archivos.length === 0;
  const tusDocumentos = guardados === 1 ? "tu documento" : `tus ${guardados} documentos`;
  const primera = soltados.find((a) => a.tipo === "pdf" || a.tipo === "imagen")?.nombre;

  async function leer(lista: File[]) {
    if (!lista.length) return;
    // Sin sesión se guardan en el navegador: crear la cuenta o ingresar recarga la página y en memoria se perderían.
    if (isSignedIn || !(await guardarHastaIngresar(lista))) dejarArchivos(lista);
    // La portada no se desmonta al salir (cacheComponents): sin esto, al volver los mismos archivos seguían cargados.
    onEnviados();
    router.push(isSignedIn ? "/leer-facturas" : "/sign-up");
  }

  const contenido = (
    <>
      <span className="w-16 shrink-0 text-center font-cond text-xs font-bold tracking-[0.05em] text-tapa" aria-hidden>
        PRO
      </span>
      <span className="min-w-0 flex-1 pl-4 sm:flex sm:items-baseline sm:gap-4">
        <span className={`block text-base font-semibold sm:w-44 sm:shrink-0 ${apagada ? "text-lapiz" : "text-tinta"}`}>Leer documento con IA</span>
        <span className={`block truncate text-sm tabular-nums ${sirve || seguir ? "font-medium text-tapa" : "text-lapiz"}`}>
          {sirve
            ? `${facturas.length === 1 ? primera : `${facturas.length} archivos`} → ${guardados ? `se ${facturas.length === 1 ? "suma" : "suman"} a ${tusDocumentos}` : "datos en Excel"}`
            : seguir
              ? `Seguir con ${tusDocumentos}`
              : "Facturas, remitos, CV → datos en Excel"}
        </span>
      </span>
      <span className="mr-3 hidden shrink-0 text-[13px] text-ok lg:inline">{isSignedIn ? "Con tu cuenta" : "10 lecturas de regalo"}</span>
      <ArrowRight className={`mr-4 size-5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 sm:mr-12 lg:mr-28 ${apagada ? "text-renglon" : "text-tapa"}`} aria-hidden />
    </>
  );
  const clase = `group flex min-h-16 w-full cursor-pointer items-center border-b border-renglon text-left transition-colors duration-150 ${
    sirve || seguir ? "bg-elegido hover:bg-renglon/60" : "hover:bg-elegido/60"
  }`;
  // "leer-factura" es el ancla a la que llevan «Leer facturas» de la portada y Leer facturas sin documentos.
  if (seguir)
    return (
      <Link id="leer-factura" href="/leer-facturas" className={`${clase} scroll-mt-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa`}>
        {contenido}
      </Link>
    );
  return sirve ? (
    <button id="leer-factura" type="button" onClick={() => leer(facturas.map((a) => a.archivo))} className={`${clase} scroll-mt-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa`}>
      {contenido}
    </button>
  ) : (
    <label id="leer-factura" className={`${clase} scroll-mt-4 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-tapa`}>
      {contenido}
      <input
        type="file"
        multiple
        accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.heic"
        aria-label="Leer documento con IA: elegí los archivos en PDF o foto"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) leer(Array.from(e.target.files));
          e.target.value = "";
        }}
      />
    </label>
  );
}

function BotonElegir({ onElegir, secundario }: { onElegir: (f: FileList) => void; secundario?: boolean }) {
  return (
    <label
      className={claseBoton(
        secundario ? "secundario" : "principal",
        `${secundario ? "" : "h-14 rounded-2xl px-7 text-base"} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-tapa`,
      )}
    >
      <Upload className={secundario ? "size-4" : "size-5"} aria-hidden />
      {secundario ? "Sumar más archivos" : "Elegir archivos"}
      <input
        type="file"
        multiple
        accept={ACEPTA_TODO}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) onElegir(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}
