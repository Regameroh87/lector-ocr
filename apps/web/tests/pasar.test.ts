import { describe, expect, it } from "vitest";
import { cifrarArchivo, descifrar, descifrarMeta, leerLinkPasar, linkPasar, nuevaClave, TAMANO_PARTE } from "@lector/core/pasar";

describe("pasar del teléfono a la compu", () => {
  it("un archivo de varios pedazos vuelve igual", () => {
    const clave = nuevaClave();
    const datos = new Uint8Array(TAMANO_PARTE * 2 + 123).map((_, i) => (i * 31) % 256);
    const partes = cifrarArchivo(clave, datos, { nombre: "factura.pdf", tipo: "application/pdf", tamano: datos.length });
    expect(partes).toHaveLength(3);
    expect(partes.every((p) => p.archivo === partes[0].archivo && p.total === 3)).toBe(true);
    expect(partes[1].meta).toBeUndefined();
    expect(descifrarMeta(clave, partes[0].meta!)).toEqual({ nombre: "factura.pdf", tipo: "application/pdf", tamano: datos.length });
    const junto = new Uint8Array(partes.flatMap((p) => Array.from(descifrar(clave, p.datos))));
    expect(junto).toEqual(datos);
  });

  it("con otra clave no se abre", () => {
    const [p] = cifrarArchivo(nuevaClave(), new Uint8Array([1, 2, 3]), { nombre: "a", tipo: "b", tamano: 3 });
    expect(() => descifrar(nuevaClave(), p.datos)).toThrow();
  });

  it("el link del QR lleva la clave después del #", () => {
    const clave = nuevaClave();
    const link = linkPasar("https://papelito.rodrigogamero.com/", "abcdefghijklmnopqrstuv", clave);
    expect(link).toMatch(/^https:\/\/papelito\.rodrigogamero\.com\/pasar\/abcdefghijklmnopqrstuv#[A-Za-z0-9_-]{43}$/);
    const leido = leerLinkPasar(link)!;
    expect(leido.codigo).toBe("abcdefghijklmnopqrstuv");
    expect(leido.clave).toEqual(clave);
    expect(leerLinkPasar("https://www.afip.gob.ar/fe/qr/?p=abc")).toBeNull();
  });
});
