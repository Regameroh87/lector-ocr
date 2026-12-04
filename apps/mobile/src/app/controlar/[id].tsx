// Control de recepción: la cámara lee los códigos de barra de los productos y los compara con el remito.
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { actualizarDocumento, useDocumento } from "@/lib/almacen";
import { CONTROL_VACIO, quitarAjeno, registrarLectura, resumir, sumar, type LineaControl, type ResultadoLectura } from "@/lib/control";
import { c, e } from "@/ui/estilos";

// Códigos de producto y de bulto habituales (sin QR: en los remitos el QR es el fiscal, no un producto).
const TIPOS = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar", "datamatrix"] as const;

/** Mientras el mismo código siga a la vista no se cuenta de nuevo: hay que sacarlo del cuadro este tiempo. */
const PAUSA_MS = 1200;

const COLOR: Record<LineaControl["estado"], { color: string; fondo: string }> = {
  ok: { color: c.ok, fondo: c.okFondo },
  falta: { color: c.suave, fondo: "#f4f4f5" },
  sobra: { color: c.error, fondo: c.errorFondo },
  sin_cantidad: { color: c.aviso, fondo: c.avisoFondo },
};

function Aviso({ r }: { r: ResultadoLectura | null }) {
  if (!r) return <Text style={{ color: "#fff", fontSize: 15 }}>Apuntá al código de barras de cada producto</Text>;
  const txt =
    r.tipo === "ajeno"
      ? `No está en el remito: ${r.codigo}`
      : `${r.linea.descripcion} · ${r.linea.contado}${r.linea.esperado !== null ? ` de ${r.linea.esperado}` : ""}${r.tipo === "sobra" ? " (sobra)" : ""}`;
  const fondo = r.tipo === "ok" ? c.ok : r.tipo === "sobra" ? c.aviso : c.error;
  return (
    <View style={{ backgroundColor: fondo, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }} numberOfLines={2}>
        {txt}
      </Text>
    </View>
  );
}

export default function Controlar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDocumento(id);
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [linterna, setLinterna] = useState(false);
  const [ultimo, setUltimo] = useState<ResultadoLectura | null>(null);
  const [manual, setManual] = useState("");
  const vistos = useRef(new Map<string, number>());

  if (!doc) return null;
  const resumen = resumir(doc);
  const control = doc.control ?? CONTROL_VACIO;

  function leer(codigo: string) {
    if (!doc) return;
    const { control: nuevo, resultado } = registrarLectura(doc, codigo);
    actualizarDocumento(doc.id, { control: nuevo });
    setUltimo(resultado);
    Haptics.notificationAsync(
      resultado.tipo === "ok"
        ? Haptics.NotificationFeedbackType.Success
        : resultado.tipo === "sobra"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Error,
    );
  }

  function alLeer({ data }: BarcodeScanningResult) {
    const codigo = data.trim();
    if (!codigo) return;
    const ahora = Date.now();
    const antes = vistos.current.get(codigo) ?? 0;
    vistos.current.set(codigo, ahora);
    if (ahora - antes > PAUSA_MS) leer(codigo);
  }

  function cargarManual() {
    const codigo = manual.trim();
    if (!codigo) return;
    leer(codigo);
    setManual("");
  }

  const cambiar = (indice: number, delta: number) => actualizarDocumento(doc.id, { control: sumar(control, indice, delta) });

  const progreso = resumen.esperado ? Math.min(1, resumen.lineas.reduce((s, l) => s + Math.min(l.contado, l.esperado ?? 0), 0) / resumen.esperado) : 0;

  return (
    <KeyboardAvoidingView style={e.pantalla} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen
        options={{
          title: "Controlar mercadería",
          headerRight: () => (
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={{ fontSize: 16, fontWeight: "600", color: c.texto }}>Listo</Text>
            </Pressable>
          ),
        }}
      />

      <View style={{ height: 260, backgroundColor: "#000" }}>
        {permiso?.granted ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            enableTorch={linterna}
            barcodeScannerSettings={{ barcodeTypes: [...TIPOS] }}
            onBarcodeScanned={alLeer}
          />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>
            <Text style={{ color: "#fff", textAlign: "center" }}>
              {permiso && !permiso.canAskAgain
                ? "Le sacaste el permiso de la cámara a la app. Activalo en Ajustes para leer los códigos de barra."
                : "Para leer los códigos de barra hace falta la cámara."}
            </Text>
            {permiso && (
              // Si el usuario ya lo negó, el sistema no vuelve a preguntar: hay que mandarlo a Ajustes.
              <Pressable
                style={[e.botonSecundario, { paddingHorizontal: 20 }]}
                onPress={permiso.canAskAgain ? pedirPermiso : () => Linking.openSettings()}
              >
                <Text style={e.botonSecundarioTexto}>{permiso.canAskAgain ? "Permitir cámara" : "Abrir Ajustes"}</Text>
              </Pressable>
            )}
          </View>
        )}
        <View style={{ position: "absolute", left: 12, right: 12, bottom: 12, flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Aviso r={ultimo} />
          </View>
          {permiso?.granted && (
            <Pressable
              onPress={() => setLinterna((v) => !v)}
              style={{ backgroundColor: linterna ? "#fff" : "rgba(0,0,0,0.55)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 }}
            >
              <Text style={{ color: linterna ? "#000" : "#fff", fontWeight: "600" }}>Luz</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
        <View style={[e.fila, { justifyContent: "space-between" }]}>
          <Text style={[e.texto, { fontWeight: "600" }]}>
            {resumen.contado} de {resumen.esperado} unidades
          </Text>
          <Text style={e.suave}>
            {resumen.conFaltante ? `${resumen.conFaltante} con faltante` : resumen.estado === "ok" ? "Completo" : ""}
          </Text>
        </View>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.borde, overflow: "hidden" }}>
          <View style={{ width: `${progreso * 100}%`, height: 6, backgroundColor: resumen.estado === "ok" ? c.ok : c.texto }} />
        </View>
        <View style={[e.fila, { marginTop: 6 }]}>
          <TextInput
            value={manual}
            onChangeText={setManual}
            onSubmitEditing={cargarManual}
            placeholder="Código a mano (si no se lee)"
            placeholderTextColor={c.tenue}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            style={{ flex: 1, backgroundColor: c.tarjeta, borderWidth: 1, borderColor: c.borde, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: c.texto }}
          />
          <Pressable style={[e.botonSecundario, { paddingHorizontal: 16 }]} onPress={cargarManual}>
            <Text style={e.botonSecundarioTexto}>Sumar</Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={resumen.lineas}
        keyExtractor={(l) => String(l.indice)}
        contentContainerStyle={[e.contenido, { paddingBottom: 40 }]}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={e.suave}>El remito no tiene productos leídos.</Text>}
        renderItem={({ item: l }) => (
          <View style={[e.tarjeta, e.fila, { padding: 10 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={e.texto} numberOfLines={2}>
                {l.descripcion}
              </Text>
              <Text style={[e.suave, { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }]}>
                {l.codigo ?? "sin código: contar a mano"}
              </Text>
            </View>
            <Pressable onPress={() => cambiar(l.indice, -1)} hitSlop={6} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 22, color: c.suave }}>−</Text>
            </Pressable>
            <View style={{ backgroundColor: COLOR[l.estado].fondo, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, minWidth: 64, alignItems: "center" }}>
              <Text style={{ fontWeight: "700", color: COLOR[l.estado].color, fontVariant: ["tabular-nums"] }}>
                {l.contado}/{l.esperado ?? "?"}
              </Text>
            </View>
            <Pressable onPress={() => cambiar(l.indice, 1)} hitSlop={6} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 22, color: c.texto }}>+</Text>
            </Pressable>
          </View>
        )}
        ListFooterComponent={
          resumen.ajenos.length > 0 ? (
            <View style={[e.tarjeta, { gap: 8, borderColor: c.errorFondo }]}>
              <Text style={[e.subtitulo, { color: c.error }]}>Fuera del remito</Text>
              {resumen.ajenos.map((a) => (
                <View key={a.codigo} style={[e.fila, { justifyContent: "space-between" }]}>
                  <Text style={[e.texto, { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }]}>
                    {a.codigo} × {a.veces}
                  </Text>
                  <Pressable onPress={() => actualizarDocumento(doc.id, { control: quitarAjeno(control, a.codigo) })} hitSlop={8}>
                    <Text style={{ color: c.suave }}>Quitar</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}
