// Cuentas de "Ordenar y girar" para recortar y escribir sobre una hoja. Sin DOM ni pdf-lib: se prueban solas.
//
// Hay dos sistemas de coordenadas, los dos normalizados de 0 a 1 con el origen arriba a la izquierda:
// - "base": la hoja como la dibuja pdf.js (con el giro que ya trae el PDF). El recorte y los textos se guardan acá,
//   así girar la hoja después no los mueve de lugar sobre el papel.
// - "vista": la hoja como se ve en pantalla, con el giro extra que eligió el usuario (0, 90, 180 o 270 a la derecha).

export type Punto = { x: number; y: number };
/** Rectángulo normalizado: esquina de arriba a la izquierda y tamaño. */
export type Rect = { x: number; y: number; w: number; h: number };

export type Texto = {
  id: number;
  /** La esquina de arriba a la izquierda del texto, en base. */
  x: number;
  y: number;
  texto: string;
  /** Tamaño de letra en puntos del PDF. */
  tam: number;
  /** El giro extra que tenía la hoja al escribirlo: el texto queda derecho en esa vista. */
  giro: number;
};

export type Edicion = { recorte?: Rect; textos: Texto[] };

export const normalizarGiro = (g: number) => ((Math.round(g / 90) * 90) % 360 + 360) % 360;

/** Un punto de base a vista, con la hoja girada `giro` grados a la derecha. */
export function aVista(p: Punto, giro: number): Punto {
  switch (normalizarGiro(giro)) {
    case 90:
      return { x: 1 - p.y, y: p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: p.y, y: 1 - p.x };
    default:
      return { ...p };
  }
}

/** Un punto de vista a base (la vuelta de `aVista`). */
export function aBase(p: Punto, giro: number): Punto {
  return aVista(p, 360 - normalizarGiro(giro));
}

function rectPor(a: Punto, b: Punto): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export const rectAVista = (r: Rect, giro: number) => rectPor(aVista({ x: r.x, y: r.y }, giro), aVista({ x: r.x + r.w, y: r.y + r.h }, giro));
export const rectABase = (r: Rect, giro: number) => rectPor(aBase({ x: r.x, y: r.y }, giro), aBase({ x: r.x + r.w, y: r.y + r.h }, giro));

/** Tamaño en puntos de la hoja en la vista, a partir del de base. */
export function medidasVista(ancho: number, alto: number, giro: number) {
  return normalizarGiro(giro) % 180 ? { ancho: alto, alto: ancho } : { ancho, alto };
}

const MIN_RECORTE = 0.05;

/** Deja el recorte dentro de la hoja y con un tamaño mínimo. */
export function acotarRecorte(r: Rect): Rect {
  const w = Math.min(1, Math.max(MIN_RECORTE, r.w));
  const h = Math.min(1, Math.max(MIN_RECORTE, r.h));
  return { x: Math.min(1 - w, Math.max(0, r.x)), y: Math.min(1 - h, Math.max(0, r.y)), w, h };
}

/** Un recorte que no saca nada no es un recorte. */
export const recorteUtil = (r?: Rect): r is Rect => !!r && (r.x > 0.002 || r.y > 0.002 || r.w < 0.996 || r.h < 0.996);

/**
 * De base a puntos del PDF (sin girar, y hacia arriba), según el giro que ya trae la hoja (/Rotate) y su caja visible.
 * Es la misma vista que arma pdf.js con `rotation: page.rotate`.
 */
export function aPdf(p: Punto, caja: { x: number; y: number; width: number; height: number }, rotacion: number): Punto {
  const { x: x0, y: y0, width: W, height: H } = caja;
  switch (normalizarGiro(rotacion)) {
    case 90:
      return { x: x0 + p.y * W, y: y0 + p.x * H };
    case 180:
      return { x: x0 + (1 - p.x) * W, y: y0 + p.y * H };
    case 270:
      return { x: x0 + (1 - p.y) * W, y: y0 + (1 - p.x) * H };
    default:
      return { x: x0 + p.x * W, y: y0 + (1 - p.y) * H };
  }
}
