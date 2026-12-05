This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

# Lector OCR (app móvil)

App de escaneo de facturas, tickets y remitos. Es `apps/mobile` del monorepo y el cliente móvil de `apps/web` (Next.js): la extracción, la separación de documentos, la verificación en ARCA y las plantillas viven allá; esta app escanea, manda las páginas a su API y guarda los resultados en el teléfono. Toda la interfaz va en **español rioplatense**.

## Cómo funciona

- Login con Clerk (`@clerk/expo` + `AuthView` nativo), misma instancia y usuarios que la web. Las llamadas llevan `Authorization: Bearer <getToken()>`; el `proxy.ts` de la web las acepta.
- Escanear es solo escanear: el documento queda en estado `escaneado` (las fotos, sin datos) y se puede compartir en PDF o imprimir. Los datos se leen con el modelo recién cuando hacen falta: "Leer datos" en el documento, o al armar el Excel/CSV desde la lista (lee los elegidos que falten y exporta los que salieron bien).
- Inicio (`src/app/index.tsx`): "Escanear" abre el escáner nativo directo (`react-native-document-scanner-plugin`: VisionKit / ML Kit) y "Fotos" la galería. No hay pantalla intermedia. Con varias hojas pregunta una vez cómo repartirlas (un documento, una por hoja o separar sola, que usa internet). Si queda un documento, lo abre.
- El tipo (Factura/ticket por defecto, Remito o una plantilla del servidor, `src/lib/usar-tipos.ts`) se elige en la pantalla del documento, antes de "Leer datos".
- `src/lib/procesar.ts`: achica páginas (1600 px, JPG 0.7), lee el QR fiscal con `scanFromURLAsync`, separa documentos (`auto` usa `/api/segmentar` + `@lector/core/segmentar`). `leer()` / `leerYEsperar()` extraen de a uno con `/api/extract` (máx. 5 páginas: primeras 3 + últimas 2).
- `src/lib/pdf.ts`: PDF A4 con una foto por página (`expo-print`, fotos en base64) para compartir o imprimir.
- `src/lib/almacen.ts`: documentos en `documentos.json` y páginas en `paginas/` (expo-file-system). Nada se guarda en el servidor.
- `src/lib/tipos-documento.ts`: el Remito es una plantilla fija (no fiscal) con campos propios; se manda como `plantilla` + `campos`.
- `src/lib/exportar.ts`: Excel (`.xlsx` armado a mano con `fflate`: hoja Comprobantes + hoja Ítems, fechas e importes como números) y CSV con `;` y coma decimal (para importar en sistemas contables). Se comparten con expo-sharing.
- `@lector/core` (`packages/core`): QR fiscal, separación y los tipos de la respuesta de `/api/extract`, compartidos con la web. `src/lib/tipos.ts` los reexporta.

## Correr

- **El dueño usa Android y compila siempre en local (nada de EAS Build en la nube, tarda mucho). No conecta el teléfono: compila un APK y se lo manda por WhatsApp.** No sugerir comandos de iOS, `eas build` sin `--local` ni nada que pida el teléfono conectado.
  - APK de release (anda solo, API de producción, canal `preview`): `npx expo prebuild --platform android --clean && cd android && ./gradlew assembleRelease`. Queda en `android/app/build/outputs/apk/release/app-release.apk`. Hace falta `--clean` cuando cambian librerías nativas, `app.json` o los íconos.
  - El APK sale firmado con la clave de debug de la plantilla: sirve para instalarlo a mano, no para Play Store.
  - Las builds locales no leen `eas.json`: el canal de EAS Update sale de `updates.requestHeaders` en `app.json`.
- `.env.local`: `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` (la misma de la web) y `EXPO_PUBLIC_API_URL` (por defecto `http://localhost:3000`; en un celular real, la IP de la Mac o la URL de Vercel).
- Levantar la web: `npm run dev:web` desde la raíz del monorepo.
- `npm install` siempre desde la raíz. `npx expo run:ios` desde `apps/mobile` (dev build; necesita `LANG=en_US.UTF-8` para CocoaPods). No anda en Expo Go.
- El simulador no tiene cámara: usar "Elegir fotos".

## Actualizaciones por aire (EAS Update)

- Proyecto de EAS: `@regamero87/lector-ocr-mobile`. Cada perfil de `eas.json` tiene su canal (`development`, `preview`, `production`).
- Cambios solo de JS o imágenes: `npx eas-cli@latest update --channel preview --message "…"` desde `apps/mobile`. La app la baja al abrirse y la aplica en la próxima apertura.
- `runtimeVersion` usa la política `fingerprint`: si cambia algo nativo (una librería con código nativo, `app.json`, plugins), la huella cambia y la actualización no le llega a los builds viejos. En ese caso hace falta un build nuevo (`eas build`).

## Trampas conocidas

- El `fetch` global es `expo/fetch`: en `FormData` no acepta partes `{ uri, name, type }` de React Native (el pedido falla sin llegar al servidor). Adjuntar `new File(uri)` de expo-file-system.
- El `UserButton` nativo de Clerk dentro de `headerRight` rompe el header (desaparece el título y aparece una flecha atrás). Por eso hay un botón "Salir" de texto.
