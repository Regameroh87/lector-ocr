// android/gradle.properties la genera `expo prebuild` y la reescribe con los valores de fábrica
// (paralelo prendido, sin caché, 4 tipos de procesador). Este plugin fija lo nuestro en cada regeneración:
// - org.gradle.parallel=false: compila de a una cosa, para no comerse la memoria de la Mac.
// - org.gradle.caching=true: reusa lo compilado antes (en Gymtrack bajó de ~40 a ~15 minutos).
// - reactNativeArchitectures=arm64-v8a: solo el procesador de los teléfonos actuales. El APK no
//   instala en teléfonos de 32 bits ni en emuladores x86. Para uno completo, una vez:
//   ./gradlew assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64
const { withGradleProperties } = require("expo/config-plugins");

const PROPIEDADES = {
  "org.gradle.parallel": "false",
  "org.gradle.caching": "true",
  reactNativeArchitectures: "arm64-v8a",
};

module.exports = function conLimitesDeCompilacion(config) {
  return withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(PROPIEDADES)) {
      const i = cfg.modResults.findIndex((item) => item.type === "property" && item.key === key);
      if (i !== -1) cfg.modResults[i].value = value;
      else cfg.modResults.push({ type: "property", key, value });
    }
    return cfg;
  });
};
