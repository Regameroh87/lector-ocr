import { z } from "zod";

// Consulta de cheques: lo que se lee del cheque, el informe del librador en el BCRA
// y las reglas del semáforo. La consulta en sí vive en la web (lib/bcra.ts).

const num = z.number().nullable();
const str = z.string().nullable();

/** Lo que el modelo lee de la foto de un cheque. Todo nullable para "structured outputs" estrictos. */
export const Cheque = z.object({
  banco: str.describe("Nombre del banco girado, tal como figura en el cheque"),
  codigoBanco: num.describe(
    "Código del banco: los 3 primeros dígitos de la banda numérica de abajo (CMC7), sin ceros a la izquierda; ej. 007 → 7. null si no se lee",
  ),
  numero: num.describe("Número del cheque (8 dígitos; figura arriba a la derecha y en la banda de abajo)"),
  cuitLibrador: str.describe("CUIT/CUIL del titular de la cuenta impreso en el cheque: solo los 11 dígitos, sin guiones"),
  librador: str.describe("Nombre o razón social del titular de la cuenta impresa en el cheque"),
  monto: num.describe("Importe en números, como decimal con punto"),
  fechaEmision: str.describe("YYYY-MM-DD"),
  fechaPago: str.describe("Fecha de pago si es cheque de pago diferido, YYYY-MM-DD; null si es común"),
  camposDudosos: z.array(z.string()).describe("Nombres de campos que no se leen con claridad"),
});
export type Cheque = z.infer<typeof Cheque>;

/** Deuda actual con un banco (el monto ya está en pesos; el BCRA lo informa en miles). */
export interface DeudaBanco {
  entidad: string;
  situacion: number;
  monto: number;
  diasAtraso: number;
  enRevision: boolean;
  procesoJudicial: boolean;
}

/** Un mes del historial: la peor situación de todos los bancos (0 = sin deudas ese mes). */
export interface MesHistoria {
  periodo: string; // AAAAMM
  situacion: number;
  monto: number;
}

export interface ChequeRechazado {
  numero: number;
  causal: string; // "SIN FONDOS" | "DEFECTOS FORMALES" | …
  fechaRechazo: string; // YYYY-MM-DD
  monto: number;
  fechaPago: string | null; // cuándo lo levantó; null = sin pagar
  multaPaga: boolean;
}

export interface Denuncia {
  numero: number;
  banco: string | null;
  denunciado: boolean;
  /** Motivos de la denuncia (extravío, robo, adulteración…) cuando el BCRA los da. */
  detalle: string[];
}

export interface InformeLibrador {
  cuit: string;
  denominacion: string | null;
  /** Último período informado por los bancos, AAAAMM. */
  periodo: string | null;
  deudas: DeudaBanco[];
  historia: MesHistoria[]; // del más viejo al más nuevo
  rechazados: ChequeRechazado[];
  denuncia: Denuncia | null; // null si no se consultó (sin cheque escaneado)
  /** Partes que no se pudieron consultar (el resto del informe vale igual). */
  faltan: ("deudas" | "historia" | "rechazados" | "denuncia")[];
  consultadoEn: string; // ISO
}

export type NivelRiesgo = "bajo" | "medio" | "alto" | "sin_historial";
export type Tono = "bien" | "ojo" | "mal" | "info";

export interface Motivo {
  tono: Tono;
  titulo: string;
  detalle: string | null;
}

export interface Veredicto {
  nivel: NivelRiesgo;
  motivos: Motivo[];
}

/** GET /api/cheque?cuit=… */
export interface RespuestaConsulta {
  informe: InformeLibrador;
  veredicto: Veredicto;
  /** Inscripción en ARCA. null/ausente si el servidor no tiene ARCA configurada. */
  arca?: SituacionArca | null;
  /** Si ARCA no respondió (el resto del informe vale igual). */
  arcaError?: string | null;
}

/** POST /api/cheque (foto del cheque). */
export interface RespuestaChequeLeido {
  cheque: Cheque;
  /** null si no se leyó un CUIT válido (la app pide tipearlo) o si el BCRA no respondió (ver `error`). */
  consulta: RespuestaConsulta | null;
  error: string | null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "202610" → "octubre 2026". */
export function nombrePeriodo(periodo: string, { conAnio = true } = {}): string {
  const mes = MESES[Number(periodo.slice(4, 6)) - 1] ?? periodo;
  return conAnio ? `${mes} ${periodo.slice(0, 4)}` : mes;
}

/** "30712345671" → "30-71234567-1". */
export function formatoCuit(cuit: string): string {
  const s = cuit.replace(/\D/g, "");
  return s.length === 11 ? `${s.slice(0, 2)}-${s.slice(2, 10)}-${s.slice(10)}` : cuit;
}

function mesesEntre(desde: Date, hasta: Date): number {
  return (hasta.getTime() - desde.getTime()) / (30.44 * 24 * 3600 * 1000);
}

function pesos(n: number): string {
  return "$ " + Math.round(n).toLocaleString("es-AR");
}

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

/**
 * El último aumento de situación en los 6 meses más recientes que todavía no se revirtió.
 * Un mes sin deudas (0) cuenta como situación 1: tomar un crédito no es empeorar.
 */
export function ultimoEmpeoramiento(historia: MesHistoria[]): { periodo: string; de: number; a: number } | null {
  const sit = (m: MesHistoria) => Math.max(1, m.situacion);
  const n = historia.length;
  if (n < 2) return null;
  const actual = sit(historia[n - 1]);
  for (let i = n - 1; i >= Math.max(1, n - 6); i--) {
    const antes = sit(historia[i - 1]);
    const ahora = sit(historia[i]);
    if (ahora > antes && actual >= ahora) return { periodo: historia[i].periodo, de: antes, a: ahora };
  }
  return null;
}

/**
 * Deuda chica: menos de $ 500.000 y menos del 5 % de todo lo que debe. La central incluye peajes, tarjetas
 * y financieras: una deuda vieja de $ 87.000 con un peaje no puede poner en rojo a una empresa que debe millones.
 */
export const DEUDA_CHICA_PESOS = 500_000;
export function esDeudaChica(d: DeudaBanco, total: number): boolean {
  return d.monto < DEUDA_CHICA_PESOS && d.monto < total * 0.05;
}

/**
 * El semáforo. Reglas fijas y a la vista, acordadas con el dueño:
 * - Alto: situación 3 o peor con alguna entidad (salvo deuda chica), cheque denunciado,
 *   o 2+ rechazados sin fondos sin pagar en 12 meses.
 * - Medio: situación 3 o peor solo en deudas chicas, situación 2, algún rechazado sin pagar,
 *   rechazos pagados en 12 meses, o empeoró en 6 meses.
 * - Bajo: el resto.
 * - Sin historial: no figura en ninguna central (no es lo mismo que riesgo bajo).
 */
export function evaluarRiesgo(inf: InformeLibrador, hoy: Date = new Date()): Veredicto {
  const motivos: Motivo[] = [];
  let alto = false;
  let medio = false;

  // Cheque denunciado
  if (inf.denuncia?.denunciado) {
    alto = true;
    motivos.push({ tono: "mal", titulo: "El cheque está denunciado", detalle: inf.denuncia.detalle.join(" · ") || "Figura como extraviado, robado o adulterado" });
  }

  // Situación con cada entidad (bancos, tarjetas, peajes, financieras…)
  const conDeuda = inf.deudas.filter((d) => d.situacion > 0);
  const total = conDeuda.reduce((a, d) => a + d.monto, 0);
  const peorDe = (lista: DeudaBanco[]) => lista.reduce<DeudaBanco | null>((a, d) => (!a || d.situacion > a.situacion || (d.situacion === a.situacion && d.monto > a.monto) ? d : a), null);
  const graves = conDeuda.filter((d) => d.situacion >= 3);
  const gravesGrandes = graves.filter((d) => !esDeudaChica(d, total));
  const gravesChicas = graves.filter((d) => esDeudaChica(d, total));
  const enDos = conDeuda.filter((d) => d.situacion === 2);
  const enUno = conDeuda.filter((d) => d.situacion === 1).length;
  const grande = peorDe(gravesGrandes);
  if (grande) {
    alto = true;
    const otras = gravesGrandes.length - 1;
    motivos.push({
      tono: "mal",
      titulo: `Situación ${grande.situacion} con ${grande.entidad}`,
      detalle: [pesos(grande.monto), otras ? `y ${plural(otras, "entidad más", "entidades más")} en 3 o peor` : null].filter(Boolean).join(" · "),
    });
  }
  const chica = peorDe(gravesChicas);
  if (chica) {
    medio = true;
    const otras = gravesChicas.length - 1;
    motivos.push({
      tono: "ojo",
      titulo: `Situación ${chica.situacion} con ${chica.entidad}`,
      detalle: `${pesos(chica.monto)} · deuda chica${otras ? `, y ${plural(otras, "otra", "otras")} parecidas` : ""}`,
    });
  }
  const dos = peorDe(enDos);
  if (dos) {
    medio = true;
    const otras = enDos.length - 1;
    motivos.push({
      tono: "ojo",
      titulo: `Situación 2 con ${dos.entidad}`,
      detalle: otras ? `Y con ${plural(otras, "entidad más", "entidades más")}` : enUno ? `Con ${plural(enUno, "entidad más está", "entidades más está")} en 1` : null,
    });
  }
  if (conDeuda.length && !graves.length && !enDos.length) {
    motivos.push({ tono: "bien", titulo: conDeuda.length === 1 ? "Situación 1 con la única entidad" : `Situación 1 con las ${conDeuda.length} entidades`, detalle: "Paga al día" });
  }

  // Cheques rechazados
  const sinPagar = inf.rechazados.filter((r) => !r.fechaPago);
  const sinFondosRecientes = sinPagar.filter((r) => /fondos/i.test(r.causal) && mesesEntre(new Date(r.fechaRechazo), hoy) <= 12);
  const pagadosRecientes = inf.rechazados.filter((r) => r.fechaPago && mesesEntre(new Date(r.fechaRechazo), hoy) <= 12);
  if (sinPagar.length) {
    if (sinFondosRecientes.length >= 2) alto = true;
    else medio = true;
    const ultimo = [...sinPagar].sort((a, b) => b.fechaRechazo.localeCompare(a.fechaRechazo))[0];
    const hace = Math.max(0, Math.round(mesesEntre(new Date(ultimo.fechaRechazo), hoy)));
    const cuando = hace === 0 ? "Este mes" : `Hace ${plural(hace, "mes", "meses")}`;
    motivos.push({
      tono: sinFondosRecientes.length >= 2 ? "mal" : "ojo",
      titulo: sinPagar.length === 1 ? `1 cheque rechazado ${ultimo.causal.toLowerCase()}` : `${sinPagar.length} cheques rechazados sin pagar`,
      detalle: sinPagar.length === 1 ? `${cuando} · ${pesos(ultimo.monto)} · sin pagar` : `El último: ${cuando.toLowerCase()} · ${pesos(ultimo.monto)}`,
    });
  } else if (pagadosRecientes.length) {
    medio = true;
    motivos.push({ tono: "ojo", titulo: `${plural(pagadosRecientes.length, "cheque rechazado", "cheques rechazados")} en el último año`, detalle: "Ya los pagó" });
  } else if (!inf.faltan.includes("rechazados")) {
    motivos.push({ tono: "bien", titulo: "Sin cheques rechazados", detalle: null });
  }

  // Tendencia
  const subida = ultimoEmpeoramiento(inf.historia);
  if (subida) {
    medio = true;
    motivos.push({ tono: subida.a >= 3 ? "mal" : "ojo", titulo: `Empeoró en ${nombrePeriodo(subida.periodo, { conAnio: false })}`, detalle: `Pasó de situación ${subida.de} a ${subida.a}` });
  }

  if (inf.denuncia && !inf.denuncia.denunciado) motivos.push({ tono: "bien", titulo: "El cheque no está denunciado", detalle: null });

  // Lo malo primero
  const orden: Record<Tono, number> = { mal: 0, ojo: 1, info: 2, bien: 3 };
  motivos.sort((a, b) => orden[a.tono] - orden[b.tono]);

  const sinNada = !inf.deudas.length && !inf.historia.some((m) => m.situacion > 0) && !inf.rechazados.length;
  if (sinNada && !alto) {
    return {
      nivel: "sin_historial",
      motivos: [{ tono: "info", titulo: "No figura en la Central de Deudores", detalle: "Nunca tuvo créditos en bancos, o el CUIT está mal" }, ...motivos.filter((m) => m.tono !== "bien" || m.titulo.startsWith("El cheque"))],
    };
  }
  return { nivel: alto ? "alto" : medio ? "medio" : "bajo", motivos };
}

/** Totales para el detalle: deuda total y cuántos bancos. */
export function totalDeuda(deudas: DeudaBanco[]): { monto: number; bancos: number } {
  const con = deudas.filter((d) => d.situacion > 0);
  return { monto: con.reduce((a, d) => a + d.monto, 0), bancos: con.length };
}

// ── Inscripción en ARCA (padrón, constancia de inscripción) ─────────────────────────────
// Dice si el librador está inscripto para aportar a la seguridad social (monotributo, autónomos),
// si es empleador y en qué impuestos está inscripto (IVA, Ganancias, Bienes Personales).
// No dice si pagó: los pagos solo los ve el titular con su clave fiscal.

export interface InscripcionArca {
  /** Descripción de la categoría tal como la da ARCA, ej. "B LOCACIONES DE SERVICIO". */
  categoria: string | null;
  /** Desde cuándo, AAAAMM. */
  desde: string | null;
}

export interface SituacionArca {
  /** false si ARCA no tiene a nadie con ese CUIT. */
  existe: boolean;
  activa: boolean | null; // estadoClave ACTIVO
  tipoPersona: "FISICA" | "JURIDICA" | null;
  nombre: string | null;
  monotributo: InscripcionArca | null;
  autonomo: InscripcionArca | null;
  empleador: { desde: string | null } | null;
  /** Responsable inscripto en IVA. Opcionales: el servidor viejo no los manda. */
  iva?: { desde: string | null } | null;
  ganancias?: { desde: string | null } | null;
  /** Inscripto en Bienes Personales: su patrimonio superó el mínimo no imponible. No dice qué bienes tiene. */
  bienesPersonales?: { desde: string | null } | null;
  /** Avisos de ARCA (constancia bloqueada, datos incompletos…). */
  avisos: string[];
}

/** "B LOCACIONES DE SERVICIO" → { letra: "B", rubro: "Locaciones de servicio" }. */
export function categoriaMonotributo(desc: string | null): { letra: string | null; rubro: string | null } {
  const m = desc?.trim().match(/^([A-K])\b\s*(.*)$/i);
  if (!m) return { letra: null, rubro: desc?.trim() || null };
  const rubro = m[2].trim().toLowerCase();
  return { letra: m[1].toUpperCase(), rubro: rubro ? rubro[0].toUpperCase() + rubro.slice(1) : null };
}

/**
 * Tope de ingresos brutos anuales de cada categoría del monotributo (arca.gob.ar/monotributo/categorias.asp).
 * ARCA los actualiza por inflación en febrero y en agosto: al cambiar, reemplazar la tabla y la vigencia.
 */
export const TOPES_MONOTRIBUTO = {
  vigenteDesde: "2026-08-01",
  topes: {
    A: 12_009_410.45,
    B: 17_595_182.74,
    C: 24_670_494.31,
    D: 30_628_651.43,
    E: 36_028_231.33,
    F: 45_151_659.41,
    G: 53_995_798.87,
    H: 81_924_660.37,
    I: 91_699_761.9,
    J: 105_012_519.2,
    K: 126_610_838.75,
  } as Record<string, number>,
};

/** Un cheque mayor a esta parte del tope anual es grande para lo que declara facturar. */
export const CHEQUE_GRANDE_PARTE_DEL_TOPE = 0.2;

export function topeMonotributo(letra: string | null): number | null {
  return letra ? (TOPES_MONOTRIBUTO.topes[letra.toUpperCase()] ?? null) : null;
}

/**
 * Renglones para mostrar la inscripción, con el mismo tono que los motivos del semáforo. No cambian el semáforo.
 * Con el monto del cheque (si se escaneó), avisa si es grande para lo que declara facturar un monotributista.
 */
export function renglonesArca(s: SituacionArca, { montoCheque = null }: { montoCheque?: number | null } = {}): Motivo[] {
  if (!s.existe) return [{ tono: "mal", titulo: "ARCA no tiene este CUIT", detalle: "Revisá los números" }];
  const filas: Motivo[] = [];
  const desde = (p: string | null) => (p && /^\d{6}$/.test(p) ? `Desde ${nombrePeriodo(p)}` : null);
  if (s.activa === false) filas.push({ tono: "mal", titulo: "El CUIT está inactivo en ARCA", detalle: null });

  if (s.monotributo) {
    const { letra, rubro } = categoriaMonotributo(s.monotributo.categoria);
    const tope = topeMonotributo(letra);
    filas.push({
      tono: "bien",
      titulo: letra ? `Monotributo, categoría ${letra}` : "Monotributista",
      detalle:
        [tope ? `Factura hasta ${pesos(tope)} por año` : null, rubro, "la cuota incluye jubilación y obra social", desde(s.monotributo.desde)?.toLowerCase()]
          .filter(Boolean)
          .join(" · ") || null,
    });
    if (tope && montoCheque && montoCheque > tope * CHEQUE_GRANDE_PARTE_DEL_TOPE) {
      const parte = Math.round((montoCheque / tope) * 100);
      filas.push({
        tono: "ojo",
        titulo: "El cheque es grande para lo que declara facturar",
        detalle: `${pesos(montoCheque)} es el ${parte} % de lo que puede facturar en un año en la categoría ${letra}`,
      });
    }
  }
  if (s.autonomo) {
    filas.push({ tono: "bien", titulo: "Inscripto en autónomos", detalle: [s.autonomo.categoria, desde(s.autonomo.desde)].filter(Boolean).join(" · ") || null });
  }
  if (!s.monotributo && !s.autonomo && s.tipoPersona !== "JURIDICA") {
    filas.push({ tono: "info", titulo: "No aporta por su cuenta", detalle: "Ni monotributo ni autónomos. Puede trabajar en relación de dependencia" });
  }
  if (s.empleador) filas.push({ tono: "info", titulo: "Es empleador", detalle: [s.tipoPersona === "JURIDICA" ? "Declara aportes de su personal" : "Declara aportes de sus empleados", desde(s.empleador.desde)?.toLowerCase()].filter(Boolean).join(" · ") });
  if (s.iva) filas.push({ tono: "info", titulo: "Responsable inscripto en IVA", detalle: ["Factura con IVA discriminado", desde(s.iva.desde)?.toLowerCase()].filter(Boolean).join(" · ") });
  if (s.ganancias) filas.push({ tono: "info", titulo: "Inscripto en Ganancias", detalle: desde(s.ganancias.desde) });
  if (s.bienesPersonales) {
    filas.push({
      tono: "bien",
      titulo: "Inscripto en Bienes Personales",
      detalle: ["Su patrimonio superó el mínimo no imponible. ARCA no dice qué bienes tiene", desde(s.bienesPersonales.desde)?.toLowerCase()].filter(Boolean).join(" · "),
    });
  }
  for (const a of s.avisos) filas.push({ tono: "ojo", titulo: "Aviso de ARCA", detalle: a });
  return filas;
}

/** Lo que va al lado del rótulo "Inscripción en ARCA", para leerlo sin abrirlo. */
export function resumenArca(s: SituacionArca): string {
  if (!s.existe) return "No figura";
  if (s.activa === false) return "CUIT inactivo";
  const partes: string[] = [];
  if (s.monotributo) {
    const { letra } = categoriaMonotributo(s.monotributo.categoria);
    partes.push(letra ? `Monotributo ${letra}` : "Monotributo");
  }
  if (s.autonomo) partes.push("Autónomo");
  if (s.empleador) partes.push("Empleador");
  if (s.iva) partes.push("Resp. inscripto");
  if (s.bienesPersonales) partes.push("Bienes Personales");
  if (!partes.length) return s.tipoPersona === "JURIDICA" ? "Sin empleados" : "No aporta por su cuenta";
  return partes.join(" · ");
}
