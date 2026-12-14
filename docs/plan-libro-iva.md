# Plan: Libro IVA Digital de compras (extra para contadores)

Estado: **en pausa** (armado el 2026-12-13, se retoma más adelante).

## Objetivo

Que un contador o estudio exporte, por cliente (CUIT receptor) y por período (mes), los dos TXT que importa ARCA en el Libro IVA Digital (RG 4597):

- `LIBRO_IVA_DIGITAL_COMPRAS_CBTE.txt`: una línea por comprobante.
- `LIBRO_IVA_DIGITAL_COMPRAS_ALICUOTAS.txt`: una línea por alícuota de IVA de cada comprobante.

Los comprobantes se acumulan durante el mes, desde el teléfono y desde la web, así que hace falta **sincronizar**.

## Decisiones tomadas

- Es un extra para contadores; la app sigue siendo para todos. Va en un plan pago (ver "Decisiones pendientes").
- Se sincroniza **solo el JSON extraído** de cada comprobante. Fotos y PDF no se suben: siguen en el teléfono, y en la web no se guardan.
- La fuente de verdad es Neon. Conflictos: gana la última edición (`actualizadoEn`).
- Orden de trabajo: 1) generador de TXT en core, 2) sincronización, 3) pantalla en la web, 4) pantalla en el teléfono.

## Decisiones pendientes (preguntar de a una)

1. ¿Sincronizan solo las cuentas pagas o también las gratis? (Recomendado: solo pagas, así el plan gratis no cuesta plata.)
2. ¿Libro IVA dentro de Pro o en un plan Contador aparte (US$ 9,99+)? Implica producto nuevo en RevenueCat, App Store y Play.
3. ¿Hace falta el Libro IVA de **ventas** también, o solo compras?
4. Comprobantes de importación (despachos): ¿se dejan afuera en la primera versión? (Recomendado: sí.)
5. ¿Qué hacer con tickets y comprobantes sin CUIT del emisor o sin letra? (Recomendado: excluirlos del TXT y listarlos como "no van al libro".)

## Etapa 1: esquema y generador en `packages/core`

### Esquema (`packages/core/src/schema.ts`)

Hoy `percepciones` es un solo número. El TXT de compras lo pide separado:

- `percepcionesIva`
- `percepcionesNacionales` (otros impuestos nacionales)
- `percepcionesIibb`
- `percepcionesMunicipales`
- `impuestosInternos`

Mantener `percepciones` como suma (lo usan `validate.ts`, `apps/web/lib/export.ts`, `PanelDatos.tsx`, `apps/mobile/src/lib/exportar.ts` y `datos/[id].tsx`) para no romper lecturas viejas guardadas en teléfonos. Las nuevas columnas son `nullable`: lo leído antes queda con todo en `percepciones` y el generador lo vuelca a "otros" o lo marca como dudoso (decidir).

Ajustar el prompt de extracción en `apps/web/lib/extract.ts` para que separe percepciones por tipo, y sumar casos al test de `validate`.

### Generador (`packages/core/src/libro-iva.ts`, nuevo)

- Sin APIs de Node ni DOM (corre también en React Native): arma strings, no escribe archivos.
- `generarLibroIvaCompras(facturas, { periodo, cuitReceptor })` → `{ cbte: string, alicuotas: string, excluidos: { id, motivo }[] }`.
- Formato de ancho fijo, campos numéricos con ceros a la izquierda, importes sin separador con 2 decimales implícitos, texto con espacios a la derecha, líneas con CRLF.
- Reusar `codigoTipoAfip()` de `afip-codigos.ts`. Agregar tabla de códigos de alícuota de ARCA (0% = 3, 10,5% = 4, 21% = 5, 27% = 6, 5% = 8, 2,5% = 9) y de moneda (ARS → `PES`, USD → `DOL`, etc.).
- Tipo de documento del vendedor: 80 (CUIT) cuando hay 11 dígitos válidos.
- Comprobantes B/C: no llevan registro en ALICUOTAS y "cantidad de alícuotas" va en 0 (verificar regla exacta).
- Notas de crédito: importes positivos (el tipo de comprobante indica el signo).

**Antes de codear: bajar el diseño de registro oficial de ARCA** (RG 4597, "Libro IVA Digital – Diseño de registros") y copiar posiciones y largos de cada campo desde ahí, no de memoria. Armar los tests con un TXT de ejemplo que importe bien en ARCA.

Tests en `packages/core` (Vitest): factura A con dos alícuotas, factura B, nota de crédito, moneda extranjera con cotización, comprobante excluido.

## Etapa 2: sincronización

### Base (Neon, `apps/web/lib/db/schema.ts` + migración con Drizzle)

Tabla `comprobantes`:

- `id` (el mismo id que genera el teléfono, `nuevoId()` de `almacen.ts`, o uno nuevo en la web)
- `usuario` (userId de Clerk)
- `factura` (jsonb: la `Factura` de `@lector/core/schema`)
- `cuitReceptor`, `fechaEmision`, `periodo` (YYYY-MM) como columnas para filtrar
- `actualizadoEn`, `borradoEn` (borrado lógico para que el borrado viaje entre dispositivos)
- Índices por `(usuario, cuitReceptor, periodo)` y `(usuario, actualizadoEn)`

### API (`apps/web/app/api/comprobantes`)

- `GET ?desde=<actualizadoEn>`: cambios desde la última sincronización.
- `POST`: subir lote de altas/cambios/borrados. Gana el `actualizadoEn` más nuevo.
- Protegido con Clerk + plan (según decisión pendiente 1).

### Teléfono (`apps/mobile/src/lib/almacen.ts`)

- Sumar `actualizadoEn` y `sincronizadoEn` a `Documento`.
- Al leer o editar un comprobante: marcarlo para subir. Cola que reintenta cuando hay conexión.
- Al abrir la app y al volver al frente: bajar cambios.
- Lo bajado de la web crea un `Documento` sin páginas (solo datos).

### Web

- Lo que se extrae en `app/ui/App.tsx` se guarda en `comprobantes` (si el plan lo permite).
- Pantalla para ver lo guardado filtrando por cliente y período.

### Legal y borrado

- Actualizar `apps/web/app/legal/privacidad/page.tsx`: ahora se guardan los datos extraídos (no las imágenes) de las cuentas que sincronizan.
- `apps/web/app/api/clerk/route.ts`: borrar también `comprobantes` al eliminar la cuenta.

## Etapa 3: pantalla Libro IVA en la web

- Elegir cliente (CUIT receptor, con razón social) y período.
- Resumen: cantidad de comprobantes, totales por alícuota, percepciones, total; lista de excluidos con el motivo y link para corregirlos.
- Botón "Descargar TXT" (los dos archivos, en un zip o por separado).
- Diseño con impeccable, mismo estilo que el resto de la web.

## Etapa 4: teléfono

- Misma pantalla, adaptada. Compartir los TXT con la hoja de compartir del sistema.
- Va en un build nuevo si cambian dependencias nativas; si no, por OTA (probar por USB antes).

## Antes de dar algo por terminado

`npm test`, `npm run typecheck`, `npm run lint` desde la raíz, y `npm run build` en la web.
