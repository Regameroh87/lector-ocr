// La capa de texto de un PDF ordenada en renglones. La arman el navegador (web) y el servidor (PDF que manda la app)
// con pdf.js; acá solo la lógica, sin pdf.js, para que sirva en los dos.

/** Un pedazo de texto con su posición en la hoja (lo que devuelve pdf.js). */
export interface Trozo {
  str: string;
  x: number;
  y: number;
  alto: number;
}

/**
 * Arma los renglones de la hoja: junta los trozos que están a la misma altura y los ordena de izquierda a derecha.
 * pdf.js los da en el orden en que el programa los escribió, que en una tabla suele no ser el de lectura.
 */
export function renglones(trozos: Trozo[]): string {
  const conTexto = trozos.filter((t) => t.str.trim());
  // De arriba hacia abajo (en PDF la y crece hacia arriba).
  conTexto.sort((a, b) => b.y - a.y || a.x - b.x);
  const filas: { y: number; tol: number; trozos: Trozo[] }[] = [];
  for (const t of conTexto) {
    const fila = filas.find((f) => Math.abs(f.y - t.y) <= f.tol);
    if (fila) fila.trozos.push(t);
    else filas.push({ y: t.y, tol: Math.max(2, (t.alto || 8) * 0.4), trozos: [t] });
  }
  return filas
    .map((f) =>
      f.trozos
        .sort((a, b) => a.x - b.x)
        .map((t) => t.str.trim())
        .join("  "),
    )
    .join("\n");
}

/**
 * ¿El PDF trae texto de verdad? Si alguna hoja casi no tiene (una hoja escaneada metida en el medio),
 * se lee todo por imágenes: con el texto solo, esa hoja se perdería.
 */
export function tieneTexto(textos: string[]): boolean {
  return textos.length > 0 && textos.every((t) => t.replace(/\s/g, "").length >= 40);
}
