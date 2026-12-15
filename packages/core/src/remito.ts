// Lectura de remitos para controlar stock (también facturas usadas como remito): se leen TODAS las páginas,
// pero solo código, descripción y cantidad, y las cantidades se suman por código.
// Lo usan el servidor (/api/remito), la web y la app.
import { z } from "zod";
import type { Factura } from "./schema";
import type { RespuestaExtraccion, Uso } from "./types";

/** Más de esto, que lo separen: cada página cuesta. */
export const MAX_PAGINAS_REMITO = 50;
/** Cada tanto de páginas descuenta una lectura del cupo (lo mismo que acepta una factura). */
export const PAGINAS_POR_LECTURA = 5;

/** Lecturas que descuenta un remito de `paginas` páginas. */
export function lecturasDeRemito(paginas: number): number {
  return Math.max(1, Math.ceil(paginas / PAGINAS_POR_LECTURA));
}

export const ItemRemito = z.object({
  codigo: z.string().nullable().describe("Código del artículo tal como figura en la línea (part number, código interno, EAN); null si la línea no tiene"),
  descripcion: z.string().describe("Descripción del artículo, sin el código"),
  cantidad: z.number().nullable().describe("Cantidad de la línea como número (formato argentino: «6,000» es 6 y «1.250,5» es 1250.5); null si no figura"),
});
export type ItemRemito = z.infer<typeof ItemRemito>;

/** Lo que se le pide al modelo. */
export const LecturaRemito = z.object({ items: z.array(ItemRemito) });

/** Lo que devuelve POST /api/remito. */
export type RespuestaRemito =
  | {
      escaneado?: false;
      /** Ítems de lo que se mandó en este pedido, ya sumados por código. */
      items: ItemRemito[];
      /** Páginas leídas en este pedido. */
      paginas: number;
      /** Lecturas que descontó este pedido. */
      lecturas: number;
      uso: Uso;
    }
  /** Se mandó el PDF, pero no trae texto (escaneado): hay que mandar las páginas como imágenes. */
  | { escaneado: true; paginas: number };

/** Deja el código comparable: sin espacios ni guiones, en mayúsculas y, si es numérico, sin ceros a la izquierda
 * (así un UPC-A de 12 dígitos coincide con el mismo producto escrito como EAN-13). */
export function normalizarCodigo(codigo: string): string {
  const s = codigo.toUpperCase().replace(/[\s\-./]/g, "");
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
}

const claveDe = (it: ItemRemito) =>
  it.codigo?.trim() ? `c:${normalizarCodigo(it.codigo)}` : `d:${it.descripcion.trim().toUpperCase().replace(/\s+/g, " ")}`;

/**
 * El contador: suma las cantidades de las líneas con el mismo código (o, sin código, con la misma descripción),
 * en el orden en que aparecen por primera vez. Una línea sin cantidad no suma, pero el artículo queda en la lista.
 */
export function acumularItems(...listas: ItemRemito[][]): ItemRemito[] {
  const porClave = new Map<string, ItemRemito>();
  for (const it of listas.flat()) {
    const descripcion = it.descripcion.trim();
    const codigo = it.codigo?.trim() || null;
    if (!codigo && !descripcion) continue;
    const k = claveDe({ ...it, descripcion });
    const previo = porClave.get(k);
    if (!previo) porClave.set(k, { codigo, descripcion, cantidad: it.cantidad });
    else if (it.cantidad != null) previo.cantidad = (previo.cantidad ?? 0) + it.cantidad;
  }
  // Sin arrastrar error de coma flotante (0,1 + 0,2).
  return [...porClave.values()].map((it) => ({ ...it, cantidad: it.cantidad == null ? null : Math.round(it.cantidad * 1000) / 1000 }));
}

/** Unidades en total (las líneas sin cantidad no suman). */
export const totalUnidades = (items: ItemRemito[]) => Math.round(items.reduce((s, it) => s + (it.cantidad ?? 0), 0) * 1000) / 1000;

/**
 * El remito leído con la forma de una lectura común, para guardarlo y mostrarlo igual que el resto
 * (el control de recepción, la lista y el Excel leen `factura.items`). Fuera de los ítems, todo queda vacío.
 */
export function respuestaDeRemito(items: ItemRemito[], uso: Uso): RespuestaExtraccion {
  const factura: Factura = {
    esComprobante: true,
    documento: "Remito",
    datos: [],
    tipoDocumento: "otro",
    letra: null,
    codigoTipoAfip: null,
    puntoVenta: null,
    numero: null,
    fechaEmision: null,
    pais: null,
    moneda: null,
    cotizacion: null,
    emisor: { razonSocial: null, idFiscal: null, condicionIva: null },
    receptor: { razonSocial: null, idFiscal: null, condicionIva: null },
    netoGravado: null,
    noGravado: null,
    exento: null,
    iva: [],
    percepciones: null,
    otrosTributos: null,
    total: null,
    cae: null,
    caeVencimiento: null,
    items: items.map((it) => ({ codigo: it.codigo, descripcion: it.descripcion, cantidad: it.cantidad, precioUnitario: null, subtotal: null })),
    camposDudosos: [],
    notas: null,
  };
  return {
    factura,
    facturaModelo: factura,
    qr: null,
    campos: [],
    advertencias: [],
    arca: { estado: "desactivado", detalle: ["Remito: se leen solo los artículos y las cantidades"] },
    uso,
  };
}

/** ¿Es una lectura de solo artículos (sin número, fecha, emisor ni CAE)? Los remitos leídos antes sí traían esos datos. */
export function soloArticulos(f: Pick<Factura, "numero" | "fechaEmision" | "cae" | "emisor" | "receptor">): boolean {
  return f.numero == null && f.fechaEmision == null && f.cae == null && !f.emisor.razonSocial && !f.emisor.idFiscal && !f.receptor.razonSocial;
}

/** Suma el uso de varios pedidos (un remito escaneado se lee en tandas). */
export function sumarUso(a: Uso | null, b: Uso): Uso {
  if (!a) return b;
  const suma = (x: number | null, y: number | null) => (x == null || y == null ? null : x + y);
  return {
    modelo: b.modelo || a.modelo,
    ms: a.ms + b.ms,
    inputTokens: suma(a.inputTokens, b.inputTokens),
    outputTokens: suma(a.outputTokens, b.outputTokens),
    costoUsd: suma(a.costoUsd, b.costoUsd),
    intentos: a.intentos + b.intentos,
    modo: b.modo ?? a.modo,
  };
}
