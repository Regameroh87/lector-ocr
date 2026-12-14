// Publica una actualización por aire (EAS Update) solo si le va a llegar al APK instalado.
// Copiado y adaptado de Gymtrack (apps/mobile/scripts/eas-update.mjs).
//
// Por qué: el runtimeVersion usa la política `fingerprint`. Si cambió algo nativo (una librería,
// app.json, un plugin, modules/) desde el último APK, la huella del proyecto ya no es la del APK y
// EAS publica igual, pero ningún teléfono la recibe: la actualización queda en el limbo sin aviso.
//
// Qué hace:
// 1. Calcula la huella actual del proyecto (con el expo-updates del proyecto, no con
//    `npx @expo/fingerprint@latest`: otra versión de la herramienta da otra huella).
// 2. La compara con la que lleva adentro el APK más nuevo que haya en el disco
//    (apps/mobile/*.apk o android/app/build/outputs/apk/release/).
// 3. Si no coinciden, corta y dice que hace falta compilar un APK nuevo.
// 4. Arma el paquete acá (`expo export`, que sí lee .env.local) y verifica que lleve adentro las
//    variables EXPO_PUBLIC_* de .env.local. `eas update --environment` NO lee .env.local: usa solo
//    las variables del servidor de EAS (vacías para este proyecto), y el 05/12/2026 publicó tres
//    actualizaciones sin la clave de Clerk que se caían al arrancar y volvían solas al APK.
// 5. Sube ese mismo paquete (`--skip-bundler`). Por defecto, Android.
//
// iPhone (`--plataforma ios`, solo canal production): compara con el build de la App Store que deja
// `npm run compilar:ios` (build/Papelito.xcarchive) y arma el paquete de iOS con las variables del
// perfil production (appl_). Cada plataforma es una publicación aparte: correr las dos.
//
// Canal production: compara con el .aab más nuevo (los de tienda se compilan con
// `npm run compilar:aab`) y arma el paquete con las variables del perfil production de eas.json
// (pk_live, goog_), no con .env.local, que tiene las de desarrollo (test_ apaga los cobros).
//
// Límite: toma el APK más nuevo sin mirar de qué canal es. Si el último que compilaste es el de
// development y querés publicar a preview, compará a mano o usá --force a sabiendas.
//
// Uso (desde apps/mobile):
//   npm run publicar -- "Qué cambió"                 → canal preview
//   npm run publicar -- "Qué cambió" --canal development
//   npm run publicar -- "Qué cambió" --force         → sin controlar la huella
//   npm run publicar -- --probar                     → controla huella y paquete, no publica
//   npm run publicar -- "Qué cambió" --canal production --plataforma ios   → iPhone
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);

const forzar = args.includes("--force");
const probar = args.includes("--probar");
const iCanal = args.indexOf("--canal");
const canal = iCanal !== -1 ? args[iCanal + 1] : "preview";
const iPlataforma = args.indexOf("--plataforma");
const plataforma = iPlataforma !== -1 ? args[iPlataforma + 1] : "android";
const ios = plataforma === "ios";
// El mensaje: todo lo que no es una opción ni el valor de --canal o --plataforma (si vino partido en palabras, se junta).
const valores = new Set([iCanal, iPlataforma].filter((i) => i !== -1).map((i) => i + 1));
const mensaje = args.filter((a, i) => !a.startsWith("--") && !valores.has(i)).join(" ").trim();

const rojo = (t) => `\x1b[31m${t}\x1b[0m`;
const verde = (t) => `\x1b[32m${t}\x1b[0m`;
const amarillo = (t) => `\x1b[33m${t}\x1b[0m`;
const negrita = (t) => `\x1b[1m${t}\x1b[0m`;

if (!["development", "preview", "production"].includes(canal)) {
  console.error(rojo(`Canal inválido: "${canal}". Usá development, preview o production.`));
  process.exit(1);
}
if (!["android", "ios"].includes(plataforma)) {
  console.error(rojo(`Plataforma inválida: "${plataforma}". Usá android o ios.`));
  process.exit(1);
}
if (ios && canal !== "production") {
  console.error(rojo("En iPhone solo hay build de tienda: usá --canal production."));
  process.exit(1);
}
if (!mensaje && !probar) {
  console.error(rojo('Falta el mensaje. Ejemplo: npm run publicar -- "Arreglo de Importar"'));
  process.exit(1);
}

const deTienda = canal === "production";
const extension = deTienda ? ".aab" : ".apk";

/** El APK (o .aab, para production) más nuevo de los lugares donde quedan los que compilamos. */
function ultimoApk() {
  if (ios) {
    const app = join(raiz, "build/Papelito.xcarchive/Products/Applications/Papelito.app");
    return existsSync(app) ? app : null;
  }
  const carpetas = deTienda ? [raiz] : [raiz, join(raiz, "android/app/build/outputs/apk/release")];
  let mejor = null;
  for (const dir of carpetas) {
    if (!existsSync(dir)) continue;
    for (const nombre of readdirSync(dir)) {
      if (!nombre.toLowerCase().endsWith(extension)) continue;
      const ruta = join(dir, nombre);
      const fecha = statSync(ruta).mtimeMs;
      if (!mejor || fecha > mejor.fecha) mejor = { ruta, fecha };
    }
  }
  return mejor?.ruta ?? null;
}

function huellaDelApk(ruta) {
  if (ios) {
    const f = join(ruta, "EXUpdates.bundle/fingerprint");
    return existsSync(f) ? readFileSync(f, "utf8").trim() || null : null;
  }
  const r = spawnSync("unzip", ["-p", ruta, deTienda ? "base/assets/fingerprint" : "assets/fingerprint"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() || null : null;
}

function huellaDelProyecto() {
  const r = spawnSync("npx", ["expo-updates", "fingerprint:generate", "--platform", plataforma], { cwd: raiz, encoding: "utf8" });
  if (r.status !== 0) return null;
  try {
    // La salida puede traer líneas de log antes del JSON.
    return JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))).hash ?? null;
  } catch {
    return null;
  }
}

console.log(`\n🔍 Controlando la huella para el canal ${negrita(canal)}…`);
if (forzar) {
  console.log(amarillo("⚠️  --force: se publica sin controlar la huella."));
} else {
  const apk = ultimoApk();
  const enApk = apk ? huellaDelApk(apk) : null;
  const actual = huellaDelProyecto();
  if (!actual) {
    console.error(rojo("No se pudo calcular la huella del proyecto. Para publicar igual: --force"));
    process.exit(1);
  }
  if (!apk || !enApk) {
    console.error(rojo("No encontré un APK compilado para comparar (o no tiene huella adentro)."));
    console.error("Compilá uno, o publicá sin controlar con --force si sabés que coincide.");
    process.exit(1);
  }
  if (actual !== enApk) {
    console.error(`
${rojo(negrita(" 🛑 NO SE PUBLICÓ: CAMBIÓ ALGO NATIVO DESDE EL ÚLTIMO APK "))}

  Huella del proyecto:          ${rojo(actual)}
  Huella de ${relative(raiz, apk)}: ${enApk}

Si se publica así, ${negrita("ningún teléfono con ese APK la recibe")}: queda en el limbo sin aviso.
Cambió algo nativo (una librería, app.json, un plugin o modules/).

👉 Compilá un APK nuevo, instalalo, y recién ahí publicá:
   npx expo prebuild --platform android --clean && cd android && ./gradlew assembleRelease

${"\x1b[90m"}(Para publicar igual: agregá --force)${"\x1b[0m"}
`);
    process.exit(1);
  }
  console.log(verde(`✅ Coincide con ${relative(raiz, apk)} (${actual.slice(0, 12)}…).`));
}


// Las variables: las del perfil production de eas.json para la tienda; si no, las de .env.local.
// Las del proceso pisan a .env.local al armar el paquete.
const varsProd = deTienda ? JSON.parse(readFileSync(join(raiz, "eas.json"), "utf8")).build?.production?.env ?? {} : null;
if (deTienda && !String((ios ? varsProd.EXPO_PUBLIC_REVENUECAT_KEY_IOS : varsProd.EXPO_PUBLIC_REVENUECAT_KEY) ?? "").startsWith(ios ? "appl_" : "goog_")) {
  console.error(rojo(`El perfil production de eas.json no tiene la clave ${ios ? "appl_" : "goog_"} de RevenueCat.`));
  process.exit(1);
}

// Armar el paquete y comprobar que las variables quedaron adentro.
const salida = join(raiz, "dist-ota");
rmSync(salida, { recursive: true, force: true });
console.log("\n📦 Armando el paquete…");
const exp = spawnSync("npx", ["expo", "export", "--platform", plataforma, "--output-dir", salida], {
  cwd: raiz,
  encoding: "utf8",
  env: { ...process.env, ...(varsProd ?? {}) },
});
if (exp.status !== 0) {
  console.error(exp.stdout, exp.stderr);
  console.error(rojo("No se pudo armar el paquete."));
  process.exit(1);
}
const envLocal = varsProd ?? Object.fromEntries(
  readFileSync(join(raiz, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => /^EXPO_PUBLIC_\w+=/.test(l.trim()))
    .map((l) => {
      const [k, ...v] = l.trim().split("=");
      return [k, v.join("=").replace(/^["']|["']$/g, "")];
    }),
);
const carpetaJs = join(salida, `_expo/static/js/${plataforma}`);
const paquete = readdirSync(carpetaJs).find((n) => n.endsWith(".hbc") || n.endsWith(".js"));
const contenido = readFileSync(join(carpetaJs, paquete));
// Cada paquete es de una plataforma: lo de la otra (`Platform.OS`) se borra al compilar. En Android las
// variables _IOS no quedan adentro; en iPhone la clave general de RevenueCat (goog_) tampoco hace falta.
const deLaOtra = (k) => (ios ? k === "EXPO_PUBLIC_REVENUECAT_KEY" : k.endsWith("_IOS"));
const faltan = Object.entries(envLocal)
  .filter(([k, v]) => v && !deLaOtra(k) && !contenido.includes(v))
  .map(([k]) => k);
const claveDev = readFileSync(join(raiz, ".env.local"), "utf8").match(/^EXPO_PUBLIC_REVENUECAT_KEY=(\S+)/m)?.[1];
if (deTienda && claveDev && claveDev !== envLocal.EXPO_PUBLIC_REVENUECAT_KEY && contenido.includes(claveDev)) {
  console.error(rojo(negrita(" 🛑 NO SE PUBLICÓ: el paquete lleva la clave de RevenueCat de desarrollo.")));
  process.exit(1);
}
if (!Object.keys(envLocal).length || faltan.length) {
  console.error(rojo(negrita(` 🛑 NO SE PUBLICÓ: el paquete no tiene ${faltan.join(", ") || "las variables de .env.local"}.`)));
  console.error("La app se caería al arrancar. Revisá .env.local.");
  process.exit(1);
}
console.log(verde(`✅ El paquete lleva ${Object.keys(envLocal).join(", ")}.`));
if (probar) process.exit(0);

console.log(`\n🚀 Publicando en ${negrita(canal)}…\n`);
const r = spawnSync(
  "npx",
  ["eas-cli@latest", "update", "--channel", canal, "--environment", canal, "--platform", plataforma, "--message", mensaje, "--skip-bundler", "--input-dir", "dist-ota", "--non-interactive"],
  { cwd: raiz, stdio: "inherit" },
);
process.exit(r.status ?? 1);
