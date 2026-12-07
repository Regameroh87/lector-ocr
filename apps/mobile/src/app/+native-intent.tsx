// Los enlaces que llegan de afuera pasan por acá antes de que expo-router busque la pantalla.
// Un archivo abierto con Papelito (content://…) no es una pantalla: se guarda y se va al inicio.
import { esArchivoAbierto, recibirAbierto } from "@/lib/abrir-con";

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (esArchivoAbierto(path)) {
    recibirAbierto(path);
    return "/";
  }
  return path;
}
