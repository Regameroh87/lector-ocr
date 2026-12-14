import { describe, expect, it } from "vitest";
import { categoriaMonotributo, renglonesArca, topeMonotributo } from "@lector/core/cheque";
import { parsearPersona } from "../lib/arca/padron";

const sobre = (cuerpo: string) => `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>
<ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn>${cuerpo}</personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>`;

const generales = (extra = "") => `<datosGenerales><apellido>GOMEZ</apellido><estadoClave>ACTIVO</estadoClave><idPersona>27015942210</idPersona>
<nombre>JAZMIN</nombre><tipoClave>CUIT</tipoClave><tipoPersona>FISICA</tipoPersona>${extra}</datosGenerales>`;

describe("parsearPersona", () => {
  it("monotributista con categoría", () => {
    const s = parsearPersona(
      sobre(`${generales()}<datosMonotributo>
        <categoriaMonotributo><descripcionCategoria>B LOCACIONES DE SERVICIO</descripcionCategoria><idCategoria>36</idCategoria><idImpuesto>20</idImpuesto><periodo>201804</periodo></categoriaMonotributo>
        <impuesto><descripcionImpuesto>MONOTRIBUTO</descripcionImpuesto><idImpuesto>20</idImpuesto><periodo>201803</periodo></impuesto>
      </datosMonotributo>`),
    );
    expect(s).toMatchObject({ existe: true, activa: true, tipoPersona: "FISICA", nombre: "GOMEZ JAZMIN", autonomo: null, empleador: null });
    expect(s.monotributo).toEqual({ categoria: "B LOCACIONES DE SERVICIO", desde: "201803" });
  });

  it("autónomo y empleador en el régimen general", () => {
    const s = parsearPersona(
      sobre(`${generales()}<datosRegimenGeneral>
        <impuesto><descripcionImpuesto>IVA</descripcionImpuesto><idImpuesto>30</idImpuesto><periodo>200705</periodo></impuesto>
        <impuesto><descripcionImpuesto>EMPLEADOR-APORTES SEG.
SOCIAL</descripcionImpuesto><idImpuesto>301</idImpuesto><periodo>201001</periodo></impuesto>
        <impuesto><descripcionImpuesto>APORTES SEG.SOCIAL AUTONOMOS</descripcionImpuesto><idImpuesto>308</idImpuesto><periodo>200512</periodo></impuesto>
        <categoriaAutonomo><descripcionCategoria>T1 CAT I INGRESOS &lt; 25000</descripcionCategoria><idCategoria>1</idCategoria><idImpuesto>308</idImpuesto><periodo>200512</periodo></categoriaAutonomo>
      </datosRegimenGeneral>`),
    );
    expect(s.monotributo).toBeNull();
    expect(s.autonomo).toEqual({ categoria: "T1 CAT I INGRESOS < 25000", desde: "200512" });
    expect(s.empleador).toEqual({ desde: "201001" });
    expect(s.iva).toEqual({ desde: "200705" });
    expect(s.ganancias).toBeNull();
    expect(s.bienesPersonales).toBeNull();
  });

  it("Ganancias y Bienes Personales", () => {
    const s = parsearPersona(
      sobre(`${generales()}<datosRegimenGeneral>
        <impuesto><descripcionImpuesto>GANANCIAS PERSONAS FISICAS</descripcionImpuesto><idImpuesto>11</idImpuesto><periodo>201501</periodo></impuesto>
        <impuesto><descripcionImpuesto>IMPTO.S/BIENES PERSONALES</descripcionImpuesto><idImpuesto>180</idImpuesto><periodo>201601</periodo></impuesto>
      </datosRegimenGeneral>`),
    );
    expect(s.ganancias).toEqual({ desde: "201501" });
    expect(s.bienesPersonales).toEqual({ desde: "201601" });
    expect(s.iva).toBeNull();
  });

  it("sociedad: usa la razón social", () => {
    const s = parsearPersona(sobre(`<datosGenerales><razonSocial>FERRETERIA DON ALDO SRL</razonSocial><estadoClave>INACTIVO</estadoClave><tipoPersona>JURIDICA</tipoPersona></datosGenerales>`));
    expect(s).toMatchObject({ nombre: "FERRETERIA DON ALDO SRL", activa: false, tipoPersona: "JURIDICA" });
  });

  it("CUIT que no existe, como falla o como error de constancia", () => {
    expect(parsearPersona(`<soap:Envelope><soap:Body><soap:Fault><faultstring>No existe persona con ese Id</faultstring></soap:Fault></soap:Body></soap:Envelope>`).existe).toBe(false);
    expect(parsearPersona(sobre(`<errorConstancia><error>No existe persona con ese Id</error><idPersona>12345678901</idPersona></errorConstancia>`)).existe).toBe(false);
  });

  it("constancia bloqueada: vienen los datos y el aviso", () => {
    const s = parsearPersona(sobre(`${generales()}<errorConstancia><error>Domicilio Incompleto</error></errorConstancia>`));
    expect(s.existe).toBe(true);
    expect(s.avisos).toEqual(["Domicilio Incompleto"]);
  });

  it("otras fallas de ARCA se informan", () => {
    expect(() => parsearPersona(`<soap:Fault><faultstring>No autorizado</faultstring></soap:Fault>`)).toThrow(/No autorizado/);
  });
});

describe("renglonesArca", () => {
  const base = { existe: true, activa: true, tipoPersona: "FISICA" as const, nombre: "X", monotributo: null, autonomo: null, empleador: null, avisos: [] };

  it("monotributo", () => {
    const [r] = renglonesArca({ ...base, monotributo: { categoria: "B LOCACIONES DE SERVICIO", desde: "201803" } });
    expect(r).toEqual({
      tono: "bien",
      titulo: "Monotributo, categoría B",
      detalle: "Factura hasta $ 17.595.183 por año · Locaciones de servicio · la cuota incluye jubilación y obra social · desde marzo 2018",
    });
  });

  it("cheque grande para la categoría: avisa con Ojo; uno chico o sin monto, no", () => {
    const mono = { ...base, monotributo: { categoria: "A LOCACIONES DE SERVICIO", desde: null } };
    const grande = renglonesArca(mono, { montoCheque: 6_000_000 });
    expect(grande[1]).toEqual({ tono: "ojo", titulo: "El cheque es grande para lo que declara facturar", detalle: "$ 6.000.000 es el 50 % de lo que puede facturar en un año en la categoría A" });
    expect(renglonesArca(mono, { montoCheque: 1_000_000 })).toHaveLength(1);
    expect(renglonesArca(mono)).toHaveLength(1);
  });

  it("topeMonotributo", () => {
    expect(topeMonotributo("k")).toBe(126_610_838.75);
    expect(topeMonotributo(null)).toBeNull();
    expect(topeMonotributo("Z")).toBeNull();
  });

  it("persona sin monotributo ni autónomos", () => {
    expect(renglonesArca(base).map((r) => r.titulo)).toEqual(["No aporta por su cuenta"]);
  });

  it("sociedad empleadora e inactiva", () => {
    const r = renglonesArca({ ...base, tipoPersona: "JURIDICA", activa: false, empleador: { desde: null } });
    expect(r.map((x) => x.titulo)).toEqual(["El CUIT está inactivo en ARCA", "Es empleador"]);
  });

  it("impuestos", () => {
    const r = renglonesArca({ ...base, autonomo: { categoria: null, desde: null }, iva: { desde: null }, ganancias: { desde: "201501" }, bienesPersonales: { desde: null } });
    expect(r.map((x) => x.titulo)).toEqual(["Inscripto en autónomos", "Responsable inscripto en IVA", "Inscripto en Ganancias", "Inscripto en Bienes Personales"]);
    expect(r[2].detalle).toBe("Desde enero 2015");
    expect(r[3].tono).toBe("bien");
  });

  it("no existe", () => {
    expect(renglonesArca({ ...base, existe: false })[0].tono).toBe("mal");
  });

  it("categoriaMonotributo", () => {
    expect(categoriaMonotributo("H VENTA DE COSAS MUEBLES")).toEqual({ letra: "H", rubro: "Venta de cosas muebles" });
    expect(categoriaMonotributo("B MONOTRIBUTO SOCIAL")).toEqual({ letra: "B", rubro: "Monotributo social" });
    expect(categoriaMonotributo(null)).toEqual({ letra: null, rubro: null });
  });
});

describe("resumenArca", () => {
  const base = { existe: true, activa: true, tipoPersona: "FISICA" as const, nombre: "X", monotributo: null, autonomo: null, empleador: null, avisos: [] };
  it("arma el resumen", async () => {
    const { resumenArca } = await import("@lector/core/cheque");
    expect(resumenArca({ ...base, monotributo: { categoria: "D VENTA DE COSAS MUEBLES", desde: null }, empleador: { desde: null } })).toBe("Monotributo D · Empleador");
    expect(resumenArca(base)).toBe("No aporta por su cuenta");
    expect(resumenArca({ ...base, tipoPersona: "JURIDICA" })).toBe("Sin empleados");
    expect(resumenArca({ ...base, activa: false })).toBe("CUIT inactivo");
    expect(resumenArca({ ...base, autonomo: { categoria: null, desde: null }, iva: { desde: null }, bienesPersonales: { desde: null } })).toBe("Autónomo · Resp. inscripto · Bienes Personales");
  });
});
