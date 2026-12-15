import type { PlantillaServidor, TipoElegido } from "./tipos";

// Tipos que vienen con la app. Las plantillas del servidor se suman a estos.

/** Un papel cualquiera: se guarda, se comparte y se imprime, pero no se leen datos. */
export const TIPO_DOCUMENTO: TipoElegido = {
  clave: "documento",
  nombre: "Documento",
  plantilla: null,
  campos: [],
};

export const TIPO_FACTURA: TipoElegido = {
  clave: "factura",
  nombre: "Factura / ticket",
  plantilla: null,
  campos: [],
};

export const TIPO_REMITO: TipoElegido = {
  clave: "remito",
  nombre: "Remito",
  plantilla: {
    nombre: "Remito",
    tipoDocumento: "remito",
    descripcion:
      "Remito de entrega de mercadería, o factura usada como remito para controlar stock.",
    fiscal: false,
  },
  // Se leen solo los artículos (código, descripción y cantidad) de todas las hojas: ver leerRemito en procesar.ts.
  campos: [],
};

export const TIPOS_FIJOS = [TIPO_DOCUMENTO, TIPO_FACTURA, TIPO_REMITO];

/** Si a este tipo se le pueden leer datos (todo menos Documento). */
export function seLee(tipo: TipoElegido): boolean {
  return tipo.clave !== TIPO_DOCUMENTO.clave;
}

export function esFactura(tipo: TipoElegido): boolean {
  return tipo.clave === TIPO_FACTURA.clave;
}

export function tipoDePlantilla(p: PlantillaServidor): TipoElegido {
  return {
    clave: `plantilla:${p.id}`,
    nombre: p.nombre,
    plantilla: { nombre: p.nombre, tipoDocumento: p.tipoDocumento, descripcion: p.descripcion, fiscal: p.fiscal },
    campos: p.campos.map(({ nombre, descripcion, tipo }) => ({ nombre, descripcion, tipo })),
  };
}
