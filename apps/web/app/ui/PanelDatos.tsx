"use client";

import { useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, LayoutTemplate, Play, QrCode, RotateCcw, ShieldCheck } from "lucide-react";
import { Esquina, Rotulo, claseBoton, claseCampo } from "./libreta";
import type { PlantillaCliente } from "@/lib/plantillas";
import type { ModeloConfig } from "@/lib/models";
import SelectorModelo from "./SelectorModelo";
import { Factura, esOtroDocumento } from "@lector/core/schema";
import type { CampoPersonalizado } from "@lector/core/campos";
import type { Advertencia } from "@lector/core/validate";
import { ARCA_TXT, ESTADO_TXT, TIPO_TXT, fmtNum, nombreModelo, type Fila } from "./comun";

type TipoCampo = "texto" | "numero" | "fecha";
interface DefCampo {
  k: string;
  label: string;
  tipo: TipoCampo;
  ancho?: "completo";
  mono?: boolean;
}

const GRUPOS: { titulo: string; campos: DefCampo[] }[] = [
  {
    titulo: "Comprobante",
    campos: [
      { k: "letra", label: "Letra", tipo: "texto" },
      { k: "codigoTipoAfip", label: "Código AFIP", tipo: "numero", mono: true },
      { k: "puntoVenta", label: "Punto de venta", tipo: "numero", mono: true },
      { k: "numero", label: "Número", tipo: "numero", mono: true },
      { k: "fechaEmision", label: "Fecha de emisión", tipo: "fecha" },
      { k: "moneda", label: "Moneda", tipo: "texto" },
    ],
  },
  {
    titulo: "Emisor",
    campos: [
      { k: "emisor.razonSocial", label: "Razón social", tipo: "texto", ancho: "completo" },
      { k: "emisor.idFiscal", label: "CUIT / ID fiscal", tipo: "texto", mono: true },
      { k: "emisor.condicionIva", label: "Condición IVA", tipo: "texto" },
    ],
  },
  {
    titulo: "Receptor",
    campos: [
      { k: "receptor.razonSocial", label: "Razón social", tipo: "texto", ancho: "completo" },
      { k: "receptor.idFiscal", label: "CUIT / ID fiscal", tipo: "texto", mono: true },
      { k: "receptor.condicionIva", label: "Condición IVA", tipo: "texto" },
    ],
  },
  {
    titulo: "Importes",
    campos: [
      { k: "netoGravado", label: "Neto gravado", tipo: "numero", mono: true },
      { k: "noGravado", label: "No gravado", tipo: "numero", mono: true },
      { k: "exento", label: "Exento", tipo: "numero", mono: true },
      { k: "percepciones", label: "Percepciones", tipo: "numero", mono: true },
      { k: "otrosTributos", label: "Otros tributos", tipo: "numero", mono: true },
    ],
  },
  {
    titulo: "Autorización",
    campos: [
      { k: "cae", label: "CAE / CAEA", tipo: "texto", mono: true },
      { k: "caeVencimiento", label: "Vencimiento CAE", tipo: "fecha" },
    ],
  },
];

function leer(f: Factura, k: string): unknown {
  return k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown> | null)?.[p], f);
}
function escribir(f: Factura, k: string, v: unknown): Factura {
  const [a, b] = k.split(".");
  if (b) return { ...f, [a]: { ...(f as unknown as Record<string, object>)[a], [b]: v } } as Factura;
  return { ...f, [a]: v } as Factura;
}
function parsear(raw: string, tipo: TipoCampo): { ok: true; v: string | number | null } | { ok: false } {
  const t = raw.trim();
  if (t === "") return { ok: true, v: null };
  if (tipo !== "numero") return { ok: true, v: t };
  // Acepta "1.234,56", "1234,56" y "1234.56"
  const norm = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  const n = Number(norm);
  return Number.isFinite(n) ? { ok: true, v: n } : { ok: false };
}

/**
 * Las opciones de "Leer como": Factura (la lectura común, sin plantilla), las de fábrica (Remito)
 * y debajo las plantillas de la cuenta. La misma lista arriba (para todo el lote) y en el cajón.
 */
export function OpcionesLectura({ plantillas }: { plantillas: PlantillaCliente[] }) {
  const propias = plantillas.filter((p) => !p.fija);
  return (
    <>
      <option value="">Factura</option>
      {plantillas
        .filter((p) => p.fija)
        .map((p) => (
          <option key={p.id} value={p.id}>{p.nombre}</option>
        ))}
      {propias.length > 0 && (
        <optgroup label="Tus plantillas">
          {propias.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </optgroup>
      )}
    </>
  );
}

/** Selector de plantilla por comprobante. */
export interface ControlPlantilla {
  plantillas: PlantillaCliente[];
  /** id de la plantilla que se va a usar, o null = sin plantilla */
  elegida: string | null;
  onElegir: (id: string | null) => void;
}

export default function PanelDatos({ fila, modelos, modeloElegido, onElegirModelo, onExtraer, arcaDisponible, camposPedidos, plantilla, onEditar, onReverificar }: {
  fila: Fila;
  plantilla: ControlPlantilla;
  modelos: ModeloConfig[];
  modeloElegido: string;
  /** Sin esto (cuenta que no es admin) no se muestra el selector de modelo. */
  onElegirModelo?: (id: string) => void;
  onExtraer: () => void;
  arcaDisponible: boolean;
  camposPedidos: CampoPersonalizado[];
  onEditar: (f: Factura) => void;
  onReverificar: () => Promise<void>;
}) {
  const res = fila.res;
  const ocupado = fila.estado === "en_cola" || fila.estado === "extrayendo";
  // Modelo, tokens y costo: solo para el admin (quien puede elegir el modelo).
  const verModelo = !!onElegirModelo;
  const control = (texto: string, primario: boolean) => (
    <ControlExtraccion
      modelos={modelos}
      valor={modeloElegido}
      onChange={onElegirModelo}
      onExtraer={onExtraer}
      plantilla={plantilla}
      plantillaAuto={!!fila.plantillaAuto}
      texto={texto}
      primario={primario}
      deshabilitado={ocupado || fila.estado === "preparando"}
    />
  );

  // Sin datos todavía
  if (!res) {
    if (fila.estado === "error") {
      return (
        <Contenedor>
          <div className="border-b border-renglon px-5 py-4 text-sm" role="alert">
            <p className="flex items-center gap-2 font-medium text-error">
              <AlertCircle className="size-4" />
              {fila.pre ? "No se pudieron leer los datos" : "No se pudo abrir el archivo"}
            </p>
            <p className="mt-1 break-words text-lapiz">{fila.error}</p>
            {fila.sinCupo && <LinkPro />}
          </div>
          <div className="px-5 py-4">{control(fila.pre ? "Probar de nuevo" : "Volver a abrir el archivo", true)}</div>
        </Contenedor>
      );
    }

    if (fila.estado === "esperando") {
      return (
        <Contenedor>
          <div className="space-y-4 px-5 py-4">
            <div>
              <Rotulo className="text-base">Sin leer</Rotulo>
              <p className="mt-1 text-sm text-lapiz">{onElegirModelo ? "Mirá el papel, elegí el modelo y leé los datos." : "Mirá el papel y leé los datos."}</p>
            </div>
            {fila.pre?.qr ? (
              <p className="flex items-start gap-2 text-[13px] text-tinta">
                <QrCode className="mt-0.5 size-4 shrink-0 text-tapa" />
                Tiene QR fiscal: CUIT, número, fecha, total y CAE salen de ahí y se comparan con lo que lea el modelo.
              </p>
            ) : (
              <p className="text-[13px] text-lapiz">No tiene QR fiscal: todos los datos los lee el modelo.</p>
            )}
            {fila.nota && <Aviso>{fila.nota}</Aviso>}
            {camposPedidos.length > 0 && (
              <p className="text-[13px] text-lapiz">
                <span className="font-medium text-tinta">Además de los datos fijos se leen:</span> {camposPedidos.map((c) => c.nombre.trim()).join(", ")}.
              </p>
            )}
            {control("Leer datos", true)}
          </div>
        </Contenedor>
      );
    }

    return (
      <Contenedor>
        <p className="flex items-center gap-2 px-5 pt-4 text-sm text-lapiz" aria-live="polite">
          <Esquina />
          {fila.progreso ?? ESTADO_TXT[fila.estado]}
          {verModelo && fila.modeloEnCurso && ocupado ? ` con ${nombreModelo(modelos, fila.modeloEnCurso)}` : ""}…
        </p>
        <div className="mt-4" aria-hidden>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex h-11 items-center justify-between border-b border-renglon px-5">
              <span className="h-2 w-24 rounded-full bg-renglon/70" />
              <span className="h-2 w-16 rounded-full bg-renglon/50" />
            </div>
          ))}
        </div>
      </Contenedor>
    );
  }

  const f = res.factura;
  const porCampo = (k: string): Advertencia[] => res.advertencias.filter((a) => a.campo === k);
  const extraidos = res.campos ?? [];
  const defsExtras: DefCampo[] = extraidos.map((c) => ({ k: `extras.${c.clave}`, label: c.nombre, tipo: c.tipo, ancho: c.tipo === "texto" ? "completo" : undefined }));
  const camposConInput = new Set(GRUPOS.flatMap((g) => g.campos.map((c) => c.k)).concat("tipoDocumento", "total", ...defsExtras.map((d) => d.k)));
  // ¿La configuración actual pide campos distintos a los de esta extracción?
  const firma = (xs: { nombre: string; descripcion: string; tipo: string }[]) => JSON.stringify(xs.map((c) => [c.nombre.trim(), c.descripcion.trim(), c.tipo]));
  const camposCambiaron = firma(camposPedidos) !== firma(extraidos);
  const ivaTotal = f.iva.reduce((s, a) => s + a.importe, 0);

  // Lo que va igual arriba y abajo de los datos, sea comprobante u otro documento.
  const arriba = (
    <>
      {ocupado && (
        <p className="sticky top-0 z-10 flex items-center gap-2 bg-tapa px-5 py-2.5 text-[13px] text-white" aria-live="polite">
          <Esquina clara />
          {fila.estado === "en_cola" ? "En cola para leer" : "Leyendo de nuevo"}
          {verModelo && <> con {nombreModelo(modelos, fila.modeloEnCurso)}</>}… los datos de abajo se van a reemplazar.
        </p>
      )}
      {fila.error && !ocupado && (
        <p className="flex items-start gap-2 border-b border-renglon px-5 py-2.5 text-[13px] text-error" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>
            La última lectura falló ({fila.error}). Quedan los datos anteriores.
            {fila.sinCupo && <LinkPro />}
          </span>
        </p>
      )}
      {fila.nota && <div className="border-b border-renglon px-5 py-2.5"><Aviso>{fila.nota}</Aviso></div>}
    </>
  );
  const pie = (
    <>
        {f.notas && (
          <p className="text-[13px] text-lapiz">
            <span className="font-medium text-tinta">Nota del modelo:</span> {f.notas}
          </p>
        )}

        <div className="space-y-2 border-t border-renglon pt-4">
          <Rotulo>Volver a leer</Rotulo>
          {camposCambiaron && <Aviso>Los campos a leer cambiaron desde esta lectura (otra plantilla o configuración). Volvé a leer para obtenerlos.</Aviso>}
          <p className="text-[13px] text-lapiz">{onElegirModelo ? "Probá otro modelo si algún dato quedó mal." : "Si algún dato quedó mal, podés corregirlo a mano o volver a leer."} Se reemplazan los datos y lo que corregiste a mano.</p>
          {control("Volver a leer", false)}
        </div>

        {verModelo && (
        <p className="text-xs text-lapiz">
          Leído con {nombreModelo(modelos, res.uso.modelo)} · {(res.uso.ms / 1000).toFixed(1)} s
          {res.uso.inputTokens !== null && <> · {res.uso.inputTokens.toLocaleString("es-AR")} / {res.uso.outputTokens?.toLocaleString("es-AR")} tokens</>}
          {res.uso.costoUsd !== null && <> · US$ {res.uso.costoUsd.toFixed(5)}</>}
          {res.uso.intentos > 1 && <> · {res.uso.intentos} intentos</>}
          {res.uso.modo === "json" && <span title="El proveedor no aceptó el esquema estricto; se pidió JSON por prompt y se validó igual"> · modo JSON</span>}
        </p>
        )}
    </>
  );

  // Un CV, un contrato o una carta: los datos que eligió el modelo, uno por renglón y corregibles a mano.
  if (esOtroDocumento(f)) {
    const datos = f.datos ?? [];
    return (
      <Contenedor>
        {arriba}
        <div className="space-y-6 px-5 py-4">
          <p className="text-[13px] text-lapiz">No es un comprobante: el modelo eligió qué datos sacar. Si alguno quedó mal, corregilo acá.</p>
          <fieldset>
            <Rotulo como="legend" className="mb-2">Datos</Rotulo>
            <div className="border-t border-renglon">
              {datos.map((d, i) => (
                <DatoLibre
                  key={`${fila.id}-${i}`}
                  id={`dato-${i}`}
                  dato={d}
                  onCambiar={(valor) => onEditar({ ...f, datos: datos.map((x, k) => (k === i ? { ...x, valor } : x)) })}
                />
              ))}
              {datos.length === 0 && <p className="flex min-h-11 items-center border-b border-renglon text-[13px] text-lapiz">El modelo no encontró datos para sacar.</p>}
            </div>
          </fieldset>
          {defsExtras.length > 0 && (
            <fieldset>
              <Rotulo como="legend" className="mb-2">Campos personalizados</Rotulo>
              <div className="border-t border-renglon">
                {defsExtras.map((c) => (
                  <Campo key={`${fila.id}-${c.k}`} def={c} factura={f} advertencias={porCampo(c.k)} onEditar={onEditar} />
                ))}
              </div>
            </fieldset>
          )}
          {pie}
        </div>
      </Contenedor>
    );
  }

  const enfocar = (campo: string) => {
    const el = document.getElementById(`campo-${campo}`);
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.focus({ preventScroll: true });
    }
  };

  return (
    <Contenedor>
      {arriba}
      <div className="space-y-3 border-b border-renglon px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
          <EstadoArcaBadge estado={res.arca.estado} />
          {res.qr && (
            <span className="inline-flex items-center gap-1.5 text-tinta" title="Los datos principales se tomaron del QR fiscal de la factura">
              <QrCode className="size-4 text-tapa" />
              QR fiscal leído
            </span>
          )}
          {fila.plantillaUsada && (
            <span className="inline-flex items-center gap-1.5 text-tinta" title="Plantilla usada en esta lectura">
              <LayoutTemplate className="size-4 text-tapa" />
              {fila.plantillaUsada.nombre}
            </span>
          )}
        </div>
        {res.arca.detalle.length > 0 && <p className="text-[13px] text-lapiz">{res.arca.detalle.join(" · ")}</p>}
        {arcaDisponible && <BotonVerificar estado={res.arca.estado} onReverificar={onReverificar} />}

        <Revisar advertencias={res.advertencias} onIr={(c) => camposConInput.has(c) && enfocar(c)} />
      </div>

      <div className="space-y-6 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-lapiz">Tipo de comprobante</span>
          <select
            id="campo-tipoDocumento"
            value={f.tipoDocumento}
            onChange={(e) => onEditar({ ...f, tipoDocumento: e.target.value as Factura["tipoDocumento"] })}
            className={claseCampo}
          >
            {Factura.shape.tipoDocumento.options.map((t) => (
              <option key={t} value={t}>{TIPO_TXT[t] ?? t}</option>
            ))}
          </select>
        </label>

        {GRUPOS.map((g) => (
          <fieldset key={g.titulo}>
            <Rotulo como="legend" className="mb-2">{g.titulo}</Rotulo>
            <div className="border-t border-renglon">
              {g.campos.map((c) => (
                <Campo key={`${fila.id}-${c.k}`} def={c} factura={f} advertencias={porCampo(c.k)} onEditar={onEditar} />
              ))}
            </div>
            {g.titulo === "Importes" && (
              <div className="mt-4 text-sm">
                {f.iva.length === 0 ? (
                  <p className="flex h-10 items-center border-y border-renglon text-[13px] text-lapiz">IVA no discriminado</p>
                ) : (
                  f.iva.map((a, i) => (
                    <div key={i} className={`flex h-10 items-center justify-between border-b border-renglon text-tinta ${i === 0 ? "border-t" : ""}`}>
                      <span className="text-lapiz">IVA {String(a.alicuota).replace(".", ",")} %</span>
                      <span className="tabular-nums">{fmtNum(a.importe)}</span>
                    </div>
                  ))
                )}
                {f.iva.length > 1 && (
                  <div className="flex h-10 items-center justify-between border-b border-renglon font-medium text-tinta">
                    <span>Total IVA</span>
                    <span className="tabular-nums">{fmtNum(ivaTotal)}</span>
                  </div>
                )}
                <div className="h-3" />
                <Campo
                  key={`${fila.id}-total`}
                  def={{ k: "total", label: `Total${f.moneda ? ` (${f.moneda})` : ""}`, tipo: "numero", mono: true, ancho: "completo" }}
                  factura={f}
                  advertencias={porCampo("total")}
                  onEditar={onEditar}
                  destacado
                />
              </div>
            )}
          </fieldset>
        ))}

        {defsExtras.length > 0 && (
          <fieldset>
            <Rotulo como="legend" className="mb-2">Campos personalizados</Rotulo>
            <div className="border-t border-renglon">
              {defsExtras.map((c) => (
                <Campo key={`${fila.id}-${c.k}`} def={c} factura={f} advertencias={porCampo(c.k)} onEditar={onEditar} />
              ))}
            </div>
          </fieldset>
        )}

        {f.items.length > 0 && (
          <details className="group">
            <summary className="cursor-pointer rounded font-cond text-sm font-bold uppercase tracking-[0.05em] text-tapa marker:text-renglon focus-visible:outline-2 focus-visible:outline-tapa">
              Ítems <span className="font-sans font-normal normal-case tracking-normal text-lapiz">({f.items.length})</span>
            </summary>
            <table className="mt-2 w-full text-[13px]">
              <thead className="border-b border-renglon text-left text-lapiz">
                <tr>
                  <th className="py-1 pr-2 font-medium">Descripción</th>
                  <th className="py-1 pr-2 text-right font-medium">Cant.</th>
                  <th className="py-1 text-right font-medium">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-renglon">
                {f.items.map((it, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-2 text-tinta">
                      {it.codigo && <span className="mr-1.5 tabular-nums text-lapiz">{it.codigo}</span>}
                      {it.descripcion}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{it.cantidad ?? "—"}</td>
                    <td className="py-2 text-right tabular-nums">{fmtNum(it.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}

        {pie}
      </div>
    </Contenedor>
  );
}

function Contenedor({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Datos leídos" className="min-h-0 flex-1 overflow-y-auto bg-hoja">
      {children}
    </section>
  );
}

export function EstadoArcaBadge({ estado }: { estado: keyof typeof ARCA_TXT }) {
  const b = ARCA_TXT[estado];
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium ${b.cls}`}>
      {estado === "valido" && <ShieldCheck className="size-4" />}
      {b.txt}
    </span>
  );
}

/** Aviso en la hoja: ícono y texto ámbar, sin caja. */
function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[13px] text-aviso">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function BotonVerificar({ estado, onReverificar }: { estado: string; onReverificar: () => Promise<void> }) {
  const [cargando, setCargando] = useState(false);
  return (
    <button
      disabled={cargando}
      onClick={async () => {
        setCargando(true);
        await onReverificar().finally(() => setCargando(false));
      }}
      className={claseBoton("secundario", "h-9 px-3 text-[13px]")}
    >
      {cargando ? <Esquina /> : <ShieldCheck className="size-4" />}
      {cargando ? "Consultando ARCA…" : estado === "desactivado" ? "Verificar en ARCA" : "Volver a verificar en ARCA"}
    </button>
  );
}

function Revisar({ advertencias, onIr }: { advertencias: Advertencia[]; onIr: (campo: string) => void }) {
  if (advertencias.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-ok">
        <CheckCircle2 className="size-4" />
        Sin observaciones
      </p>
    );
  }
  const ordenadas = [...advertencias].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "error" ? -1 : 1));
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-tinta">
        {advertencias.length === 1 ? "1 cosa para revisar" : `${advertencias.length} cosas para revisar`}
      </p>
      <ul className="-mx-2">
        {ordenadas.map((a, i) => (
          <li key={i}>
            <button
              onClick={() => onIr(a.campo)}
              className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-elegido focus-visible:outline-2 focus-visible:outline-tapa ${a.nivel === "error" ? "text-error" : "text-aviso"}`}
            >
              {a.nivel === "error" ? <AlertCircle className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
              <span>{a.mensaje}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Un dato elegido por el modelo: el nombre arriba y el valor abajo (puede ser largo), corregible a mano. */
function DatoLibre({ id, dato, onCambiar }: { id: string; dato: { campo: string; valor: string }; onCambiar: (valor: string) => void }) {
  return (
    <label htmlFor={id} className="block border-b border-renglon py-2.5">
      <span className="block text-[13px] text-lapiz">{dato.campo}</span>
      <textarea
        id={id}
        key={dato.valor}
        defaultValue={dato.valor}
        rows={1}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v !== dato.valor) onCambiar(v);
        }}
        className="-mx-1 mt-0.5 block w-[calc(100%+0.5rem)] resize-none border-0 bg-transparent px-1 text-[15px] leading-6 text-tinta [field-sizing:content] hover:bg-papel focus-visible:bg-papel focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tapa"
      />
    </label>
  );
}

function Campo({ def, factura, advertencias, onEditar, destacado }: {
  def: DefCampo;
  factura: Factura;
  advertencias: Advertencia[];
  onEditar: (f: Factura) => void;
  destacado?: boolean;
}) {
  const valor = leer(factura, def.k);
  const texto = valor === null || valor === undefined ? "" : def.tipo === "numero" && typeof valor === "number" && !def.k.match(/puntoVenta|numero|codigoTipoAfip/) ? fmtNum(valor) : String(valor);
  const [invalido, setInvalido] = useState(false);
  const nivel = invalido || advertencias.some((a) => a.nivel === "error") ? "error" : advertencias.length ? "aviso" : null;
  const id = `campo-${def.k}`;

  const marca =
    nivel === "error"
      ? "text-error [border-bottom:2px_solid_var(--color-error)]"
      : nivel === "aviso"
        ? "[border-bottom:4px_double_var(--color-aviso)]"
        : "";

  // Un renglón de la libreta: el rótulo a la izquierda, el dato (editable) a la derecha, raya celeste abajo.
  return (
    <div className="border-b border-renglon">
      <label htmlFor={id} className={`flex items-center gap-3 ${destacado ? "min-h-14" : "min-h-11"}`}>
        <span className={`w-32 shrink-0 text-[13px] ${destacado ? "font-medium text-tinta" : "text-lapiz"}`}>{def.label}</span>
        <input
          id={id}
          // key en el padre incluye el doc; acá se re-sincroniza si el valor cambia por otra vía (p. ej. QR)
          key={texto}
          defaultValue={texto}
          inputMode={def.tipo === "numero" ? "decimal" : undefined}
          placeholder={def.tipo === "fecha" ? "AAAA-MM-DD" : "—"}
          aria-invalid={nivel === "error" || undefined}
          aria-describedby={advertencias.length || invalido ? `${id}-adv` : undefined}
          onChange={() => invalido && setInvalido(false)}
          onBlur={(e) => {
            const p = parsear(e.target.value, def.tipo);
            if (!p.ok) return setInvalido(true);
            if (p.v !== (valor ?? null)) onEditar(escribir(factura, def.k, p.v));
          }}
          className={`ml-auto h-9 min-w-0 flex-1 rounded-none supports-[field-sizing:content]:max-w-[calc(100%-8.75rem)] supports-[field-sizing:content]:min-w-12 supports-[field-sizing:content]:flex-none supports-[field-sizing:content]:[field-sizing:content] border-0 bg-transparent px-1 text-right text-tinta placeholder:text-lapiz hover:bg-papel focus-visible:bg-papel focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tapa ${
            destacado ? "text-lg font-medium" : "text-[15px]"
          } ${def.mono ? "tabular-nums" : ""} ${marca}`}
        />
      </label>
      {(advertencias.length > 0 || invalido) && (
        <p id={`${id}-adv`} className={`pb-2 text-right text-xs leading-snug ${nivel === "error" ? "text-error" : "text-aviso"}`}>
          {invalido ? "Número inválido" : advertencias[0].mensaje}
        </p>
      )}
    </div>
  );
}

function ControlExtraccion({ modelos, valor, onChange, onExtraer, plantilla, plantillaAuto, texto, primario, deshabilitado }: {
  modelos: ModeloConfig[];
  plantilla: ControlPlantilla;
  plantillaAuto: boolean;
  valor: string;
  onChange?: (id: string) => void;
  onExtraer: () => void;
  texto: string;
  primario: boolean;
  deshabilitado: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {plantilla.plantillas.length > 0 && (
        <label className="block">
          <span className="mb-1 flex items-baseline justify-between text-xs font-medium text-lapiz">
            Leer como
            {plantillaAuto && <span className="font-normal text-tapa">elegida por el CUIT</span>}
          </span>
          <select
            value={plantilla.elegida ?? ""}
            onChange={(e) => plantilla.onElegir(e.target.value || null)}
            className={claseCampo}
          >
            <OpcionesLectura plantillas={plantilla.plantillas} />
          </select>
        </label>
      )}
      {onChange && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-lapiz">Modelo</span>
          <SelectorModelo modelos={modelos} valor={valor} onChange={onChange} className="w-full" />
        </label>
      )}
      <button
        onClick={onExtraer}
        disabled={deshabilitado}
        className={claseBoton(primario ? "principal" : "secundario", "mt-1")}
      >
        {primario ? <Play className="size-4" /> : <RotateCcw className="size-4" />}
        {texto}
      </button>
    </div>
  );
}

/** Abre Papelito Pro en otra pestaña, para no perder el lote que está en esta. */
function LinkPro() {
  return (
    <a href="/planes" target="_blank" rel="noopener" className="mt-2 block w-fit rounded text-sm font-semibold text-tapa underline underline-offset-4 hover:text-tapa-hondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tapa">
      Pasarte a Papelito Pro
    </a>
  );
}
