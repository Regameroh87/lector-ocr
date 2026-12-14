"use client";

// Consultar CUIT: CUIT tipeado (gratis) o foto de un cheque (una lectura) → informe del BCRA y de ARCA con el semáforo.
// Mismo orden que la app: a quién se consultó (y el cheque, si se escaneó) arriba, el veredicto, un renglón por motivo y el detalle desplegable.
import { useRef, useState } from "react";
import { Camera, Check, ChevronDown } from "lucide-react";
import { Esquina, claseBoton } from "../ui/libreta";
import {
  formatoCuit,
  nombrePeriodo,
  renglonesArca,
  resumenArca,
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
  bien: { palabra: "Bien", cls: "text-ok" },
  ojo: { palabra: "Ojo", cls: "text-aviso" },
  mal: { palabra: "Mal", cls: "text-error" },
  info: { palabra: "Dato", cls: "text-lapiz" },
};
const NIVEL: Record<NivelRiesgo, { texto: string; cls: string; luz: number | null; fondo: string }> = {
  bajo: { texto: "Riesgo bajo", cls: "text-ok", luz: 2, fondo: "bg-ok" },
  medio: { texto: "Riesgo medio", cls: "text-aviso", luz: 1, fondo: "bg-aviso" },
  alto: { texto: "Riesgo alto", cls: "text-error", luz: 0, fondo: "bg-error" },
  sin_historial: { texto: "Sin historial", cls: "text-lapiz", luz: null, fondo: "bg-lapiz" },
};
const colorSituacion = (s: number) => (s === 0 ? "bg-renglon" : s === 1 ? "bg-ok" : s === 2 ? "bg-aviso" : "bg-error");
const textoSituacion = (s: number) => (s <= 1 ? "text-ok" : s === 2 ? "text-aviso" : "text-error");
const pesos = (n: number, decimales = 0) => "$ " + n.toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
const fecha = (f: string) => f.split("-").reverse().join("/");

async function leerJson<T>(r: Response): Promise<T> {
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(json?.error ?? `Error del servidor (HTTP ${r.status})`);
  return json as T;
}

export default function ConsultaCuit() {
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
          <form onSubmit={consultar} className="border-b border-renglon pt-1 pb-6">
            <label htmlFor="cuit" className="text-sm font-medium text-tinta">
              CUIT de la persona o empresa
            </label>
            <p className="mt-0.5 text-sm text-lapiz">
              {chequeLeido ? `Leímos el cheque N.º ${chequeLeido.numero ?? "—"}. Revisá el CUIT y consultá.` : "Tipear el CUIT es gratis. Si te dieron un cheque, subí la foto: usa 1 lectura y además dice si está denunciado."}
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
                  className="h-10 w-full rounded-lg border border-renglon bg-papel px-3 text-[15px] tabular-nums text-tinta outline-none focus:border-tapa focus:ring-1 focus:ring-tapa"
                />
                {valido && <Check className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ok" aria-label="CUIT válido" />}
              </div>
              <button
                type="submit"
                disabled={!valido || !!ocupado}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-tapa px-4 text-sm font-medium text-white hover:bg-tapa-hondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa disabled:opacity-40"
              >
                Consultar
              </button>
              <button
                type="button"
                onClick={() => archivo.current?.click()}
                disabled={!!ocupado}
                className={claseBoton("secundario")}
              >
                <Camera className="size-4" />
                Foto del cheque
              </button>
              <input ref={archivo} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => subirFoto(e.target.files?.[0])} />
            </div>
            {ocupado && (
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-lapiz" role="status">
                <Esquina />
                {ocupado}
              </p>
            )}
            {error && (
              <p className="mt-3 text-sm text-error" role="alert">
                {error}
              </p>
            )}
          </form>

          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-tinta">Qué te vamos a decir</h2>
            <ul className="mt-2 divide-y divide-renglon border-y border-renglon text-sm">
              {[
                ["Cómo paga sus deudas", "Bancos, tarjetas y otras entidades: situación del 1 al 5"],
                ["Cheques rechazados", "Sin fondos, y si después los pagó"],
                ["Si viene mejorando o empeorando", "Los últimos 24 meses"],
                ["Si aporta a la seguridad social", "Monotributo, autónomos, empleador, IVA, Ganancias o Bienes Personales, según ARCA"],
                ["Si un cheque está denunciado", "Solo con la foto del cheque"],
              ].map(([t, d]) => (
                <li key={t} className="px-4 py-3">
                  <p className="font-medium text-tinta">{t}</p>
                  <p className="text-lapiz">{d}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-lapiz">Los datos son del Banco Central (Central de Deudores). Las entidades los informan una vez por mes.</p>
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
  const bajada = veredicto.nivel === "sin_historial" ? "No sabemos cómo paga" : paraMirar ? `${paraMirar} ${paraMirar === 1 ? "cosa" : "cosas"} para mirar` : "Nada para marcar";
  const total = totalDeuda(informe.deudas);
  const sinPagar = informe.rechazados.filter((r) => !r.fechaPago).length;
  return (
    <div className="space-y-4">
      <EtiquetaCheque informe={informe} cheque={cheque} />

      <section className="overflow-hidden rounded-2xl border-[1.5px] border-tapa bg-papel" aria-label="Veredicto">
        <div className="flex items-center gap-4 border-b border-renglon px-4 py-4">
          <div className="flex flex-col gap-[3px] rounded-[9px] border-[1.5px] border-lapiz p-1" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className={`size-2.5 rounded-full ${i === n.luz ? n.fondo : "ring-[1.5px] ring-renglon"}`} />
            ))}
          </div>
          <div>
            <h2 className={`text-xl font-bold tracking-tight uppercase ${n.cls}`}>{n.texto}</h2>
            <p className="text-sm text-lapiz">{bajada}</p>
          </div>
        </div>
        <ul className="divide-y divide-renglon">
          {veredicto.motivos.map((m, i) => (
            <li key={i} className="flex gap-4 px-4 py-3">
              <span className={`w-10 shrink-0 pt-0.5 text-xs font-medium ${TONO[m.tono].cls}`}>{TONO[m.tono].palabra}</span>
              <div className="text-sm">
                <p className="font-medium text-tinta">{m.titulo}</p>
                {m.detalle && <p className="text-lapiz">{m.detalle}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {consulta.arca && (
        <Desplegable titulo="Inscripción en ARCA" resumen={resumenArca(consulta.arca)}>
          {renglonesArca(consulta.arca, { montoCheque: cheque?.monto }).map((m, i) => (
            <li key={i} className="flex gap-4 px-4 py-3 text-sm">
              <span className={`w-10 shrink-0 pt-0.5 text-xs font-medium ${TONO[m.tono].cls}`}>{TONO[m.tono].palabra}</span>
              <div>
                <p className="font-medium text-tinta">{m.titulo}</p>
                {m.detalle && <p className="text-lapiz">{m.detalle}</p>}
              </div>
            </li>
          ))}
          <li className="px-4 py-3 text-xs text-lapiz">Dice si tiene que aportar, no si pagó: los pagos solo los ve el titular con su clave fiscal.</li>
        </Desplegable>
      )}

      {informe.deudas.length > 0 && (
        <Desplegable titulo="Deuda por entidad" resumen={`${pesos(total.monto)} · ${total.bancos} ${total.bancos === 1 ? "entidad" : "entidades"}`}>
          {informe.deudas.map((d) => (
            <li key={d.entidad} className="flex items-center gap-4 px-4 py-3 text-sm">
              <span className={`w-14 shrink-0 text-xs font-medium ${d.situacion ? textoSituacion(d.situacion) : "text-lapiz"}`}>{d.situacion ? `Sit. ${d.situacion}` : "Sin deuda"}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-tinta">{d.entidad}</p>
                {d.diasAtraso > 0 && <p className="text-lapiz">{d.diasAtraso} días de atraso</p>}
              </div>
              <span className="font-medium tabular-nums text-tinta">{pesos(d.monto)}</span>
            </li>
          ))}
        </Desplegable>
      )}

      <Desplegable titulo="Cheques rechazados" resumen={informe.rechazados.length ? (sinPagar ? `${sinPagar} sin pagar` : `${informe.rechazados.length}, pagados`) : "Ninguno"}>
        {informe.rechazados.length ? (
          informe.rechazados.map((r, i) => (
            <li key={i} className="flex items-center gap-4 px-4 py-3 text-sm">
              <span className={`w-14 shrink-0 text-xs font-medium ${r.fechaPago ? "text-ok" : "text-error"}`}>{r.fechaPago ? "Pagado" : "Debe"}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium tabular-nums text-tinta">N.º {r.numero}</p>
                <p className="text-lapiz">
                  {r.causal.toLowerCase()} · {fecha(r.fechaRechazo)}
                </p>
              </div>
              <span className="font-medium tabular-nums text-tinta">{pesos(r.monto, 2)}</span>
            </li>
          ))
        ) : (
          <li className="px-4 py-3 text-sm text-lapiz">El Banco Central no tiene cheques rechazados de este CUIT.</li>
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
            <div className="mt-1.5 flex justify-between text-xs text-lapiz">
              <span>{nombrePeriodo(informe.historia.slice(-24)[0].periodo)}</span>
              <span>{nombrePeriodo(informe.historia[informe.historia.length - 1].periodo)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-lapiz">
              {[["bg-ok", "Situación 1"], ["bg-aviso", "2"], ["bg-error", "3 a 5"], ["bg-renglon", "Sin deuda"]].map(([c, t]) => (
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
        <p className="text-sm text-aviso">
          No pudimos traer {informe.faltan.map((f) => ({ deudas: "las deudas", historia: "la historia", rechazados: "los cheques rechazados", denuncia: "si está denunciado" })[f]).join(", ")}. Probá de nuevo en un rato.
        </p>
      )}
      {consulta.arcaError && <p className="text-sm text-aviso">No pudimos traer la inscripción en ARCA. Probá de nuevo en un rato.</p>}
      <p className="text-xs text-lapiz">
        BCRA, Central de Deudores{informe.periodo ? ` · datos a ${nombrePeriodo(informe.periodo)}` : ""}. Las entidades informan una vez por mes.{consulta.arca ? " Inscripción: padrón de ARCA." : ""} Es una ayuda para decidir, no una garantía de cobro.
      </p>
      <button
        onClick={onOtra}
        className="inline-flex h-10 items-center rounded-lg bg-tapa px-4 text-sm font-medium text-white hover:bg-tapa-hondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa"
      >
        Consultar otro
      </button>
    </div>
  );
}

function EtiquetaCheque({ informe, cheque }: { informe: InformeLibrador; cheque: Cheque | null }) {
  const den = informe.denuncia;
  return (
    <section className="rounded-2xl border-[1.5px] border-tapa bg-papel px-4 py-3 text-sm" aria-label="Cheque">
      {cheque && (
        <div className="flex justify-between gap-4 text-lapiz">
          <span>{[cheque.banco ?? den?.banco, cheque.numero ? `N.º ${cheque.numero}` : null].filter(Boolean).join(" · ")}</span>
          {cheque.fechaPago && <span className="tabular-nums">Pago {fecha(cheque.fechaPago)}</span>}
        </div>
      )}
      <div className="mt-0.5 flex items-baseline justify-between gap-4">
        <p className="text-base font-medium text-tinta">{informe.denominacion ?? cheque?.librador ?? "Sin nombre"}</p>
        {cheque?.monto != null && <p className="text-base font-medium tabular-nums text-tinta">{pesos(cheque.monto, 2)}</p>}
      </div>
      <div className="mt-0.5 flex justify-between gap-4">
        <span className="tabular-nums text-lapiz">CUIT {formatoCuit(informe.cuit)}</span>
        {den && <span className={`font-medium ${den.denunciado ? "text-error" : "text-ok"}`}>{den.denunciado ? "Denunciado" : "No denunciado"}</span>}
      </div>
    </section>
  );
}

function Desplegable({ titulo, resumen, children }: { titulo: string; resumen: string; children: React.ReactNode }) {
  return (
    <details className="group border-y border-renglon">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-elegido focus-visible:outline-2 focus-visible:outline-tapa [&::-webkit-details-marker]:hidden">
        <span className="flex-1 text-[15px] font-semibold tracking-tight text-tinta">{titulo}</span>
        <span className="text-sm tabular-nums text-lapiz">{resumen}</span>
        <ChevronDown className="size-4 text-lapiz transition-transform group-open:rotate-180" />
      </summary>
      <ul className="divide-y divide-renglon border-t border-renglon">{children}</ul>
    </details>
  );
}
