import type { Factura } from "./schema";
import type { QrFiscal } from "./qr";
import type { Advertencia } from "./validate";
import type { CampoExtraido } from "./campos";

/** Resultado de la constatación en ARCA (la consulta en sí vive en la web: lib/arca/). */
export type EstadoArca =
  | { estado: "valido"; detalle: string[] }
  | { estado: "rechazado"; detalle: string[] }
  | { estado: "no_verificable"; detalle: string[] }
  | { estado: "pendiente"; detalle: string[] }
  | { estado: "error"; detalle: string[] }
  | { estado: "desactivado"; detalle: string[] };

/** Cómo se leyó. A quien no es admin el servidor le manda modelo "" y tokens/costo en null. */
export interface Uso {
  modelo: string;
  ms: number;
  inputTokens: number | null;
  outputTokens: number | null;
  costoUsd: number | null;
  intentos: number;
  modo?: "estricto" | "json";
}

export interface RespuestaExtraccion {
  /** Factura final (con datos del QR aplicados si había QR). */
  factura: Factura;
  /** Lo que leyó el modelo, sin correcciones. */
  facturaModelo: Factura;
  qr: QrFiscal | null;
  /** Campos personalizados pedidos en esta extracción (valores en factura.extras). */
  campos: CampoExtraido[];
  advertencias: Advertencia[];
  arca: EstadoArca;
  uso: Uso;
}

/** Estado de la integración con ARCA en el servidor (GET /api/arca). */
export interface EstadoServidorArca {
  habilitada: boolean; // ARCA_ENABLED != false
  configurada: boolean; // hay certificado, clave y CUIT
  entorno: "homologacion" | "produccion" | null;
  error?: string;
}
