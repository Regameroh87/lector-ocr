# Papelito (monorepo)

La app se llama **Papelito** (antes Lector OCR). Ese es el nombre que ve el usuario en la web y en el teléfono. Los identificadores internos (`lector-ocr`, `@lector/core`, `com.lectorocr.mobile`, el esquema `lectorocr` y el dominio de Vercel) quedan como están: cambiarlos rompe los builds y las instalaciones.

Extracción de datos de facturas, tickets, remitos y otros comprobantes argentinos. Toda la interfaz, los mensajes y los comentarios van en **español rioplatense**.

## Estructura

- `apps/web`: app web en Next.js 16 (Vercel). Tiene la API que usan las dos apps: `/api/extract`, `/api/segmentar`, `/api/remito`, `/api/movimientos`, `/api/plantillas`, `/api/arca`. Ver `apps/web/AGENTS.md`.
- `apps/mobile`: app en Expo (iOS/Android). Escanea, llama a la API de la web y guarda los resultados en el teléfono. Ver `apps/mobile/AGENTS.md`.
- `packages/core` (`@lector/core`): lo que comparten las dos: esquema de extracción (`schema`), tipos de la respuesta (`types`), QR fiscal (`qr`), separación de comprobantes (`segmentar`), validaciones (`validate`), campos personalizados (`campos`), remitos para controlar stock (`remito`, `texto-pdf`), gastos e ingresos de Caja (`movimientos`) y códigos AFIP. Se importa como `@lector/core/<módulo>`; se publica como TypeScript sin compilar (Turbopack y Metro lo transpilan).

Si cambia el esquema o la respuesta de `/api/extract`, se cambia en `packages/core` y tanto la web como la app lo ven al typecheckear.

## Comandos (desde la raíz)

- `npm install`: instala todo (un solo `node_modules` y un solo `package-lock.json`). No instalar dentro de `apps/*`.
- `npm run dev:web` / `npm run dev:mobile` / `npm run ios`
- `npm test`, `npm run typecheck`, `npm run lint`: correr antes de dar algo por terminado.
- Para agregar una dependencia: `npm install <pkg> -w web`, o `cd apps/mobile && npx expo install <pkg>`.

## Reglas

- `packages/core` no puede usar APIs de Node ni del DOM que no existan en React Native (nada de `Buffer`, `fs`, `document`). Si algo es solo del servidor, va en `apps/web/lib`.
- Las variables de entorno van en el `.env.local` de cada app (ver sus `.env.example`). No subir `.env.local`, `certs/` ni claves.
- Git: trabajar siempre directo en `main`. No crear ramas ni abrir PRs (hay un solo desarrollador). Commitear y pushear solo cuando el usuario lo pida.
