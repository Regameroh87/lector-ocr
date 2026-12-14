// Los enlaces que llegan de afuera pasan por acá antes de que expo-router busque la pantalla.
// Un archivo abierto con Papelito (content:// o file://) no es una pantalla: se va al inicio.
// - Android: lo importa expo-share-intent (useShareIntentContext, en el inicio), que trae el nombre
//   de verdad del archivo; acá solo se lo saca del camino.
// - iPhone: llega un file:// (copia en Inbox); se guarda acá y lo toma el inicio.
import { Platform } from "react-native";
import { esArchivoAbierto, recibirAbierto } from "@/lib/abrir-con";

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (esArchivoAbierto(path)) {
    if (Platform.OS !== "android") recibirAbierto(path);
    return "/";
  }
  // La extensión de compartir del iPhone abre lectorocr://dataUrl=…: lo lee expo-share-intent
  // (useShareIntentContext, en el inicio); acá solo hay que no tomarlo como pantalla.
  if (path.includes("dataUrl=")) return "/";
  return path;
}
