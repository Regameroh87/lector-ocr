// El widget de Caja en Android: un micrófono en la pantalla de inicio que abre Papelito ya grabando
// (lectorocr://grabar). Es nativo porque los widgets de expo-widgets no pueden abrir una pantalla en Android.
import { requireOptionalNativeModule } from "expo";

interface ModuloWidgetCaja {
  sePuedePedir(): boolean;
  puesto(): boolean;
  pedir(): boolean;
}

// En iPhone, y en un APK compilado antes de que existiera, no está.
const modulo = requireOptionalNativeModule<ModuloWidgetCaja>("WidgetCaja");

/** ¿Se le puede ofrecer ponerlo? (el inicio del teléfono lo permite y todavía no está). */
export function sePuedeOfrecerWidget(): boolean {
  return !!modulo && modulo.sePuedePedir() && !modulo.puesto();
}

/** Android muestra su propio cartel para agregarlo a la pantalla de inicio. */
export function ofrecerWidget(): boolean {
  return modulo?.pedir() ?? false;
}
