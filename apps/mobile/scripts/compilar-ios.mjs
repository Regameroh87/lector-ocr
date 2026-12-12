// Compila la versión de iPhone para la App Store en esta Mac, con Xcode, sin EAS.
//
// Qué hace:
// 1. Toma las variables EXPO_PUBLIC_* del perfil production de eas.json (API, Clerk pk_live,
//    RevenueCat appl_). Pisan las de .env.local, que son las de desarrollo.
// 2. Regenera ios/ desde app.json (`expo prebuild --clean`, con CocoaPods).
// 3. Cambia el canal de actualizaciones por aire a "production" (app.json dice "preview").
// 4. Arma el archivo (xcodebuild archive) firmado con el equipo de Apple, firma automática.
// 5. Controla que el paquete lleve appl_ y pk_live y no la clave de desarrollo.
// 6. Lo sube a App Store Connect (xcodebuild -exportArchive, destino upload). Hace falta tener
//    la cuenta de Apple iniciada en Xcode (Ajustes → Cuentas).
//
// Antes de compilar: subir "buildNumber" en app.json (ios.buildNumber). Apple rechaza un número
// que ya subiste para la misma versión.
//
// Uso (desde apps/mobile):
//   npm run compilar:ios                  → compila, controla y sube
//   npm run compilar:ios -- --sin-subir   → compila y deja el .ipa en build/ios-export, sin subir
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const EQUIPO = "55349VW25U";
const raiz = resolve(import.meta.dirname, "..");
const sinSubir = process.argv.includes("--sin-subir");
const leerJson = (f) => JSON.parse(readFileSync(join(raiz, f), "utf8"));

function correr(cmd, args, opciones = {}) {
  const r = spawnSync(cmd, args, { cwd: raiz, stdio: "inherit", ...opciones });
  if (r.status !== 0) {
    console.error(`\n✗ Falló: ${cmd} ${args[0] ?? ""}`);
    process.exit(r.status ?? 1);
  }
  return r;
}

function cortar(msg) {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}

// 1. Variables del perfil production
const envProd = leerJson("eas.json").build?.production?.env ?? {};
for (const k of ["EXPO_PUBLIC_API_URL", "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", "EXPO_PUBLIC_REVENUECAT_KEY_IOS"]) {
  if (!envProd[k]) cortar(`Falta ${k} en el perfil production de eas.json`);
}
if (!envProd.EXPO_PUBLIC_REVENUECAT_KEY_IOS.startsWith("appl_"))
  cortar("La clave de RevenueCat para iPhone de production no es appl_");
if (!envProd.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith("pk_live_"))
  cortar("La clave de Clerk de production no es pk_live_");
const env = {
  ...process.env,
  ...envProd,
  NODE_ENV: "production",
  EXPO_NO_GIT_STATUS: "1",
  LANG: "en_US.UTF-8", // CocoaPods se cae sin esto
};

const app = leerJson("app.json").expo;
const version = app.version;
const build = app.ios?.buildNumber;
if (!build) cortar('Falta "buildNumber" en app.json (ios.buildNumber)');
console.log(`→ Papelito ${version} (build ${build})`);

// 2. ios/ desde cero
correr("npx", ["expo", "prebuild", "--platform", "ios", "--clean"], { env });

const ios = join(raiz, "ios");
// prebuild termina bien aunque falle pod install: sin Podfile.lock no hay nada que compilar.
if (!existsSync(join(ios, "Podfile.lock"))) cortar("Falló pod install (mirá el error de CocoaPods más arriba)");
const workspace = readdirSync(ios).find((f) => f.endsWith(".xcworkspace"));
if (!workspace) cortar("No encontré el .xcworkspace en ios/");
const esquema = workspace.replace(/\.xcworkspace$/, "");

// 3. Canal production
const expoPlist = join(ios, esquema, "Supporting", "Expo.plist");
if (!existsSync(expoPlist)) cortar(`No encontré ${expoPlist}`);
const plist = readFileSync(expoPlist, "utf8");
const conCanal = plist.replace(
  /(<key>expo-channel-name<\/key>\s*<string>)preview(<\/string>)/,
  "$1production$2",
);
if (!/<key>expo-channel-name<\/key>\s*<string>production<\/string>/.test(conCanal))
  cortar("No encontré el canal de actualizaciones en Expo.plist");
writeFileSync(expoPlist, conCanal);
console.log("→ Canal de actualizaciones: production");

// 4. Archivo firmado
const salida = join(raiz, "build");
const archivo = join(salida, "Papelito.xcarchive");
rmSync(archivo, { recursive: true, force: true });
correr(
  "xcodebuild",
  [
    "-workspace", join(ios, workspace),
    "-scheme", esquema,
    "-configuration", "Release",
    "-destination", "generic/platform=iOS",
    "-archivePath", archivo,
    "-allowProvisioningUpdates",
    "archive",
    `DEVELOPMENT_TEAM=${EQUIPO}`,
    "CODE_SIGN_STYLE=Automatic",
  ],
  { env },
);

// 5. Controles del paquete JS
const apps = join(archivo, "Products", "Applications");
const appDir = readdirSync(apps).find((f) => f.endsWith(".app"));
if (!appDir) cortar("El archivo no tiene la app adentro");
const paquete = readFileSync(join(apps, appDir, "main.jsbundle")).toString("latin1");
if (!paquete.includes(envProd.EXPO_PUBLIC_REVENUECAT_KEY_IOS))
  cortar("El paquete no lleva la clave appl_ de RevenueCat");
if (!paquete.includes(envProd.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY))
  cortar("El paquete no lleva la clave pk_live de Clerk");
const claveDev = readFileSync(join(raiz, ".env.local"), "utf8").match(/^EXPO_PUBLIC_REVENUECAT_KEY=(\S+)/m)?.[1];
if (claveDev?.startsWith("test_") && paquete.includes(claveDev))
  cortar("El paquete lleva la clave de RevenueCat de desarrollo (.env.local)");
console.log("→ Claves del paquete: appl_ y pk_live (sin test_)");

// 6. Exportar y subir
const opciones = join(salida, "ExportOptions.plist");
writeFileSync(
  opciones,
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>teamID</key><string>${EQUIPO}</string>
  <key>signingStyle</key><string>automatic</string>
  <key>destination</key><string>${sinSubir ? "export" : "upload"}</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
`,
);
const exportado = join(salida, "ios-export");
rmSync(exportado, { recursive: true, force: true });
correr("xcodebuild", [
  "-exportArchive",
  "-archivePath", archivo,
  "-exportOptionsPlist", opciones,
  "-exportPath", exportado,
  "-allowProvisioningUpdates",
]);

console.log(
  sinSubir
    ? `\n✓ Listo: el .ipa quedó en ${exportado}`
    : `\n✓ Subido a App Store Connect (build ${build}). Apple lo procesa en unos minutos y aparece en TestFlight.`,
);
