// Busca actualizaciones por aire (EAS Update) al abrir la app y al volver a ella.
// Si hay una, muestra una pantalla de carga, la baja y reinicia la app con la versión nueva.
import * as Updates from "expo-updates";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { c, e } from "./estilos";

const ESPERA_MAXIMA_MS = 10_000;

function conTiempo<T>(promesa: Promise<T>): Promise<T> {
  return Promise.race([promesa, new Promise<T>((_, no) => setTimeout(() => no(new Error("tiempo agotado")), ESPERA_MAXIMA_MS))]);
}

export function Actualizador() {
  const [actualizando, setActualizando] = useState(false);
  const buscando = useRef(false);

  useEffect(() => {
    // En development el código viene de Metro: no hay actualizaciones por aire.
    if (__DEV__ || !Updates.isEnabled) return;

    async function buscar() {
      if (buscando.current) return;
      buscando.current = true;
      try {
        const { isAvailable } = await conTiempo(Updates.checkForUpdateAsync());
        if (!isAvailable) return;
        setActualizando(true);
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } catch (err) {
        // Sin conexión o el servidor no respondió: se sigue con la versión que hay.
        console.warn("[actualizar]", err);
        setActualizando(false);
      } finally {
        buscando.current = false;
      }
    }

    buscar();
    const sub = AppState.addEventListener("change", (estado) => estado === "active" && buscar());
    return () => sub.remove();
  }, []);

  if (!actualizando) return null;
  return (
    <View style={[e.pantalla, { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, justifyContent: "center", alignItems: "center", gap: 12, zIndex: 1000 }]}>
      <ActivityIndicator size="large" color={c.texto} />
      <Text style={e.titulo}>Actualizando Papelito…</Text>
      <Text style={e.suave}>Se reinicia sola en unos segundos.</Text>
    </View>
  );
}

/** Qué versión corre: la que vino en el APK o la fecha de la actualización por aire. */
export function textoVersion(): string {
  if (__DEV__) return "Development";
  if (!Updates.isEnabled || Updates.isEmbeddedLaunch || !Updates.createdAt) return "Versión del APK";
  const d = Updates.createdAt;
  const dos = (n: number) => String(n).padStart(2, "0");
  return `Actualización del ${dos(d.getDate())}/${dos(d.getMonth() + 1)} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}
