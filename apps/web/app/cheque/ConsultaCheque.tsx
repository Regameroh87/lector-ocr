"use client";

// Consultar cheque: CUIT tipeado (gratis) o foto del cheque (una lectura) → informe del BCRA con el semáforo.
// Mismo orden que la app: lo leído del cheque arriba, el veredicto, un renglón por motivo y el detalle desplegable.
import { useRef, useState } from "react";
import { Camera, Check, ChevronDown, Loader2 } from "lucide-react";
import {
  formatoCuit,
  nombrePeriodo,
  totalDeuda,
  type Cheque,
  type InformeLibrador,
  type NivelRiesgo,
  type RespuestaChequeLeido,
  type RespuestaConsulta,
  type Tono,
} from "@lector/core/cheque";
import { cuitValido } from "@lector/core/validate";

const TONO: Record<Tono, { palabra: string; cls: string }> = {
  bien: { palabra: "Bien", cls: "text-emerald-700" },
  ojo: { palabra: "Ojo", cls: "text-amber-700" },
  mal: { palabra: "Mal", cls: "text-red-700" },
  info: { palabra: "Dato", cls: "text-zinc-500" },
};
const NIVEL: Record<NivelRiesgo, { texto: string; cls: string; luz: number | null; fondo: string }> = {
  bajo: { texto: "Riesgo bajo", cls: "text-emerald-700", luz: 2, fondo: "bg-emerald-600" },
  medio: { texto: "Riesgo medio", cls: "text-amber-700", luz: 1, fondo: "bg-amber-600" },
  alto: { texto: "Riesgo alto", cls: "text-red-700", luz: 0, fondo: "bg-red-600" },
  sin_historial: { texto: "Sin historial", cls: "text-zinc-600", luz: null, fondo: "bg-zinc-400" },
};
const colorSituacion = (s: number) => (s === 0 ? "bg-zinc-200" : s === 1 ? "bg-emerald-600" : s === 2 ? "bg-amber-600" : "bg-red-600");
const textoSituacion = (s: number) => (s <= 1 ? "text-emerald-700" : s === 2 ? "text-amber-700" : "text-red-700");
const pesos = (n: number, decimales = 0) => "$ " + n.toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
const fecha = (f: string) => f.split("-").reverse().join("/");

async function leerJson<T>(r: Response): Promise<T> {
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(json?.error ?? `Error del servidor (HTTP ${r.status})`);
  return json as T;
}

export default function ConsultaCheque() {
  const [cuit, setCuit] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ consulta: RespuestaConsulta; cheque: Cheque | null } | null>(null);
  const [chequeLeido, setChequeLeido] = useState<Cheque | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const digitos = cuit.replace(/\D/g, "");
  const valido = digitos.length === 11 && cuitValido(digitos);

  async function consultar(e?: React.FormEvent) {
    e?.preventDefault();
    if (!valido) return setError("Revisá el CUIT: tiene que tener 11 números y el último tiene que cerrar.");
    setError(null);
    setOcupado("Consultando al Banco Central…");
    try {
      const q = new URLSearchParams({ cuit: digitos });
      if (chequeLeido?.codigoBanco && chequeLeido.numero) {
        q.set("banco", String(chequeLeido.codigoBanco));
        q.set("numero", String(chequeLeido.numero));
      }
      const consulta = await leerJson<RespuestaConsulta>(await fetch(`/api/cheque?${q}`));
      setResultado({ consulta, cheque: chequeLeido ? { ...chequeLeido, cuitLibrador: digitos } : null });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  }

  async function subirFoto(f: File | undefined) {
    if (!f) return;
    setError(null);
    setOcupado("Leyendo el cheque…");
    try {
      const fd = new FormData();
      fd.append("imagen", f);
      const r = await leerJson<RespuestaChequeLeido>(await fetch("/api/cheque", { method: "POST", body: fd }));
      if (r.consulta) {
        setChequeLeido(null);
        setResultado({ consulta: r.consulta, cheque: r.cheque });
      } else {
        // No salió el CUIT (o no respondió el BCRA): queda lo leído para corregir y consultar gratis.
        setChequeLeido(r.cheque);
        setCuit(formatoCuit((r.cheque.cuitLibrador ?? "").replace(/\D/g, "")));
        setError(r.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
      if (archivo.current) archivo.current.value = "";
    }
  }

  function otra() {
    setResultado(null);
    setChequeLeido(null);
    setCuit("");
    setError(null);
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-6">
      {resultado ? (
        <Resultado consulta={resultado.consulta} cheque={resultado.cheque} onOtra={otra} />
      ) : (
        <div className="space-y-6">
          <form onSubmit={consultar} className="rounded-xl bg-white p-4 ring-1 ring-zinc-200 sm:p-5">
            <label htmlFor="cuit" className="text-sm font-medium text-zinc-900">
              CUIT del librador
            </label>
            <p className="mt-0.5 text-sm text-zinc-600">
              {chequeLeido ? `Leímos el cheque N.º ${chequeLeido.numero ?? "—"}. Revisá el CUIT y consultá.` : "Tipear el CUIT es gratis. Subir la foto del cheque usa 1 lectura y además dice si está denunciado."}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <input
                  id="cuit"
                  value={cuit}
                  onChange={(e) => setCuit(e.target.value.replace(/[^\d-]/g, "").slice(0, 13))}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="30-71234567-1"
                  aria-invalid={digitos.length === 11 && !valido}
                  className="h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-[15px] tabular-nums text-zinc-900 outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                />
                {valido && <Check className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-emerald-600" aria-label="CUIT válido" />}
              </div>
              <button
                type="submit"
                disabled={!valido || !!ocupado}
                className="inline-flex h-10 items-center justify-center rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:opacity-40"
              >
                Consultar
              </button>
              <button
                type="button"
                onClick={() => archivo.current?.click()}
                disabled={!!ocupado}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-800 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-zinc-900 disabled:opacity-40"
              >
                <Camera className="size-4" />
                Foto del cheque
              </button>
              <input ref={archivo} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => subirFoto(e.target.files?.[0])} />
            </div>
            {ocupado && (
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-zinc-600" role="status">
                <Loader2 className="size-4 animate-spin" />
                {ocupado}
              </p>
            )}
            {error && (
              <p className="mt-3 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
          </form>

          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-zinc-900">Qué te vamos a decir</h2>
            <ul className="mt-2 divide-y divide-zinc-200 rounded-xl bg-white text-sm ring-1 ring-zinc-200">
              {[
                ["Cómo paga sus deudas", "Bancos, tarjetas y otras entidades: situación del 1 al 5"],
                ["Cheques rechazados", "Sin fondos, y si después los pagó"],
                ["Si viene mejorando o empeorando", "Los últimos 24 meses"],
                ["Si el cheque está denunciado", "Solo con la foto del cheque"],
              ].map(([t, d]) => (
                <li key={t} className="px-4 py-3">
                  <p className="font-medium text-zinc-900">{t}</p>
                  <p className="text-zinc-600">{d}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-zinc-500">Los datos son del Banco Central (Central de Deudores). Las entidades los informan una vez por mes.</p>
          </div>
        </div>
      )}
    </main>
  );
}

function Resultado({ consulta, cheque, onOtra }: { consulta: RespuestaConsulta; cheque: Cheque | null; onOtra: () => void }) {
  const { informe, veredicto } = consulta;
  const n = NIVEL[veredicto.nivel];
  const paraMirar = veredicto.motivos.filter((m) => m.tono === "ojo" || m.tono === "mal").length;
  const bajada = veredicto.nivel === "sin_historial" ? "No sabemos cómo paga" : paraMirar ? `${paraMirar} ${paraMirar === 1 ? "cosa" : "cosas"} para mirar antes de aceptarlo` : "Nada para marcar";
  const total = totalDeuda(informe.deudas);
  const sinPagar = informe.rechazados.filter((r) => !r.fechaPago).length;
  return (
    <div className="space-y-4">
      <EtiquetaCheque informe={informe} cheque={cheque} />

      <section className="overflow-hidden rounded-xl bg-white ring-1 ring-zinc-200" aria-label="Veredicto">
        <div className="flex items-center gap-4 border-b border-zinc-200 px-4 py-4">
          <div className="flex flex-col gap-[3px] rounded-[9px] border-[1.5px] border-zinc-500 p-1" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className={`size-2.5 rounded-full ${i === n.luz ? n.fondo : "ring-[1.5px] ring-zinc-200"}`} />
            ))}
          </div>
          <div>
            <h2 className={`text-xl font-bold tracking-tight uppercase ${n.cls}`}>{n.texto}</h2>
            <p className="text-sm text-zinc-600">{bajada}</p>
          </div>
        </div>
        <ul className="divide-y divide-zinc-200">
          {veredicto.motivos.map((m, i) => (
            <li key={i} className="flex gap-4 px-4 py-3">
              <span className={`w-10 shrink-0 pt-0.5 text-xs font-medium ${TONO[m.tono].cls}`}>{TONO[m.tono].palabra}</span>
              <div className="text-sm">
                <p className="font-medium text-zinc-900">{m.titulo}</p>
                {m.detalle && <p className="text-zinc-600">{m.detalle}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {informe.deudas.length > 0 && (
        <Desplegable titulo="Deuda por entidad" resumen={`${pesos(total.monto)} · ${total.bancos} ${total.bancos === 1 ? "entidad" : "entidades"}`}>
          {informe.deudas.map((d) => (
            <li key={d.entidad} className="flex items-center gap-4 px-4 py-3 text-sm">
              <span className={`w-14 shrink-0 text-xs font-medium ${d.situacion ? textoSituacion(d.situacion) : "text-zinc-500"}`}>{d.situacion ? `Sit. ${d.situacion}` : "Sin deuda"}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-zinc-900">{d.entidad}</p>
                {d.diasAtraso > 0 && <p className="text-zinc-600">{d.diasAtraso} días de atraso</p>}
              </div>
              <span className="font-medium tabular-nums text-zinc-900">{pesos(d.monto)}</span>
            </li>
          ))}
        </Desplegable>
      )}

      <Desplegable titulo="Cheques rechazados" resumen={informe.rechazados.length ? (sinPagar ? `${sinPagar} sin pagar` : `${informe.rechazados.length}, pagados`) : "Ninguno"}>
        {informe.rechazados.length ? (
          informe.rechazados.map((r, i) => (
            <li key={i} className="flex items-center gap-4 px-4 py-3 text-sm">
              <span className={`w-14 shrink-0 text-xs font-medium ${r.fechaPago ? "text-emerald-700" : "text-red-700"}`}>{r.fechaPago ? "Pagado" : "Debe"}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium tabular-nums text-zinc-900">N.º {r.numero}</p>
                <p className="text-zinc-600">
                  {r.causal.toLowerCase()} · {fecha(r.fechaRechazo)}
                </p>
              </div>
              <span className="font-medium tabular-nums text-zinc-900">{pesos(r.monto, 2)}</span>
            </li>
          ))
        ) : (
          <li className="px-4 py-3 text-sm text-zinc-600">El Banco Central no tiene cheques rechazados de este CUIT.</li>
        )}
      </Desplegable>

      {informe.historia.length > 0 && (
        <Desplegable titulo="Últimos 24 meses" resumen="peor situación de cada mes">
          <li className="px-4 py-4">
            <div className="flex h-7 gap-0.5" aria-label={`Situación de los últimos ${informe.historia.length} meses`}>
              {informe.historia.slice(-24).map((m) => (
                <span key={m.periodo} title={`${nombrePeriodo(m.periodo)}: ${m.situacion ? `situación ${m.situacion}` : "sin deuda"}`} className={`flex-1 rounded-sm ${colorSituacion(m.situacion)}`} />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-zinc-500">
              <span>{nombrePeriodo(informe.historia.slice(-24)[0].periodo)}</span>
              <span>{nombrePeriodo(informe.historia[informe.historia.length - 1].periodo)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
              {[["bg-emerald-600", "Situación 1"], ["bg-amber-600", "2"], ["bg-red-600", "3 a 5"], ["bg-zinc-200", "Sin deuda"]].map(([c, t]) => (
                <span key={t} className="inline-flex items-center gap-1">
                  <span className={`size-2 rounded-[2px] ${c}`} />
                  {t}
                </span>
              ))}
            </div>
          </li>
        </Desplegable>
      )}

      {informe.faltan.length > 0 && (
        <p className="text-sm text-amber-700">
          No pudimos traer {informe.faltan.map((f) => ({ deudas: "las deudas", historia: "la historia", rechazados: "los cheques rechazados", denuncia: "si está denunciado" })[f]).join(", ")}. Probá de nuevo en un rato.
        </p>
      )}
      <p className="text-xs text-zinc-500">
        BCRA, Central de Deudores{informe.periodo ? ` · datos a ${nombrePeriodo(informe.periodo)}` : ""}. Las entidades informan una vez por mes. Es una ayuda para decidir, no una garantía de cobro.
      </p>
      <button
        onClick={onOtra}
        className="inline-flex h-10 items-center rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
      >
        Consultar otro
      </button>
    </div>
  );
}

function EtiquetaCheque({ informe, cheque }: { informe: InformeLibrador; cheque: Cheque | null }) {
  const den = informe.denuncia;
  return (
    <section className="rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-zinc-200" aria-label="Cheque">
      {cheque && (
        <div className="flex justify-between gap-4 text-zinc-600">
          <span>{[cheque.banco ?? den?.banco, cheque.numero ? `N.º ${cheque.numero}` : null].filter(Boolean).join(" · ")}</span>
          {cheque.fechaPago && <span className="tabular-nums">Pago {fecha(cheque.fechaPago)}</span>}
        </div>
      )}
      <div className="mt-0.5 flex items-baseline justify-between gap-4">
        <p className="text-base font-medium text-zinc-900">{informe.denominacion ?? cheque?.librador ?? "Librador sin nombre"}</p>
        {cheque?.monto != null && <p className="text-base font-medium tabular-nums text-zinc-900">{pesos(cheque.monto, 2)}</p>}
      </div>
      <div className="mt-0.5 flex justify-between gap-4">
        <span className="tabular-nums text-zinc-600">CUIT {formatoCuit(informe.cuit)}</span>
        {den && <span className={`font-medium ${den.denunciado ? "text-red-700" : "text-emerald-700"}`}>{den.denunciado ? "Denunciado" : "No denunciado"}</span>}
      </div>
    </section>
  );
}

function Desplegable({ titulo, resumen, children }: { titulo: string; resumen: string; children: React.ReactNode }) {
  return (
    <details className="group overflow-hidden rounded-xl bg-white ring-1 ring-zinc-200">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-zinc-900 [&::-webkit-details-marker]:hidden">
        <span className="flex-1 text-[15px] font-semibold tracking-tight text-zinc-900">{titulo}</span>
        <span className="text-sm tabular-nums text-zinc-600">{resumen}</span>
        <ChevronDown className="size-4 text-zinc-500 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="divide-y divide-zinc-200 border-t border-zinc-200">{children}</ul>
    </details>
  );
}
