// Exportar los documentos leídos a Excel (.xlsx) o CSV, con las mismas columnas.
// El CSV va separado por ";" y con coma decimal para que Excel en español lo abra bien;
// sirve sobre todo para importar en sistemas contables.
import { strToU8, zipSync } from "fflate";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { Documento } from "./almacen";
import type { Movimiento } from "./caja";
import { esRemito, resumir, textoEstado } from "./control";
import type { Factura } from "./tipos";

type Valor = string | number | null;
type Clase = "texto" | "numero" | "fecha";
interface Columna {
  titulo: string;
  clase: Clase;
  valor: (d: Documento, f: Factura) => Valor;
}

const ivaTotal = (f: Factura) => (f.iva.length ? f.iva.reduce((s, a) => s + (a.importe ?? 0), 0) : null);
/** IVA de una alícuota (21, 10,5, 27); null si la factura no la tiene. */
const ivaDe = (f: Factura, alicuota: number) => {
  const a = f.iva.filter((x) => Math.abs(x.alicuota - alicuota) < 0.01);
  return a.length ? a.reduce((s, x) => s + (x.importe ?? 0), 0) : null;
};
/** Lo que no es 21, 10,5 ni 27 (2,5 y 5 %), sumado. */
const ivaOtras = (f: Factura) => {
  const a = f.iva.filter((x) => ![21, 10.5, 27].some((k) => Math.abs(x.alicuota - k) < 0.01));
  return a.length ? a.reduce((s, x) => s + (x.importe ?? 0), 0) : null;
};
const col = (titulo: string, clase: Clase, valor: Columna["valor"]): Columna => ({ titulo, clase, valor });

const COLUMNAS: Columna[] = [
  col("Tipo elegido", "texto", (d) => d.tipo.nombre),
  col("Tipo", "texto", (_, f) => f.tipoDocumento),
  col("Letra", "texto", (_, f) => f.letra),
  col("Punto de venta", "texto", (_, f) => f.puntoVenta),
  col("Número", "texto", (_, f) => f.numero),
  col("Fecha", "fecha", (_, f) => f.fechaEmision),
  col("Emisor", "texto", (_, f) => f.emisor.razonSocial),
  col("CUIT emisor", "texto", (_, f) => f.emisor.idFiscal),
  col("Receptor", "texto", (_, f) => f.receptor.razonSocial),
  col("CUIT receptor", "texto", (_, f) => f.receptor.idFiscal),
  col("Moneda", "texto", (_, f) => f.moneda),
  // Importes en el orden del Libro IVA Compras: neto, no gravado, exento, IVA por alícuota, percepciones, total.
  col("Neto gravado", "numero", (_, f) => f.netoGravado),
  col("No gravado", "numero", (_, f) => f.noGravado),
  col("Exento", "numero", (_, f) => f.exento),
  col("IVA 21%", "numero", (_, f) => ivaDe(f, 21)),
  col("IVA 10,5%", "numero", (_, f) => ivaDe(f, 10.5)),
  col("IVA 27%", "numero", (_, f) => ivaDe(f, 27)),
  col("IVA otras alícuotas", "numero", (_, f) => ivaOtras(f)),
  col("IVA total", "numero", (_, f) => ivaTotal(f)),
  col("Percepciones", "numero", (_, f) => f.percepciones),
  col("Total", "numero", (_, f) => f.total),
  col("CAE", "texto", (_, f) => f.cae),
  col("ARCA", "texto", (d) => d.resultado?.arca.estado ?? null),
  col("Ítems", "texto", (_, f) => f.items.map((i) => `${i.cantidad ?? ""} ${i.codigo ? `[${i.codigo}] ` : ""}${i.descripcion}`.trim()).join(" | ")),
  col("Control de recepción", "texto", (d) => (esRemito(d) ? textoEstado(resumir(d)) : null)),
];

const COLUMNAS_ITEMS: Columna[] = [
  col("Número", "texto", (_, f) => f.numero),
  col("Emisor", "texto", (_, f) => f.emisor.razonSocial),
];

interface Tabla {
  columnas: { titulo: string; clase: Clase }[];
  filas: Valor[][];
}

/** Columnas fijas + una por cada campo extra (de remitos o plantillas), en el orden en que aparecen. */
function tablaDocumentos(listos: Documento[]): Tabla {
  const extras = new Map<string, { titulo: string; clase: Clase }>();
  // Si un campo extra se llama igual que una columna fija (p. ej. "Fecha" del remito), se aclara de qué tipo es.
  const fijas = new Set(COLUMNAS.map((c) => c.titulo));
  for (const d of listos)
    for (const c of d.resultado!.campos)
      if (!extras.has(c.clave))
        extras.set(c.clave, {
          titulo: fijas.has(c.nombre) ? `${c.nombre} (${d.tipo.nombre})` : c.nombre,
          clase: c.tipo === "numero" ? "numero" : c.tipo === "fecha" ? "fecha" : "texto",
        });
  return {
    columnas: [...COLUMNAS, ...extras.values()],
    filas: listos.map((d) => {
      const f = d.resultado!.factura;
      return [...COLUMNAS.map((c) => c.valor(d, f)), ...[...extras.keys()].map((k) => f.extras?.[k] ?? null)];
    }),
  };
}

/** Una fila por ítem, para la segunda hoja del Excel. */
function tablaItems(listos: Documento[]): Tabla {
  const columnas = [
    ...COLUMNAS_ITEMS,
    { titulo: "Código", clase: "texto" as const },
    { titulo: "Descripción", clase: "texto" as const },
    { titulo: "Cantidad", clase: "numero" as const },
    { titulo: "Precio unitario", clase: "numero" as const },
    { titulo: "Subtotal", clase: "numero" as const },
  ];
  const filas = listos.flatMap((d) => {
    const f = d.resultado!.factura;
    return f.items.map((it) => [...COLUMNAS_ITEMS.map((c) => c.valor(d, f)), it.codigo ?? null, it.descripcion, it.cantidad, it.precioUnitario, it.subtotal]);
  });
  return { columnas, filas };
}

// ---------- CSV ----------

function celdaCsv(v: Valor | undefined): string {
  if (v === null || v === undefined) return "";
  // CUIT/CAE: forzar texto para que Excel no los pase a notación científica.
  if (typeof v === "string" && /^\d{11,}$/.test(v)) return `="${v}"`;
  // Números con coma decimal (Excel en español).
  const s = typeof v === "number" ? String(v).replace(".", ",") : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function armarCsv(docs: Documento[]): string {
  return csvDe(tablaDocumentos(docs.filter((d) => d.resultado)));
}

function csvDe({ columnas, filas }: Tabla): string {
  return "﻿" + [columnas.map((c) => c.titulo), ...filas].map((fila) => fila.map(celdaCsv).join(";")).join("\r\n");
}

// ---------- Excel (.xlsx) ----------
// Un .xlsx es un zip con unos XML. Se arma a mano para no traer una librería que dependa de Node.

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

function letraColumna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** "2026-03-15" → número de serie de Excel (días desde 1899-12-30), o null si no es una fecha. */
function serieExcel(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

// Estilos (índices de cellXfs en styles.xml): 1 encabezado en negrita, 2 fecha, 3 importe.
const ESTILO = { encabezado: 1, fecha: 2, numero: 3 } as const;

function celdaXlsx(ref: string, v: Valor, clase: Clase): string {
  if (v === null || v === "") return "";
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${clase === "numero" ? ` s="${ESTILO.numero}"` : ""}><v>${v}</v></c>`;
  if (clase === "fecha" && typeof v === "string") {
    const n = serieExcel(v);
    if (n !== null) return `<c r="${ref}" s="${ESTILO.fecha}"><v>${n}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`;
}

function hojaXml({ columnas, filas }: Tabla): string {
  const anchos = columnas.map((c, i) => {
    const largo = Math.max(c.titulo.length, ...filas.slice(0, 200).map((f) => String(f[i] ?? "").length));
    return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(50, Math.max(10, largo + 2))}" customWidth="1"/>`;
  });
  const encabezado = columnas.map((c, i) => `<c r="${letraColumna(i)}1" s="${ESTILO.encabezado}" t="inlineStr"><is><t>${xml(c.titulo)}</t></is></c>`).join("");
  const cuerpo = filas.map((fila, r) => `<row r="${r + 2}">${fila.map((v, i) => celdaXlsx(`${letraColumna(i)}${r + 2}`, v, columnas[i].clase)).join("")}</row>`);
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${anchos.join("")}</cols>` +
    `<sheetData><row r="1">${encabezado}</row>${cuerpo.join("")}</sheetData>` +
    `</worksheet>`
  );
}

const ESTILOS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="4">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `</cellXfs>` +
  `</styleSheet>`;

export function armarXlsx(docs: Documento[]): Uint8Array {
  const listos = docs.filter((d) => d.resultado);
  const hojas: [string, Tabla][] = [["Comprobantes", tablaDocumentos(listos)]];
  const items = tablaItems(listos);
  if (items.filas.length) hojas.push(["Ítems", items]);
  return xlsxDe(hojas);
}

function xlsxDe(hojas: [string, Tabla][]): Uint8Array {
  const archivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
        `</Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets>${hojas.map(([nombre], i) => `<sheet name="${xml(nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
        `</workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
        `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    ),
    "xl/styles.xml": strToU8(ESTILOS_XML),
  };
  hojas.forEach(([, tabla], i) => (archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(hojaXml(tabla))));
  return zipSync(archivos, { level: 6 });
}

// ---------- Compartir ----------

export type Formato = "xlsx" | "csv";

function archivoNuevo(nombre: string): File {
  const archivo = new File(Paths.cache, nombre);
  if (archivo.exists) archivo.delete();
  archivo.create();
  return archivo;
}

/** Arma el archivo con los documentos que tienen datos y abre el menú de compartir del sistema. */
export async function compartirExport(docs: Documento[], formato: Formato) {
  await compartirArchivo(`Papelito ${new Date().toISOString().slice(0, 10)}`, formato, () => armarXlsx(docs), () => armarCsv(docs));
}

/** Los movimientos de Caja: el importe con signo (los gastos, en negativo) para poder sumar la columna. */
function tablaCaja(movs: Movimiento[]): Tabla {
  return {
    columnas: [
      { titulo: "Fecha", clase: "fecha" },
      { titulo: "Tipo", clase: "texto" },
      { titulo: "Categoría", clase: "texto" },
      { titulo: "Detalle", clase: "texto" },
      { titulo: "Moneda", clase: "texto" },
      { titulo: "Importe", clase: "numero" },
      { titulo: "Lo que dijiste", clase: "texto" },
    ],
    filas: movs.map((m) => [m.fecha, m.tipo === "gasto" ? "Gasto" : "Ingreso", m.categoria, m.detalle, m.moneda, m.monto === null ? null : m.tipo === "gasto" ? -m.monto : m.monto, m.texto ?? null]),
  };
}

/** `nombre`: qué período es, para el nombre del archivo ("diciembre 2026"). */
export async function compartirCaja(movs: Movimiento[], formato: Formato, nombre: string) {
  await compartirArchivo(`Caja ${nombre}`, formato, () => xlsxDe([["Caja", tablaCaja(movs)]]), () => csvDe(tablaCaja(movs)));
}

async function compartirArchivo(nombre: string, formato: Formato, xlsx: () => Uint8Array, csv: () => string) {
  const archivo = archivoNuevo(`${nombre}.${formato}`);
  if (formato === "xlsx") {
    archivo.writeSync(xlsx());
    await Sharing.shareAsync(archivo.uri, {
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      UTI: "org.openxmlformats.spreadsheetml.sheet",
      dialogTitle: "Exportar a Excel",
    });
  } else {
    archivo.writeSync(csv());
    await Sharing.shareAsync(archivo.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: "Exportar a CSV" });
  }
}
