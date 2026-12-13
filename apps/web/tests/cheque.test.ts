import { describe, expect, it } from "vitest";
import { evaluarRiesgo, formatoCuit, nombrePeriodo, totalDeuda, ultimoEmpeoramiento, type InformeLibrador, type MesHistoria } from "@lector/core/cheque";
import { normalizarDeudas, normalizarHistoria, normalizarRechazados } from "../lib/bcra-datos";

const HOY = new Date("2026-12-13T12:00:00Z");

function informe(parcial: Partial<InformeLibrador> = {}): InformeLibrador {
  return {
    cuit: "30712345671",
    denominacion: "FERRETERIA DON ALDO SRL",
    periodo: "202610",
    deudas: [{ entidad: "BANCO DE LA NACION ARGENTINA", situacion: 1, monto: 1_402_000, diasAtraso: 0, enRevision: false, procesoJudicial: false }],
    historia: [],
    rechazados: [],
    denuncia: null,
    faltan: [],
    consultadoEn: HOY.toISOString(),
    ...parcial,
  };
}

/** 24 meses en situación 1 que terminan en octubre 2026, con cambios puntuales. */
function historia(cambios: Record<string, number> = {}): MesHistoria[] {
  const meses: MesHistoria[] = [];
  for (let i = 23; i >= 0; i--) {
    const d = new Date(Date.UTC(2026, 9 - i, 1));
    const periodo = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    meses.push({ periodo, situacion: cambios[periodo] ?? 1, monto: 1000 });
  }
  return meses;
}

const rechazado = (fechaRechazo: string, fechaPago: string | null = null, causal = "SIN FONDOS") => ({ numero: 1, causal, fechaRechazo, monto: 115_000, fechaPago, multaPaga: false });

describe("evaluarRiesgo", () => {
  it("bajo: situación 1, sin rechazos, sin cambios", () => {
    const v = evaluarRiesgo(informe({ historia: historia() }), HOY);
    expect(v.nivel).toBe("bajo");
    expect(v.motivos.every((m) => m.tono === "bien")).toBe(true);
  });

  it("medio: situación 2 en un banco", () => {
    const v = evaluarRiesgo(informe({ deudas: [{ entidad: "BANCO GALICIA", situacion: 2, monto: 1, diasAtraso: 12, enRevision: false, procesoJudicial: false }] }), HOY);
    expect(v.nivel).toBe("medio");
    expect(v.motivos[0].titulo).toBe("Situación 2 con BANCO GALICIA");
  });

  it("alto: situación 3 o peor", () => {
    const v = evaluarRiesgo(informe({ deudas: [{ entidad: "BANCO MACRO", situacion: 4, monto: 1, diasAtraso: 200, enRevision: false, procesoJudicial: false }] }), HOY);
    expect(v.nivel).toBe("alto");
  });

  it("medio, no alto: situación 5 en una deuda chica frente a lo que debe", () => {
    const deudas = [
      { entidad: "BANCO NACION", situacion: 1, monto: 380_000_000, diasAtraso: 0, enRevision: false, procesoJudicial: false },
      { entidad: "TELEPEAJE S.A.", situacion: 5, monto: 87_000, diasAtraso: 0, enRevision: false, procesoJudicial: false },
    ];
    const v = evaluarRiesgo(informe({ deudas }), HOY);
    expect(v.nivel).toBe("medio");
    expect(v.motivos[0]).toMatchObject({ tono: "ojo", titulo: "Situación 5 con TELEPEAJE S.A.", detalle: "$ 87.000 · deuda chica" });
  });

  it("alto: situación 3 con una deuda chica en pesos pero que es casi todo lo que debe", () => {
    const deudas = [
      { entidad: "TARJETA X", situacion: 3, monto: 300_000, diasAtraso: 90, enRevision: false, procesoJudicial: false },
      { entidad: "BANCO NACION", situacion: 1, monto: 100_000, diasAtraso: 0, enRevision: false, procesoJudicial: false },
    ];
    expect(evaluarRiesgo(informe({ deudas }), HOY).nivel).toBe("alto");
  });

  it("alto: cheque denunciado aunque no figure en la central", () => {
    const v = evaluarRiesgo(informe({ deudas: [], denuncia: { numero: 1, banco: "GALICIA", denunciado: true, detalle: ["EXTRAVIADO"] } }), HOY);
    expect(v.nivel).toBe("alto");
    expect(v.motivos[0]).toMatchObject({ tono: "mal", titulo: "El cheque está denunciado" });
  });

  it("medio: un rechazado sin pagar; alto: dos sin fondos en 12 meses", () => {
    expect(evaluarRiesgo(informe({ rechazados: [rechazado("2026-09-10")] }), HOY).nivel).toBe("medio");
    expect(evaluarRiesgo(informe({ rechazados: [rechazado("2026-09-10"), rechazado("2026-03-02")] }), HOY).nivel).toBe("alto");
    // Dos sin pagar pero uno de hace más de un año: medio
    expect(evaluarRiesgo(informe({ rechazados: [rechazado("2026-09-10"), rechazado("2024-03-02")] }), HOY).nivel).toBe("medio");
  });

  it("medio: rechazos ya pagados en el último año", () => {
    const v = evaluarRiesgo(informe({ rechazados: [rechazado("2026-05-10", "2026-05-20")] }), HOY);
    expect(v.nivel).toBe("medio");
    expect(v.motivos[0].detalle).toBe("Ya los pagó");
  });

  it("medio: empeoró en los últimos 6 meses", () => {
    const v = evaluarRiesgo(informe({ historia: historia({ "202608": 2, "202609": 2, "202610": 2 }) }), HOY);
    expect(v.nivel).toBe("medio");
    expect(v.motivos.find((m) => m.titulo.startsWith("Empeoró"))?.titulo).toBe("Empeoró en agosto");
  });

  it("sin historial: no figura en ninguna central", () => {
    const v = evaluarRiesgo(informe({ deudas: [], historia: [] }), HOY);
    expect(v.nivel).toBe("sin_historial");
    expect(v.motivos[0].tono).toBe("info");
  });

  it("lo malo va primero", () => {
    const v = evaluarRiesgo(informe({ rechazados: [rechazado("2026-09-10")], denuncia: { numero: 1, banco: null, denunciado: false, detalle: [] } }), HOY);
    expect(v.motivos.map((m) => m.tono)).toEqual(["ojo", "bien", "bien"]);
  });
});

describe("ultimoEmpeoramiento", () => {
  it("no cuenta pasar de no tener deudas a situación 1", () => {
    expect(ultimoEmpeoramiento(historia({ "202609": 0 }))).toBeNull();
  });
  it("no cuenta una suba que ya se revirtió", () => {
    expect(ultimoEmpeoramiento(historia({ "202607": 2 }))).toBeNull();
  });
  it("ignora subas de hace más de 6 meses", () => {
    const h = historia(Object.fromEntries(historia().slice(-12).map((m) => [m.periodo, 2])));
    expect(ultimoEmpeoramiento(h)).toBeNull();
  });
});

describe("normalizar respuestas del BCRA", () => {
  it("pasa los montos de miles a pesos y ordena por situación", () => {
    const { deudas, periodo } = normalizarDeudas({
      periodos: [{ periodo: "202610", entidades: [{ entidad: "A", situacion: 1, monto: 59 }, { entidad: "B", situacion: 2, monto: 10 }] }],
    });
    expect(periodo).toBe("202610");
    expect(deudas.map((d) => [d.entidad, d.monto])).toEqual([["B", 10_000], ["A", 59_000]]);
    expect(totalDeuda(deudas)).toEqual({ monto: 69_000, bancos: 2 });
  });

  it("historia: peor situación por mes, del más viejo al más nuevo", () => {
    const h = normalizarHistoria({
      periodos: [
        { periodo: "202610", entidades: [{ entidad: "A", situacion: 1, monto: 1 }, { entidad: "B", situacion: 0, monto: 0 }] },
        { periodo: "202609", entidades: [{ entidad: "A", situacion: 3, monto: 2 }] },
      ],
    });
    expect(h).toEqual([{ periodo: "202609", situacion: 3, monto: 2000 }, { periodo: "202610", situacion: 1, monto: 1000 }]);
  });

  it("rechazados: aplana causales y entidades", () => {
    const r = normalizarRechazados({
      causales: [{ causal: "SIN FONDOS", entidades: [{ entidad: 1, detalle: [{ nroCheque: 752395, fechaRechazo: "2024-04-08", monto: 115000, fechaPago: null, fechaPagoMulta: null }] }] }],
    });
    expect(r).toEqual([{ numero: 752395, causal: "SIN FONDOS", fechaRechazo: "2024-04-08", monto: 115000, fechaPago: null, multaPaga: false }]);
  });
});

describe("formatos", () => {
  it("CUIT y período", () => {
    expect(formatoCuit("30712345671")).toBe("30-71234567-1");
    expect(nombrePeriodo("202610")).toBe("octubre 2026");
  });
});
