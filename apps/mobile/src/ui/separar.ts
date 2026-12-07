// La pregunta de cómo separar un documento de varias hojas: desde el menú del documento y desde
// la barra de elegir de la lista.
import { elegir } from "./dialogos";

export type ComoSeparar = "cada" | "auto" | "elegir";

/** null: cerró sin elegir. */
export function preguntarSeparacion(hojas: number, conCuenta: boolean): Promise<ComoSeparar | null> {
  return elegir<ComoSeparar>(
    `Separar ${hojas} hojas`,
    [
      { texto: "Una por hoja", detalle: `Quedan ${hojas} documentos`, icono: "fotos", valor: "cada" },
      { texto: "Separar sola", detalle: conCuenta ? "Papelito lee las hojas y ve dónde empieza cada comprobante" : "Papelito lee las hojas en el teléfono y ve dónde empieza cada comprobante", icono: "leer", valor: "auto" },
      { texto: "Elegir hojas", detalle: "Las que elijas pasan a otro documento", icono: "todos", valor: "elegir" },
    ],
    "Los datos leídos se borran: cada parte es otro papel.",
  );
}
