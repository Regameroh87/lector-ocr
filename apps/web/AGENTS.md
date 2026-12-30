<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Lector OCR

App web para extraer datos de facturas y otros documentos (PDF o imagen) y exportarlos a Excel/CSV. Pensada para comprobantes argentinos (AFIP/ARCA), pero con plantillas sirve para remitos, recibos, etc. Toda la interfaz, los mensajes y los comentarios van en **español rioplatense** (vos, "subí", "elegí").

## Stack

- Next.js 16 (App Router, Turbopack) con `cacheComponents` y `partialPrefetching`. El middleware se llama `proxy.ts`.
- AI SDK 7 (`generateText` + `Output.object` / `Output.json`) vía OpenRouter; modelos en `lib/models.ts`. El modelo de lectura es uno para todas las cuentas (web y teléfono): lo elige un admin en Configuración y se guarda en Neon (tabla `ajustes`, `lib/modelo-global.ts`). El servidor ignora el `modelo` que mande el cliente; solo un admin puede pedir otro por comprobante (`modeloAdmin`).
- Zod 4. Tailwind 4. lucide-react.
- Clerk (`@clerk/nextjs` 7, en español) para login; Neon Postgres con Drizzle para datos.
- En el navegador: pdfjs-dist, jsQR y `BarcodeDetector`; exceljs para exportar.
- Deploy en Vercel (proyecto `lector-ocr`). Node >= 22.

## Comandos

- `npm run dev`: servidor local en :3000
- `npm test`: Vitest (`tests/`)
- `npx tsc --noEmit -p .` y `npm run lint`: correr ambos antes de dar algo por terminado
- `npm run build`: build de producción (con `cacheComponents` encuentra errores de Suspense que el dev no muestra)
- `npm run db:generate` y luego `npm run db:migrate`: migraciones de Drizzle (`drizzle/`); usan `DATABASE_URL_UNPOOLED` de `.env.local`

## Mapa del código

Esta app es `apps/web` del monorepo (ver el `AGENTS.md` de la raíz). El esquema de extracción (`schema`), los tipos de la respuesta (`types`), `qr`, `segmentar`, `validate`, `campos` y `afip-codigos` viven en `packages/core` y se importan como `@lector/core/<módulo>`: la app móvil usa los mismos.


- `app/ui/App.tsx`: pantalla principal (subir, cola de extracción, selector de plantilla, exportar). `PanelDatos.tsx` es el panel de la derecha y `comun.ts` define el tipo `Fila`.
- `lib/client/preprocess.ts`: render de páginas, capa de texto y lectura de QR (detector nativo → jsQR en grilla → re-render en alta resolución). Solo acepta QR de ARCA.
- `@lector/core/segmentar` + `lib/client/separar.ts` + `app/api/segmentar`: separar un PDF con varios comprobantes (firma pto. vta.-número/CAE, ORIGINAL/DUPLICADO, "pág. n de m").
- `app/api/extract/route.ts` + `lib/extract.ts`: extracción con el modelo. Orden: QR → corrección de CUIT con el texto del PDF → validación → ARCA.
- `app/api/remito` + `lib/remito.ts` + `@lector/core/remito`: remitos (tipo Remito en la app, plantilla de tipo remito en la web) para controlar stock: todas las páginas (hasta 50), solo código/descripción/cantidad, sumados por código; una lectura cada 5 páginas. Con texto en el PDF se manda el texto (`lib/pdf-texto.ts` en el servidor, `@lector/core/texto-pdf`); escaneado, imágenes de a 5. Modelo barato aparte: `REMITO_MODEL` (por defecto GPT-6 Luna).
- `app/api/movimientos` + `lib/movimientos.ts` + `@lector/core/movimientos`: Caja de la app móvil (la web no la tiene). Entiende un audio o un texto con gastos e ingresos y no guarda nada. Modelo aparte, tiene que aceptar audio: `MOVIMIENTOS_MODEL` (de `MODELOS_AUDIO`). En el cupo es el tipo "movimiento", con tope diario propio. Comparar modelos: `npm run bench:caja`.
- `@lector/core/validate`: validación de CUIT/importes y `corregirCuitsConTexto`. `@lector/core/qr`: parseo del QR fiscal.
- `@lector/core/campos`: campos personalizados (van en `factura.extras`). `lib/export.ts`: catálogo de columnas y `ConfigColumnas`.
- `lib/plantillas.ts` (validación y textos, cliente y servidor), `lib/db/plantillas.ts` (consultas), `app/plantillas/` (pantallas y acciones).
- `lib/arca/`: WSAA + WSCDC (constatación). El ticket de WSAA se comparte entre instancias en Neon (`arca_tickets`, `lib/arca/tickets-db.ts`): ARCA da uno solo vigente por certificado. Ver `docs/arca-certificado.md`.
- `lib/auth/`: acceso, todo desde la metadata pública de Clerk. Orden: admin (`admin: true`) > bloqueado (`acceso: "bloqueado"`, desde /admin) > entra cualquiera con sesión. Para cerrar la app se usa la lista de permitidos de Clerk, no código. `proxy.ts` filtra todo; `exigirAcceso()`, `exigirAdmin()` y `usuarioConAcceso()` son la segunda barrera.
- Cobros: Pro se paga en el teléfono (RevenueCat, `app/api/revenuecat` → `publicMetadata.pro`) o en la web con Mercado Pago (`app/planes/`, `lib/mercadopago.ts`, webhook `app/api/mercadopago` → `publicMetadata.proWeb`; tabla `suscripciones_mp` para darlas de baja al borrar la cuenta). `planDe()` en `lib/planes.ts` junta los dos con el regalo de /admin.
- `app/admin/`: panel de usuarios. `app/configuracion/`: extracción y ARCA (localStorage, `lib/client/preferencias.ts`) y la lista de plantillas. Los campos personalizados y las columnas solo existen en plantillas; lo que quedaba de la Configuración vieja pasa a la plantilla "Mis campos" (`lib/client/pasar-a-plantilla.ts`).

## Reglas

- Antes de escribir código de Next, leer la guía correspondiente en `node_modules/next/dist/docs/`.
- Con `cacheComponents`, todo lo que lee la sesión, `params`, cookies o la base va dentro de `<Suspense>`. Las pantallas siguen el patrón de `app/admin/page.tsx`.
- En las acciones de servidor, llamar a `refresh()` de `next/cache` después de escribir.
- La base se abre recién cuando se usa (`getDb()`), nunca al importar. Para cambiar el esquema, editar `lib/db/schema.ts` y generar una migración; nunca escribir SQL a mano contra la base.
- Los archivos que suben los usuarios no se guardan en ningún lado; se procesan en el navegador y en la request.
- No subir nunca `.env.local`, `certs/` ni claves. No mostrar valores de variables de entorno.
- Las pantallas siguen el estilo existente: zinc, `bg-[#fbfbfa]`, tarjetas `rounded-xl ring-1 ring-zinc-200`, `EncabezadoPagina`, `Seccion` y `Opcion` de `app/ui/Formulario.tsx`.
- En los tests, usar imports relativos (Vitest no resuelve `@/` en algunos módulos de `lib/client`).

## Pendientes conocidos

- Rotar la contraseña de Neon (quedó expuesta) y actualizar `.env.local` y Vercel.
- Clerk sigue en instancia de desarrollo: producción necesita dominio propio (`clerk deploy`) y cambiar las claves en Vercel.
