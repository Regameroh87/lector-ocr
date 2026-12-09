import type { EstadoArca } from "@/lib/tipos";
import { libreta as L } from "./estilos";

/** Lo que dijo ARCA, como palabra en su color (no como pastilla). Lo usan el detalle y los datos del documento. */
export const ESTADO_ARCA: Record<EstadoArca["estado"], { txt: string; color: string } | null> = {
  valido: { txt: "Verificada", color: L.ok },
  rechazado: { txt: "La rechazó", color: L.error },
  error: { txt: "No respondió", color: L.aviso },
  pendiente: { txt: "Pendiente", color: L.lapiz },
  no_verificable: { txt: "No verificable", color: L.lapiz },
  desactivado: null,
};
