"use client";

// La parte que se usa de cada herramienta PDF: soltar o elegir, los archivos como renglones (o las hojas como
// miniaturas), las opciones y el botón. Todo pasa en el navegador; el resultado se descarga solo.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Download, FileText, PencilLine, RotateCcw, RotateCw, Share2, Trash2, Upload, X } from "lucide-react";
import { acceptDe, porSlug, tipoDe, type Tipo } from "@/lib/herramientas/catalogo";
import { descargar, olvidarArchivos, sinExtension, textoPeso, verArchivos, zip } from "@/lib/herramientas/descargar";
import { ErrorHerramienta, NIVELES, abrirParaDibujar, aJpg, comprimir, contarHojas, imagenHoja, reordenar, separar, unir, type Nivel } from "@/lib/herramientas/pdf";
import { Esquina, claseBoton } from "../libreta";
import { CapaSoltar, useArrastre } from "../soltar";
import { BotonTelefono, PanelTelefono } from "../Telefono";
import EditorHoja, { Lamina, type Hoja } from "./EditorHoja";

type Item = { id: number; archivo: File; tipo: Tipo; hojas?: number };
type Parte = { nombre: string; datos: Blob | Uint8Array; tipo: string };
/** `partes`: si el resultado es un .zip, los archivos sueltos (para compartir: los navegadores no comparten .zip). */
type Resultado = Parte & { peso: number; antes?: number; nota?: string; partes?: Parte[] };

let siguienteId = 1;

const DE_A_UNO = new Set(["separar-pdf", "ordenar-pdf"]);
const CON_HOJAS = new Set(["separar-pdf", "ordenar-pdf"]);

function pesoDe(d: Blob | Uint8Array) {
  return d instanceof Blob ? d.size : d.byteLength;
}

/**
 * `enPortada`: la herramienta se abre dentro de la portada con lo que soltaron ahí, sin cambiar de página.
 * Las que no piden decidir nada (todas menos separar y ordenar) arrancan solas.
 */
export default function Herramienta({
  slug,
  archivos,
  enPortada,
}: {
  slug: string;
  archivos?: File[];
  /** En la portada, lo que se suma o se saca acá también queda allá, para usarlo con otra herramienta. */
  enPortada?: { onVolver: () => void; onSumar: (archivos: File[]) => void; onQuitar: (archivos: File[]) => void };
}) {
  const h = porSlug(slug)!;
  const deAUno = DE_A_UNO.has(slug);
  // Lo que se soltó en la portada, si llegaron desde ahí.
  const [inicial] = useState(() => filtrar(archivos ?? verArchivos(), slug));
  const [items, setItems] = useState<Item[]>(inicial.nuevos);
  const [aviso, setAviso] = useState<string | null>(inicial.aviso);
  const [error, setError] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [nivel, setNivel] = useState<Nivel>("liviano");
  const [modo, setModo] = useState<"cada" | "elegir">("cada");
  const [hojas, setHojas] = useState<Hoja[]>([]);
  const [elegidas, setElegidas] = useState<Set<number>>(new Set());
  const [telefono, setTelefono] = useState(false);

  function sumar(lista: FileList | File[]) {
    setError(null);
    setResultado(null);
    const { nuevos, aviso } = filtrar(lista, slug);
    setAviso(aviso);
    if (!nuevos.length) return;
    if (deAUno) enPortada?.onQuitar(items.map((x) => x.archivo));
    enPortada?.onSumar(nuevos.map((x) => x.archivo));
    setItems((a) => (deAUno ? nuevos : [...a, ...nuevos]));
  }

  // Lo que se soltó en la portada ya entró como estado inicial: se suelta acá.
  useEffect(() => olvidarArchivos(), []);

  // Cuántas hojas tiene cada PDF, para el renglón.
  useEffect(() => {
    for (const it of items) {
      if (it.tipo !== "pdf" || it.hojas !== undefined) continue;
      contarHojas(it.archivo)
        .then((n) => setItems((l) => l.map((x) => (x.id === it.id ? { ...x, hojas: n } : x))))
        .catch((e) => {
          setError(e instanceof ErrorHerramienta ? e.message : `«${it.archivo.name}» no se pudo abrir.`);
          setItems((l) => l.filter((x) => x.id !== it.id));
        });
    }
  }, [items]);

  // Separar y ordenar muestran las hojas del PDF como miniaturas.
  const pdfConHojas = CON_HOJAS.has(slug) ? items[0]?.archivo : undefined;
  useEffect(() => {
    let vivo = true;
    const urls: string[] = [];
    (async () => {
      setElegidas(new Set());
      setHojas([]);
      if (!pdfConHojas) return;
      try {
        const { doc, cerrar } = await abrirParaDibujar(pdfConHojas);
        if (!vivo) return void cerrar();
        setHojas(Array.from({ length: doc.numPages }, (_, i) => ({ indice: i, giro: 0, textos: [] })));
        for (let n = 1; n <= doc.numPages && vivo; n++) {
          const { url, ancho, alto } = await imagenHoja(doc, n, 320);
          urls.push(url);
          if (vivo) setHojas((l) => l.map((x) => (x.indice === n - 1 ? { ...x, url, ancho, alto } : x)));
        }
        await cerrar();
      } catch (e) {
        if (vivo) setError(e instanceof ErrorHerramienta ? e.message : "No se pudo abrir el PDF.");
      }
    })();
    return () => {
      vivo = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [pdfConHojas]);

  // Ordenar y girar: el PDF se va armando solo (medio segundo después del último cambio), así en el editor
  // «Compartir» lo tiene listo al tocarlo. `para` dice con qué hojas se armó.
  const [previa, setPrevia] = useState<{ para: Hoja[]; r: Resultado } | null>(null);
  useEffect(() => {
    if (slug !== "ordenar-pdf" || !items[0] || !hojas.length) return;
    let vivo = true;
    const archivo = items[0].archivo;
    const t = setTimeout(() => {
      reordenar(archivo, hojas.map((x) => ({ indice: x.indice, giro: x.giro, recorte: x.recorte, textos: x.textos })))
        .then((datos) => {
          if (vivo) setPrevia({ para: hojas, r: { nombre: `${sinExtension(archivo.name)}-ordenado.pdf`, datos, tipo: "application/pdf", peso: datos.byteLength } });
        })
        .catch(() => {});
    }, 500);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [slug, items, hojas]);
  const salidaEditor = <SalidaEditor resultado={previa?.para === hojas ? previa.r : null} />;

  const arrastre = useArrastre(sumar);
  const ocupado = progreso !== null;
  const minimo = slug === "unir-pdf" ? 2 : 1;
  const faltaElegir = slug === "separar-pdf" && modo === "elegir" && elegidas.size === 0;
  const listo = items.length >= minimo && !faltaElegir && !ocupado && (!CON_HOJAS.has(slug) || hojas.length > 0);

  async function hacer(conNivel: Nivel = nivel) {
    setError(null);
    setResultado(null);
    setProgreso("Preparando…");
    const avance = (verbo: string) => (hechas: number, total: number) => setProgreso(total > 1 ? `${verbo} ${Math.min(hechas + 1, total)} de ${total}…` : `${verbo}…`);
    try {
      const r = await procesar(slug, items, { nivel: conNivel, modo, elegidas, hojas, avance, setProgreso });
      // No se descarga solo: en «Listo» se elige descargarlo o compartirlo.
      setResultado(r);
    } catch (e) {
      setError(e instanceof ErrorHerramienta ? e.message : "Algo falló al procesar los archivos. Probá de nuevo; si sigue pasando, escribinos.");
      console.error(e);
    } finally {
      setProgreso(null);
    }
  }

  // En la portada, las herramientas sin opciones arrancan apenas se eligen (una sola vez).
  const arranco = useRef(false);
  useEffect(() => {
    if (!enPortada || arranco.current || CON_HOJAS.has(slug) || items.length < minimo) return;
    arranco.current = true;
    void Promise.resolve().then(() => hacer());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function reiniciar() {
    if (enPortada) return enPortada.onVolver();
    setItems([]);
    setResultado(null);
    setError(null);
    setAviso(null);
  }

  const mover = (i: number, d: -1 | 1) => {
    setResultado(null);
    setItems((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  };

  const sustantivo = h.acepta[0] === "imagen" ? "fotos" : h.acepta[0] === "word" ? "el documento" : h.acepta[0] === "planilla" ? "la planilla" : deAUno ? "el PDF" : "los PDF";
  // Lo que llega del teléfono entra como si lo hubieran elegido acá.
  const panelTelefono = <PanelTelefono onArchivo={(f) => sumar([f])} onCerrar={() => setTelefono(false)} queAcepta={sustantivo === "fotos" ? "las fotos" : sustantivo} />;

  return (
    <div {...(enPortada ? {} : arrastre.props)} className={enPortada ? "w-full text-left" : "pr-4 pb-16 pl-20 sm:pr-12"}>
      {enPortada && (
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <h2 className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa">{h.nombre}</h2>
          <button type="button" onClick={enPortada.onVolver} disabled={ocupado} className="inline-flex items-center gap-1.5 rounded text-sm text-lapiz underline-offset-4 hover:text-tapa hover:underline focus-visible:outline-2 focus-visible:outline-tapa disabled:opacity-50">
            <ArrowLeft className="size-4" aria-hidden />
            Elegir otra herramienta
          </button>
        </div>
      )}
      {/* El panel del teléfono queda siempre en el mismo lugar: si se moviera, se armaría otra conexión. */}
      {telefono && <div className={`relative z-[2] max-w-4xl rounded-[20px] border-2 border-dashed border-tapa bg-papel px-6 py-8 sm:px-10 ${items.length ? "mb-6" : ""}`}>{panelTelefono}</div>}
      {items.length === 0 ? (
        !telefono && (
          <div className="relative z-[2] flex min-h-72 max-w-4xl flex-col items-start justify-center rounded-[20px] border-2 border-dashed border-tapa bg-papel px-6 py-10 sm:px-10">
            <h2 className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa sm:text-4xl">Soltá {sustantivo} acá</h2>
            <p className="mt-2 max-w-[56ch] text-base leading-7 text-lapiz">Elegilos desde tu compu o arrastralos a cualquier parte de esta página.</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Elegir accept={acceptDe(h.acepta)} varios={!deAUno} onElegir={sumar} grande texto={h.acepta[0] === "imagen" ? "Elegir fotos" : h.acepta[0] === "pdf" ? (deAUno ? "Elegir PDF" : "Elegir los PDF") : "Elegir archivo"} />
              <BotonTelefono grande onClick={() => setTelefono(true)} />
            </div>
            <p className="mt-5 text-sm text-lapiz">
              <strong className="font-semibold text-ok">Gratis y sin cuenta.</strong> Tus archivos no salen de tu compu.
            </p>
          </div>
        )
      ) : (
        <div className="max-w-4xl">
          <ul className="border-t border-renglon" aria-label="Archivos elegidos">
            {items.map((it, i) => (
              <li key={it.id} className="flex min-h-16 items-center gap-3 border-b border-renglon py-2">
                <FileText className="size-5 shrink-0 text-tapa" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-tinta">{it.archivo.name}</span>
                  <span className="text-[13px] text-lapiz tabular-nums">
                    {textoPeso(it.archivo.size)}
                    {it.tipo === "pdf" && (it.hojas === undefined ? " · contando hojas…" : ` · ${it.hojas} ${it.hojas === 1 ? "hoja" : "hojas"}`)}
                  </span>
                </span>
                {!deAUno && items.length > 1 && (
                  <>
                    <BotonIcono etiqueta={`Subir ${it.archivo.name}`} onClick={() => mover(i, -1)} deshabilitado={i === 0 || ocupado}>
                      <ArrowUp className="size-4" />
                    </BotonIcono>
                    <BotonIcono etiqueta={`Bajar ${it.archivo.name}`} onClick={() => mover(i, 1)} deshabilitado={i === items.length - 1 || ocupado}>
                      <ArrowDown className="size-4" />
                    </BotonIcono>
                  </>
                )}
                <BotonIcono etiqueta={`Quitar ${it.archivo.name}`} onClick={() => {
                    setResultado(null);
                    setItems((l) => l.filter((x) => x.id !== it.id));
                    enPortada?.onQuitar([it.archivo]);
                  }} deshabilitado={ocupado}>
                  <X className="size-4" />
                </BotonIcono>
              </li>
            ))}
          </ul>

          {!deAUno && !telefono && (
            <div className="flex min-h-16 flex-wrap items-center gap-3">
              <Elegir accept={acceptDe(h.acepta)} varios onElegir={sumar} texto={slug === "unir-pdf" && items.length < 2 ? "Sumar otro PDF" : "Sumar más archivos"} />
              <BotonTelefono onClick={() => setTelefono(true)} />
            </div>
          )}

          {slug === "comprimir-pdf" && (
            <OpcionesComprimir
              nivel={nivel}
              setNivel={(n) => {
                setNivel(n);
                setResultado(null);
              }}
            />
          )}
          {slug === "separar-pdf" && (
            <OpcionesSeparar
              modo={modo}
              setModo={(m) => {
                setModo(m);
                setResultado(null);
              }}
              hojas={hojas.length}
            />
          )}
          {CON_HOJAS.has(slug) && (slug === "ordenar-pdf" || modo === "elegir") && (
            <Hojas
              archivo={items[0].archivo}
              salida={salidaEditor}
              hojas={hojas}
              setHojas={(f) => {
                setResultado(null);
                setHojas(f);
              }}
              ordenar={slug === "ordenar-pdf"}
              elegidas={elegidas}
              setElegidas={(f) => {
                setResultado(null);
                setElegidas(f);
              }}
            />
          )}
        </div>
      )}

      {aviso && <p className="mt-4 max-w-4xl text-sm text-aviso">{aviso}</p>}

      {items.length > 0 && !resultado && (
        <div className="mt-6 flex max-w-4xl flex-wrap items-center gap-4">
          <button type="button" onClick={() => hacer()} disabled={!listo} className={claseBoton("principal", "h-14 rounded-2xl px-7 text-base")}>
            {h.accion}
          </button>
          {progreso && (
            <span role="status" className="inline-flex items-center gap-2 text-sm text-lapiz">
              <Esquina />
              {progreso}
            </span>
          )}
          {!progreso && slug === "unir-pdf" && items.length < 2 && <span className="text-sm text-lapiz">Sumá por lo menos otro archivo para unir.</span>}
          {!progreso && faltaElegir && <span className="text-sm text-lapiz">Tocá las hojas que querés sacar.</span>}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 max-w-4xl text-sm text-error">
          {error}
        </p>
      )}

      {resultado && (
        <Listo
          resultado={resultado}
          onOtra={reiniciar}
          textoOtra={enPortada ? "Hacer otra cosa con los archivos" : "Empezar con otros archivos"}
          conLinkOtras={!enPortada}
          // Si "Liviano" quedó feo, rehacerlo con más calidad sin volver a elegir el archivo.
          onMejor={slug === "comprimir-pdf" && nivel === "liviano" ? () => { setNivel("medio"); void hacer("medio"); } : undefined}
        />
      )}

      {!enPortada && arrastre.encima && <CapaSoltar texto={`Soltá ${sustantivo}`} detalle="Se procesan en tu compu, no se suben" />}
    </div>
  );
}

/** Separa lo que sirve para esta herramienta de lo que no; las de a un PDF se quedan con el primero. */
function filtrar(lista: FileList | File[], slug: string): { nuevos: Item[]; aviso: string | null } {
  const h = porSlug(slug)!;
  const nuevos: Item[] = [];
  const malos: string[] = [];
  for (const archivo of Array.from(lista)) {
    const tipo = tipoDe(archivo);
    if (tipo && h.acepta.includes(tipo)) nuevos.push({ id: siguienteId++, archivo, tipo });
    else malos.push(archivo.name);
  }
  let aviso = malos.length ? `${malos.length === 1 ? `«${malos[0]}» no sirve` : `${malos.length} archivos no sirven`} para ${h.nombre.toLowerCase()}.` : null;
  if (DE_A_UNO.has(slug) && nuevos.length > 1) {
    aviso = `Esta herramienta trabaja con un PDF a la vez: se usa «${nuevos[0].archivo.name}».`;
    nuevos.length = 1;
  }
  return { nuevos, aviso };
}

async function procesar(
  slug: string,
  items: Item[],
  o: {
    nivel: Nivel;
    modo: "cada" | "elegir";
    elegidas: Set<number>;
    hojas: Hoja[];
    avance: (verbo: string) => (hechas: number, total: number) => void;
    setProgreso: (t: string) => void;
  },
): Promise<Resultado> {
  const primero = sinExtension(items[0].archivo.name);
  const pdf = (datos: Uint8Array | Blob, nombre: string, extra: Partial<Resultado> = {}): Resultado => ({ nombre, datos, tipo: "application/pdf", peso: pesoDe(datos), ...extra });
  const varios = async (partes: { nombre: string; datos: Blob | Uint8Array }[], nombreZip: string, tipoUno: string): Promise<Resultado> => {
    if (partes.length === 1) return { nombre: partes[0].nombre, datos: partes[0].datos, tipo: tipoUno, peso: pesoDe(partes[0].datos) };
    const z = await zip(partes);
    return { nombre: nombreZip, datos: z, tipo: "application/zip", peso: z.size, nota: `${partes.length} archivos en un .zip`, partes: partes.map((x) => ({ ...x, tipo: tipoUno })) };
  };

  switch (slug) {
    case "unir-pdf":
    case "imagenes-a-pdf": {
      const entradas = items.map((it) => ({ archivo: it.archivo, tipo: it.tipo as "pdf" | "imagen" }));
      const datos = await unir(entradas, o.avance(slug === "unir-pdf" ? "Uniendo" : "Armando"));
      return pdf(datos, slug === "unir-pdf" ? `${primero}-unido.pdf` : `${primero}.pdf`);
    }
    case "separar-pdf": {
      o.setProgreso("Separando…");
      const total = o.hojas.length;
      if (o.modo === "elegir") {
        const grupo = [...o.elegidas].sort((a, b) => a - b);
        const [datos] = await separar(items[0].archivo, [grupo]);
        return pdf(datos, `${primero}-hojas.pdf`, { nota: `${grupo.length} de ${total} hojas` });
      }
      const partes = await separar(items[0].archivo, Array.from({ length: total }, (_, i) => [i]));
      const ancho = String(total).length;
      return varios(partes.map((d, i) => ({ nombre: `${primero}-hoja-${String(i + 1).padStart(ancho, "0")}.pdf`, datos: d })), `${primero}-hojas.zip`, "application/pdf");
    }
    case "ordenar-pdf": {
      o.setProgreso("Guardando…");
      const datos = await reordenar(items[0].archivo, o.hojas.map((x) => ({ indice: x.indice, giro: x.giro, recorte: x.recorte, textos: x.textos })));
      return pdf(datos, `${primero}-ordenado.pdf`);
    }
    case "comprimir-pdf": {
      const partes: { nombre: string; datos: Blob | Uint8Array }[] = [];
      let antes = 0;
      let sinAchicar = 0;
      for (const [k, it] of items.entries()) {
        const avance = o.avance(items.length > 1 ? `Comprimiendo ${k + 1} de ${items.length}: hoja` : "Comprimiendo hoja");
        const achicado = await comprimir(it.archivo, o.nivel, avance);
        antes += it.archivo.size;
        // Si no achica (un PDF que es solo texto), queda el original.
        const achica = achicado.byteLength < it.archivo.size;
        if (!achica) sinAchicar++;
        const datos = achica ? achicado : it.archivo;
        partes.push({ nombre: `${sinExtension(it.archivo.name)}-${o.nivel === "liviano" ? "liviano" : "calidad-media"}.pdf`, datos });
      }
      const r = await varios(partes, "pdf-livianos.zip", "application/pdf");
      const nota =
        sinAchicar === items.length
          ? "No se pudo achicar más: ya pesaba poco. Te dejamos el original."
          : sinAchicar
            ? `${sinAchicar} ${sinAchicar === 1 ? "archivo ya pesaba poco y quedó" : "archivos ya pesaban poco y quedaron"} como estaban.`
            : r.nota;
      return { ...r, antes, nota };
    }
    case "word-a-pdf":
    case "excel-a-pdf": {
      const { wordAPdf, planillaAPdf, textoAPdf } = await import("@/lib/herramientas/convertir");
      const partes: { nombre: string; datos: Blob }[] = [];
      for (const [k, it] of items.entries()) {
        o.setProgreso(items.length > 1 ? `Convirtiendo ${k + 1} de ${items.length}…` : "Convirtiendo…");
        const datos = it.tipo === "word" ? await wordAPdf(it.archivo) : it.tipo === "texto" ? await textoAPdf(it.archivo) : await planillaAPdf(it.archivo);
        partes.push({ nombre: `${sinExtension(it.archivo.name)}.pdf`, datos });
      }
      return varios(partes, "convertidos.zip", "application/pdf");
    }
    case "pdf-a-jpg": {
      const partes: { nombre: string; datos: Blob }[] = [];
      for (const [k, it] of items.entries()) {
        const imgs = await aJpg(it.archivo, o.avance(items.length > 1 ? `Archivo ${k + 1} de ${items.length}: hoja` : "Convirtiendo hoja"));
        const base = sinExtension(it.archivo.name);
        const ancho = String(imgs.length).length;
        imgs.forEach((b, i) => partes.push({ nombre: imgs.length === 1 ? `${base}.jpg` : `${base}-${String(i + 1).padStart(ancho, "0")}.jpg`, datos: b }));
      }
      return varios(partes, `${primero}-imagenes.zip`, "image/jpeg");
    }
  }
  throw new ErrorHerramienta("Herramienta desconocida.");
}

function Elegir({ accept, varios, onElegir, texto, grande }: { accept: string; varios: boolean; onElegir: (f: FileList) => void; texto: string; grande?: boolean }) {
  return (
    <label
      className={claseBoton(grande ? "principal" : "secundario", `${grande ? "h-14 rounded-2xl px-7 text-base" : ""} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-tapa`)}
    >
      <Upload className={grande ? "size-5" : "size-4"} aria-hidden />
      {texto}
      <input
        type="file"
        multiple={varios}
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) onElegir(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function BotonIcono({ etiqueta, onClick, deshabilitado, chico, children }: { etiqueta: string; onClick: () => void; deshabilitado?: boolean; chico?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      onClick={onClick}
      disabled={deshabilitado}
      className={`flex ${chico ? "size-9" : "size-10"} shrink-0 cursor-pointer items-center justify-center rounded-lg text-lapiz transition-colors duration-150 hover:bg-elegido hover:text-tapa focus-visible:outline-2 focus-visible:outline-tapa disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent`}
    >
      {children}
    </button>
  );
}

/** Dos opciones como chips de filtro (radio). */
function Eleccion<T extends string>({ rotulo, valor, onCambio, opciones }: { rotulo: string; valor: T; onCambio: (v: T) => void; opciones: { v: T; texto: string; detalle: string }[] }) {
  return (
    <fieldset className="mt-4">
      <legend className="font-cond text-sm font-bold tracking-[0.05em] text-tapa uppercase">{rotulo}</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {opciones.map((op) => {
          const on = op.v === valor;
          return (
            <label
              key={op.v}
              className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border-[1.5px] bg-papel px-4 py-3 transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-tapa ${
                on ? "border-tapa" : "border-renglon hover:border-tapa/50"
              }`}
            >
              <input type="radio" className="sr-only" checked={on} onChange={() => onCambio(op.v)} />
              <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${on ? "border-tapa bg-tapa text-white" : "border-renglon"}`} aria-hidden>
                {on && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              <span>
                <span className={`block text-[15px] font-semibold ${on ? "text-tapa" : "text-tinta"}`}>{op.texto}</span>
                <span className="block text-[13px] leading-5 text-lapiz">{op.detalle}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function OpcionesComprimir({ nivel, setNivel }: { nivel: Nivel; setNivel: (n: Nivel) => void }) {
  return (
    <>
      <Eleccion
        rotulo="Cuánto achicarlo"
        valor={nivel}
        onCambio={setNivel}
        opciones={[
          { v: "liviano", texto: "Liviano", detalle: `Para WhatsApp o mail. Hojas a ${NIVELES.liviano.maxLado} px.` },
          { v: "medio", texto: "Calidad media", detalle: `Pesa algo más y se lee mejor. Hojas a ${NIVELES.medio.maxLado} px.` },
        ]}
      />
      <p className="mt-3 max-w-[64ch] text-[13px] leading-5 text-lapiz">Para achicarlo, cada hoja se guarda como imagen: se lee igual, pero el texto ya no se puede copiar.</p>
    </>
  );
}

function OpcionesSeparar({ modo, setModo, hojas }: { modo: "cada" | "elegir"; setModo: (m: "cada" | "elegir") => void; hojas: number }) {
  return (
    <Eleccion
      rotulo="Cómo separarlo"
      valor={modo}
      onCambio={setModo}
      opciones={[
        { v: "cada", texto: "Una por hoja", detalle: hojas ? `Quedan ${hojas} PDF, en un .zip` : "Un PDF por cada hoja" },
        { v: "elegir", texto: "Elegir hojas", detalle: "Las que marques pasan a un PDF nuevo" },
      ]}
    />
  );
}

function Hojas({
  archivo,
  salida,
  hojas,
  setHojas,
  ordenar,
  elegidas,
  setElegidas,
}: {
  archivo: File;
  salida: React.ReactNode;
  hojas: Hoja[];
  setHojas: React.Dispatch<React.SetStateAction<Hoja[]>>;
  ordenar: boolean;
  elegidas: Set<number>;
  setElegidas: React.Dispatch<React.SetStateAction<Set<number>>>;
}) {
  const arrastrada = useRef<number | null>(null);
  const [abierta, setAbierta] = useState<number | null>(null);
  if (!hojas.length)
    return (
      <p className="mt-6 inline-flex items-center gap-2 text-sm text-lapiz" role="status">
        <Esquina />
        Abriendo las hojas…
      </p>
    );

  const mover = (de: number, a: number) =>
    setHojas((l) => {
      if (a < 0 || a >= l.length || de === a) return l;
      const c = [...l];
      const [x] = c.splice(de, 1);
      c.splice(a, 0, x);
      return c;
    });
  const girar = (i: number, d: number) => setHojas((l) => l.map((x, k) => (k === i ? { ...x, giro: (x.giro + d + 360) % 360 } : x)));
  const sacar = (i: number) => {
    setHojas((l) => (l.length > 1 ? l.filter((_, k) => k !== i) : l));
    if (abierta !== null && abierta >= hojas.length - 1) setAbierta(Math.max(0, hojas.length - 2));
  };
  const cambiar = (i: number, f: (h: Hoja) => Hoja) => setHojas((l) => l.map((x, k) => (k === i ? f(x) : x)));

  if (ordenar && abierta !== null)
    return <EditorHoja archivo={archivo} hojas={hojas} abierta={Math.min(abierta, hojas.length - 1)} setAbierta={setAbierta} cambiar={cambiar} girar={girar} sacar={sacar} onCerrar={() => setAbierta(null)} salida={salida} />;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-renglon pb-3">
        <p className="font-cond text-sm font-bold tracking-[0.05em] text-tapa uppercase">{ordenar ? "Hojas" : "Tocá las hojas que querés sacar"}</p>
        <p className="text-[13px] text-lapiz tabular-nums">
          {ordenar ? `${hojas.length} ${hojas.length === 1 ? "hoja" : "hojas"} · arrastralas para cambiar el orden; tocá una para recortarla o escribirle` : `${elegidas.size} de ${hojas.length} elegidas`}
        </p>
      </div>
      <ol className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-3 gap-y-6 sm:gap-x-4">
        {hojas.map((hj, i) => {
          const on = elegidas.has(hj.indice);
          const papel = (
            <span className={`flex aspect-[3/4] items-center justify-center overflow-hidden rounded-md border bg-papel p-1.5 ${on ? "border-tapa ring-2 ring-tapa" : "border-renglon"}`}>
              {hj.url ? (
                <span className="block border border-renglon" style={encuadre(hj)}>
                  <Lamina hoja={hj} recortada />
                </span>
              ) : (
                <Esquina />
              )}
            </span>
          );
          return (
            <li
              key={hj.indice}
              draggable={ordenar}
              onDragStart={(e) => {
                arrastrada.current = i;
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (ordenar && arrastrada.current !== null) e.preventDefault();
              }}
              onDrop={(e) => {
                if (arrastrada.current === null) return;
                e.preventDefault();
                e.stopPropagation();
                mover(arrastrada.current, i);
                arrastrada.current = null;
              }}
              className={ordenar ? "cursor-grab active:cursor-grabbing" : ""}
            >
              {ordenar ? (
                <button type="button" onClick={() => setAbierta(i)} aria-label={`Abrir la hoja ${hj.indice + 1} en grande`} className="block w-full cursor-pointer rounded-md hover:[&>span]:border-tapa focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa">
                  {papel}
                </button>
              ) : (
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`Hoja ${hj.indice + 1}`}
                  onClick={() =>
                    setElegidas((s) => {
                      const n = new Set(s);
                      if (n.has(hj.indice)) n.delete(hj.indice);
                      else n.add(hj.indice);
                      return n;
                    })
                  }
                  className="relative block w-full cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa"
                >
                  {papel}
                  {on && (
                    <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-tapa text-white" aria-hidden>
                      <Check className="size-4" strokeWidth={3} />
                    </span>
                  )}
                </button>
              )}
              {ordenar ? (
                <>
                  <span className="mt-1 flex items-center justify-between">
                    <BotonIcono etiqueta={`Mover la hoja ${hj.indice + 1} antes`} onClick={() => mover(i, i - 1)} deshabilitado={i === 0} chico>
                      <ArrowLeft className="size-4" />
                    </BotonIcono>
                    <span className="text-xs text-lapiz tabular-nums">Hoja {hj.indice + 1}</span>
                    <BotonIcono etiqueta={`Mover la hoja ${hj.indice + 1} después`} onClick={() => mover(i, i + 1)} deshabilitado={i === hojas.length - 1} chico>
                      <ArrowRight className="size-4" />
                    </BotonIcono>
                  </span>
                  <span className="flex justify-center gap-1">
                    <BotonIcono etiqueta={`Girar la hoja ${hj.indice + 1} a la izquierda`} onClick={() => girar(i, -90)} chico>
                      <RotateCcw className="size-4" />
                    </BotonIcono>
                    <BotonIcono etiqueta={`Girar la hoja ${hj.indice + 1} a la derecha`} onClick={() => girar(i, 90)} chico>
                      <RotateCw className="size-4" />
                    </BotonIcono>
                    <BotonIcono etiqueta={`Recortar o escribir en la hoja ${hj.indice + 1}`} onClick={() => setAbierta(i)} chico>
                      <PencilLine className="size-4" />
                    </BotonIcono>
                    <BotonIcono etiqueta={`Sacar la hoja ${hj.indice + 1}`} onClick={() => sacar(i)} deshabilitado={hojas.length === 1} chico>
                      <Trash2 className="size-4" />
                    </BotonIcono>
                  </span>
                </>
              ) : (
                <span className="mt-1.5 block text-center text-xs text-lapiz tabular-nums">Hoja {hj.indice + 1}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Los archivos del resultado como `File`, listos para el menú de compartir del sistema. */
function archivosParaCompartir(r: Resultado): File[] {
  return (r.partes ?? [r]).map((p) => new File([p.datos as BlobPart], p.nombre, { type: p.tipo }));
}

/**
 * Compartir abre el menú del sistema (Mail, WhatsApp, AirDrop…) con el archivo adjunto. Firefox de escritorio no lo
 * tiene; Brave y algunos Chrome de escritorio dicen que sí y después lo rechazan: ahí se descarga y se avisa.
 * Hay que llamarlo apenas se toca el botón: si antes se arma el PDF, Safari ya no deja compartir.
 */
function useCompartir(r: Resultado | null) {
  const archivos = useMemo(() => (r ? archivosParaCompartir(r) : []), [r]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const puedeCompartir = !fallo && typeof navigator !== "undefined" && !!navigator.canShare && (!r || navigator.canShare({ files: archivos }));

  async function compartir() {
    if (!r) return;
    setAviso(null);
    try {
      await navigator.share({ files: archivos });
    } catch (e) {
      const nombre = (e as { name?: string })?.name;
      if (nombre === "AbortError") return; // cerró el menú sin elegir
      console.warn("Compartir falló:", e);
      setFallo(true);
      descargar(r.datos, r.nombre, r.tipo);
      setAviso(
        nombre === "NotAllowedError"
          ? "Este navegador no deja compartir archivos (Brave, por ejemplo, lo bloquea). Te lo descargamos: adjuntalo en el mail o en WhatsApp, o probá desde Safari o Chrome."
          : "No se pudo abrir el menú para compartir. Te lo descargamos: adjuntalo en el mail o en WhatsApp.",
      );
    }
  }
  return { puedeCompartir, compartir, aviso };
}

/** Compartir y Descargar en la barra del editor de hojas: usan el PDF que se va armando solo mientras se edita. */
function SalidaEditor({ resultado: r }: { resultado: Resultado | null }) {
  const { puedeCompartir, compartir, aviso } = useCompartir(r);
  return (
    <div className="relative flex items-center gap-2">
      {puedeCompartir && (
        <button type="button" onClick={() => void compartir()} disabled={!r} className={claseBoton("principal")}>
          <Share2 className="size-4" aria-hidden />
          Compartir
        </button>
      )}
      <button type="button" onClick={() => r && descargar(r.datos, r.nombre, r.tipo)} disabled={!r} className={claseBoton(puedeCompartir ? "secundario" : "principal")}>
        {r ? <Download className="size-4" aria-hidden /> : <Esquina />}
        Descargar
      </button>
      {aviso && (
        <p role="alert" className="absolute top-full right-0 z-10 mt-2 w-80 rounded-xl border border-renglon bg-papel p-3 text-sm text-aviso">
          {aviso}
        </p>
      )}
    </div>
  );
}

function Listo({ resultado: r, onOtra, textoOtra, onMejor, conLinkOtras }: { resultado: Resultado; onOtra: () => void; textoOtra: string; onMejor?: () => void; conLinkOtras: boolean }) {
  const tarjeta = useRef<HTMLDivElement>(null);
  // Que se vea apenas está listo: con muchas hojas queda abajo de la pantalla.
  useEffect(() => {
    tarjeta.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [r]);
  const { puedeCompartir, compartir, aviso } = useCompartir(r);

  return (
    <div ref={tarjeta} role="status" className="mt-8 max-w-4xl scroll-mb-6 rounded-2xl border-[1.5px] border-tapa bg-papel p-6">
      <p className="font-cond text-sm font-bold tracking-[0.05em] text-ok uppercase">Listo</p>
      <p className="mt-2 truncate text-lg font-semibold text-tinta">{r.nombre}</p>
      <p className="mt-1 text-[15px] text-lapiz tabular-nums">
        {r.antes ? (
          <>
            {textoPeso(r.antes)} → <strong className="font-semibold text-tinta">{textoPeso(r.peso)}</strong>
            {r.peso < r.antes && ` · ${Math.round((1 - r.peso / r.antes) * 100)} % menos`}
          </>
        ) : (
          textoPeso(r.peso)
        )}
        {r.nota && ` · ${r.nota}`}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        {puedeCompartir && (
          <button type="button" onClick={() => void compartir()} className={claseBoton("principal")}>
            <Share2 className="size-4" aria-hidden />
            Compartir
          </button>
        )}
        <button type="button" onClick={() => descargar(r.datos, r.nombre, r.tipo)} className={claseBoton(puedeCompartir ? "secundario" : "principal")}>
          <Download className="size-4" aria-hidden />
          Descargar
        </button>
        {onMejor && (
          <button type="button" onClick={onMejor} className={claseBoton("secundario")}>
            Rehacer con calidad media
          </button>
        )}
        <button type="button" onClick={onOtra} className={claseBoton("secundario")}>
          {textoOtra}
        </button>
        {conLinkOtras && (
          <Link href="/#herramientas" className="inline-flex h-10 items-center rounded px-2 text-sm font-medium text-tapa underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-tapa">
            Ver las otras herramientas
          </Link>
        )}
      </div>
      {aviso && (
        <p role="alert" className="mt-3 max-w-[64ch] text-sm text-aviso">
          {aviso}
        </p>
      )}
      {!puedeCompartir && !aviso && <p className="mt-3 text-[13px] text-lapiz">Este navegador no deja compartir archivos: descargalo y adjuntalo en el mail o en WhatsApp.</p>}
    </div>
  );
}

/** La hoja entra entera en la caja 3:4 de la miniatura, por lo ancho o por lo alto. */
function encuadre(h: Hoja): React.CSSProperties {
  const recorte = h.recorte && (h.recorte.w < 0.996 || h.recorte.h < 0.996) ? h.recorte : { w: 1, h: 1 };
  const [a, b] = h.giro % 180 ? [h.alto ?? 842, h.ancho ?? 595] : [h.ancho ?? 595, h.alto ?? 842];
  const [rw, rh] = h.giro % 180 ? [recorte.h, recorte.w] : [recorte.w, recorte.h];
  return (a * rw) / (b * rh) >= 3 / 4 ? { width: "100%" } : { height: "100%", aspectRatio: `${a * rw} / ${b * rh}` };
}
