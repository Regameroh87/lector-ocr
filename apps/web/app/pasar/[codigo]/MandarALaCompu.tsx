"use client";

// El teléfono saca la foto o elige archivos, los cifra con la clave del QR (después del "#", nunca llega al
// servidor) y los manda en pedazos. La compu los recibe en unos segundos. Ver @lector/core/pasar.
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, Camera, Check, FileText, FolderOpen, RotateCw } from "lucide-react";
import { cifrarArchivo, deBase64Url, MAX_BYTES_SESION, RE_CODIGO } from "@lector/core/pasar";
import { textoPeso } from "@/lib/herramientas/descargar";
import { Esquina, MarcaBarquito, claseBoton } from "@/app/ui/libreta";

type EstadoEnvio = { fase: "esperando" | "preparando" } | { fase: "mandando"; avance: number } | { fase: "listo" } | { fase: "error"; mensaje: string };
interface Envio {
  id: number;
  archivo: File;
  estado: EstadoEnvio;
}

const ACEPTA = "application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.heic,.docx,.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt";
/** Fotos de más de esto se achican antes de mandarlas (las del teléfono pesan 4 a 12 MB). */
const ACHICAR_DESDE = 2_500_000;
const LADO_MAX = 2400;

class Cerrada extends Error {}

/** Achica una foto pesada a 2400 px en JPG. Si el navegador no puede, va como está. */
async function achicar(f: File): Promise<File> {
  if (!f.type.startsWith("image/") || f.size <= ACHICAR_DESDE) return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(bmp.width * k);
    lienzo.height = Math.round(bmp.height * k);
    lienzo.getContext("2d")!.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return f;
  }
}

function nombreFoto() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `Foto ${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.jpg`;
}

export default function MandarALaCompu() {
  const { codigo } = useParams<{ codigo: string }>();
  const [clave, setClave] = useState<Uint8Array | null | "falta">(null);
  const [cerrada, setCerrada] = useState(false);
  const [envios, setEnvios] = useState<Envio[]>([]);
  const cola = useRef<Promise<void>>(Promise.resolve());
  const siguiente = useRef(1);

  // La clave viene en el "#" del link: solo existe en el navegador.
  useEffect(() => {
    const h = window.location.hash.slice(1);
    let k: Uint8Array | "falta" = "falta";
    try {
      const b = h ? deBase64Url(h) : null;
      if (b && b.length === 32 && RE_CODIGO.test(codigo)) k = b;
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el "#" solo se lee en el navegador
    setClave(k);
    if (k === "falta") return;
    fetch(`/api/pasar/${codigo}/hola`, { method: "POST" })
      .then((r) => r.status === 410 && setCerrada(true))
      .catch(() => {});
  }, [codigo]);

  const poner = (id: number, estado: EstadoEnvio) => setEnvios((l) => l.map((e) => (e.id === id ? { ...e, estado } : e)));

  async function mandar(id: number, original: File, k: Uint8Array) {
    try {
      poner(id, { fase: "preparando" });
      const f = await achicar(original);
      if (f.size > MAX_BYTES_SESION) throw new Error("Pesa más de 100 MB: no se puede mandar.");
      const partes = cifrarArchivo(k, new Uint8Array(await f.arrayBuffer()), { nombre: f.name, tipo: f.type || "application/octet-stream", tamano: f.size });
      for (const [i, parte] of partes.entries()) {
        poner(id, { fase: "mandando", avance: i / partes.length });
        let r: Response | null = null;
        for (let intento = 0; intento < 3 && !r?.ok; intento++) {
          if (intento) await new Promise((x) => setTimeout(x, 1500 * intento));
          r = await fetch(`/api/pasar/${codigo}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parte) }).catch(() => null);
          if (r && r.status < 500 && !r.ok) break;
        }
        if (!r) throw new Error("Sin conexión. Revisá internet y probá de nuevo.");
        if (r.status === 410) throw new Cerrada();
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "No se pudo mandar.");
      }
      poner(id, { fase: "listo" });
    } catch (e) {
      if (e instanceof Cerrada) {
        setCerrada(true);
        poner(id, { fase: "error", mensaje: "El código venció." });
      } else poner(id, { fase: "error", mensaje: e instanceof Error ? e.message : "No se pudo mandar." });
    }
  }

  function sumar(lista: FileList | null, deCamara = false) {
    if (!lista?.length || !(clave instanceof Uint8Array)) return;
    const k = clave;
    const nuevos = Array.from(lista).map((archivo) => ({
      id: siguiente.current++,
      // La cámara de Android llama a todas las fotos "image.jpg".
      archivo: deCamara ? new File([archivo], nombreFoto(), { type: archivo.type || "image/jpeg" }) : archivo,
      estado: { fase: "esperando" } as EstadoEnvio,
    }));
    setEnvios((l) => [...l, ...nuevos]);
    // De a uno, en orden: así llegan a la compu en el orden en que se eligieron.
    for (const n of nuevos) cola.current = cola.current.then(() => mandar(n.id, n.archivo, k));
  }

  function reintentar(e: Envio) {
    if (!(clave instanceof Uint8Array)) return;
    const k = clave;
    poner(e.id, { fase: "esperando" });
    cola.current = cola.current.then(() => mandar(e.id, e.archivo, k));
  }

  const listos = envios.filter((e) => e.estado.fase === "listo").length;
  const ocupado = envios.some((e) => e.estado.fase === "esperando" || e.estado.fase === "preparando" || e.estado.fase === "mandando");

  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <header className="flex h-16 shrink-0 items-center gap-2.5 bg-tapa px-4">
        <MarcaBarquito />
        <span className="font-cond text-xl font-bold tracking-[0.01em] text-white">Papelito</span>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-8 pb-12">
        {clave === null ? (
          <p className="flex items-center gap-2 text-sm text-lapiz">
            <Esquina />
            Abriendo…
          </p>
        ) : clave === "falta" ? (
          <Aviso titulo="Este link está incompleto" texto="Volvé a escanear el código que aparece en la compu, con la cámara del teléfono." />
        ) : cerrada && !envios.length ? (
          <Aviso titulo="El código venció" texto="En la compu tocá «Otro código» y escaneá el nuevo. Dura 15 minutos." />
        ) : (
          <>
            <h1 className="font-cond text-[32px] leading-tight font-bold tracking-[-0.01em] text-balance text-tapa">Mandá archivos a tu compu</h1>
            <p className="mt-2 text-base leading-7 text-lapiz">Aparecen en la compu donde escaneaste el código, en unos segundos.</p>

            {cerrada ? (
              <p role="alert" className="mt-6 flex gap-2 text-[15px] text-error">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                El código venció. Para mandar más, en la compu tocá «Otro código» y escaneá el nuevo.
              </p>
            ) : (
              <div className="mt-7 grid gap-3">
                <label className={claseBoton("principal", "h-14 w-full rounded-2xl text-base focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-tapa")}>
                  <Camera className="size-5" aria-hidden />
                  Sacar foto
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => {
                      sumar(e.target.files, true);
                      e.target.value = "";
                    }}
                  />
                </label>
                <label className={claseBoton("secundario", "h-14 w-full rounded-2xl bg-papel text-base focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-tapa")}>
                  <FolderOpen className="size-5" aria-hidden />
                  Elegir archivos
                  <input
                    type="file"
                    multiple
                    accept={ACEPTA}
                    className="sr-only"
                    onChange={(e) => {
                      sumar(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            )}

            {envios.length > 0 && (
              <section aria-labelledby="titulo-mandados" className="mt-8">
                <div className="flex items-end justify-between border-b border-renglon pb-2">
                  <h2 id="titulo-mandados" className="font-cond text-sm font-bold tracking-[0.05em] text-tapa uppercase">
                    Mandados
                  </h2>
                  <span className="text-[13px] text-lapiz tabular-nums" aria-live="polite">
                    {listos} de {envios.length} en la compu
                  </span>
                </div>
                <ul>
                  {envios.map((e) => (
                    <li key={e.id} className="flex min-h-16 items-center gap-3 border-b border-renglon py-2">
                      <FileText className="size-5 shrink-0 text-tapa" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-tinta">{e.archivo.name}</span>
                        <EstadoTexto e={e} />
                      </span>
                      {e.estado.fase === "listo" ? (
                        <Check className="size-5 shrink-0 text-ok" aria-label="En la compu" />
                      ) : e.estado.fase === "error" ? (
                        !cerrada && (
                          <button
                            type="button"
                            onClick={() => reintentar(e)}
                            aria-label={`Reintentar ${e.archivo.name}`}
                            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-tapa hover:bg-elegido focus-visible:outline-2 focus-visible:outline-tapa"
                          >
                            <RotateCw className="size-5" aria-hidden />
                          </button>
                        )
                      ) : (
                        <Esquina />
                      )}
                    </li>
                  ))}
                </ul>
                {!ocupado && listos > 0 && <p className="mt-4 text-[15px] text-tinta">Listo. Podés seguir en la compu o mandar más.</p>}
              </section>
            )}

            <p className="mt-8 text-[13px] leading-5 text-lapiz">
              Viajan cifrados: solo tu compu puede abrirlos, ni Papelito los ve. Se borran del servidor apenas llegan.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function EstadoTexto({ e }: { e: Envio }) {
  const s = e.estado;
  const clase = "block text-[13px] tabular-nums";
  if (s.fase === "error") return <span className={`${clase} text-error`}>{s.mensaje}</span>;
  if (s.fase === "listo") return <span className={`${clase} text-ok`}>En la compu · {textoPeso(e.archivo.size)}</span>;
  if (s.fase === "mandando") return <span className={`${clase} text-tapa`}>Mandando{s.avance > 0 ? ` · ${Math.round(s.avance * 100)} %` : "…"}</span>;
  return <span className={`${clase} text-lapiz`}>{s.fase === "preparando" ? "Preparando…" : "En espera"}</span>;
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div>
      <h1 className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa">{titulo}</h1>
      <p className="mt-2 text-base leading-7 text-tinta">{texto}</p>
    </div>
  );
}
