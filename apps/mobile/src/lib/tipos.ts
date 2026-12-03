// Tipos de la respuesta de /api/extract: vienen de @lector/core, los mismos que usa la web.
export type { Factura } from "@lector/core/schema";
export type { CampoExtraido } from "@lector/core/campos";
export type { Advertencia } from "@lector/core/validate";
export type { EstadoArca, RespuestaExtraccion } from "@lector/core/types";

/** Campo personalizado tal como lo acepta /api/extract. */
export interface CampoPedido {
  nombre: string;
  descripcion: string;
  tipo: "texto" | "numero" | "fecha";
}

/** Plantilla tal como la devuelve /api/plantillas (solo lo que usa la app). */
export interface PlantillaServidor {
  id: string;
  nombre: string;
  tipoDocumento: string;
  descripcion: string;
  fiscal: boolean;
  campos: CampoPedido[];
}

/** Qué tipo de documento eligió el usuario antes de escanear. */
export interface TipoElegido {
  clave: string;
  nombre: string;
  plantilla: { nombre: string; tipoDocumento: string; descripcion: string; fiscal: boolean } | null;
  campos: CampoPedido[];
}
