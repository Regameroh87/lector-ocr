// Qué papel es, por las palabras impresas (el texto que lee el teléfono, sin internet).
// Se usa para elegir el tipo al escanear desde "Todos" y para avisar si el tipo elegido parece equivocado.
// Decide solo cuando las señales son claras; si no, devuelve null y queda lo que había.

export type Clase = "remito" | "factura";

/** Mayúsculas y sin tildes, para comparar sin depender de cómo salió el OCR. */
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

export function claseDeTexto(texto: string): Clase | null {
  const t = normalizar(texto);
  if (!t.trim()) return null;
  // La leyenda obligatoria de los remitos menciona "factura": se saca antes de buscar esa palabra.
  const noValido = /NO\s+VALIDO\s+COMO\s+FACTURA/.test(t);
  const sinLeyenda = t.replace(/NO\s+VALIDO\s+COMO\s+FACTURA/g, " ");

  let remito = 0;
  if (/\bREMITO\b/.test(t)) remito += 2;
  if (noValido) remito += 3;
  if (/RECIBI\s+CONFORME/.test(t)) remito += 1;

  let factura = 0;
  if (/\bFACTURA\b/.test(sinLeyenda)) factura += 2;
  if (/\bTICKET\b/.test(t)) factura += 2;
  if (/\bC\.?\s?A\.?\s?E\.?\b/.test(t)) factura += 2;
  if (/CONSUMIDOR\s+FINAL/.test(t)) factura += 1;
  if (/\bI\.?V\.?A\.?\b/.test(sinLeyenda) && /\bTOTAL\b/.test(t)) factura += 1;

  if (remito >= 2 && remito > factura) return "remito";
  if (factura >= 3 && factura > remito) return "factura";
  return null;
}
