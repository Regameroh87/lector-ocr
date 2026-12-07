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
      "Remito de entrega de mercadería. Cada producto va en items con su cantidad y, en codigo, el código del artículo tal como figura en la línea (código de barras, EAN o código interno), sin precios si no figuran. El emisor es quien entrega y el receptor quien recibe.",
    fiscal: false,
  },
  campos: [
    { nombre: "Número de remito", descripcion: "Número completo tal como figura, ej. 0001-00012345", tipo: "texto" },
    { nombre: "Fecha", descripcion: "Fecha del remito", tipo: "fecha" },
    { nombre: "Domicilio de entrega", descripcion: "Dirección donde se entrega la mercadería", tipo: "texto" },
    { nombre: "Transportista", descripcion: "Empresa o persona que transporta", tipo: "texto" },
    { nombre: "Orden de compra", descripcion: "Número de orden de compra si figura", tipo: "texto" },
    { nombre: "Factura asociada", descripcion: "Número de factura relacionada si figura", tipo: "texto" },
    { nombre: "Bultos", descripcion: "Cantidad total de bultos", tipo: "numero" },
    { nombre: "Firma de recepción", descripcion: "Sí si hay firma o aclaración de quien recibió, No si no hay", tipo: "texto" },
  ],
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
