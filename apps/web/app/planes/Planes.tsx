"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PLANES_WEB, PRO_TOPE_DIARIO, GRACIA_WEB_DIAS, type OrigenPro, type Plan, type PlanWeb, type ProWeb } from "@/lib/planes";
import { claseBoton, claseCampo, Esquina, Rotulo } from "../ui/libreta";
import { cancelarMiSuscripcion, suscribirme, type ResultadoAccion } from "./acciones";

const MIS_SUSCRIPCIONES_MP = "https://www.mercadopago.com.ar/subscriptions";

const pesos = (n: number) => `$ ${n.toLocaleString("es-AR")}`;
const dia = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
/** El vencimiento guardado incluye los días de gracia; la renovación es antes. */
const renueva = (vence: string) => dia(new Date(Date.parse(vence) - GRACIA_WEB_DIAS * 86_400_000).toISOString());
const AHORRO_ANUAL = Math.round((1 - PLANES_WEB.anual.precioArs / (PLANES_WEB.mensual.precioArs * 12)) * 100);

interface Props {
  plan: Plan;
  origen: OrigenPro | null;
  regalo: { total: number; restante: number | null; pausa: boolean };
  proVence: string | null;
  proWeb: ProWeb | null;
  regaloVence: string | null;
  email: string;
  volviste: boolean;
  pagosHabilitados: boolean;
}

export default function Planes(p: Props) {
  const esPro = p.plan === "pro";
  const web = p.origen === "web" ? p.proWeb : null;
  // Se vende a quien no es Pro, y a quien canceló la de la web y quiere volver (el cobro arranca al vencer).
  const vende = p.plan === "gratis" || (web?.estado === "cancelled" && p.origen === "web");
  const pausada = p.proWeb?.estado === "paused";

  return (
    <>
      {p.plan === "gratis" && <HojaDeRegalo {...p.regalo} />}
      <Esperando activo={p.volviste && !esPro} />
      {vende && !pausada ? (
        <Venta {...p} reanuda={web?.vence ?? null} />
      ) : (
        <section aria-labelledby="titulo-plan" className={`con-margen bg-hoja ${p.plan === "gratis" ? "mt-1.5" : ""}`}>
          {p.plan === "admin" ? (
            <Titulo titulo="Cuenta de administrador" bajada="Leés todos los comprobantes, sin límite." />
          ) : pausada && !esPro ? (
            <>
              <Titulo titulo="Tu pago quedó en pausa" bajada="Mercado Pago no pudo cobrar la suscripción, así que Pro está en pausa." />
              <Renglon>
                <p className="text-sm text-tinta">
                  Revisá o cambiá el medio de pago en{" "}
                  <a href={MIS_SUSCRIPCIONES_MP} target="_blank" rel="noreferrer" className="font-medium text-tapa underline underline-offset-4 hover:text-tapa-hondo">
                    tus suscripciones de Mercado Pago
                  </a>
                  . Cuando se cobre, Pro vuelve solo.
                </p>
              </Renglon>
            </>
          ) : (
            <>
              <Titulo titulo="Ya sos Pro" bajada={`Leé todos los comprobantes que quieras, hasta ${PRO_TOPE_DIARIO} por día.`} />
              {p.origen === "tienda" && (
                <Renglon derecha={p.proVence ? <Dato etiqueta="Se renueva" valor={dia(p.proVence)} /> : null}>
                  <p className="font-cond text-lg font-bold uppercase text-tinta">Google Play o App Store</p>
                  <p className="text-[13px] text-lapiz">Se administra desde la tienda, en el teléfono.</p>
                </Renglon>
              )}
              {p.origen === "regalo" && (
                <Renglon derecha={<Dato etiqueta="Hasta" valor={p.regaloVence ? dia(p.regaloVence) : "Sin vencimiento"} />}>
                  <p className="font-cond text-lg font-bold uppercase text-tinta">De regalo</p>
                  <p className="text-[13px] text-lapiz">No se te cobra nada.</p>
                </Renglon>
              )}
              {web && <SuscripcionWeb s={web} />}
            </>
          )}
          <RenglonesVacios />
        </section>
      )}
    </>
  );
}

/** Mientras Mercado Pago confirma el pago (vuelve del checkout antes de que llegue el aviso). */
function Esperando({ activo }: { activo: boolean }) {
  const router = useRouter();
  const [vueltas, setVueltas] = useState(0);
  useEffect(() => {
    if (!activo || vueltas >= 12) return;
    const t = setTimeout(() => {
      router.refresh();
      setVueltas((v) => v + 1);
    }, 5000);
    return () => clearTimeout(t);
  }, [activo, vueltas, router]);
  if (!activo) return null;
  return (
    <div role="status" className="flex items-center gap-3 px-4 py-4 text-sm text-white sm:px-0">
      {vueltas < 12 ? <Esquina clara etiqueta="Esperando" /> : null}
      {vueltas < 12
        ? "Esperamos la confirmación de Mercado Pago. Suele tardar unos segundos."
        : "Mercado Pago todavía no confirmó el pago. Si pagaste, en unos minutos se activa solo."}
    </div>
  );
}

/** Qué renglones de regalo se muestran: el próximo libre y el último, con un salto si no entran. */
type Fila = { tipo: "renglon"; n: number } | { tipo: "salto"; cuantos: number };

function filasDeRegalo(total: number, usados: number | null, lugar: number): Fila[] {
  const ultimos = (k: number): Fila[] => Array.from({ length: k }, (_, i) => ({ tipo: "renglon", n: total - k + 1 + i }));
  if (usados === null || usados >= total) return ultimos(Math.min(lugar, total));
  const proxima = usados + 1;
  if (total - proxima + 1 <= lugar) return ultimos(Math.min(lugar, total));
  const antes: Fila[] = lugar >= 4 && usados > 0 ? [{ tipo: "renglon", n: usados }] : [];
  return [...antes, { tipo: "renglon", n: proxima }, { tipo: "salto", cuantos: total - proxima - 1 }, { tipo: "renglon", n: total }];
}

const primeroDelMesQueViene = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString("es-AR", { day: "numeric", month: "long" });
};

/** La hoja vieja: los renglones de regalo (leídas tachadas, libres en azul) y el borde arrancado. */
function HojaDeRegalo({ total, restante, pausa: pausaGratis }: { total: number; restante: number | null; pausa: boolean }) {
  const usados = restante === null ? null : total - restante;
  const pausa = pausaGratis && (restante ?? 0) > 0;
  const rotulo =
    restante === null
      ? "Lecturas de regalo"
      : pausa
        ? `Regalo en pausa hasta el ${primeroDelMesQueViene()}`
        : restante === 0
          ? `Usaste tus ${total} lecturas de regalo`
          : `Lecturas de regalo · ${restante === 1 ? "te queda 1" : `te quedan ${restante}`}`;

  return (
    <section aria-label="Lecturas de regalo">
      <div className="con-margen bg-hoja">
        <div className="flex h-16 items-end border-b border-renglon pr-4 pb-2.5 pl-20">
          <Rotulo>{rotulo}</Rotulo>
        </div>
        <ol>
          {filasDeRegalo(total, usados, 4).map((f) => {
            if (f.tipo === "salto")
              return (
                <li key="salto" className="flex h-16 items-center border-b border-renglon pl-20 text-[13px] text-lapiz">
                  {f.cuantos === 1 ? "y 1 más de regalo" : `y ${f.cuantos} más de regalo`}
                </li>
              );
            const n = f.n;
            const leida = usados !== null && n <= usados;
            const proxima = usados !== null && n === usados + 1 && !pausa;
            const estado = usados === null ? "" : leida ? "leída" : pausa ? "en pausa" : proxima ? "la próxima" : "de regalo";
            return (
              <li key={n} className="relative flex h-16 items-center gap-4 border-b border-renglon pr-4 pl-20">
                <span className="absolute left-0 w-12 text-right text-sm font-medium tabular-nums text-lapiz">{n}</span>
                <span className="min-w-0 flex-1 truncate">
                  {leida ? (
                    <span className="text-base text-lapiz line-through decoration-tinta">Comprobante leído</span>
                  ) : (
                    <span className={`text-base font-medium ${pausa ? "text-lapiz" : "text-tapa"} ${proxima ? "underline decoration-2 underline-offset-[6px]" : ""}`}>
                      {n === total ? "Libre · la última" : "Libre"}
                    </span>
                  )}
                </span>
                <span className={`text-[13px] ${leida || pausa ? "text-lapiz" : "text-tapa"}`}>{estado}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <Corte />
    </section>
  );
}

/** El borde arrancado de la hoja de regalo (mismo trazo que en el teléfono). Se calcula una vez. */
const ANCHO_CORTE = 672;
const BORDE_ARRANCADO = (() => {
  let semilla = 7;
  const azar = () => (semilla = (semilla * 9301 + 49297) % 233280) / 233280;
  const n = 64;
  const puntos = Array.from({ length: n + 1 }, (_, i) => {
    const x = (i / n) * ANCHO_CORTE + (i > 0 && i < n ? (azar() - 0.5) * (ANCHO_CORTE / n) * 0.8 : 0);
    const y = 1.5 + azar() * 4.5 + (azar() < 0.12 ? 3 + azar() * 4 : 0);
    return `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
  return `M0 0 ${puntos} L${ANCHO_CORTE} 0 Z`;
})();

/** El corte de la hoja de regalo, sobre la tapa. */
function Corte() {
  return (
    <svg viewBox={`0 0 ${ANCHO_CORTE} 14`} preserveAspectRatio="none" aria-hidden className="-mt-px block h-3.5 w-full">
      <path d={BORDE_ARRANCADO} className="fill-hoja" />
    </svg>
  );
}

/** Título de la hoja: dos renglones, condensada grande y la bajada en lápiz. */
function Titulo({ titulo, bajada }: { titulo: string; bajada: string }) {
  return (
    <div className="flex min-h-32 flex-col justify-end border-b border-renglon pr-4 pb-3.5 pl-20">
      <h1 id="titulo-plan" className="font-cond text-[28px] leading-tight font-bold uppercase text-tinta text-balance">
        {titulo}
      </h1>
      <p className="mt-1.5 text-sm text-lapiz">{bajada}</p>
    </div>
  );
}

function Renglon({ children, derecha, afuera }: { children: React.ReactNode; derecha?: React.ReactNode; afuera?: React.ReactNode }) {
  return (
    <div className="relative flex min-h-16 items-center gap-4 border-b border-renglon py-2.5 pr-4 pl-20">
      {afuera ? <span className="absolute left-0 flex w-16 justify-center">{afuera}</span> : null}
      <div className="min-w-0 flex-1">{children}</div>
      {derecha}
    </div>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="text-right">
      <p className="text-xs text-lapiz">{etiqueta}</p>
      <p className="text-[15px] font-medium tabular-nums text-tinta">{valor}</p>
    </div>
  );
}

/** La hoja sigue: dos renglones vacíos al pie. */
function RenglonesVacios() {
  return (
    <div aria-hidden>
      <div className="h-16 border-b border-renglon" />
      <div className="h-16" />
    </div>
  );
}

/** La hoja nueva para pasarse a Pro: los dos planes, el email de Mercado Pago y el pie sobre la tapa. */
function Venta({ email, pagosHabilitados, plan, reanuda }: Props & { reanuda: string | null }) {
  const [elegido, setElegido] = useState<PlanWeb>("mensual");
  const [estado, accion, enviando] = useActionState<ResultadoAccion, FormData>(suscribirme, null);
  const p = PLANES_WEB[elegido];
  const deshabilitado = !pagosHabilitados || enviando;

  return (
    <form action={accion} className={plan === "gratis" ? "mt-1.5" : ""}>
      <section aria-labelledby="titulo-plan" className="con-margen bg-hoja">
        {reanuda ? (
          <Titulo titulo="Cancelaste Pro" bajada={`Seguís con Pro hasta el ${renueva(reanuda)}. Si volvés, el primer cobro va ese día.`} />
        ) : (
          <Titulo titulo="Seguí con una hoja sin fin" bajada="Leé todos los comprobantes que quieras." />
        )}

        <fieldset>
          <legend className="sr-only">Elegí cómo pagar</legend>
          {(["anual", "mensual"] as const).map((id) => (
            <FilaPlan key={id} id={id} elegido={elegido === id} onElegir={() => setElegido(id)} />
          ))}
        </fieldset>

        <div className="flex min-h-32 flex-col justify-center gap-x-4 gap-y-1.5 border-b border-renglon pr-4 pl-20 leading-5 sm:h-16 sm:min-h-0 sm:flex-row sm:items-center">
          <label htmlFor="email-mp" className="shrink-0 text-sm text-tinta">
            <span className="block font-medium">Tu cuenta de Mercado Pago</span>
            <span className="block text-[13px] text-lapiz">El email con el que entrás</span>
          </label>
          <input
            id="email-mp"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={email}
            disabled={deshabilitado}
            className={`${claseCampo} sm:ml-auto sm:max-w-72`}
          />
        </div>

        {/* El pago, en su renglón: la hoja sigue abajo, sin fin. */}
        <div className="flex min-h-32 flex-col justify-center gap-x-4 gap-y-1.5 border-b border-renglon pr-4 pl-20 sm:h-16 sm:min-h-0 sm:flex-row sm:items-center sm:justify-start">
          <input type="hidden" name="plan" value={elegido} />
          <button type="submit" disabled={deshabilitado} className={claseBoton("principal", "h-11 px-5 text-[15px]")}>
            {enviando ? (
              <>
                <Esquina clara etiqueta="Abriendo Mercado Pago" />
                Abriendo Mercado Pago…
              </>
            ) : (
              `Pagar ${pesos(p.precioArs)} con Mercado Pago`
            )}
          </button>
          <p className="text-[13px] text-lapiz">Se renueva solo · Mercado Pago</p>
        </div>

        <div className="flex min-h-32 items-center border-b border-renglon pr-4 pl-20 text-[13px] leading-[19px] text-lapiz"><p>
          Hasta {PRO_TOPE_DIARIO} comprobantes por día. Escanear, armar el PDF y compartir siguen gratis siempre. Se cobra {pesos(p.precioArs)} por{" "}
          {elegido === "anual" ? "año" : "mes"} con Mercado Pago, se renueva solo y lo cancelás cuando quieras desde esta página.{" "}
          <Link href="/legal/privacidad" className="underline underline-offset-4 hover:text-tapa">
            Privacidad
          </Link>
        </p></div>

        {estado?.error && (
          <p role="alert" className="flex min-h-16 items-center border-b border-renglon py-2 pr-4 pl-20 text-sm font-medium text-error">
            {estado.error}
          </p>
        )}
        {!pagosHabilitados && <p className="flex min-h-16 items-center border-b border-renglon py-2 pr-4 pl-20 text-sm text-aviso">Los pagos por la web todavía no están habilitados.</p>}
        <RenglonesVacios />
      </section>
    </form>
  );
}

function FilaPlan({ id, elegido, onElegir }: { id: PlanWeb; elegido: boolean; onElegir: () => void }) {
  const p = PLANES_WEB[id];
  const anual = id === "anual";
  return (
    <label
      className={`relative flex h-16 cursor-pointer items-center gap-4 border-b border-renglon pr-4 pl-20 leading-5 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-tapa ${
        elegido ? "bg-elegido" : "hover:bg-elegido/60"
      }`}
    >
      <input type="radio" name="plan-visible" value={id} checked={elegido} onChange={onElegir} className="peer sr-only" />
      <span aria-hidden className="absolute left-0 flex w-16 justify-center">
        <span className={`flex size-5 items-center justify-center rounded-full border-2 ${elegido ? "border-tapa" : "border-lapiz"}`}>
          {elegido && <span className="size-2.5 rounded-full bg-tapa" />}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-cond text-lg font-bold uppercase text-tinta">{p.nombre}</span>
        <span className="block text-[13px] tabular-nums text-lapiz">
          {anual ? `${pesos(Math.round(p.precioArs / 12))} por mes` : "Cancelás cuando quieras"}
          {anual && <span className="font-semibold text-ok">{` · ahorrás ${AHORRO_ANUAL} %`}</span>}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-base font-medium tabular-nums text-tinta">{pesos(p.precioArs)}</span>
        <span className="block text-xs text-lapiz">{anual ? "por año" : "por mes"}</span>
      </span>
    </label>
  );
}

/** La suscripción de Mercado Pago: cuándo renueva y cancelarla (con confirmación en el renglón). */
function SuscripcionWeb({ s }: { s: ProWeb }) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelando, empezar] = useTransition();
  const plan = PLANES_WEB[s.plan];

  function cancelar() {
    setError(null);
    empezar(async () => {
      const r = await cancelarMiSuscripcion();
      if (r?.error) setError(r.error);
      else setConfirmando(false);
    });
  }

  return (
    <>
      <Renglon derecha={s.vence ? <Dato etiqueta={s.estado === "authorized" ? "Se renueva" : "Pro hasta"} valor={s.estado === "authorized" ? renueva(s.vence) : dia(s.vence)} /> : null}>
        <p className="font-cond text-lg font-bold uppercase text-tinta">{plan.nombre} · Mercado Pago</p>
        <p className="text-[13px] tabular-nums text-lapiz">
          {pesos(plan.precioArs)} por {s.plan === "anual" ? "año" : "mes"}
          {s.estado === "paused" ? " · el último cobro no salió" : ""}
        </p>
      </Renglon>
      {s.estado === "authorized" && (
        <div className="border-b border-renglon py-3 pr-4 pl-20">
          {confirmando ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="mr-auto text-sm text-tinta">¿Cancelar? Seguís con Pro hasta el {s.vence ? renueva(s.vence) : "fin del período"}.</p>
              <button type="button" onClick={() => setConfirmando(false)} disabled={cancelando} className={claseBoton("secundario")}>
                No, seguir
              </button>
              <button type="button" onClick={cancelar} disabled={cancelando} className={claseBoton("principal")}>
                {cancelando ? <Esquina clara etiqueta="Cancelando" /> : null}
                Sí, cancelar
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} className="rounded text-sm font-medium text-tapa underline underline-offset-4 hover:text-tapa-hondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa">
              Cancelar suscripción
            </button>
          )}
          {error && (
            <p role="alert" className="mt-2 text-sm font-medium text-error">
              {error}
            </p>
          )}
        </div>
      )}
      {s.estado === "paused" && (
        <Renglon>
          <p className="text-sm text-tinta">
            Revisá el medio de pago en{" "}
            <a href={MIS_SUSCRIPCIONES_MP} target="_blank" rel="noreferrer" className="font-medium text-tapa underline underline-offset-4">
              tus suscripciones de Mercado Pago
            </a>
            .
          </p>
        </Renglon>
      )}
    </>
  );
}
