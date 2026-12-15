import { describe, expect, it } from "vitest";
import type { Factura } from "@lector/core/schema";
import { toCSV, toXLSX, type FilaExport } from "../lib/export";

const vacia: Factura = {
  tipoDocumento: "otro", letra: null, codigoTipoAfip: null, puntoVenta: null, numero: null, fechaEmision: null,
  pais: null, moneda: null, cotizacion: null,
  emisor: { razonSocial: null, idFiscal: null, condicionIva: null },
  receptor: { razonSocial: null, idFiscal: null, condicionIva: null },
  netoGravado: null, noGravado: null, exento: null, iva: [], percepciones: null, otrosTributos: null,
  total: null, cae: null, caeVencimiento: null, items: [], camposDudosos: [], notas: null,
};

const fila = (archivo: string, factura: Factura): FilaExport => ({ archivo, modelo: "", factura, campos: [], advertencias: [], arca: null, costoUsd: null });

const cv = fila("cv.pdf", {
  ...vacia,
  esComprobante: false,
  documento: "Currículum",
  datos: [
    { campo: "Nombre", valor: "Ana Pérez" },
    { campo: "Mail", valor: "ana@ejemplo.com" },
  ],
});
const contrato = fila("contrato.pdf", { ...vacia, esComprobante: false, documento: "Contrato", datos: [{ campo: "Vigencia", valor: "2 años" }] });
const factura = fila("factura.pdf", { ...vacia, esComprobante: true, tipoDocumento: "factura", letra: "A", total: 1210, emisor: { razonSocial: "X SA", idFiscal: "33693450239", condicionIva: null } });

describe("export de otros documentos", () => {
  it("solo otros documentos: una columna por dato, en el orden en que aparecen", () => {
    const [cabecera, primera, segunda] = toCSV([cv, contrato]).replace("﻿", "").split("\r\n");
    expect(cabecera).toBe("Archivo;Documento;Nombre;Mail;Vigencia");
    expect(primera).toBe("cv.pdf;Currículum;Ana Pérez;ana@ejemplo.com;");
    expect(segunda).toBe("contrato.pdf;Contrato;;;2 años");
  });

  it("mezclados en el CSV: las columnas del comprobante y a la derecha las de los otros", () => {
    const [cabecera, , fCv] = toCSV([factura, cv]).replace("﻿", "").split("\r\n");
    expect(cabecera.startsWith("Archivo;")).toBe(true);
    expect(cabecera.endsWith(";Documento;Nombre;Mail")).toBe(true);
    expect(fCv.startsWith("cv.pdf;")).toBe(true);
    expect(fCv.endsWith(";Currículum;Ana Pérez;ana@ejemplo.com")).toBe(true);
  });

  it("mezclados en el Excel: cada uno en su hoja", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await toXLSX([factura, cv]));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Comprobantes", "Otros documentos", "Ítems"]);
    expect(wb.getWorksheet("Comprobantes")!.rowCount).toBe(2);
    expect(wb.getWorksheet("Otros documentos")!.getRow(2).getCell(3).value).toBe("Ana Pérez");
  });
});
