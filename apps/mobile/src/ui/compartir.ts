// Antes de compartir en PDF: normal o liviano, con lo que pesa cada uno (como CamScanner).
import { pesos, puedeAlivianar, textoPeso, type Peso } from "@/lib/pdf";
import type { Documento } from "@/lib/almacen";
import { elegir } from "./dialogos";

/** Pregunta el peso del PDF. null: cerró sin elegir. Donde no se puede alivianar (iPhone, APK viejo), normal sin preguntar. */
export async function elegirPeso(docs: Documento[]): Promise<Peso | null> {
  if (!puedeAlivianar || !docs.length) return "normal";
  const { normal, liviano } = pesos(docs);
  const n = docs.length;
  return elegir<Peso>(
    n === 1 ? "Compartir PDF" : `Compartir ${n} PDF`,
    [
      { texto: "Normal", detalle: `${textoPeso(normal)} · Como se ve en Papelito, para guardar o imprimir`, icono: "archivo", valor: "normal" },
      { texto: "Liviano", detalle: `Unos ${textoPeso(liviano)} · Menos calidad, para WhatsApp o mail`, icono: "compartir", valor: "liviano" },
    ],
  );
}
