import { describe, expect, it } from "vitest";
import {
  armarRegalo,
  clerkIdDelEvento,
  esDuracionRegalo,
  leerProRegalado,
  decidirCupo,
  leerPro,
  planDe,
  presupuestoGratisUsd,
  proDelEvento,
  PRO_TOPE_DIARIO,
  REGALO_LECTURAS,
  type EstadoCupo,
  leerProWeb,
  origenPro,
  planDeFrecuencia,
  proWebVigente,
  venceTrasCobro,
  GRACIA_WEB_DIAS,
} from "../lib/planes";

const base: EstadoCupo = { plan: "gratis", regaloUsado: 0, gastoGratisMes: 0, presupuestoGratis: 10, lecturasHoy: 0 };
const AHORA = new Date("2026-12-09T12:00:00Z");

describe("plan de una cuenta", () => {
  it("admin gana siempre", () => {
    expect(planDe({ admin: true, pro: null }, AHORA)).toBe("admin");
  });
  it("Pro mientras no venció, gratis después", () => {
    const pro = { vence: "2026-12-10T00:00:00Z", evento: 1 };
    expect(planDe({ admin: false, pro }, AHORA)).toBe("pro");
    expect(planDe({ admin: false, pro: { ...pro, vence: "2026-12-01T00:00:00Z" } }, AHORA)).toBe("gratis");
    expect(planDe({ admin: false, pro: null }, AHORA)).toBe("gratis");
  });
  it("lee lo guardado en Clerk e ignora basura", () => {
    expect(leerPro({ pro: { vence: "2026-12-10T00:00:00Z", evento: 5, entorno: "SANDBOX" } })).toEqual({ vence: "2026-12-10T00:00:00Z", evento: 5, entorno: "SANDBOX" });
    expect(leerPro({ pro: "si" })).toBeNull();
    expect(leerPro(undefined)).toBeNull();
  });
});

describe("Pro regalado desde el panel", () => {
  it("da Pro mientras no vence, también sin vencimiento", () => {
    expect(planDe({ admin: false, pro: null, regalo: { vence: "2027-01-01T00:00:00Z", desde: "2026-12-01T00:00:00Z" } }, AHORA)).toBe("pro");
    expect(planDe({ admin: false, pro: null, regalo: { vence: null, desde: "2026-12-01T00:00:00Z" } }, AHORA)).toBe("pro");
    expect(planDe({ admin: false, pro: null, regalo: { vence: "2026-12-01T00:00:00Z", desde: "2026-11-01T00:00:00Z" } }, AHORA)).toBe("gratis");
  });
  it("un Pro pagado vencido no anula un regalo vigente", () => {
    const pro = { vence: "2026-12-01T00:00:00Z", evento: 1 };
    expect(planDe({ admin: false, pro, regalo: { vence: null, desde: "2026-12-01T00:00:00Z" } }, AHORA)).toBe("pro");
  });
  it("arma el vencimiento en meses desde hoy", () => {
    expect(armarRegalo("3", AHORA)).toEqual({ vence: "2027-03-09T12:00:00.000Z", desde: "2026-12-09T12:00:00.000Z" });
    expect(armarRegalo("12", AHORA).vence).toBe("2027-12-09T12:00:00.000Z");
    expect(armarRegalo("siempre", AHORA).vence).toBeNull();
  });
  it("solo acepta las duraciones del panel", () => {
    expect(esDuracionRegalo("6")).toBe(true);
    expect(esDuracionRegalo("siempre")).toBe(true);
    expect(esDuracionRegalo("2")).toBe(false);
    expect(esDuracionRegalo("toString")).toBe(false);
  });
  it("lee lo guardado en Clerk e ignora basura", () => {
    expect(leerProRegalado({ proRegalado: { vence: null, desde: "2026-12-01T00:00:00Z" } })).toEqual({ vence: null, desde: "2026-12-01T00:00:00Z" });
    expect(leerProRegalado({ proRegalado: { vence: 5, desde: "x" } })).toBeNull();
    expect(leerProRegalado({ proRegalado: null })).toBeNull();
    expect(leerProRegalado(undefined)).toBeNull();
  });
});

describe("cupo", () => {
  it("gratis: deja usar el regalo y corta al terminarlo", () => {
    expect(decidirCupo({ ...base, regaloUsado: REGALO_LECTURAS - 1 }).ok).toBe(true);
    expect(decidirCupo({ ...base, regaloUsado: REGALO_LECTURAS })).toMatchObject({ ok: false, motivo: "regalo_agotado" });
  });
  it("gratis: pausa los regalos al llegar al tope de gasto del mes", () => {
    expect(decidirCupo({ ...base, gastoGratisMes: 10 })).toMatchObject({ ok: false, motivo: "pausa_gratis" });
    expect(decidirCupo({ ...base, gastoGratisMes: 9.99 }).ok).toBe(true);
  });
  it("Pro: sin regalo ni tope del mes, solo el tope diario", () => {
    const pro: EstadoCupo = { ...base, plan: "pro", regaloUsado: 999, gastoGratisMes: 999 };
    expect(decidirCupo(pro).ok).toBe(true);
    expect(decidirCupo({ ...pro, lecturasHoy: PRO_TOPE_DIARIO })).toMatchObject({ ok: false, motivo: "tope_pro" });
  });
  it("admin: sin límites", () => {
    expect(decidirCupo({ ...base, plan: "admin", regaloUsado: 999, gastoGratisMes: 999, lecturasHoy: 999 }).ok).toBe(true);
  });
  it("tope del mes configurable, 10 por defecto", () => {
    expect(presupuestoGratisUsd({})).toBe(10);
    expect(presupuestoGratisUsd({ PRESUPUESTO_GRATIS_USD: "25" })).toBe(25);
    expect(presupuestoGratisUsd({ PRESUPUESTO_GRATIS_USD: "0" })).toBe(0);
    expect(presupuestoGratisUsd({ PRESUPUESTO_GRATIS_USD: "nada" })).toBe(10);
  });
});

describe("webhook de RevenueCat", () => {
  const compra = {
    type: "INITIAL_PURCHASE",
    app_user_id: "user_abc",
    entitlement_ids: ["papelito_pro"],
    expiration_at_ms: Date.parse("2027-01-09T12:00:00Z"),
    event_timestamp_ms: 1000,
    environment: "SANDBOX",
  };

  it("encuentra el usuario de Clerk aunque la compra empezara anónima", () => {
    expect(clerkIdDelEvento({ app_user_id: "$RCAnonymousID:x", aliases: ["$RCAnonymousID:x", "user_abc"] })).toBe("user_abc");
    expect(clerkIdDelEvento({ app_user_id: "$RCAnonymousID:x" })).toBeNull();
  });

  it("guarda hasta cuándo es Pro", () => {
    expect(proDelEvento(compra, null)).toEqual({ vence: "2027-01-09T12:00:00.000Z", evento: 1000, entorno: "SANDBOX" });
  });

  it("un reembolso o vencimiento deja la fecha en el pasado", () => {
    const fin = { ...compra, type: "EXPIRATION", expiration_at_ms: Date.parse("2026-12-01T00:00:00Z"), event_timestamp_ms: 2000 };
    expect(proDelEvento(fin, { vence: "2027-01-09T12:00:00.000Z", evento: 1000 })?.vence).toBe("2026-12-01T00:00:00.000Z");
  });

  it("ignora eventos viejos, de prueba o de otro entitlement", () => {
    expect(proDelEvento(compra, { vence: "2027-02-01T00:00:00Z", evento: 5000 })).toBeNull();
    expect(proDelEvento({ ...compra, type: "TEST" }, null)).toBeNull();
    expect(proDelEvento({ ...compra, entitlement_ids: ["otro"] }, null)).toBeNull();
    expect(proDelEvento({ ...compra, expiration_at_ms: null }, null)).toBeNull();
  });
});

describe("suscripción por la web (Mercado Pago)", () => {
  const web = { preapproval: "abc", plan: "mensual" as const, estado: "authorized" as const, vence: "2026-12-20T00:00:00.000Z" };

  it("lee lo guardado en Clerk e ignora basura", () => {
    expect(leerProWeb({ proWeb: web })).toEqual(web);
    expect(leerProWeb({ proWeb: { ...web, vence: null } })?.vence).toBeNull();
    expect(leerProWeb({ proWeb: { ...web, plan: "semanal" } })).toBeNull();
    expect(leerProWeb({ proWeb: { ...web, estado: "raro" } })).toBeNull();
    expect(leerProWeb({})).toBeNull();
  });

  it("da Pro mientras no venció, aunque esté cancelada", () => {
    expect(planDe({ admin: false, pro: null, proWeb: web }, AHORA)).toBe("pro");
    expect(planDe({ admin: false, pro: null, proWeb: { ...web, estado: "cancelled" } }, AHORA)).toBe("pro");
    expect(planDe({ admin: false, pro: null, proWeb: { ...web, vence: "2026-12-01T00:00:00Z" } }, AHORA)).toBe("gratis");
    expect(proWebVigente({ ...web, estado: "pending", vence: null }, AHORA)).toBe(false);
  });

  it("un cobro aprobado paga el período más la gracia, sin achicar lo ya pagado", () => {
    const cobro = new Date("2026-12-09T12:00:00Z");
    expect(venceTrasCobro("mensual", cobro, null)).toBe(new Date(Date.UTC(2027, 0, 9 + GRACIA_WEB_DIAS, 12)).toISOString());
    expect(venceTrasCobro("anual", cobro, null)).toBe(new Date(Date.UTC(2027, 11, 9 + GRACIA_WEB_DIAS, 12)).toISOString());
    expect(venceTrasCobro("mensual", cobro, "2028-01-01T00:00:00.000Z")).toBe("2028-01-01T00:00:00.000Z");
    // El mismo aviso dos veces da lo mismo.
    const una = venceTrasCobro("mensual", cobro, null);
    expect(venceTrasCobro("mensual", cobro, una)).toBe(una);
  });

  it("reconoce el plan por la frecuencia y el origen del Pro", () => {
    expect(planDeFrecuencia(12, "months")).toBe("anual");
    expect(planDeFrecuencia(1, "months")).toBe("mensual");
    const tienda = { vence: "2027-01-01T00:00:00Z", evento: 1 };
    expect(origenPro({ pro: tienda, proWeb: web }, AHORA)).toBe("tienda");
    expect(origenPro({ pro: null, proWeb: web }, AHORA)).toBe("web");
    expect(origenPro({ pro: null, regalo: { vence: null, desde: "2026-01-01T00:00:00Z" } }, AHORA)).toBe("regalo");
    expect(origenPro({ pro: null }, AHORA)).toBeNull();
  });
});
