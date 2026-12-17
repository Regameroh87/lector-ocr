"use client";

// "Usar el teléfono": en vez de buscar un archivo en la compu, se escanea un QR con el teléfono, se saca la foto
// o se elige el archivo allá y aparece acá solo. El panel va en el lugar de la zona de soltar (no es un modal:
// mientras tanto se puede seguir usando la página). En pantallas táctiles no se muestra: ya estás en el teléfono.
import { useMemo } from "react";
import { encode } from "uqr";
import { Check, RotateCw, Smartphone } from "lucide-react";
import { useRecibirDelTelefono } from "@/lib/client/pasar";
import { textoPeso } from "@/lib/herramientas/descargar";
import { claseBoton, claseBotonTapa, Esquina } from "@/app/ui/libreta";

/** El botón que abre el panel. `sobre="tapa"` para la barra azul de Leer facturas. */
export function BotonTelefono({ onClick, sobre = "hoja", grande, className = "" }: { onClick: () => void; sobre?: "hoja" | "tapa"; grande?: boolean; className?: string }) {
  const clase =
    sobre === "tapa"
      ? claseBotonTapa("secundario")
      : claseBoton("secundario", grande ? "h-14 rounded-2xl px-6 text-base" : "");
  return (
    <button type="button" onClick={onClick} className={`${clase} pointer-coarse:hidden ${className}`}>
      <Smartphone className={grande ? "size-5" : "size-4"} aria-hidden />
      Usar el teléfono
    </button>
  );
}

function CodigoQr({ texto }: { texto: string }) {
  const { d, lado } = useMemo(() => {
    const qr = encode(texto, { ecc: "M", border: 0 });
    let camino = "";
    qr.data.forEach((fila, y) =>
      fila.forEach((on, x) => {
        if (on) camino += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { d: camino, lado: qr.size };
  }, [texto]);
  return (
    <svg viewBox={`-2 -2 ${lado + 4} ${lado + 4}`} className="size-full" role="img" aria-label="Código QR para abrir Papelito en el teléfono" shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={lado + 4} height={lado + 4} fill="#ffffff" />
      <path d={d} fill="#1c2333" />
    </svg>
  );
}

const hora = (d: Date) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * El panel con el QR y lo que va llegando. `onArchivo` recibe cada archivo apenas termina de llegar.
 * `queAcepta` describe lo que sirve acá (p. ej. "PDF o fotos"), para el paso 2.
 */
export function PanelTelefono({ onArchivo, onCerrar, queAcepta = "la foto o el archivo" }: { onArchivo: (f: File) => void; onCerrar: () => void; queAcepta?: string }) {
  const e = useRecibirDelTelefono(true, onArchivo);
  const vencida = e.fase === "vencida" || e.fase === "error";
  const n = e.recibidos.length;

  return (
    <div className="w-full text-left">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-renglon pb-3">
        <h2 className="font-cond text-[28px] leading-tight font-bold tracking-[-0.01em] text-tapa">Pasá archivos desde el teléfono</h2>
        {n === 0 && (
          <button type="button" onClick={onCerrar} className="rounded text-sm text-lapiz underline-offset-4 hover:text-tapa hover:underline focus-visible:outline-2 focus-visible:outline-tapa">
            Cancelar
          </button>
        )}
      </div>

      <div className="mt-6 grid items-start gap-x-10 gap-y-6 sm:grid-cols-[208px_minmax(0,1fr)]">
        <div className="relative size-52 overflow-hidden rounded-xl bg-papel p-3 ring-1 ring-renglon">
          {e.link && !vencida ? (
            <CodigoQr texto={e.link} />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-3 text-center">
              {vencida ? (
                <>
                  <p className="text-sm text-lapiz">{e.fase === "vencida" ? "El código venció." : "No se pudo abrir la conexión."}</p>
                  <button type="button" onClick={e.reintentar} className={claseBoton("secundario")}>
                    <RotateCw className="size-4" aria-hidden />
                    Otro código
                  </button>
                </>
              ) : (
                <Esquina tam={20} etiqueta="Armando el código" />
              )}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <ol className="border-t border-renglon">
            {[
              "Abrí la cámara del teléfono y apuntá al código.",
              `Tocá el link que aparece y mandá ${queAcepta}.`,
              "Aparece acá solo, en unos segundos.",
            ].map((paso, i) => (
              <li key={i} className="flex min-h-11 items-center gap-3 border-b border-renglon py-2 text-[15px] text-tinta">
                <span className="w-5 shrink-0 text-xs text-lapiz tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                {paso}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[13px] leading-5 text-lapiz">
            ¿Tenés la app de Papelito? Tocá el ícono de la compu, arriba en el inicio, y escaneá este código: manda tus documentos ya escaneados.
          </p>

          <div aria-live="polite" className="mt-5">
            <Estado e={e} />
          </div>
        </div>
      </div>

      {n > 0 && (
        <div className="mt-6 border-t border-renglon pt-4">
          <ul aria-label="Archivos que llegaron">
            {e.recibidos.map((r, i) => (
              <li key={i} className="flex min-h-11 items-center gap-3 border-b border-renglon">
                <Check className="size-4 shrink-0 text-ok" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[15px] text-tinta">{r.nombre}</span>
                <span className="text-[13px] text-lapiz tabular-nums">{textoPeso(r.tamano)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={onCerrar} className={claseBoton("principal")}>
              Listo
            </button>
            <span className="text-[13px] text-lapiz">Podés seguir mandando más desde el teléfono.</span>
          </div>
        </div>
      )}

      <p className="mt-5 max-w-[62ch] text-[13px] leading-5 text-lapiz">
        Viajan cifrados: solo esta compu puede abrirlos, ni Papelito los ve. Se borran del servidor apenas llegan.
        {e.expira && !vencida && <> El código sirve hasta las {hora(e.expira)}.</>}
      </p>
    </div>
  );
}

function Estado({ e }: { e: ReturnType<typeof useRecibirDelTelefono> }) {
  if (e.fase === "error") return <p className="text-sm text-error">{e.error}</p>;
  if (e.fase === "vencida") return <p className="text-sm text-lapiz">Pasaron 15 minutos sin cerrar: el código venció. Armá otro para seguir.</p>;
  if (e.llegando)
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-tapa tabular-nums">
        <Esquina />
        Llegando {e.llegando.nombre ? `«${e.llegando.nombre}»` : "un archivo"}
        {e.llegando.total > 1 && ` · ${Math.round((e.llegando.partes / e.llegando.total) * 100)} %`}
      </p>
    );
  if (e.fase === "conectado")
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-ok">
        <Check className="size-4" aria-hidden />
        Teléfono conectado{e.recibidos.length ? "" : ": esperando el archivo"}
      </p>
    );
  return (
    <p className="flex items-center gap-2 text-sm text-lapiz">
      <Esquina />
      {e.fase === "abriendo" ? "Armando el código…" : "Esperando el teléfono…"}
    </p>
  );
}
