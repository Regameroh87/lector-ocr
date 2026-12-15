// Control de recepción: comparar lo que dice el remito con lo que se escanea al recibir la mercadería.
import type { Documento } from "./almacen";
import { esFactura } from "./tipos-documento";
import { normalizarCodigo } from "@lector/core/remito";

export interface ControlRecepcion {
  /** Unidades contadas por línea del remito (clave: índice del ítem). */
  porItem: Record<string, number>;
  /** Códigos leídos que no están en el remito, con cuántas veces se leyeron. */
  ajenos: Record<string, number>;
  actualizadoEn: string;
  /**
   * Si se controló junto con otros remitos (una entrega que trae varios): los ids de todos, este incluido,
   * en el orden en que se eligieron. Sin esto, el remito se controla solo.
   */
  entrega?: string[];
}

export type EstadoLinea = "ok" | "falta" | "sobra" | "sin_cantidad";

export interface LineaControl {
  /** Remito de donde sale la línea (en el control de varios remitos juntos). */
  docId: string;
  indice: number;
  codigo: string | null;
  descripcion: string;
  esperado: number | null;
  contado: number;
  estado: EstadoLinea;
}

export interface ResumenControl {
  lineas: LineaControl[];
  /** Lo que llegó y no está en el remito: va en su propia lista y no entra en lo contado ni en el estado. */
  ajenos: { codigo: string; veces: number }[];
  esperado: number;
  /** Unidades contadas en las líneas del remito (sin lo de afuera). */
  contado: number;
  /** Unidades que faltan y que sobran, sumando las líneas del remito. */
  faltan: number;
  sobran: number;
  conFaltante: number;
  conSobrante: number;
  sinCodigo: number;
  estado: "sin_empezar" | "ok" | "con_diferencias";
  empezado: boolean;
}

export const CONTROL_VACIO: ControlRecepcion = { porItem: {}, ajenos: {}, actualizadoEn: "" };

/**
 * Los remitos de la entrega de este documento, en el orden en que se eligieron, o solo él si se controla solo.
 * Un remito cuenta si todavía existe y también se anota en la misma entrega (si lo borraron, lo separaron
 * o después se controló con otros, queda afuera).
 */
export function entregaDe(doc: Documento, todos: Documento[]): Documento[] {
  const ids = doc.control?.entrega;
  if (!ids || ids.length < 2) return [doc];
  const docs = ids.flatMap((id) => {
    if (id === doc.id) return [doc];
    const otro = todos.find((d) => d.id === id);
    return otro?.control?.entrega?.includes(doc.id) ? [otro] : [];
  });
  return docs.length > 1 ? docs : [doc];
}

/**
 * Lo que hay que guardar para que estos remitos queden como una entrega: a cada uno se le anotan los demás,
 * y los que estaban en una entrega con alguno de ellos la dejan (si les queda uno solo, vuelven a ir solos).
 */
export function cambiosDeEntrega(ids: string[], todos: Documento[]): { id: string; control: ControlRecepcion }[] {
  const grupo = new Set(ids);
  const entrega = ids.length > 1 ? ids : undefined;
  const cambios: { id: string; control: ControlRecepcion }[] = [];
  for (const d of todos) {
    const actual = d.control?.entrega;
    if (grupo.has(d.id)) {
      if ((actual ?? []).join(",") !== (entrega ?? []).join(",")) cambios.push({ id: d.id, control: { ...(d.control ?? CONTROL_VACIO), entrega } });
    } else if (actual?.some((id) => grupo.has(id))) {
      const resto = actual.filter((id) => !grupo.has(id));
      cambios.push({ id: d.id, control: { ...d.control!, entrega: resto.length > 1 ? resto : undefined } });
    }
  }
  return cambios;
}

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

/** Deja el código comparable (vive en @lector/core/remito: el servidor suma los remitos con la misma regla). */
export { normalizarCodigo };

/**
 * Descarta lecturas a medias de la cámara: en EAN-13, EAN-8, UPC-A e ITF-14 el último dígito es de control
 * (módulo 10, pesos 3 y 1 desde la derecha). Los demás tipos ya traen su control o no tienen; pasan.
 */
export function lecturaValida(tipo: string, codigo: string): boolean {
  const t = tipo.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!/ean13|ean8|upca|itf14/.test(t)) return true;
  if (!/^(\d{8}|\d{12,14})$/.test(codigo)) return false;
  const digitos = [...codigo].map(Number);
  const control = digitos.pop()!;
  const suma = digitos.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (suma % 10)) % 10 === control;
}

/** Ítems del remito con código normalizado (los remitos viejos no tienen el campo). */
function itemsDe(doc: Documento) {
  return (doc.resultado?.factura.items ?? []).map((it, indice) => ({
    docId: doc.id,
    indice,
    codigo: it.codigo ?? null,
    clave: it.codigo ? normalizarCodigo(it.codigo) : null,
    descripcion: it.descripcion,
    esperado: it.cantidad,
  }));
}

/** Si todos los códigos de los remitos son números (EAN, UPC), el código a mano se escribe con el teclado numérico. */
export function codigosNumericos(docs: Documento | Documento[]): boolean {
  const claves = [docs].flat().flatMap((d) => itemsDe(d).flatMap((it) => (it.clave ? [it.clave] : [])));
  return claves.length > 0 && claves.every((c) => /^\d+$/.test(c));
}

/**
 * Lo contado contra uno o varios remitos (una entrega que trae varios). Cada remito guarda lo suyo en su
 * propio `control`, así que abierto solo después se ve igual. Los códigos fuera del remito se juntan de todos,
 * salvo los que sí están en otro remito del grupo (leídos antes, controlando ese remito solo).
 */
export function resumir(docs: Documento | Documento[]): ResumenControl {
  const lista = [docs].flat();
  const items = lista.flatMap(itemsDe);
  const lineas: LineaControl[] = items.map((it) => {
    const contado = controlDe(lista, it.docId).porItem[it.indice] ?? 0;
    const estado: EstadoLinea =
      it.esperado === null ? "sin_cantidad" : contado === it.esperado ? "ok" : contado < it.esperado ? "falta" : "sobra";
    return { docId: it.docId, indice: it.indice, codigo: it.codigo, descripcion: it.descripcion, esperado: it.esperado, contado, estado };
  });
  const claves = new Set(items.map((it) => it.clave).filter(Boolean));
  const veces = new Map<string, number>();
  for (const d of lista)
    for (const [codigo, n] of Object.entries((d.control ?? CONTROL_VACIO).ajenos))
      if (n > 0 && !(lista.length > 1 && claves.has(normalizarCodigo(codigo)))) veces.set(codigo, (veces.get(codigo) ?? 0) + n);
  const ajenos = [...veces].map(([codigo, n]) => ({ codigo, veces: n }));
  // Lo de afuera no se cuenta: el total, los faltantes y los sobrantes son solo del remito.
  const contado = lineas.reduce((s, l) => s + l.contado, 0);
  const conFaltante = lineas.filter((l) => l.estado === "falta").length;
  const conSobrante = lineas.filter((l) => l.estado === "sobra").length;
  const empezado = contado > 0 || ajenos.length > 0;
  return {
    lineas,
    ajenos,
    esperado: lineas.reduce((s, l) => s + (l.esperado ?? 0), 0),
    contado,
    faltan: lineas.reduce((s, l) => s + (l.estado === "falta" ? l.esperado! - l.contado : 0), 0),
    sobran: lineas.reduce((s, l) => s + (l.estado === "sobra" ? l.contado - l.esperado! : 0), 0),
    conFaltante,
    conSobrante,
    sinCodigo: lineas.filter((l) => !l.codigo).length,
    estado: !empezado ? "sin_empezar" : conFaltante + conSobrante === 0 ? "ok" : "con_diferencias",
    empezado,
  };
}

export type ResultadoLectura =
  | { tipo: "ok"; linea: LineaControl }
  | { tipo: "sobra"; linea: LineaControl }
  | { tipo: "ajeno"; codigo: string };

function controlDe(docs: Documento[], docId: string): ControlRecepcion {
  return docs.find((d) => d.id === docId)?.control ?? CONTROL_VACIO;
}

/**
 * Suma una unidad del código leído. Si el código aparece en varias líneas (del mismo remito o de varios),
 * completa primero la que tiene faltante. Un código que no está en ningún remito se anota en el primero.
 * Devuelve el remito que cambió y su control nuevo.
 */
export function registrarLectura(
  docs: Documento | Documento[],
  codigo: string,
): { docId: string; control: ControlRecepcion; resultado: ResultadoLectura } {
  const lista = [docs].flat();
  const clave = normalizarCodigo(codigo);
  const candidatos = lista.flatMap(itemsDe).filter((it) => it.clave === clave);
  if (!candidatos.length) {
    const control = controlDe(lista, lista[0].id);
    const ajenos = { ...control.ajenos, [codigo]: (control.ajenos[codigo] ?? 0) + 1 };
    return { docId: lista[0].id, control: { ...control, ajenos, actualizadoEn: new Date().toISOString() }, resultado: { tipo: "ajeno", codigo } };
  }
  const elegido =
    candidatos.find((it) => it.esperado === null || (controlDe(lista, it.docId).porItem[it.indice] ?? 0) < it.esperado) ?? candidatos[0];
  const nuevo = sumar(controlDe(lista, elegido.docId), elegido.indice, 1);
  const doc = lista.find((d) => d.id === elegido.docId)!;
  const linea = resumir({ ...doc, control: nuevo }).lineas[elegido.indice];
  return { docId: doc.id, control: nuevo, resultado: { tipo: linea.estado === "sobra" ? "sobra" : "ok", linea } };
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
  if (!(codigo in control.ajenos)) return control;
  const ajenos = { ...control.ajenos };
  delete ajenos[codigo];
  return { ...control, ajenos, actualizadoEn: new Date().toISOString() };
}

/**
 * Cómo se marca el control en pantalla: completo, solo faltante (puede seguir llegando: lápiz)
 * o con sobrante (rojo). Lo de fuera del remito va en su lista y no cambia el tono.
 */
export function tonoControl(r: ResumenControl): "ok" | "falta" | "diferencia" | "sin_empezar" {
  if (r.estado === "ok") return "ok";
  if (r.conSobrante) return "diferencia";
  return r.empezado ? "falta" : "sin_empezar";
}

/**
 * Cómo viene el control en dos o tres palabras, para pantallas donde convive con un nombre o un rótulo
 * (la lista del inicio, el documento, Controlar). El detalle de qué falta o sobra va aparte.
 */
export function textoCorto(r: ResumenControl): string {
  if (r.estado === "sin_empezar") return "Sin controlar";
  if (r.estado === "ok") return "Completo";
  if (r.conSobrante) return "Con diferencias";
  return `${r.conFaltante} con faltante`;
}

/** Texto completo, con cada diferencia contada: para el CSV y el Excel. Lo de fuera del remito va aparte, al final. */
export function textoEstado(r: ResumenControl): string {
  const afuera = r.ajenos.length ? ` · ${r.ajenos.length} ${r.ajenos.length === 1 ? "producto" : "productos"} fuera del remito` : "";
  switch (r.estado) {
    case "sin_empezar":
      return "Sin controlar";
    case "ok":
      return `Recibido completo${afuera}`;
    case "con_diferencias": {
      const partes = [];
      if (r.conFaltante) partes.push(`${r.conFaltante} con faltante`);
      if (r.conSobrante) partes.push(`${r.conSobrante} con sobrante`);
      return `Diferencias: ${partes.join(", ")}${afuera}`;
    }
  }
}
