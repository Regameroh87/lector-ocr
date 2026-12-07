// Control de recepción: comparar lo que dice el remito con lo que se escanea al recibir la mercadería.
import type { Documento } from "./almacen";
import { esFactura } from "./tipos-documento";

export interface ControlRecepcion {
  /** Unidades contadas por línea del remito (clave: índice del ítem). */
  porItem: Record<string, number>;
  /** Códigos leídos que no están en el remito, con cuántas veces se leyeron. */
  ajenos: Record<string, number>;
  actualizadoEn: string;
}

export type EstadoLinea = "ok" | "falta" | "sobra" | "sin_cantidad";

export interface LineaControl {
  indice: number;
  codigo: string | null;
  descripcion: string;
  esperado: number | null;
  contado: number;
  estado: EstadoLinea;
}

export interface ResumenControl {
  lineas: LineaControl[];
  ajenos: { codigo: string; veces: number }[];
  esperado: number;
  contado: number;
  conFaltante: number;
  conSobrante: number;
  sinCodigo: number;
  estado: "sin_empezar" | "ok" | "con_diferencias";
  empezado: boolean;
}

export const CONTROL_VACIO: ControlRecepcion = { porItem: {}, ajenos: {}, actualizadoEn: "" };

/**
 * Si lo leído no cuadra con el tipo que se eligió, el tipo que parece ser. El usuario puede elegir mal
 * (escanear un remito con el chip Facturas puesto). Solo sugiere: nunca cambia el tipo solo.
 * - Elegido Factura, pero sin importes, IVA ni CAE y de clase "otro": parece un remito.
 * - Elegido Remito, pero con CAE, o con letra A/B/C/M, IVA y total: parece una factura.
 */
export function tipoSugerido(doc: Documento): "remito" | "factura" | null {
  const f = doc.resultado?.factura;
  if (doc.estado !== "listo" || !f || doc.tipoConfirmado) return null;
  if (esFactura(doc.tipo)) {
    const sinImportes = f.total == null && !f.iva.length && !f.cae;
    return f.tipoDocumento === "otro" && sinImportes ? "remito" : null;
  }
  if (esRemito(doc)) {
    const fiscal = !!f.cae || (["A", "B", "C", "M"].includes(f.letra ?? "") && f.total != null && f.iva.length > 0);
    return fiscal ? "factura" : null;
  }
  return null;
}

export function esRemito(doc: Documento): boolean {
  return doc.tipo.clave === "remito" || doc.tipo.plantilla?.tipoDocumento === "remito";
}

/** Deja el código comparable: sin espacios ni guiones, en mayúsculas y, si es numérico, sin ceros a la izquierda
 * (así un UPC-A de 12 dígitos coincide con el mismo producto escrito como EAN-13). */
export function normalizarCodigo(codigo: string): string {
  const s = codigo.toUpperCase().replace(/[\s\-./]/g, "");
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
}

/** Ítems del remito con código normalizado (los remitos viejos no tienen el campo). */
function itemsDe(doc: Documento) {
  return (doc.resultado?.factura.items ?? []).map((it, indice) => ({
    indice,
    codigo: it.codigo ?? null,
    clave: it.codigo ? normalizarCodigo(it.codigo) : null,
    descripcion: it.descripcion,
    esperado: it.cantidad,
  }));
}

/** Si todos los códigos del remito son números (EAN, UPC), el código a mano se escribe con el teclado numérico. */
export function codigosNumericos(doc: Documento): boolean {
  const claves = itemsDe(doc).flatMap((it) => (it.clave ? [it.clave] : []));
  return claves.length > 0 && claves.every((c) => /^\d+$/.test(c));
}

export function resumir(doc: Documento): ResumenControl {
  const control = doc.control ?? CONTROL_VACIO;
  const lineas: LineaControl[] = itemsDe(doc).map((it) => {
    const contado = control.porItem[it.indice] ?? 0;
    const estado: EstadoLinea =
      it.esperado === null ? "sin_cantidad" : contado === it.esperado ? "ok" : contado < it.esperado ? "falta" : "sobra";
    return { indice: it.indice, codigo: it.codigo, descripcion: it.descripcion, esperado: it.esperado, contado, estado };
  });
  const ajenos = Object.entries(control.ajenos)
    .filter(([, veces]) => veces > 0)
    .map(([codigo, veces]) => ({ codigo, veces }));
  const contado = lineas.reduce((s, l) => s + l.contado, 0) + ajenos.reduce((s, a) => s + a.veces, 0);
  const conFaltante = lineas.filter((l) => l.estado === "falta").length;
  const conSobrante = lineas.filter((l) => l.estado === "sobra").length;
  const empezado = contado > 0;
  return {
    lineas,
    ajenos,
    esperado: lineas.reduce((s, l) => s + (l.esperado ?? 0), 0),
    contado,
    conFaltante,
    conSobrante,
    sinCodigo: lineas.filter((l) => !l.codigo).length,
    estado: !empezado ? "sin_empezar" : conFaltante + conSobrante + ajenos.length === 0 ? "ok" : "con_diferencias",
    empezado,
  };
}

export type ResultadoLectura =
  | { tipo: "ok"; linea: LineaControl }
  | { tipo: "sobra"; linea: LineaControl }
  | { tipo: "ajeno"; codigo: string };

/** Suma una unidad del código leído. Si el código aparece en varias líneas, completa primero la que tiene faltante. */
export function registrarLectura(doc: Documento, codigo: string): { control: ControlRecepcion; resultado: ResultadoLectura } {
  const control = doc.control ?? CONTROL_VACIO;
  const clave = normalizarCodigo(codigo);
  const candidatos = itemsDe(doc).filter((it) => it.clave === clave);
  if (!candidatos.length) {
    const ajenos = { ...control.ajenos, [codigo]: (control.ajenos[codigo] ?? 0) + 1 };
    return { control: { ...control, ajenos, actualizadoEn: new Date().toISOString() }, resultado: { tipo: "ajeno", codigo } };
  }
  const elegido =
    candidatos.find((it) => it.esperado === null || (control.porItem[it.indice] ?? 0) < it.esperado) ?? candidatos[0];
  const nuevo = sumar(control, elegido.indice, 1);
  const linea = resumir({ ...doc, control: nuevo }).lineas[elegido.indice];
  return { control: nuevo, resultado: { tipo: linea.estado === "sobra" ? "sobra" : "ok", linea } };
}

/** Suma (o resta, con delta negativo) unidades a una línea, sin bajar de cero. */
export function sumar(control: ControlRecepcion, indice: number, delta: number): ControlRecepcion {
  const valor = Math.max(0, (control.porItem[indice] ?? 0) + delta);
  return { ...control, porItem: { ...control.porItem, [indice]: valor }, actualizadoEn: new Date().toISOString() };
}

export function fijarCantidad(control: ControlRecepcion, indice: number, cantidad: number): ControlRecepcion {
  return sumar({ ...control, porItem: { ...control.porItem, [indice]: 0 } }, indice, Math.max(0, cantidad));
}

export function quitarAjeno(control: ControlRecepcion, codigo: string): ControlRecepcion {
  const ajenos = { ...control.ajenos };
  delete ajenos[codigo];
  return { ...control, ajenos, actualizadoEn: new Date().toISOString() };
}

/**
 * Cómo se marca el control en pantalla: completo, solo faltante (puede seguir llegando: lápiz)
 * o con algo que no debía venir (sobrante o códigos fuera del remito: rojo).
 */
export function tonoControl(r: ResumenControl): "ok" | "falta" | "diferencia" | "sin_empezar" {
  if (r.estado === "ok") return "ok";
  if (r.conSobrante || r.ajenos.length) return "diferencia";
  return r.empezado ? "falta" : "sin_empezar";
}

/** Texto corto para listas y CSV. */
export function textoEstado(r: ResumenControl): string {
  switch (r.estado) {
    case "sin_empezar":
      return "Sin controlar";
    case "ok":
      return "Recibido completo";
    case "con_diferencias": {
      const partes = [];
      if (r.conFaltante) partes.push(`${r.conFaltante} con faltante`);
      if (r.conSobrante) partes.push(`${r.conSobrante} con sobrante`);
      if (r.ajenos.length) partes.push(`${r.ajenos.length} fuera del remito`);
      return `Diferencias: ${partes.join(", ")}`;
    }
  }
}
