import { describe, expect, it } from "vitest";
import { esFecha, leerImporte, normalizarMovimientos, porCategoria, totalesDe, type MovimientoLeido } from "@lector/core/movimientos";
import { instrucciones, modeloMovimientos, MODELO_MOVIMIENTOS_POR_DEFECTO, tipoDeAudio } from "../lib/movimientos";
import { decidirCupo, PRO_TOPE_DIARIO, PRO_TOPE_MOVIMIENTOS, REGALO_LECTURAS, type EstadoCupo } from "../lib/planes";

const HOY = "2026-12-28";
const mov = (p: Partial<MovimientoLeido> = {}): MovimientoLeido => ({ tipo: "gasto", monto: 15000, moneda: "ARS", fecha: null, categoria: "Transporte", detalle: "Nafta", ...p });

describe("normalizarMovimientos", () => {
  it("sin fecha o con una que no existe, es de hoy", () => {
    expect(normalizarMovimientos([mov(), mov({ fecha: "2026-02-30" }), mov({ fecha: "2026-12-27" })], HOY).map((m) => m.fecha)).toEqual([HOY, HOY, "2026-12-27"]);
  });
  it("el monto va sin signo y con centavos exactos; cero es que no se entendió", () => {
    expect(normalizarMovimientos([mov({ monto: -10.005 }), mov({ monto: 0 }), mov({ monto: null })], HOY).map((m) => m.monto)).toEqual([10.01, null, null]);
  });
  it("una categoría del otro tipo pasa a Otros", () => {
    expect(normalizarMovimientos([mov({ tipo: "ingreso", categoria: "Transporte" })], HOY)[0].categoria).toBe("Otros");
  });
  it("descarta lo que no tiene importe ni detalle", () => {
    expect(normalizarMovimientos([mov({ monto: null, detalle: " " })], HOY)).toEqual([]);
  });
});

describe("leerImporte", () => {
  it("entiende cómo se escribe acá", () => {
    expect(["15.000", "15.000,50", "1500,5", "1500.5", "$ 1.234.567", "15000", "0,5"].map(leerImporte)).toEqual([15000, 15000.5, 1500.5, 1500.5, 1234567, 15000, 0.5]);
  });
  it("rechaza lo que no es un importe", () => {
    expect(["", "abc", "0", "1,2,3", "1.2.3"].map(leerImporte)).toEqual([null, null, null, null, null]);
  });
});

describe("totales", () => {
  const movs = [mov({ monto: 0.1 }), mov({ monto: 0.2, categoria: "Comida" }), mov({ tipo: "ingreso", monto: 1, categoria: "Ventas" }), mov({ monto: 50, moneda: "USD" }), mov({ monto: null })];
  it("no mezcla pesos con dólares ni arrastra error de coma flotante", () => {
    expect(totalesDe(movs, "ARS")).toEqual({ entro: 1, salio: 0.3, saldo: 0.7 });
    expect(totalesDe(movs, "USD")).toEqual({ entro: 0, salio: 50, saldo: -50 });
  });
  it("por categoría, de mayor a menor", () => {
    expect(porCategoria(movs, "gasto", "ARS")).toEqual([{ categoria: "Comida", total: 0.2 }, { categoria: "Transporte", total: 0.1 }]);
  });
});

describe("tipoDeAudio", () => {
  const con = (s: string, desde = 0) => {
    const b = new Uint8Array(16);
    [...s].forEach((c, i) => (b[desde + i] = c.charCodeAt(0)));
    return b;
  };
  it("lo reconoce por los bytes, no por el nombre", () => {
    expect(tipoDeAudio(con("ftypM4A ", 4))).toBe("audio/mp4");
    expect(tipoDeAudio(con("OggS"))).toBe("audio/ogg");
    expect(tipoDeAudio(con("ID3"))).toBe("audio/mpeg");
    const crudo = (b1: number) => { const b = new Uint8Array(16); b[0] = 0xff; b[1] = b1; return b; };
    expect(tipoDeAudio(crudo(0xf1))).toBe("audio/aac");
    expect(tipoDeAudio(crudo(0xfb))).toBe("audio/mpeg");
  });
  it("null si no es audio", () => {
    expect(tipoDeAudio(con("%PDF-1.7"))).toBeNull();
    expect(tipoDeAudio(new Uint8Array(3))).toBeNull();
  });
});

describe("modelo e instrucciones", () => {
  it("solo acepta un modelo con audio", () => {
    expect(modeloMovimientos({})).toBe(MODELO_MOVIMIENTOS_POR_DEFECTO);
    expect(modeloMovimientos({ MOVIMIENTOS_MODEL: "openai/gpt-6-luna" })).toBe(MODELO_MOVIMIENTOS_POR_DEFECTO);
    expect(modeloMovimientos({ MOVIMIENTOS_MODEL: "qwen/qwen3.8-omni-flash" })).toBe("qwen/qwen3.8-omni-flash");
  });
  it("dice qué día es hoy", () => {
    expect(instrucciones(HOY)).toContain("lunes 2026-12-28");
    expect(esFecha(HOY)).toBe(true);
  });
});

describe("cupo de Caja", () => {
  const base: EstadoCupo = { plan: "pro", regaloUsado: 0, gastoGratisMes: 0, presupuestoGratis: 10, lecturasHoy: 0 };
  it("Pro tiene su propio tope diario", () => {
    expect(decidirCupo({ ...base, lecturasHoy: PRO_TOPE_MOVIMIENTOS - 1 }, 1, "movimiento").ok).toBe(true);
    expect(decidirCupo({ ...base, lecturasHoy: PRO_TOPE_MOVIMIENTOS }, 1, "movimiento")).toMatchObject({ ok: false, motivo: "tope_pro" });
    expect(PRO_TOPE_DIARIO).toBe(100);
  });
  it("gratis usa las lecturas de regalo y respeta la pausa del mes", () => {
    const gratis = { ...base, plan: "gratis" as const };
    expect(decidirCupo(gratis, 1, "movimiento").ok).toBe(true);
    expect(decidirCupo({ ...gratis, regaloUsado: REGALO_LECTURAS }, 1, "movimiento")).toMatchObject({ ok: false, motivo: "regalo_agotado", mensaje: expect.stringContaining("Caja") });
    expect(decidirCupo({ ...gratis, gastoGratisMes: 10 }, 1, "movimiento")).toMatchObject({ ok: false, motivo: "pausa_gratis" });
  });
});
