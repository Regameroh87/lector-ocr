import { describe, expect, it } from "vitest";
import { leerAdmin, leerGuardado, resolverAcceso } from "../lib/auth/permitidos";

describe("acceso desde la metadata de Clerk", () => {
  it("solo admin: true (booleano) marca a un administrador", () => {
    expect(leerAdmin({ admin: true })).toBe(true);
    expect(leerAdmin({ admin: "true" })).toBe(false);
    expect(leerAdmin({})).toBe(false);
    expect(leerAdmin(undefined)).toBe(false);
  });

  it("lee el estado guardado por el panel", () => {
    expect(leerGuardado({ acceso: "bloqueado" })).toBe("bloqueado");
    expect(leerGuardado({ acceso: "otra cosa" })).toBe(null);
  });

  it("cualquiera con sesión entra", () => {
    expect(resolverAcceso({ admin: false, guardado: null })).toEqual({ permitido: true, origen: "libre" });
    expect(resolverAcceso({ admin: false, guardado: "habilitado" })).toEqual({ permitido: true, origen: "libre" });
  });

  it("el bloqueado queda afuera", () => {
    expect(resolverAcceso({ admin: false, guardado: "bloqueado" })).toEqual({ permitido: false, origen: "bloqueado" });
  });

  it("el admin siempre entra, aunque esté marcado como bloqueado", () => {
    expect(resolverAcceso({ admin: true, guardado: "bloqueado" })).toEqual({ permitido: true, origen: "admin" });
  });
});
