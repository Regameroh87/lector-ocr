import { describe, expect, it } from "vitest";
import { PDFDocument, degrees } from "@cantoo/pdf-lib";
import { aBase, aPdf, aVista, rectABase, rectAVista } from "../lib/herramientas/edicion";
import { reordenar } from "../lib/herramientas/pdf";

const cerca = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe("vista y base", () => {
  it("ida y vuelta en los cuatro giros", () => {
    for (const g of [0, 90, 180, 270]) {
      const p = { x: 0.2, y: 0.7 };
      const q = aBase(aVista(p, g), g);
      cerca(q.x, p.x);
      cerca(q.y, p.y);
    }
  });
  it("girar a la derecha lleva la esquina de arriba a la izquierda a la de arriba a la derecha", () => {
    expect(aVista({ x: 0, y: 0 }, 90)).toEqual({ x: 1, y: 0 });
  });
  it("el recorte va y vuelve", () => {
    const r = { x: 0.1, y: 0.2, w: 0.3, h: 0.5 };
    const v = rectAVista(r, 90);
    expect(v.w).toBeCloseTo(0.5);
    const b = rectABase(v, 90);
    cerca(b.x, r.x);
    cerca(b.y, r.y);
    cerca(b.w, r.w);
    cerca(b.h, r.h);
  });
});

describe("aPdf", () => {
  const caja = { x: 0, y: 0, width: 600, height: 800 };
  it("sin /Rotate: arriba a la izquierda es (0, alto)", () => {
    expect(aPdf({ x: 0, y: 0 }, caja, 0)).toEqual({ x: 0, y: 800 });
  });
  it("con /Rotate 90 la esquina de arriba a la izquierda que se ve es el origen", () => {
    expect(aPdf({ x: 0, y: 0 }, caja, 90)).toEqual({ x: 0, y: 0 });
    expect(aPdf({ x: 1, y: 0 }, caja, 90)).toEqual({ x: 0, y: 800 });
  });
});

async function pdfDePrueba(rotacion = 0) {
  const d = await PDFDocument.create();
  d.addPage([600, 800]).setRotation(degrees(rotacion));
  d.addPage([600, 800]);
  const bytes = await d.save();
  return new File([bytes as BlobPart], "prueba.pdf", { type: "application/pdf" });
}

describe("reordenar con recorte y texto", () => {
  it("recorta la mitad de arriba y escribe sin romper el PDF", async () => {
    const datos = await reordenar(await pdfDePrueba(), [
      { indice: 0, giro: 0, recorte: { x: 0, y: 0, w: 1, h: 0.5 }, textos: [{ id: 1, x: 0.1, y: 0.1, texto: "Pagado ✓ ñandú", tam: 12, giro: 0 }] },
      { indice: 1, giro: 90, textos: [] },
    ]);
    const d = await PDFDocument.load(datos);
    const c = d.getPage(0).getCropBox();
    expect([c.x, c.y, c.width, c.height]).toEqual([0, 400, 600, 400]);
    expect(d.getPage(1).getRotation().angle).toBe(90);
  });
  it("con /Rotate 90 el recorte de la mitad izquierda que se ve es la de abajo del PDF", async () => {
    const datos = await reordenar(await pdfDePrueba(90), [{ indice: 0, giro: 0, recorte: { x: 0, y: 0, w: 0.5, h: 1 }, textos: [] }]);
    const c = (await PDFDocument.load(datos)).getPage(0).getCropBox();
    expect([c.x, c.y, c.width, c.height]).toEqual([0, 0, 600, 400]);
  });
});
