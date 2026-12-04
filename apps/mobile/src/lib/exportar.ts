// Exportar los documentos extraídos a CSV (separado por ";" para que Excel en español lo abra bien).
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { Documento } from "./almacen";
import { esRemito, resumir, textoEstado } from "./control";
import type { Factura } from "./tipos";

const ivaTotal = (f: Factura) => (f.iva.length ? f.iva.reduce((s, a) => s + (a.importe ?? 0), 0) : null);

const COLUMNAS: [string, (d: Documento, f: Factura) => string | number | null][] = [
  ["Tipo elegido", (d) => d.tipo.nombre],
  ["Tipo", (_, f) => f.tipoDocumento],
  ["Letra", (_, f) => f.letra],
  ["Punto de venta", (_, f) => f.puntoVenta],
  ["Número", (_, f) => f.numero],
  ["Fecha", (_, f) => f.fechaEmision],
  ["Emisor", (_, f) => f.emisor.razonSocial],
  ["CUIT emisor", (_, f) => f.emisor.idFiscal],
  ["Receptor", (_, f) => f.receptor.razonSocial],
  ["CUIT receptor", (_, f) => f.receptor.idFiscal],
  ["Moneda", (_, f) => f.moneda],
  ["Neto gravado", (_, f) => f.netoGravado],
  ["IVA", (_, f) => ivaTotal(f)],
  ["Percepciones", (_, f) => f.percepciones],
  ["Total", (_, f) => f.total],
  ["CAE", (_, f) => f.cae],
  ["ARCA", (d) => d.resultado?.arca.estado ?? null],
  ["Ítems", (_, f) => f.items.map((i) => `${i.cantidad ?? ""} ${i.codigo ? `[${i.codigo}] ` : ""}${i.descripcion}`.trim()).join(" | ")],
  ["Control de recepción", (d) => (esRemito(d) ? textoEstado(resumir(d)) : null)],
];

function celda(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  // Números con coma decimal (Excel en español).
  const s = typeof v === "number" ? String(v).replace(".", ",") : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function armarCsv(docs: Documento[]): string {
  const listos = docs.filter((d) => d.resultado);
  // Campos extra (de remitos o plantillas): una columna por nombre, en el orden en que aparecen.
  const extras = new Map<string, string>();
  // Si un campo extra se llama igual que una columna fija (p. ej. "Fecha" del remito), se aclara de qué tipo es.
  const fijas = new Set(COLUMNAS.map(([n]) => n));
  for (const d of listos)
    for (const c of d.resultado!.campos)
      if (!extras.has(c.clave)) extras.set(c.clave, fijas.has(c.nombre) ? `${c.nombre} (${d.tipo.nombre})` : c.nombre);

  const encabezado = [...COLUMNAS.map(([n]) => n), ...extras.values()];
  const filas = listos.map((d) => {
    const f = d.resultado!.factura;
    return [...COLUMNAS.map(([, get]) => get(d, f)), ...[...extras.keys()].map((k) => f.extras?.[k] ?? null)];
  });
  return "﻿" + [encabezado, ...filas].map((fila) => fila.map(celda).join(";")).join("\r\n");
}

export async function compartirCsv(docs: Documento[]) {
  const fecha = new Date().toISOString().slice(0, 10);
  const archivo = new File(Paths.cache, `documentos-${fecha}.csv`);
  if (archivo.exists) archivo.delete();
  archivo.create();
  archivo.writeSync(armarCsv(docs));
  await Sharing.shareAsync(archivo.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: "Exportar documentos" });
}
