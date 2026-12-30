// Grabar un gasto o un ingreso. Arranca sola: se llega tocando "Grabar" en Caja, el micrófono del inicio o el
// widget (lectorocr://grabar). La voz se escribe en tinta sobre los renglones, de izquierda a derecha.
import { useAuth } from "@clerk/expo";
import { AudioModule, AudioQuality, IOSOutputFormat, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from "expo-audio";
import * as Haptics from "expo-haptics";
import { router, Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { AppState, Linking, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { MAX_SEGUNDOS_AUDIO } from "@lector/core/movimientos";
import { encolarAudio } from "@/lib/caja";
import { useCupo } from "@/lib/cobros";
import { avisar } from "@/ui/avisos";
import { leerYAvisar, puedeAnotar } from "@/ui/anotar";
import { libreta as L } from "@/ui/estilos";
import { BotonTapa, EstadoTapa, Margen, Pie, Rotulo, useColchonPie } from "@/ui/libreta";

// Voz: mono y 32 kbps alcanzan, y 2 minutos pesan medio mega.
const VOZ: RecordingOptions = {
  isMeteringEnabled: true,
  extension: ".m4a",
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 32000,
  android: { outputFormat: "mpeg4", audioEncoder: "aac" },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: {},
};

const PASO_MS = 150;
const TRAZO = 6;
const MINIMO_MS = 700;

type Estado = "abriendo" | "grabando" | "guardando" | "sin-permiso" | "parado";

/** Nivel del micrófono (dB, de -60 a 0) → alto del trazo dentro del renglón. */
const altoDe = (db: number | undefined) => 3 + 41 * Math.min(1, Math.max(0, ((db ?? -60) + 50) / 45)) ** 1.4;

const reloj = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export default function Grabar() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const puede = puedeAnotar(useCupo());
  const { width } = useWindowDimensions();
  const colchon = useColchonPie();
  const grabador = useAudioRecorder(VOZ);
  const [estado, setEstado] = useState<Estado>("abriendo");
  const [ms, setMs] = useState(0);
  const [trazos, setTrazos] = useState<number[]>([]);
  const lista = useRef<ComponentRef<typeof ScrollView>>(null);
  const terminando = useRef(false);

  const arrancar = useCallback(async () => {
    try {
      const permiso = await AudioModule.requestRecordingPermissionsAsync();
      if (!permiso.granted) return setEstado("sin-permiso");
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await grabador.prepareToRecordAsync();
      grabador.record();
      terminando.current = false;
      setTrazos([]);
      setMs(0);
      setEstado("grabando");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      setEstado("parado");
      avisar("error", "No se pudo usar el micrófono", "Puede estar ocupado por otra app o una llamada. Probá de nuevo.");
      console.warn("[grabar]", e);
    }
  }, [grabador]);

  const habilitado = isLoaded && !!isSignedIn && puede;
  useEffect(() => {
    if (!habilitado) return;
    // En el próximo turno: si la pantalla se desmonta enseguida, no llega a prender el micrófono.
    const t = setTimeout(() => void arrancar(), 0);
    return () => clearTimeout(t);
  }, [habilitado, arrancar]);

  // Mientras grababa se supo que no le quedan lecturas: se corta, porque la pantalla ya muestra otra cosa.
  useEffect(() => {
    if (habilitado || estado !== "grabando") return;
    terminando.current = true;
    void grabador.stop().catch(() => {});
  }, [habilitado, estado, grabador]);

  // Volvió de Ajustes con el permiso dado: arranca sola.
  useEffect(() => {
    if (estado !== "sin-permiso") return;
    const s = AppState.addEventListener("change", async (e) => {
      if (e === "active" && (await AudioModule.getRecordingPermissionsAsync()).granted) void arrancar();
    });
    return () => s.remove();
  }, [estado, arrancar]);

  // Al salir, el teléfono vuelve a su modo de audio normal.
  useEffect(() => () => void setAudioModeAsync({ allowsRecording: false }).catch(() => {}), []);

  const terminar = useCallback(async () => {
    if (terminando.current) return;
    terminando.current = true;
    const duro = grabador.getStatus().durationMillis;
    setEstado("guardando");
    try {
      await grabador.stop();
      if (duro < MINIMO_MS || !grabador.uri) {
        setEstado("parado");
        return avisar("aviso", "No se grabó nada", "Tocá Grabar, contá el gasto y después Listo.");
      }
      const id = await encolarAudio(grabador.uri);
      router.dismissTo("/caja");
      void leerYAvisar(id, () => getToken());
    } catch (e) {
      setEstado("parado");
      avisar("error", "No se pudo guardar el audio", e instanceof Error ? e.message : String(e));
    }
  }, [grabador, getToken]);

  useEffect(() => {
    if (estado !== "grabando") return;
    const muestreo = setInterval(() => {
      const s = grabador.getStatus();
      setMs(s.durationMillis);
      setTrazos((t) => [...t, altoDe(s.metering)]);
      if (s.durationMillis >= MAX_SEGUNDOS_AUDIO * 1000) void terminar();
    }, PASO_MS);
    // Android corta el micrófono al salir de la app: se guarda lo que se llegó a decir.
    const s = AppState.addEventListener("change", (e) => e === "background" && void terminar());
    return () => {
      clearInterval(muestreo);
      s.remove();
    };
  }, [estado, grabador, terminar]);

  const salir = () => (router.canGoBack() ? router.back() : router.replace("/caja"));
  const porRenglon = Math.max(10, Math.floor((width - L.margenX - 14 - 20) / TRAZO));
  const renglones = Array.from({ length: Math.max(6, Math.ceil(trazos.length / porRenglon) + 1) }, (_, i) => trazos.slice(i * porRenglon, (i + 1) * porRenglon));
  const quedan = MAX_SEGUNDOS_AUDIO - Math.floor(ms / 1000);

  let mensaje: { titulo: string; texto: string } | null = null;
  if (isLoaded && !isSignedIn) mensaje = { titulo: "Ingresá para anotar", texto: "Papelito necesita tu cuenta para entender lo que decís. Los movimientos quedan solo en este teléfono." };
  else if (!puede) mensaje = { titulo: "Caja es de Papelito Pro", texto: "Ya usaste tus lecturas de regalo. Con Pro anotás todos tus gastos e ingresos hablando." };
  else if (estado === "sin-permiso") mensaje = { titulo: "Falta el permiso del micrófono", texto: "Prendelo en los ajustes del teléfono, en Permisos. Se usa solo mientras grabás." };

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ title: "Anotar en Caja" }} />
      {mensaje ? (
        <View style={{ flex: 1, paddingTop: 72, paddingLeft: L.margenX + 16, paddingRight: 24, gap: 8 }}>
          <Margen />
          <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }} accessibilityRole="header">
            {mensaje.titulo.toUpperCase()}
          </Text>
          <Text style={{ fontSize: 15, lineHeight: 22, color: L.lapiz }}>{mensaje.texto}</Text>
        </View>
      ) : (
        <ScrollView ref={lista} contentContainerStyle={{ paddingBottom: colchon }} onContentSizeChange={() => lista.current?.scrollToEnd({ animated: false })}>
          <Rotulo
            texto={estado === "grabando" ? "Te escucho" : estado === "guardando" ? "Guardando" : estado === "parado" ? "En pausa" : "Abriendo el micrófono"}
            derecha={
              <Text style={{ fontSize: 17, fontWeight: "500", color: quedan <= 15 ? L.aviso : L.tinta, fontVariant: ["tabular-nums"] }} accessibilityLabel={quedan <= 15 ? `Quedan ${quedan} segundos` : undefined}>
                {quedan <= 15 ? `quedan ${quedan} s` : reloj(ms)}
              </Text>
            }
          />
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {renglones.map((r, i) => (
              <View key={i} style={{ height: L.renglonAlto, flexDirection: "row", alignItems: "center", paddingLeft: L.margenX + 14, borderBottomWidth: 1, borderColor: L.renglon }}>
                <Margen />
                {r.map((alto, k) => (
                  <View key={k} style={{ width: 3, marginRight: TRAZO - 3, height: alto, borderRadius: 1.5, backgroundColor: L.tinta }} />
                ))}
              </View>
            ))}
          </View>
          <Text style={{ marginTop: 16, marginLeft: L.margenX + 14, marginRight: 20, fontSize: 15, lineHeight: 22, color: L.lapiz }}>
            Contalo como te salga: «gasté quince lucas en nafta y cobré ochenta mil de Pérez».
          </Text>
        </ScrollView>
      )}
      <Pie>
        {estado === "guardando" ? (
          <EstadoTapa texto="Guardando…" />
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <BotonTapa texto="Cancelar" onPress={salir} />
            {isLoaded && !isSignedIn ? (
              <BotonTapa texto="Ingresar" principal ancho={2} onPress={() => router.push("/ingresar")} />
            ) : !puede ? (
              <BotonTapa texto="Ver Papelito Pro" principal ancho={2} onPress={() => router.push("/planes")} />
            ) : estado === "sin-permiso" ? (
              <BotonTapa texto="Abrir ajustes" principal ancho={2} onPress={() => void Linking.openSettings()} />
            ) : estado === "parado" ? (
              <BotonTapa texto="Grabar" icono="microfono" principal ancho={2} onPress={arrancar} />
            ) : (
              <BotonTapa texto="Listo" icono="listo" principal ancho={2} deshabilitado={estado !== "grabando"} onPress={terminar} />
            )}
          </View>
        )}
      </Pie>
    </View>
  );
}
