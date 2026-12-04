// El build de development (debug) se instala como otra app: identificador `.dev` y nombre "Lector OCR Dev".
// Así conviven en el mismo teléfono el preview y el de development.
const fs = require("fs");
const path = require("path");
const { withAppBuildGradle, withDangerousMod } = require("expo/config-plugins");

const SUFIJO = ".dev";
const NOMBRE = "Lector OCR Dev";

function conSufijo(config) {
  return withAppBuildGradle(config, (cfg) => {
    const gradle = cfg.modResults.contents;
    if (gradle.includes(`applicationIdSuffix "${SUFIJO}"`)) return cfg;
    const nuevo = gradle.replace(/(buildTypes\s*\{\s*debug\s*\{)/, `$1\n            applicationIdSuffix "${SUFIJO}"`);
    if (nuevo === gradle) throw new Error("[variante-dev] no encontré buildTypes.debug en app/build.gradle");
    cfg.modResults.contents = nuevo;
    return cfg;
  });
}

function conNombre(config) {
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      const carpeta = path.join(cfg.modRequest.platformProjectRoot, "app/src/debug/res/values");
      fs.mkdirSync(carpeta, { recursive: true });
      fs.writeFileSync(
        path.join(carpeta, "strings.xml"),
        `<resources>\n  <string name="app_name">${NOMBRE}</string>\n</resources>\n`,
      );
      return cfg;
    },
  ]);
}

module.exports = (config) => conNombre(conSufijo(config));
