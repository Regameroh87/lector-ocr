import { describe, expect, it } from "vitest";
import { claseDeTexto } from "@lector/core/clasificar";

describe("claseDeTexto", () => {
  it("reconoce un remito por la palabra y la leyenda", () => {
    expect(claseDeTexto("REMITO R\nN° 0001-00004411\nDocumento no válido como factura\nRecibí conforme")).toBe("remito");
  });

  it("no confunde la leyenda del remito con una factura", () => {
    expect(claseDeTexto("Remito\nDOCUMENTO NO VALIDO COMO FACTURA\nCantidad Descripción")).toBe("remito");
  });

  it("reconoce una factura con CAE e IVA", () => {
    expect(claseDeTexto("FACTURA A\nCod. 01\nIVA 21% 1.234,00\nTOTAL 7.110,00\nCAE: 74123456789012")).toBe("factura");
  });

  it("reconoce un ticket a consumidor final", () => {
    expect(claseDeTexto("TIQUE\nTICKET 0005-00231144\nA CONSUMIDOR FINAL\nTOTAL $ 38.500")).toBe("factura");
  });

  it("no decide con un papel cualquiera", () => {
    expect(claseDeTexto("REPUBLICA ARGENTINA\nDOCUMENTO NACIONAL DE IDENTIDAD\nApellido Nombre")).toBeNull();
    expect(claseDeTexto("")).toBeNull();
  });

  it("no decide con señales débiles", () => {
    expect(claseDeTexto("Total a pagar 1.000")).toBeNull();
  });
});
