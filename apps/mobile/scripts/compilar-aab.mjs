// Compila el .aab de producción en esta compu con Gradle, sin EAS.
//
// Qué hace:
// 1. Toma las variables EXPO_PUBLIC_* del perfil production de eas.json (API, Clerk pk_live,
//    RevenueCat goog_). Pisan las de .env.local, que son las de desarrollo.
// 2. Regenera android/ desde app.json (`expo prebuild --clean`): ícono, versionCode, plugins.
// 3. Cambia el canal de actualizaciones por aire a "production". app.json dice "preview" (es el
//    de los APK de prueba) y EAS lo cambiaba solo; con Gradle directo hay que hacerlo acá.
// 4. Firma con la clave de subida que indica credentials.json. Las contraseñas pasan directo a
//    Gradle: este script no las muestra.
// 5. Controla que el paquete lleve la clave goog_ y pk_live y no la test_, imprime la huella de la
//    firma y deja el .aab en apps/mobile/papelito-<versión>-<versionCode>.aab.
//
// Antes de compilar: subir "versionCode" en app.json (android.versionCode). Play rechaza un
// número que ya subiste.
//
// Uso (desde apps/mobile):
//   npm run compilar:aab                       → compila y controla
//   npm run compilar:aab -- --solo-controlar   → controla y copia el último .aab, sin compilar
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const raiz = resolve(import.meta.dirname, "..");
const soloControlar = process.argv.includes("--solo-controlar");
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
for (const k of [
  "EXPO_PUBLIC_API_URL",
  "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "EXPO_PUBLIC_REVENUECAT_KEY",
]) {
  if (!envProd[k]) cortar(`Falta ${k} en el perfil production de eas.json`);
}
if (!envProd.EXPO_PUBLIC_REVENUECAT_KEY.startsWith("goog_"))
  cortar("La clave de RevenueCat de production no es goog_");
if (!envProd.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith("pk_live_"))
  cortar("La clave de Clerk de production no es pk_live_");
const env = {
  ...process.env,
  ...envProd,
  NODE_ENV: "production",
  EXPO_NO_GIT_STATUS: "1",
};

const app = leerJson("app.json").expo;
const version = app.version;
const versionCode = app.android?.versionCode;
if (!versionCode)
  cortar('Falta "versionCode" en app.json (android.versionCode)');
console.log(`→ Papelito ${version} (versionCode ${versionCode})`);

if (!soloControlar) {
  // 2. android/ desde cero
  correr(
    "npx",
    ["expo", "prebuild", "--platform", "android", "--clean", "--no-install"],
    { env },
  );

  // 3. Canal production
  const manifiesto = join(raiz, "android/app/src/main/AndroidManifest.xml");
  const xml = readFileSync(manifiesto, "utf8");
  const conCanal = xml.replace(
    "&quot;expo-channel-name&quot;:&quot;preview&quot;",
    "&quot;expo-channel-name&quot;:&quot;production&quot;",
  );
  if (
    !conCanal.includes("&quot;expo-channel-name&quot;:&quot;production&quot;")
  ) {
    cortar("No encontré el canal de actualizaciones en el AndroidManifest");
  }
  writeFileSync(manifiesto, conCanal);
  console.log("→ Canal de actualizaciones: production");

  // 4. Firma con la clave de subida
  const clave = leerJson("credentials.json").android?.keystore;
  if (!clave?.keystorePath || !existsSync(clave.keystorePath))
    cortar("No encuentro la clave de subida de credentials.json");
  correr(
    "./gradlew",
    [
      "bundleRelease",
      `-Pandroid.injected.signing.store.file=${clave.keystorePath}`,
      `-Pandroid.injected.signing.store.password=${clave.keystorePassword}`,
      `-Pandroid.injected.signing.key.alias=${clave.keyAlias}`,
      `-Pandroid.injected.signing.key.password=${clave.keyPassword}`,
    ],
    { cwd: join(raiz, "android"), env },
  );
}

// 5. Controles y copia
const generado = join(
  raiz,
  "android/app/build/outputs/bundle/release/app-release.aab",
);
if (!existsSync(generado)) cortar("Gradle terminó pero no está el .aab");

const paquete = spawnSync(
  "unzip",
  ["-p", generado, "base/assets/index.android.bundle"],
  {
    maxBuffer: 1 << 30,
  },
).stdout.toString("latin1");
if (!paquete.includes(envProd.EXPO_PUBLIC_REVENUECAT_KEY))
  cortar("El paquete no lleva la clave goog_ de RevenueCat");
if (!paquete.includes(envProd.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY))
  cortar("El paquete no lleva la clave pk_live de Clerk");
// La clave de desarrollo es la de .env.local. No sirve buscar "test_" a secas: el paquete de Hermes
// tiene los textos pegados y aparecen cosas como "connection_test_runAction" (de Clerk).
const claveDev = readFileSync(join(raiz, ".env.local"), "utf8").match(
  /^EXPO_PUBLIC_REVENUECAT_KEY=(\S+)/m,
)?.[1];
if (
  claveDev &&
  claveDev !== envProd.EXPO_PUBLIC_REVENUECAT_KEY &&
  paquete.includes(claveDev)
) {
  cortar("El paquete lleva la clave de RevenueCat de desarrollo (.env.local)");
}
console.log("→ Claves del paquete: goog_ y pk_live (sin test_)");

const firma = spawnSync("keytool", ["-printcert", "-jarfile", generado], {
  encoding: "utf8",
}).stdout;
const sha256 = firma.match(/SHA256:\s*([0-9A-F:]+)/)?.[1];
if (!sha256) cortar("No pude leer la firma del .aab");
console.log(`→ Firma SHA-256: ${sha256}`);

const destino = join(raiz, `papelito-${version}-${versionCode}.aab`);
copyFileSync(generado, destino);
console.log(`\n✓ Listo: ${destino}`);
