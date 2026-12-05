import { useAuth } from "@clerk/expo";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import DocumentScanner, { ResponseType, ScanDocumentResponseStatus } from "react-native-document-scanner-plugin";
import { listarPlantillas } from "@/lib/api";
import { importarEscaneo, type ModoSeparacion } from "@/lib/procesar";
import { TIPOS_FIJOS, tipoDePlantilla } from "@/lib/tipos-documento";
import type { TipoElegido } from "@/lib/tipos";
import { Avisos, avisar } from "@/ui/avisos";
import { c, e } from "@/ui/estilos";

const MODOS: { v: ModoSeparacion; txt: string; ayuda: string }[] = [
  { v: "uno", txt: "Un solo documento", ayuda: "Todas las hojas son del mismo documento." },
  { v: "cada", txt: "Una hoja por documento", ayuda: "Cada hoja es un documento distinto." },
  { v: "auto", txt: "Separar automáticamente", ayuda: "Varias hojas de distintos documentos: la app detecta dónde empieza cada uno. Necesita internet." },
];

function Opcion({ activo, titulo, ayuda, onPress }: { activo: boolean; titulo: string; ayuda?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: activo }}
      style={[e.tarjeta, { borderColor: activo ? c.primario : c.borde, borderWidth: activo ? 2 : 1, padding: activo ? 11 : 12 }]}
    >
      <Text style={[e.texto, { fontWeight: activo ? "600" : "400" }]}>{titulo}</Text>
      {ayuda ? <Text style={[e.suave, { marginTop: 2 }]}>{ayuda}</Text> : null}
    </Pressable>
  );
}

export default function Escanear() {
  const { getToken } = useAuth();
  const [tipos, setTipos] = useState<TipoElegido[]>(TIPOS_FIJOS);
  const [tipo, setTipo] = useState<TipoElegido>(TIPOS_FIJOS[0]);
  const [modo, setModo] = useState<ModoSeparacion>("uno");
  const [progreso, setProgreso] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState(false);

  // Plantillas del usuario (las mismas de la web).
  useEffect(() => {
    listarPlantillas(() => getToken())
      .then((ps) => setTipos([...TIPOS_FIJOS, ...ps.map(tipoDePlantilla)]))
      .catch((err) => console.warn("[plantillas]", err));
  }, [getToken]);

  async function escanear() {
    const r = await DocumentScanner.scanDocument({ croppedImageQuality: 90, responseType: ResponseType.ImageFilePath }).catch((err) => {
      avisar("error", "No se pudo abrir la cámara", err instanceof Error ? err.message : String(err));
      return null;
    });
    if (!r || r.status === ScanDocumentResponseStatus.Cancel || !r.scannedImages?.length) return;
    await importar(r.scannedImages);
  }

  async function elegirFotos() {
    // El selector de iOS tarda un par de segundos en aparecer: mostrar que se está abriendo.
    setAbriendo(true);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true, selectionLimit: 40, quality: 1 }).finally(() => setAbriendo(false));
    if (r.canceled || !r.assets.length) return;
    await importar(r.assets.map((a) => a.uri));
  }

  async function importar(imagenes: string[]) {
    try {
      setProgreso("Preparando páginas…");
      const docs = await importarEscaneo(imagenes, tipo, modo, () => getToken(), setProgreso);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
      // Un documento: directo a compartir, imprimir o leer. Varios: quedan en la lista.
      if (docs.length === 1) router.push({ pathname: "/documento/[id]", params: { id: docs[0].id } });
      else setTimeout(() => avisar("ok", `${docs.length} documentos`, "Quedaron en la lista."), 400);
    } catch (err) {
      setProgreso(null);
      avisar("error", "No se pudieron procesar las páginas", err instanceof Error ? err.message : String(err));
    }
  }

  // Los avisos van fuera del if: un error con la pantalla de progreso abierta
  // tiene que seguir visible cuando vuelve el formulario.
  return (
    <>
      {progreso ? (
        <View style={[e.pantalla, { justifyContent: "center", alignItems: "center", gap: 12 }]}>
          <ActivityIndicator size="large" />
          <Text style={e.suave}>{progreso}</Text>
        </View>
      ) : (
        formulario()
      )}
      {/* Esta pantalla es un modal nativo y tapa los avisos del layout raíz. */}
      <Avisos />
    </>
  );

  function formulario() {
    return (
      <View style={e.pantalla}>
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[e.contenido, { paddingBottom: 170 }]}>
          <Text style={e.subtitulo}>¿Qué vas a escanear?</Text>
          {tipos.map((t) => (
            <Opcion key={t.clave} activo={t.clave === tipo.clave} titulo={t.nombre} onPress={() => setTipo(t)} />
          ))}
          <Text style={[e.subtitulo, { marginTop: 12 }]}>Si sacás varias hojas</Text>
          {MODOS.map((m) => (
            <Opcion key={m.v} activo={m.v === modo} titulo={m.txt} ayuda={m.ayuda} onPress={() => setModo(m.v)} />
          ))}
        </ScrollView>
        <View style={{ position: "absolute", left: 16, right: 16, bottom: 32, gap: 8 }}>
          <Pressable style={[e.botonSecundario, { opacity: abriendo ? 0.6 : 1 }]} onPress={elegirFotos} disabled={abriendo}>
            {abriendo ? <ActivityIndicator style={{ height: 19 }} /> : <Text style={e.botonSecundarioTexto}>Elegir fotos</Text>}
          </Pressable>
          <Pressable style={({ pressed }) => [e.boton, { opacity: pressed ? 0.85 : 1 }]} onPress={escanear}>
            <Text style={e.botonTexto}>Abrir cámara</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}
