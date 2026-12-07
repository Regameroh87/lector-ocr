// Busca actualizaciones por aire (EAS Update) al abrir la app y al volver a ella.
// Al abrir: si hay una, muestra la pantalla azul, la baja y reinicia la app con la versión nueva.
// Al volver: solo la baja; se usa la próxima vez que se abra.
import * as Updates from "expo-updates";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Text, View } from "react-native";
import { avisar } from "./avisos";
import { libreta as L } from "./estilos";

/** Lo último que pasó al buscar una actualización, para el diagnóstico (tocar la versión en el inicio). */
let ultimo: { cuando: Date; que: string } | null = null;

const ESPERA_MAXIMA_MS = 10_000;

/** Bajar el paquete puede tardar con mala señal, pero la pantalla azul no puede quedar para siempre. */
const BAJADA_MAXIMA_MS = 60_000;

function conTiempo<T>(promesa: Promise<T>, ms = ESPERA_MAXIMA_MS): Promise<T> {
  return Promise.race([promesa, new Promise<T>((_, no) => setTimeout(() => no(new Error("tiempo agotado")), ms))]);
}

export function Actualizador() {
  const [actualizando, setActualizando] = useState(false);
  const buscando = useRef(false);

  useEffect(() => {
    // En development el código viene de Metro: no hay actualizaciones por aire.
    if (__DEV__ || !Updates.isEnabled) return;

    // Al abrir la app: si hay una nueva, se baja y se reinicia con la pantalla azul.
    // Al volver a la app (de la cámara, la galería o compartir) solo se baja y queda para la próxima
    // vez que se abra: reiniciar ahí perdería las hojas que se estaban revisando.
    async function buscar(alAbrir: boolean) {
      if (buscando.current) return;
      buscando.current = true;
      try {
        const { isAvailable } = await conTiempo(Updates.checkForUpdateAsync());
        if (!isAvailable) {
          ultimo = { cuando: new Date(), que: "No hay actualización nueva" };
          return;
        }
        if (alAbrir) setActualizando(true);
        ultimo = { cuando: new Date(), que: "Encontrada, bajando…" };
        const r = await conTiempo(Updates.fetchUpdateAsync(), BAJADA_MAXIMA_MS);
        if (!alAbrir) {
          ultimo = { cuando: new Date(), que: "Bajada; se usa la próxima vez que se abra" };
          return;
        }
        ultimo = { cuando: new Date(), que: r.isNew ? "Bajada, reiniciando" : "Bajada, pero no era nueva" };
        await Updates.reloadAsync();
      } catch (err) {
        // Sin conexión o el servidor no respondió: se sigue con la versión que hay, pero se avisa.
        const msg = err instanceof Error ? err.message : String(err);
        console.warn("[actualizar]", err);
        ultimo = { cuando: new Date(), que: `Error: ${msg}` };
        setActualizando(false);
        // El detalle técnico queda en el diagnóstico (tocar la versión en el inicio).
        if (alAbrir && msg !== "tiempo agotado") avisar("aviso", "No se pudo actualizar", "Seguís con esta versión. Se vuelve a probar la próxima vez que abras la app.");
      } finally {
        buscando.current = false;
      }
    }

    buscar(true);
    const sub = AppState.addEventListener("change", (estado) => estado === "active" && buscar(false));
    return () => sub.remove();
  }, []);

  if (!actualizando) return null;
  // Tapa azul de punta a punta, como el arranque: la app se va a reiniciar sola.
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, backgroundColor: L.tapa, justifyContent: "center", alignItems: "center", gap: 14, paddingHorizontal: 32 }}
    >
      <ActivityIndicator size="large" color={L.sobreTapa} />
      <Text style={{ fontFamily: L.condensada, fontSize: 24, color: L.sobreTapa, textAlign: "center" }}>Actualizando Papelito…</Text>
      <Text style={{ fontSize: 15, color: L.sobreTapaSuave, textAlign: "center" }}>Se reinicia sola en unos segundos.</Text>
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

/** Datos para entender por qué no llega una actualización. */
export function mostrarDiagnostico() {
  const dos = (n: number) => String(n).padStart(2, "0");
  const hora = (d: Date) => `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
  Alert.alert(
    "Versión",
    [
      `Canal: ${Updates.channel ?? "—"}`,
      `Huella: ${(Updates.runtimeVersion ?? "—").slice(0, 12)}`,
      `Corriendo: ${Updates.isEmbeddedLaunch ? "la del APK" : `actualización ${(Updates.updateId ?? "").slice(0, 8)}`}`,
      Updates.isEmergencyLaunch ? `¡Arranque de emergencia! ${Updates.emergencyLaunchReason ?? ""}` : "",
      `Actualizaciones: ${Updates.isEnabled ? "prendidas" : "apagadas"}`,
      ultimo ? `Última búsqueda (${hora(ultimo.cuando)}): ${ultimo.que}` : "Todavía no buscó",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
