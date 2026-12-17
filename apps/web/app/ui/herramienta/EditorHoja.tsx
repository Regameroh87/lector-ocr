"use client";

// "Ordenar y girar": la hoja en grande para recortarla, girarla, sacarla o escribirle encima.
// El recorte y los textos se guardan en coordenadas de la hoja sin el giro extra (ver lib/herramientas/edicion.ts).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Crop, Minus, Move, Plus, RotateCcw, RotateCw, Trash2, Type, X } from "lucide-react";
import { abrirParaDibujar, imagenHoja, type PdfAbierto } from "@/lib/herramientas/pdf";
import { aBase, aVista, acotarRecorte, medidasVista, rectABase, rectAVista, recorteUtil, type Punto, type Rect, type Texto } from "@/lib/herramientas/edicion";
import { Esquina, Rotulo, claseBoton } from "../libreta";

export type Hoja = { indice: number; giro: number; url?: string; ancho?: number; alto?: number; recorte?: Rect; textos: Texto[] };

const ENTERA: Rect = { x: 0, y: 0, w: 1, h: 1 };
const FUENTE = "Helvetica, Arial, sans-serif";
let siguienteTexto = 1;

/** La hoja como queda: girada, con sus textos y, si `recortada`, solo la parte recortada. */
export function Lamina({ hoja, src, recortada, children, refVista }: { hoja: Hoja; src?: string; recortada?: boolean; children?: React.ReactNode; refVista?: React.Ref<HTMLDivElement> }) {
  const ancho = hoja.ancho ?? 595;
  const alto = hoja.alto ?? 842;
  const v = medidasVista(ancho, alto, hoja.giro);
  const r = recortada && recorteUtil(hoja.recorte) ? rectAVista(hoja.recorte, hoja.giro) : ENTERA;
  const de90 = hoja.giro % 180 !== 0;
  const vista = (
    <div ref={refVista} className="absolute bg-papel [container-type:inline-size]" style={{ width: `${100 / r.w}%`, height: `${100 / r.h}%`, left: `${(-r.x / r.w) * 100}%`, top: `${(-r.y / r.h) * 100}%` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src ?? hoja.url}
        alt=""
        draggable={false}
        className="absolute top-1/2 left-1/2 max-w-none select-none"
        style={{ width: `${de90 ? (ancho / alto) * 100 : 100}%`, height: `${de90 ? (alto / ancho) * 100 : 100}%`, transform: `translate(-50%, -50%) rotate(${hoja.giro}deg)` }}
      />
      {!children && hoja.textos.map((t) => <TextoFijo key={t.id} t={t} hoja={hoja} anchoVista={v.ancho} />)}
      {children}
    </div>
  );
  return (
    <div className={`relative ${recortada ? "overflow-hidden" : ""}`} style={{ aspectRatio: `${r.w * v.ancho} / ${r.h * v.alto}` }}>
      {vista}
    </div>
  );
}

function posTexto(t: Texto, hoja: Hoja, anchoVista: number): React.CSSProperties {
  const p = aVista(t, hoja.giro);
  return {
    left: `${p.x * 100}%`,
    top: `${p.y * 100}%`,
    transform: `rotate(${hoja.giro - t.giro}deg)`,
    transformOrigin: "0 0",
    fontSize: `${(t.tam / anchoVista) * 100}cqw`,
    fontFamily: FUENTE,
    lineHeight: 1,
  };
}

function TextoFijo({ t, hoja, anchoVista }: { t: Texto; hoja: Hoja; anchoVista: number }) {
  return (
    <span className="pointer-events-none absolute whitespace-pre text-tinta" style={posTexto(t, hoja, anchoVista)}>
      {t.texto}
    </span>
  );
}

type Herramienta = "recortar" | "escribir" | null;
type Asa = "n" | "s" | "e" | "o" | "ne" | "no" | "se" | "so" | "mover";

export default function EditorHoja({
  archivo,
  hojas,
  abierta,
  setAbierta,
  cambiar,
  girar,
  sacar,
  onCerrar,
  salida,
}: {
  archivo: File;
  hojas: Hoja[];
  abierta: number;
  setAbierta: (i: number) => void;
  cambiar: (i: number, f: (h: Hoja) => Hoja) => void;
  girar: (i: number, d: number) => void;
  sacar: (i: number) => void;
  onCerrar: () => void;
  /** Compartir y Descargar, con el PDF ya armado. */
  salida?: React.ReactNode;
}) {
  const hoja = hojas[abierta];
  const [herramienta, setHerramienta] = useState<Herramienta>(null);
  // El recorte que había al entrar a recortar, para "Cancelar".
  const [recorteAntes, setRecorteAntes] = useState<Rect | undefined>(undefined);
  const [elegido, setElegido] = useState<number | null>(null);
  const [grandes, setGrandes] = useState<Record<number, string>>({});
  const vistaRef = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const escenarioRef = useRef<HTMLDivElement>(null);
  const miniActual = useRef<HTMLButtonElement>(null);
  const [escenario, setEscenario] = useState<{ w: number; h: number } | null>(null);

  // El tamaño del lugar donde va la hoja, para que entre entera.
  useEffect(() => {
    const el = escenarioRef.current;
    if (!el) return;
    const medir = () => {
      const cs = getComputedStyle(el);
      setEscenario({ w: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h: el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) });
    };
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Pantalla completa: la página de atrás no se mueve y Escape vuelve a las hojas.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener("keydown", tecla);
    };
  }, [onCerrar]);

  useEffect(() => {
    miniActual.current?.scrollIntoView({ block: "nearest" });
  }, [abierta]);
  const pdf = useRef<Promise<PdfAbierto> | null>(null);

  // El PDF queda abierto mientras se edita, para dibujar cada hoja en grande la primera vez que se abre.
  useEffect(() => {
    const abierto = abrirParaDibujar(archivo);
    pdf.current = abierto;
    return () => {
      pdf.current = null;
      void abierto.then((a) => a.cerrar()).catch(() => {});
      setGrandes((g) => (Object.values(g).forEach((u) => URL.revokeObjectURL(u)), {}));
    };
  }, [archivo]);

  const indice = hoja?.indice;
  useEffect(() => {
    if (indice === undefined || grandes[indice] || !pdf.current) return;
    let vivo = true;
    void pdf.current
      .then(({ doc }) => imagenHoja(doc, indice + 1, 1800, 0.88))
      .then(({ url }) => {
        if (vivo) setGrandes((g) => ({ ...g, [indice]: url }));
        else URL.revokeObjectURL(url);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [indice, grandes]);

  if (!hoja) return null;
  const v = medidasVista(hoja.ancho ?? 595, hoja.alto ?? 842, hoja.giro);
  const recorteVista = recorteUtil(hoja.recorte) ? rectAVista(hoja.recorte, hoja.giro) : ENTERA;
  const textoElegido = hoja.textos.find((t) => t.id === elegido);
  const n = hojas.length;
  const recortando = herramienta === "recortar";

  const empezarRecorte = () => {
    setRecorteAntes(hoja.recorte);
    setHerramienta("recortar");
  };
  const aplicarRecorte = () => setHerramienta(null);
  const cancelarRecorte = () => {
    cambiar(abierta, (h) => ({ ...h, recorte: recorteAntes }));
    setHerramienta(null);
  };
  // Pasar a otra hoja con el marco abierto deja el recorte como está (aplicado).
  const ir = (i: number) => {
    if (recortando) setHerramienta(null);
    setAbierta(i);
  };

  const puntoEn = (e: { clientX: number; clientY: number }): Punto => {
    const r = vistaRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const ponerRecorte = (rv: Rect) => cambiar(abierta, (h) => ({ ...h, recorte: rectABase(acotarRecorte(rv), h.giro) }));
  const cambiarTexto = (id: number, f: (t: Texto) => Texto) => cambiar(abierta, (h) => ({ ...h, textos: h.textos.map((t) => (t.id === id ? f(t) : t)) }));
  const borrarTexto = (id: number) => {
    cambiar(abierta, (h) => ({ ...h, textos: h.textos.filter((t) => t.id !== id) }));
    setElegido(null);
  };

  function arrastrarAsa(asa: Asa, e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const inicio = puntoEn(e);
    const r0 = recorteVista;
    const mover = (ev: PointerEvent) => {
      const p = puntoEn(ev);
      const dx = p.x - inicio.x;
      const dy = p.y - inicio.y;
      if (asa === "mover") return ponerRecorte({ ...r0, x: Math.min(1 - r0.w, Math.max(0, r0.x + dx)), y: Math.min(1 - r0.h, Math.max(0, r0.y + dy)) });
      let { x: x1, y: y1 } = r0;
      let x2 = r0.x + r0.w;
      let y2 = r0.y + r0.h;
      if (asa.includes("o")) x1 = Math.min(x2 - 0.05, p.x);
      if (asa.includes("e")) x2 = Math.max(x1 + 0.05, p.x);
      if (asa.includes("n")) y1 = Math.min(y2 - 0.05, p.y);
      if (asa.includes("s")) y2 = Math.max(y1 + 0.05, p.y);
      ponerRecorte({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  }

  function arrastrarTexto(t: Texto, e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    setElegido(t.id);
    const p0 = puntoEn(e);
    const a0 = aVista(t, hoja.giro);
    const mover = (ev: PointerEvent) => {
      const p = puntoEn(ev);
      const b = aBase({ x: Math.min(0.98, Math.max(0, a0.x + p.x - p0.x)), y: Math.min(0.98, Math.max(0, a0.y + p.y - p0.y)) }, hoja.giro);
      cambiarTexto(t.id, (x) => ({ ...x, ...b }));
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  }

  function tocarHoja(e: React.MouseEvent) {
    if (herramienta !== "escribir" || e.target !== e.currentTarget) return;
    // Se escribe arriba a la izquierda de donde se tocó, con la letra a un 2 % del alto de la hoja.
    const p = puntoEn(e);
    const tam = Math.round(Math.max(9, Math.min(48, v.alto * 0.02)));
    const id = siguienteTexto++;
    const b = aBase({ x: p.x, y: Math.max(0, p.y - (tam * 0.5) / v.alto) }, hoja.giro);
    cambiar(abierta, (h) => ({ ...h, textos: [...h.textos, { id, ...b, texto: "", tam, giro: h.giro }] }));
    setElegido(id);
  }

  function teclaRecorte(e: React.KeyboardEvent) {
    const paso = e.altKey ? 0.002 : 0.01;
    const d = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = recorteVista;
    if (e.shiftKey) ponerRecorte({ ...r, w: r.w + d[0], h: r.h + d[1] });
    else ponerRecorte({ ...r, x: Math.min(1 - r.w, Math.max(0, r.x + d[0])), y: Math.min(1 - r.h, Math.max(0, r.y + d[1])) });
  }

  const ayuda =
    herramienta === "recortar"
      ? "Arrastrá las esquinas o los bordes del marco y tocá «Aplicar recorte» (o Enter). Escape cancela."
      : herramienta === "escribir"
        ? "Tocá la hoja donde querés escribir. Para mover un texto, arrastralo de la manija."
        : "Elegí qué hacer con esta hoja. Cuando termines, compartilo o descargalo desde arriba a la derecha.";

  const textoControles = textoElegido && (
    <div className="flex items-center gap-1" aria-label="Texto elegido">
      <span className="mr-1 text-[13px] text-lapiz">Letra</span>
      <BotonHerr etiqueta="Letra más chica" onClick={() => cambiarTexto(textoElegido.id, (t) => ({ ...t, tam: Math.max(6, t.tam - 2) }))} deshabilitado={textoElegido.tam <= 6}>
        <Minus className="size-4" />
      </BotonHerr>
      <span className="w-8 text-center text-sm text-tinta tabular-nums">{textoElegido.tam}</span>
      <BotonHerr etiqueta="Letra más grande" onClick={() => cambiarTexto(textoElegido.id, (t) => ({ ...t, tam: Math.min(96, t.tam + 2) }))} deshabilitado={textoElegido.tam >= 96}>
        <Plus className="size-4" />
      </BotonHerr>
      <BotonHerr etiqueta="Borrar este texto" onClick={() => borrarTexto(textoElegido.id)}>
        <Trash2 className="size-4" />
      </BotonHerr>
    </div>
  );

  // La hoja entra entera en el escenario: por lo ancho o por lo alto, lo que toque primero.
  const visible = recortando ? ENTERA : recorteVista;
  const proporcion = (visible.w * v.ancho) / (visible.h * v.alto);
  const anchoHoja = escenario ? Math.max(120, Math.min(escenario.w, escenario.h * proporcion)) : 0;

  // Va directo al <body>: dentro de la portada quedaría debajo de la tapa.
  return createPortal(
    <div
      ref={raiz}
      role="dialog"
      aria-modal="true"
      aria-label={`Hoja ${abierta + 1} de ${n}`}
      className="fixed inset-0 z-[100] flex flex-col bg-hoja text-left"
      onKeyDown={(e) => {
        if (!recortando || e.target instanceof HTMLInputElement) return;
        if (e.key === "Escape" || (e.key === "Enter" && !(e.target instanceof HTMLButtonElement))) {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") cancelarRecorte();
          else aplicarRecorte();
        }
      }}
    >
      <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-renglon bg-papel px-4 py-3 sm:px-6">
        <button type="button" onClick={onCerrar} autoFocus className={claseBoton("secundario")}>
          <ArrowLeft className="size-4" aria-hidden />
          Ver todas las hojas
        </button>
        <span className="mx-1 hidden h-6 w-px bg-renglon sm:block" aria-hidden />
        <div role="toolbar" aria-label="Editar la hoja" className="flex flex-wrap items-center gap-2">
          <Alternar activo={recortando} onClick={() => (recortando ? aplicarRecorte() : empezarRecorte())}>
            <Crop className="size-4" aria-hidden />
            Recortar
          </Alternar>
          <Alternar activo={herramienta === "escribir"} onClick={() => setHerramienta((h) => (h === "escribir" ? null : "escribir"))} deshabilitado={recortando}>
            <Type className="size-4" aria-hidden />
            Escribir
          </Alternar>
          <BotonHerr etiqueta="Girar a la izquierda" onClick={() => girar(abierta, -90)}>
            <RotateCcw className="size-4" />
          </BotonHerr>
          <BotonHerr etiqueta="Girar a la derecha" onClick={() => girar(abierta, 90)}>
            <RotateCw className="size-4" />
          </BotonHerr>
          <BotonHerr etiqueta="Sacar esta hoja" onClick={() => sacar(abierta)} deshabilitado={n === 1}>
            <Trash2 className="size-4" />
          </BotonHerr>
          {recortando && (
            <>
              <span className="mx-1 h-6 w-px bg-renglon" aria-hidden />
              <button type="button" onClick={aplicarRecorte} className={claseBoton("principal")}>
                <Check className="size-4" aria-hidden />
                Aplicar recorte
              </button>
              <button type="button" onClick={cancelarRecorte} className={claseBoton("secundario")}>
                Cancelar
              </button>
              {recorteUtil(hoja.recorte) && (
                <button type="button" onClick={() => cambiar(abierta, (h) => ({ ...h, recorte: undefined }))} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-tapa underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-tapa">
                  <X className="size-4" aria-hidden />
                  Hoja entera
                </button>
              )}
            </>
          )}
          {textoControles}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <BotonHerr etiqueta="Hoja anterior" onClick={() => ir(abierta - 1)} deshabilitado={abierta === 0}>
            <ChevronLeft className="size-4" />
          </BotonHerr>
          <Rotulo como="p" className="min-w-28 text-center tabular-nums">
            Hoja {abierta + 1} de {n}
          </Rotulo>
          <BotonHerr etiqueta="Hoja siguiente" onClick={() => ir(abierta + 1)} deshabilitado={abierta === n - 1}>
            <ChevronRight className="size-4" />
          </BotonHerr>
        </div>
        {salida && (
          <>
            <span className="mx-1 hidden h-6 w-px bg-renglon sm:block" aria-hidden />
            {salida}
          </>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        {n > 1 && (
          <nav aria-label="Hojas" className="hidden w-32 shrink-0 overflow-y-auto border-r border-renglon bg-papel p-3 md:block">
            <ol className="flex flex-col gap-3">
              {hojas.map((h, i) => (
                <li key={h.indice}>
                  <button
                    type="button"
                    ref={i === abierta ? miniActual : undefined}
                    onClick={() => ir(i)}
                    aria-current={i === abierta ? "page" : undefined}
                    aria-label={`Hoja ${i + 1}`}
                    className={`relative block w-full cursor-pointer rounded-sm ring-offset-2 ring-offset-papel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapa ${i === abierta ? "ring-2 ring-tapa" : "opacity-70 hover:opacity-100"}`}
                  >
                    <span className="block border border-renglon">{h.url ? <Lamina hoja={h} recortada /> : <span className="block aspect-[3/4] bg-papel" />}</span>
                    <span className="absolute right-1 bottom-1 rounded bg-tapa px-1 text-[10px] text-white tabular-nums">{i + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          <div ref={escenarioRef} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6">
            <div className="relative" style={{ width: anchoHoja || undefined }}>
              <div className="border border-renglon">
                <Lamina hoja={hoja} src={grandes[hoja.indice]} recortada={!recortando} refVista={vistaRef}>
                  {/* Capa para tocar la hoja (escribir) y la sombra de lo que queda afuera del recorte. */}
                  <div
                    className={`absolute inset-0 ${herramienta === "escribir" ? "cursor-text" : ""}`}
                    onClick={(e) => {
                      if (herramienta === "escribir") tocarHoja(e);
                      else if (e.target === e.currentTarget) setElegido(null);
                    }}
                  />
                  {recortando && <Afuera r={recorteVista} />}
                  {hoja.textos.map((t) => (
                    <TextoEditable
                      key={t.id}
                      t={t}
                      estilo={posTexto(t, hoja, v.ancho)}
                      elegido={elegido === t.id}
                      bloqueado={recortando}
                      onElegir={() => setElegido(t.id)}
                      onCambiar={(texto) => cambiarTexto(t.id, (x) => ({ ...x, texto }))}
                      onSoltar={() => {
                        if (!t.texto.trim()) borrarTexto(t.id);
                      }}
                      onArrastrar={(e) => arrastrarTexto(t, e)}
                    />
                  ))}
                  {recortando && <Marco r={recorteVista} onAsa={arrastrarAsa} onTecla={teclaRecorte} />}
                </Lamina>
              </div>
              {!grandes[hoja.indice] && (
                <span className="absolute top-2 right-2 inline-flex items-center gap-1.5 rounded-md bg-papel/90 px-2 py-1 text-xs text-lapiz" role="status">
                  <Esquina tam={12} />
                  Mejorando la imagen…
                </span>
              )}
            </div>
          </div>
          <p className="shrink-0 px-6 pb-4 text-center text-[13px] leading-5 text-lapiz" aria-live="polite">
            {ayuda}
          </p>
        </main>
      </div>
    </div>,
    document.body,
  );
}

/** Lo que queda afuera del recorte, oscurecido mientras se recorta. */
function Afuera({ r }: { r: Rect }) {
  if (!recorteUtil(r)) return null;
  const c = "pointer-events-none absolute bg-tinta/45";
  return (
    <>
      <div className={c} style={{ left: 0, right: 0, top: 0, height: `${r.y * 100}%` }} />
      <div className={c} style={{ left: 0, right: 0, top: `${(r.y + r.h) * 100}%`, bottom: 0 }} />
      <div className={c} style={{ left: 0, width: `${r.x * 100}%`, top: `${r.y * 100}%`, height: `${r.h * 100}%` }} />
      <div className={c} style={{ left: `${(r.x + r.w) * 100}%`, right: 0, top: `${r.y * 100}%`, height: `${r.h * 100}%` }} />
    </>
  );
}

const ASAS: { asa: Exclude<Asa, "mover">; x: number; y: number; cursor: string }[] = [
  { asa: "no", x: 0, y: 0, cursor: "nwse-resize" },
  { asa: "n", x: 0.5, y: 0, cursor: "ns-resize" },
  { asa: "ne", x: 1, y: 0, cursor: "nesw-resize" },
  { asa: "e", x: 1, y: 0.5, cursor: "ew-resize" },
  { asa: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { asa: "s", x: 0.5, y: 1, cursor: "ns-resize" },
  { asa: "so", x: 0, y: 1, cursor: "nesw-resize" },
  { asa: "o", x: 0, y: 0.5, cursor: "ew-resize" },
];

function Marco({ r, onAsa, onTecla }: { r: Rect; onAsa: (a: Asa, e: React.PointerEvent) => void; onTecla: (e: React.KeyboardEvent) => void }) {
  return (
    <div
      role="group"
      tabIndex={0}
      aria-label="Marco del recorte"
      onPointerDown={(e) => onAsa("mover", e)}
      onKeyDown={onTecla}
      className="absolute cursor-move touch-none outline-2 -outline-offset-1 outline-tapa outline-solid focus-visible:outline-[3px]"
      style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
    >
      {ASAS.map((a) => (
        <span
          key={a.asa}
          onPointerDown={(e) => onAsa(a.asa, e)}
          className="absolute flex size-7 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
          style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, cursor: a.cursor }}
          aria-hidden
        >
          <span className={`block rounded-[3px] border-2 border-tapa bg-papel ${a.asa.length === 2 ? "size-3.5" : a.x === 0.5 ? "h-2.5 w-5" : "h-5 w-2.5"}`} />
        </span>
      ))}
    </div>
  );
}

function TextoEditable({
  t,
  estilo,
  elegido,
  bloqueado,
  onElegir,
  onCambiar,
  onSoltar,
  onArrastrar,
}: {
  t: Texto;
  estilo: React.CSSProperties;
  elegido: boolean;
  bloqueado: boolean;
  onElegir: () => void;
  onCambiar: (texto: string) => void;
  onSoltar: () => void;
  onArrastrar: (e: React.PointerEvent) => void;
}) {
  return (
    <div className={`absolute ${bloqueado ? "pointer-events-none" : ""}`} style={estilo}>
      {elegido && !bloqueado && (
        <span
          onPointerDown={onArrastrar}
          aria-hidden
          className="absolute top-0 right-full mr-1 flex size-6 cursor-move touch-none items-center justify-center rounded-md bg-tapa text-white"
          style={{ fontSize: 16 }}
        >
          <Move className="size-3.5" />
        </span>
      )}
      {/* El ancho lo da una copia invisible del texto; el campo va encima, en la misma celda. */}
      <span className="inline-grid">
        <span className="invisible col-start-1 row-start-1 whitespace-pre px-[0.1em]">{t.texto || "Texto"}</span>
        <input
          aria-label="Texto sobre la hoja"
          value={t.texto}
          placeholder="Texto"
          autoFocus={elegido && !t.texto}
          onFocus={onElegir}
          onBlur={onSoltar}
          onChange={(e) => onCambiar(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          className={`col-start-1 row-start-1 w-full min-w-0 rounded-[2px] bg-transparent px-[0.1em] text-tinta outline-offset-2 placeholder:text-lapiz/70 ${
            elegido ? "outline-1 outline-tapa outline-dashed" : "outline-0 hover:outline-1 hover:outline-renglon hover:outline-dashed"
          }`}
          style={{ font: "inherit", lineHeight: 1 }}
        />
      </span>
    </div>
  );
}

function Alternar({ activo, onClick, deshabilitado, children }: { activo: boolean; onClick: () => void; deshabilitado?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      disabled={deshabilitado}
      className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa disabled:cursor-not-allowed disabled:opacity-40 ${
        activo ? "border-tapa bg-tapa text-white" : "border-tapa text-tapa hover:bg-elegido"
      }`}
    >
      {children}
    </button>
  );
}

function BotonHerr({ etiqueta, onClick, deshabilitado, children }: { etiqueta: string; onClick: () => void; deshabilitado?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      onClick={onClick}
      disabled={deshabilitado}
      className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-lapiz transition-colors duration-150 hover:bg-elegido hover:text-tapa focus-visible:outline-2 focus-visible:outline-tapa disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}
