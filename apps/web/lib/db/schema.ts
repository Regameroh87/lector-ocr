import { boolean, index, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { TipoCampoPersonalizado } from "@lector/core/campos";
import type { ConfigColumnas } from "../export";

/** Un dato a extraer de una plantilla (mismo formato que los campos personalizados). */
export interface CampoPlantilla {
  nombre: string;
  descripcion: string;
  tipo: TipoCampoPersonalizado;
}

/** Cuándo usar la plantilla sola, sin elegirla a mano. */
export interface ReglasPlantilla {
  /** CUITs de emisores (solo dígitos) para los que aplica, ej. un proveedor puntual. */
  cuitsEmisor?: string[];
}

/**
 * Plantillas de extracción: "para este tipo de documento, extraé estos datos y exportá estas columnas".
 * Ej.: "Facturas de Proveedor X", "Remitos", "Tickets de combustible".
 */
export const plantillas = pgTable(
  "plantillas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    /** factura, remito, recibo, orden_compra, extracto, otro… (texto libre para no atarse a una lista). */
    tipoDocumento: text("tipo_documento").notNull().default("factura"),
    descripcion: text("descripcion").notNull().default(""),
    /** true = aplica QR, validación de CUIT/CAE y verificación en ARCA (comprobantes fiscales argentinos). */
    fiscal: boolean("fiscal").notNull().default(true),
    campos: jsonb("campos").$type<CampoPlantilla[]>().notNull().default([]),
    columnas: jsonb("columnas").$type<ConfigColumnas | null>(),
    reglas: jsonb("reglas").$type<ReglasPlantilla>().notNull().default({}),
    /** userId de Clerk de quien la creó. */
    creadaPor: text("creada_por").notNull(),
    /** true = la ven y usan todos los usuarios; false = solo quien la creó. */
    compartida: boolean("compartida").notNull().default(true),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
    actualizadaEn: timestamp("actualizada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("plantillas_creada_por_idx").on(t.creadaPor)],
);

export type Plantilla = typeof plantillas.$inferSelect;
export type NuevaPlantilla = typeof plantillas.$inferInsert;

/**
 * Ticket de acceso de ARCA (WSAA), compartido entre todas las instancias del servidor.
 * ARCA entrega un solo ticket vigente (~12 h) por certificado y servicio: si cada instancia
 * pidiera el suyo, la segunda recibiría "El CEE ya posee un TA válido".
 */
export const arcaTickets = pgTable("arca_tickets", {
  /** "<entorno>:<cuit>:<servicio>", ej. "produccion:20123456789:wscdc" */
  clave: text("clave").primaryKey(),
  token: text("token").notNull(),
  sign: text("sign").notNull(),
  expira: timestamp("expira", { withTimezone: true }).notNull(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Cada pedido que usa IA (leer un comprobante o separar páginas), con su costo.
 * De acá salen las lecturas de regalo usadas por cada cuenta y el gasto del mes de las cuentas gratis.
 */
export const lecturas = pgTable(
  "lecturas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** userId de Clerk. */
    usuario: text("usuario").notNull(),
    /** "extract" (un comprobante leído), "segmentar" (separar páginas) o "movimiento" (un audio o texto de Caja). */
    tipo: text("tipo").notNull(),
    /** Plan con el que se hizo: "gratis", "pro" o "admin". */
    plan: text("plan").notNull(),
    costoUsd: numeric("costo_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lecturas_usuario_idx").on(t.usuario, t.creadaEn), index("lecturas_plan_idx").on(t.plan, t.creadaEn)],
);

/**
 * Suscripciones de Mercado Pago creadas desde la web (registro propio: a MP no se le puede preguntar
 * qué suscripciones tiene una cuenta). Sirve para darlas de baja cuando alguien borra su cuenta:
 * el aviso user.deleted de Clerk ya no trae la metadata.
 */
export const suscripcionesMp = pgTable(
  "suscripciones_mp",
  {
    /** id del preapproval de Mercado Pago. */
    preapproval: text("preapproval").primaryKey(),
    /** userId de Clerk. */
    usuario: text("usuario").notNull(),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("suscripciones_mp_usuario_idx").on(t.usuario)],
);

/**
 * Ajustes globales de la app, uno por clave (p. ej. "modelo": el modelo de lectura de todas las cuentas).
 * Los cambia un admin desde Configuración.
 */
export const ajustes = pgTable("ajustes", {
  clave: text("clave").primaryKey(),
  valor: jsonb("valor").notNull(),
  /** userId de Clerk de quien lo cambió por última vez. */
  actualizadoPor: text("actualizado_por"),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * "Usar el teléfono": una conexión entre la compu (que muestra el QR) y un teléfono. Dura pocos minutos
 * y se borra con todo lo que tenga al cerrarla, al vencer o cuando la compu arma otra.
 */
export const pasarSesiones = pgTable(
  "pasar_sesiones",
  {
    codigo: text("codigo").primaryKey(),
    expira: timestamp("expira", { withTimezone: true }).notNull(),
    /** Cuándo abrió el link el teléfono (para que la compu muestre "Teléfono conectado"). */
    conectado: timestamp("conectado", { withTimezone: true }),
    /** Hash de la IP que la creó, para frenar abusos (no se guarda la IP). */
    ip: text("ip").notNull(),
    /** Bytes cifrados recibidos en total (tope MAX_BYTES_SESION). */
    bytes: integer("bytes").notNull().default(0),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pasar_sesiones_ip_idx").on(t.ip, t.creadaEn), index("pasar_sesiones_expira_idx").on(t.expira)],
);

/**
 * Los pedazos de archivo que mandó el teléfono, cifrados con una clave que el servidor no conoce. Se borran
 * apenas la compu los retira.
 */
export const pasarPartes = pgTable(
  "pasar_partes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codigo: text("codigo")
      .notNull()
      .references(() => pasarSesiones.codigo, { onDelete: "cascade" }),
    archivo: text("archivo").notNull(),
    parte: integer("parte").notNull(),
    total: integer("total").notNull(),
    /** Nombre, tipo y tamaño, cifrados (solo en la parte 0). */
    meta: text("meta"),
    /** base64 del pedazo cifrado. */
    datos: text("datos").notNull(),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pasar_partes_codigo_idx").on(t.codigo, t.creadaEn)],
);
