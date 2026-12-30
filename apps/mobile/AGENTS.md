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

- Escáner general (cualquier papel) con lo propio de facturas y remitos. Se usa **sin cuenta**: escanear, importar, compartir, imprimir, carpetas. Clerk (`@clerk/expo` + `AuthView` nativo, misma instancia que la web) se pide recién al leer datos, exportar o "Separar sola" (`/ingresar`, modal). Las llamadas llevan `Authorization: Bearer <getToken()>`; el `proxy.ts` de la web las acepta.
- Un papel nuevo entra como **Documento** (`TIPO_DOCUMENTO`, no se lee); si tiene QR fiscal de ARCA, como **Factura**. El tipo se cambia desde el menú ⋯ del documento (Factura, Remito o plantillas del servidor, `src/lib/usar-tipos.ts`). "Leer datos" solo aparece en los tipos que se leen (`seLee`).
- Nombre: el que pone el usuario; si no, "Proveedor · Número" cuando se leyó; si no, "Escaneo dd/mm hh:mm" (`titulo()` en `formato.ts`). Los PDF importados toman el nombre del archivo.
- Inicio (`src/app/index.tsx`): lista por día con buscador (nombre, proveedor, CUIT, número), filtros *Todos · Facturas · Remitos* y las carpetas que crea el usuario (mantener apretada una carpeta: renombrar/borrar). Abajo **Importar** (menú: fotos o archivo: PDF, Word, Excel o texto) y **Escanear**. "Elegir" (o mantener apretado un renglón) para **Mover**, **Unir** (con uno solo: **Renombrar**, y **Separar** si tiene varias hojas) o **Excel/CSV** (por ahora solo facturas; avisa cuántas quedaron afuera). Lo nuevo entra en la carpeta que se está mirando.
- Entrada de papeles (`src/ui/usar-entrada.ts`, `src/lib/entrada.ts`):
  - Escanear: en Android, la cámara de Papelito (`src/app/escanear.tsx`); en iPhone, el escáner de Apple (`react-native-document-scanner-plugin`), que se guarda directo. Con varias hojas pregunta cómo repartirlas.
  - Fotos (cámara de Papelito, galería o imágenes de Archivos): se preparan solas y se guardan directo, sin pantalla intermedia (`guardarFotos` → `prepararFotos` en `procesar.ts`: bordes, enderezar, Fotocopia). Cada hoja guarda también su foto entera y cómo se recortó (`fuentes.json` + `fotos/`, por nombre de página), así "Acomodar" (`src/app/hoja.tsx`) recorta de nuevo sin perder nada. Las de confianza < 0,6 quedan marcadas en el documento. Después de guardar, un aviso con "Deshacer".
  - PDF (`expo-document-picker`): entran directo, como CamScanner. Varios archivos: pregunta "¿separados o en uno solo?". Se guarda el PDF original (`originales/`) y es el que se comparte e imprime mientras no cambien las hojas.
  - Word, Excel y texto (`src/lib/convertir.ts`): se pasan a PDF en el teléfono, sin internet, y siguen como un PDF. Word (.docx) con `mammoth`; planillas (.xlsx, .xls, .ods, .csv) con SheetJS (`xlsx`, instalado desde cdn.sheetjs.com: el de npm está viejo y con vulnerabilidades), una tabla por hoja en A4 apaisado, hasta 2000 filas; .txt tal cual. CSV y .txt: UTF-8 o, si no lo es, Latin-1 (el Excel en castellano guarda así). .doc, PowerPoint y otros: avisa que los guarden como PDF.
  - Compartir → Papelito desde otra app (`expo-share-intent`, solo Android; iOS desactivado hasta tener un iPhone para probar la extensión).
  - Abrir con → Papelito (`android.intentFilters` VIEW en `app.json`): llega como `content://…`; `src/app/+native-intent.tsx` lo ataja antes de que expo-router lo tome por una ruta, `src/lib/abrir-con.ts` lo copia a la caché con su nombre y el inicio lo importa. Los filtros (VIEW y SEND) son nativos: cambiarlos pide APK nuevo.
- Papelera (`src/app/papelera.tsx`): borrar un documento (desde el inicio, el menú ⋯ o el "Deshacer" de recién guardado) es `mandarAPapelera`: pasa a una lista aparte (`papelera.json`) y sus archivos quedan. A los 30 días (`DIAS_PAPELERA`) se borra solo, al abrir la app o la papelera. `recuperarDocumentos` lo devuelve a su día y a su carpeta. Las hojas sueltas que se sacan de un documento no pasan por la papelera.
- Módulo nativo propio `modules/hojas` (Kotlin: PdfRenderer, bordes con Otsu en dos niveles, en brillo y en "blanco", eligiendo la mancha con forma y borde de hoja, `Matrix.setPolyToPoly`, división por el fondo para la fotocopia; Swift: PDFKit, Vision, Core Image). Las librerías publicadas renderizan PDF a 595 px y ninguna endereza fotos sueltas. Cambiarlo pide APK nuevo.
- Documento (`src/app/documento/[id].tsx`): la hoja fija arriba con zoom (`VisorHojas`: pellizcar, dos toques, deslizar) y la tira de hojas (`TiraHojas`: tocar = verla, mantener apretada o "Elegir" = mover/sacar/separar, "+" = escanear o importar, "Acomodar"). Abajo, los datos en pestañas Datos · Importes · Ítems; los avisos de la lectura van a la pestaña de su dato. Compartir PDF, Imprimir, menú ⋯ (Renombrar, Mover a carpeta, Cambiar tipo, Separar, Filtro de todas las hojas, Borrar). Los menús de más de 3 opciones y los pedidos de texto usan `src/ui/dialogos.tsx` (el Alert de Android muestra hasta 3 botones y no tiene campo de texto).
- Caja (`src/app/caja.tsx`, `grabar.tsx`, `movimiento/[id].tsx`, `caja-papelera.tsx`): gastos e ingresos por audio o texto, función de Pro (las lecturas de regalo sirven para probarla: `puedeAnotar` en `src/ui/anotar.ts`). Todo queda en el teléfono (`src/lib/caja.ts` → `caja.json`); el audio espera en `caja-audios/` hasta que `/api/movimientos` lo lee y después se borra. Sin internet queda en cola: `ColaCaja` la lee al abrir la app, al ingresar y al volver. También se entra compartiendo un audio (WhatsApp) y con "Anotar en Caja" en una factura leída.
- Widget de Caja en Android: módulo propio `modules/widget-caja` (Kotlin), que abre `lectorocr://grabar`. No se usa `expo-widgets` porque en Android sus widgets no pueden abrir una pantalla. Cambiarlo pide APK nuevo. En iPhone todavía no está.
- `src/lib/procesar.ts`: achica páginas (1600 px, JPG 0.7), lee el QR fiscal con `scanFromURLAsync`, separa documentos (`auto` usa `/api/segmentar` + `@lector/core/segmentar`). `leer()` / `leerYEsperar()` extraen de a uno con `/api/extract` (máx. 5 páginas: primeras 3 + últimas 2).
- `src/lib/pdf.ts`: PDF A4 con una foto por página (`expo-print`, fotos en base64) para compartir o imprimir.
- `src/lib/almacen.ts`: documentos en `documentos.json`, páginas en `paginas/`, PDF originales en `originales/`, la foto de cada hoja en `fotos/` (con `fuentes.json`) y carpetas en `carpetas.json` (expo-file-system). Nada se guarda en el servidor.
- `src/lib/indice.ts`: todos los `.json` del teléfono (también `caja.json`) se leen y escriben con `leerJson`/`escribirJson`, nunca con `writeSync` directo: escribe una copia, después reemplaza, y si el archivo estaba dañado lo aparta (`.danado-…`) y sigue. Primero se guarda el índice y recién después se borran archivos. Lo prueba `scripts/papelera.test.mjs` (corre con `npm test`).
- `src/lib/tipos-documento.ts`: el Remito es una plantilla fija (no fiscal) con campos propios; se manda como `plantilla` + `campos`.
- `src/lib/exportar.ts`: Excel (`.xlsx` armado a mano con `fflate`: hoja Comprobantes + hoja Ítems, fechas e importes como números) y CSV con `;` y coma decimal (para importar en sistemas contables). Se comparten con expo-sharing.
- `@lector/core` (`packages/core`): QR fiscal, separación y los tipos de la respuesta de `/api/extract`, compartidos con la web. `src/lib/tipos.ts` los reexporta.

## Correr

- **El dueño usa Android y compila siempre en local (nada de EAS Build en la nube, tarda mucho). No conecta el teléfono: compila un APK y se lo manda por WhatsApp.** No sugerir comandos de iOS, `eas build` sin `--local` ni nada que pida el teléfono conectado.
  - APK de release (anda solo, API de producción, canal `preview`): `npx expo prebuild --platform android --clean && cd android && ./gradlew assembleRelease`. El plugin `plugins/limites-de-compilacion.js` deja la caché de Gradle prendida, el paralelo apagado (no se come la memoria) y solo `arm64-v8a` (el APK no instala en teléfonos de 32 bits). Queda en `android/app/build/outputs/apk/release/app-release.apk`. Hace falta `--clean` cuando cambian librerías nativas, `app.json` o los íconos.
  - El APK sale firmado con la clave de debug de la plantilla: sirve para instalarlo a mano, no para Play Store.
  - Las builds locales no leen `eas.json`: el canal de EAS Update sale de `updates.requestHeaders` en `app.json`.
- `.env.local`: `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` (la misma de la web) y `EXPO_PUBLIC_API_URL` (por defecto `http://localhost:3000`; en un celular real, la IP de la Mac o la URL de Vercel).
- Levantar la web: `npm run dev:web` desde la raíz del monorepo.
- `npm install` siempre desde la raíz. `npx expo run:ios` desde `apps/mobile` (dev build; necesita `LANG=en_US.UTF-8` para CocoaPods). No anda en Expo Go.
- El simulador no tiene cámara: usar Importar.

## Actualizaciones por aire (EAS Update)

- Proyecto de EAS: `@regamero87/lector-ocr-mobile`. Cada perfil de `eas.json` tiene su canal (`development`, `preview`, `production`).
- Cambios solo de JS o imágenes: `npm run publicar -- "Qué cambió"` desde la raíz (canal preview; `--canal development` para otro). Antes de publicar compara la huella del proyecto con la del APK más nuevo del disco y **corta si no coinciden** (la actualización quedaría en el limbo). `--probar` solo controla; `--force` publica igual. **Toda actualización se publica en las dos plataformas** (una corrida cada una): para iPhone, `npm run publicar -- "Qué cambió" --canal production --plataforma ios` (compara con `build/Papelito.xcarchive`, el build que sube `compilar:ios`). La app la baja al abrirse y la aplica en la próxima apertura.
- Ojo: los `scripts` del `package.json` de `apps/mobile` entran en la huella. Por eso `publicar` está en el `package.json` de la raíz.
- `eas update --environment …` **no lee `.env.local`**: por eso `publicar` arma el paquete con `expo export`, controla que tenga las `EXPO_PUBLIC_*` y sube con `--skip-bundler`. No publicar con `eas update` a mano.
- Antes de publicar algo que toca pantallas o librerías, probarlo en **Papelito Dev** por USB: `cd android && ./gradlew assembleDebug`, `adb install -r app/build/outputs/apk/debug/app-debug.apk`, `adb reverse tcp:8081 tcp:8081`, `npx expo start --dev-client` y abrir `lectorocr://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081`. Los errores salen en `adb logcat` (`ReactNativeJS`).
- Íconos: fuente de Material Symbols (`Icono` en `src/ui/libreta.tsx`). **No usar `expo-symbols`**: en Android deja la app en negro al cargarse.
- `runtimeVersion` usa la política `fingerprint`: si cambia algo nativo (una librería con código nativo, `app.json`, plugins), la huella cambia y la actualización no le llega a los builds viejos. En ese caso hace falta un build nuevo (`eas build`).

## Trampas conocidas

- El `fetch` global es `expo/fetch`: en `FormData` no acepta partes `{ uri, name, type }` de React Native (el pedido falla sin llegar al servidor). Adjuntar `new File(uri)` de expo-file-system.
- El `UserButton` nativo de Clerk dentro de `headerRight` rompe el header (desaparece el título y aparece una flecha atrás). Por eso hay un botón "Salir" de texto.
