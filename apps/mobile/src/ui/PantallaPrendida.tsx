import { ExpoKeepAwakeTag, activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";
import { AppState } from "react-native";

const ETIQUETA = "papelito-desarrollo";

// Solo en desarrollo: que el teléfono no apague la pantalla mientras se trabaja con Metro.
// Expo ya lo intenta solo, pero en Android pone la marca de "pantalla prendida" en la primera
// ventana que la pide (a veces la del dev client, que después se cierra) y no la vuelve a poner.
// Acá se saca y se pone de nuevo al arrancar y cada vez que la app vuelve al frente, así queda
// en la ventana actual. En producción no hace nada.
async function reactivar() {
  try {
    await deactivateKeepAwake(ExpoKeepAwakeTag);
    await deactivateKeepAwake(ETIQUETA);
    await activateKeepAwakeAsync(ETIQUETA);
  } catch {
    // Si no hay ventana todavía, se reintenta al volver al frente.
  }
}

export function PantallaPrendida() {
  useEffect(() => {
    if (!__DEV__) return;
    reactivar();
    const sub = AppState.addEventListener("change", (estado) => {
      if (estado === "active") reactivar();
    });
    return () => sub.remove();
  }, []);
  return null;
}
