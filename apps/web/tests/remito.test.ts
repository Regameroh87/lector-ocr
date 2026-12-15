import { describe, expect, it } from "vitest";
import { acumularItems, lecturasDeRemito, respuestaDeRemito, sumarUso, totalUnidades } from "@lector/core/remito";
import { renglones, tieneTexto } from "../lib/pdf-texto";
import { modeloRemito, MODELO_REMITO_POR_DEFECTO } from "../lib/remito";
import { decidirCupo, PRO_TOPE_DIARIO, REGALO_LECTURAS, type EstadoCupo } from "../lib/planes";

describe("acumularItems", () => {
  it("suma las cantidades del mismo código, aunque venga escrito distinto", () => {
    const r = acumularItems(
      [{ codigo: "51651626", descripcion: "BEARING", cantidad: 6 }],
      [
        { codigo: "0051651626", descripcion: "BEARING BALL", cantidad: 2 },
        { codigo: "84075539", descripcion: "PIEZA DE SOPORTE", cantidad: 1 },
      ],
    );
    expect(r).toEqual([
      { codigo: "51651626", descripcion: "BEARING", cantidad: 8 },
      { codigo: "84075539", descripcion: "PIEZA DE SOPORTE", cantidad: 1 },
    ]);
  });

  it("sin código junta por descripción; una línea sin cantidad no suma pero queda", () => {
    const r = acumularItems([
      { codigo: null, descripcion: "Caja  de tornillos", cantidad: 2 },
      { codigo: " ", descripcion: "CAJA DE TORNILLOS", cantidad: 3 },
      { codigo: "A-1", descripcion: "Arandela", cantidad: null },
      { codigo: null, descripcion: "  ", cantidad: 4 },
    ]);
    expect(r).toEqual([
      { codigo: null, descripcion: "Caja  de tornillos", cantidad: 5 },
      { codigo: "A-1", descripcion: "Arandela", cantidad: null },
    ]);
    expect(totalUnidades(r)).toBe(5);
  });

  it("no arrastra error de coma flotante", () => {
    expect(acumularItems([{ codigo: "X", descripcion: "x", cantidad: 0.1 }, { codigo: "X", descripcion: "x", cantidad: 0.2 }])[0].cantidad).toBe(0.3);
  });
});

describe("lecturasDeRemito", () => {
  it("una cada 5 páginas", () => {
    expect([1, 5, 6, 24, 50].map(lecturasDeRemito)).toEqual([1, 1, 2, 5, 10]);
  });
});

describe("respuestaDeRemito", () => {
  it("guarda los ítems como una lectura común, sin datos fiscales", () => {
    const uso = { modelo: "", ms: 1, inputTokens: null, outputTokens: null, costoUsd: null, intentos: 1 };
    const r = respuestaDeRemito([{ codigo: "1", descripcion: "a", cantidad: 2 }], uso);
    expect(r.factura.items).toEqual([{ codigo: "1", descripcion: "a", cantidad: 2, precioUnitario: null, subtotal: null }]);
    expect(r.factura.cae).toBeNull();
    expect(r.factura.tipoDocumento).toBe("otro");
    expect(r.arca.estado).toBe("desactivado");
  });

  it("sumarUso suma tiempos, tokens y costo", () => {
    const a = { modelo: "m", ms: 1, inputTokens: 10, outputTokens: 2, costoUsd: 0.1, intentos: 1 };
    expect(sumarUso(a, { ...a, ms: 2 })).toMatchObject({ ms: 3, inputTokens: 20, outputTokens: 4, costoUsd: 0.2, intentos: 2 });
    expect(sumarUso(a, { ...a, costoUsd: null }).costoUsd).toBeNull();
  });
});

describe("texto del PDF", () => {
  it("arma renglones por altura y de izquierda a derecha", () => {
    const t = renglones([
      { str: "PIEZA", x: 300, y: 700, alto: 10 },
      { str: "1,000", x: 40, y: 701, alto: 10 },
      { str: "84075539", x: 190, y: 700, alto: 10 },
      { str: "Cantidad", x: 40, y: 750, alto: 10 },
      { str: " ", x: 0, y: 600, alto: 10 },
    ]);
    expect(t).toBe("Cantidad\n1,000  84075539  PIEZA");
  });

  it("si una hoja casi no tiene texto, se toma como escaneado", () => {
    const hoja = "1,000 84075539 - PIEZA DE SOPORTE 25,17 35,00- 16,36";
    expect(tieneTexto([hoja, hoja])).toBe(true);
    expect(tieneTexto([hoja, ""])).toBe(false);
    expect(tieneTexto([])).toBe(false);
  });
});

describe("modeloRemito", () => {
  it("usa REMITO_MODEL si es un modelo registrado", () => {
    expect(modeloRemito({ REMITO_MODEL: "anthropic/claude-haiku-5.5" })).toBe("anthropic/claude-haiku-5.5");
    expect(modeloRemito({ REMITO_MODEL: "no/existe" })).toBe(MODELO_REMITO_POR_DEFECTO);
    expect(modeloRemito({})).toBe(MODELO_REMITO_POR_DEFECTO);
  });
});

describe("decidirCupo con varias lecturas", () => {
  const base: EstadoCupo = { plan: "gratis", regaloUsado: 0, gastoGratisMes: 0, presupuestoGratis: 10, lecturasHoy: 0 };
  it("el regalo tiene que alcanzar para todo el documento", () => {
    expect(decidirCupo({ ...base, regaloUsado: REGALO_LECTURAS - 5 }, 5).ok).toBe(true);
    const d = decidirCupo({ ...base, regaloUsado: REGALO_LECTURAS - 2 }, 5);
    expect(d).toMatchObject({ ok: false, motivo: "regalo_agotado" });
    expect(!d.ok && d.mensaje).toContain("te quedan 2");
  });
  it("el tope diario de Pro también", () => {
    const pro: EstadoCupo = { ...base, plan: "pro" };
    expect(decidirCupo({ ...pro, lecturasHoy: PRO_TOPE_DIARIO - 5 }, 5).ok).toBe(true);
    expect(decidirCupo({ ...pro, lecturasHoy: PRO_TOPE_DIARIO - 4 }, 5)).toMatchObject({ ok: false, motivo: "tope_pro" });
  });
});
