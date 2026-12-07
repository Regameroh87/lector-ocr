// Control de recepción: la cámara lee los códigos de barra de los productos y los compara con el remito.
// La cámara es una ventana en la tapa azul; abajo, la hoja rayada con lo que dice el remito y lo contado.
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { FlatList, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { actualizarDocumento, useDocumento } from "@/lib/almacen";
import { CONTROL_VACIO, codigosNumericos, quitarAjeno, registrarLectura, resumir, sumar, type LineaControl, type ResultadoLectura } from "@/lib/control";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, BotonTapa, colorControl, Icono, Renglon, Rotulo, type NombreIcono } from "@/ui/libreta";

// Códigos de producto y de bulto habituales (sin QR: en los remitos el QR es el fiscal, no un producto).
const TIPOS = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar", "datamatrix"] as const;

/** Mientras el mismo código siga a la vista no se cuenta de nuevo: hay que sacarlo del cuadro este tiempo. */
const PAUSA_MS = 1200;

/** Cómo se anota cada línea en el margen: la cuenta y una palabra, en el color del estado. */
const ESTADO: Record<LineaControl["estado"], { color: string; palabra: string }> = {
  ok: { color: L.ok, palabra: "Listo" },
  falta: { color: L.lapiz, palabra: "Falta" },
  sobra: { color: L.error, palabra: "Sobra" },
  sin_cantidad: { color: L.aviso, palabra: "Contar" },
};

/** La etiqueta blanca sobre la tapa con lo último que leyó la cámara. */
function UltimaLectura({ r }: { r: ResultadoLectura | null }) {
  let icono: NombreIcono = "codigoBarras";
  let color = L.lapiz;
  let arriba = "Apuntá al código de barras de cada producto";
  let abajo: string | null = null;
  if (r?.tipo === "ajeno") {
    icono = "cerrar";
    color = L.error;
    arriba = "No está en el remito";
    abajo = r.codigo;
  } else if (r) {
    const { linea } = r;
    icono = r.tipo === "sobra" ? "aviso" : "listo";
    color = r.tipo === "sobra" ? L.error : L.ok;
    arriba = linea.descripcion;
    const cuenta = linea.esperado !== null ? `${linea.contado} de ${linea.esperado}` : `${linea.contado} contados`;
    abajo = r.tipo === "sobra" ? `${cuenta} · sobra` : linea.estado === "ok" ? `${cuenta} · completo` : cuenta;
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: L.papel, borderRadius: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 12 }}
    >
      <Icono nombre={icono} color={color} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: r ? 15 : 14, fontWeight: r ? "600" : "400", color: r ? L.tinta : L.lapiz }} numberOfLines={r ? 1 : 2}>
          {arriba}
        </Text>
        {abajo ? (
          <Text style={{ fontSize: 13, fontWeight: "600", color, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
            {abajo}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Botón de ícono cuadrado sobre la tapa (la linterna). Prendido, se llena de blanco. */
function BotonLuz({ prendida, onPress }: { prendida: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityLabel="Linterna"
      accessibilityState={{ checked: prendida }}
      style={({ pressed }) => ({
        width: 56,
        height: 56,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: prendida ? L.sobreTapa : "transparent",
        borderWidth: prendida ? 0 : 1.5,
        borderColor: L.tapaBorde,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Icono nombre={prendida ? "luz" : "luzApagada"} color={prendida ? L.tapa : L.sobreTapa} />
    </Pressable>
  );
}

/** − o + de una línea: 48 dp, solo el ícono en azul. */
function BotonCuenta({ icono, etiqueta, deshabilitado, onPress }: { icono: NombreIcono; etiqueta: string; deshabilitado?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: !!deshabilitado }}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent", opacity: deshabilitado ? 0.35 : 1 })}
    >
      <Icono nombre={icono} color={L.tapa} />
    </Pressable>
  );
}

export default function Controlar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDocumento(id);
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [linterna, setLinterna] = useState(false);
  const [ultimo, setUltimo] = useState<ResultadoLectura | null>(null);
  const [manual, setManual] = useState("");
  // Mientras se escribe un código a mano, la cámara se guarda para que el teclado no tape el renglón.
  const [escribiendo, setEscribiendo] = useState(false);
  const campo = useRef<ComponentRef<typeof TextInput>>(null);
  const insets = useSafeAreaInsets();
  const vistos = useRef(new Map<string, number>());

  // Cerrar el teclado (con el gesto o la flecha de atrás de Android) no le saca el foco al renglón:
  // se lo saca acá para que vuelva la cámara.
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidHide", () => campo.current?.blur());
    return () => sub.remove();
  }, []);

  if (!doc) return null;
  const resumen = resumir(doc);
  const numerico = codigosNumericos(doc);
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
  const completo = resumen.estado === "ok";
  // Mismo color que en el inicio y en el documento: lápiz si solo falta, rojo si vino algo de más.
  const estadoTexto = !resumen.empezado
    ? null
    : { txt: completo ? "Completo" : resumen.conSobrante || resumen.ajenos.length ? "Con diferencias" : `${resumen.conFaltante} con faltante`, color: colorControl(resumen) };

  const camara = (
    <View style={{ backgroundColor: L.tapa, paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
      <View style={{ height: 220, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.28)" }}>
        {permiso?.granted ? (
          <>
            <CameraView style={{ flex: 1 }} facing="back" enableTorch={linterna} barcodeScannerSettings={{ barcodeTypes: [...TIPOS] }} onBarcodeScanned={alLeer} />
            {/* La raya donde apuntar. Blanca: el rojo es solo el margen de la hoja. */}
            <View pointerEvents="none" style={{ position: "absolute", left: 28, right: 28, top: "50%", height: 2, backgroundColor: L.sobreTapa, opacity: 0.8 }} />
          </>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 24 }}>
            <Icono nombre="camara" color={L.sobreTapa} tam={32} />
            <Text style={{ color: L.sobreTapa, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
              {permiso && !permiso.canAskAgain
                ? "Le sacaste el permiso de la cámara a Papelito. Activalo en Ajustes para leer los códigos de barra."
                : "Para leer los códigos de barra, Papelito necesita la cámara."}
            </Text>
            {permiso && (
              // Si el usuario ya lo negó, el sistema no vuelve a preguntar: hay que mandarlo a Ajustes.
              <View style={{ flexDirection: "row", width: 220 }}>
                <BotonTapa principal texto={permiso.canAskAgain ? "Permitir cámara" : "Abrir Ajustes"} onPress={permiso.canAskAgain ? pedirPermiso : () => Linking.openSettings()} />
              </View>
            )}
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", alignItems: "stretch", gap: 10 }}>
        <UltimaLectura r={ultimo} />
        {permiso?.granted && <BotonLuz prendida={linterna} onPress={() => setLinterna((v) => !v)} />}
      </View>
    </View>
  );

  const cabecera = (
    <>
      <View>
        <Rotulo
          texto="Contado"
          derecha={
            <Text style={{ fontSize: 15, fontWeight: "600", color: L.tinta, fontVariant: ["tabular-nums"] }}>
              {resumen.contado} de {resumen.esperado}
              {estadoTexto ? <Text style={{ fontSize: 13, color: estadoTexto.color }}>{`  ·  ${estadoTexto.txt}`}</Text> : null}
            </Text>
          }
        />
        {/* La raya del rótulo se va llenando con lo recibido. */}
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progreso * 100) }}
          style={{ position: "absolute", left: 0, bottom: 0, height: 3, width: `${progreso * 100}%`, backgroundColor: completo ? L.ok : L.tapa }}
        />
      </View>
      <Renglon
        afuera={
          escribiendo ? (
            <Pressable
              onPress={() => campo.current?.blur()}
              accessibilityRole="button"
              accessibilityLabel="Volver a la cámara"
              hitSlop={4}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent" })}
            >
              <Icono nombre="camara" color={L.tapa} />
            </Pressable>
          ) : (
            <Icono nombre="teclado" color={L.lapiz} />
          )
        }
        derecha={
          <Pressable
            onPress={cargarManual}
            disabled={!manual.trim()}
            accessibilityRole="button"
            accessibilityLabel="Sumar el código escrito"
            hitSlop={4}
            style={({ pressed }) => ({ height: 48, justifyContent: "center", paddingHorizontal: 4, opacity: !manual.trim() ? 0.4 : pressed ? 0.7 : 1 })}
          >
            <Text style={{ fontSize: 16, fontWeight: "600", color: L.tapa }}>Sumar</Text>
          </Pressable>
        }
      >
        <TextInput
          ref={campo}
          value={manual}
          onChangeText={setManual}
          onSubmitEditing={cargarManual}
          placeholder="Escribí el código si no se lee"
          placeholderTextColor={L.lapiz}
          accessibilityLabel="Código a mano"
          keyboardType={numerico ? "number-pad" : "default"}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          onFocus={() => setEscribiendo(true)}
          onBlur={() => setEscribiendo(false)}
          cursorColor={L.tapa}
          selectionColor={L.renglon}
          style={{ height: 48, padding: 0, fontSize: 16, color: L.tinta, fontVariant: ["tabular-nums"] }}
        />
      </Renglon>
      <Rotulo texto={`Remito · ${resumen.lineas.length} ${resumen.lineas.length === 1 ? "producto" : "productos"}`} />
    </>
  );

  const pie =
    resumen.ajenos.length > 0 ? (
      <>
        <Rotulo texto="Fuera del remito" derecha={<Text style={{ fontSize: 13, fontWeight: "600", color: L.error, fontVariant: ["tabular-nums"] }}>{resumen.ajenos.length}</Text>} />
        {resumen.ajenos.map((a) => (
          <Renglon
            key={a.codigo}
            afuera={<Icono nombre="aviso" color={L.error} tam={20} />}
            derecha={
              <Pressable
                onPress={() => actualizarDocumento(doc.id, { control: quitarAjeno(control, a.codigo) })}
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${a.codigo}`}
                style={({ pressed }) => ({ height: 48, justifyContent: "center", paddingHorizontal: 4, opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ fontSize: 15, fontWeight: "600", color: L.tapa }}>Quitar</Text>
              </Pressable>
            }
          >
            <Text style={{ fontSize: 15, color: L.tinta, fontVariant: ["tabular-nums"] }} selectable>
              {a.codigo}
            </Text>
            <Text style={{ fontSize: 13, color: L.lapiz }}>{a.veces === 1 ? "Leído una vez" : `Leído ${a.veces} veces`}</Text>
          </Renglon>
        ))}
      </>
    ) : undefined;

  return (
    // En Android el renglón queda arriba de todo al esconder la cámara: no hace falta correr nada.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: L.hoja }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Controlar mercadería", headerRight: () => <BotonEncabezado icono="listo" etiqueta="Listo" onPress={() => router.back()} /> }} />
      {!escribiendo && camara}
      <FlatList
        data={resumen.lineas}
        keyExtractor={(l) => String(l.indice)}
        contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={cabecera}
        ListFooterComponent={pie}
        ListEmptyComponent={
          <Renglon>
            <Text style={{ fontSize: 15, color: L.lapiz }}>El remito no tiene productos leídos.</Text>
          </Renglon>
        }
        renderItem={({ item: l }) => {
          const est = ESTADO[l.estado];
          return (
            <Renglon
              afuera={
                <View style={{ alignItems: "center" }}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: est.color, fontVariant: ["tabular-nums"], paddingHorizontal: 4 }} numberOfLines={1} adjustsFontSizeToFit>
                    {l.contado}/{l.esperado ?? "?"}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: "500", color: est.color }}>{est.palabra}</Text>
                </View>
              }
              derecha={
                <View style={{ flexDirection: "row", alignItems: "center", marginRight: -8 }}>
                  <BotonCuenta icono="menos" etiqueta={`Restar uno a ${l.descripcion}`} deshabilitado={l.contado === 0} onPress={() => cambiar(l.indice, -1)} />
                  <BotonCuenta icono="mas" etiqueta={`Sumar uno a ${l.descripcion}`} onPress={() => cambiar(l.indice, 1)} />
                </View>
              }
            >
              <Text style={{ fontSize: 15, color: L.tinta }} numberOfLines={2}>
                {l.descripcion}
              </Text>
              <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
                {l.codigo ?? "Sin código: contalo a mano"}
              </Text>
            </Renglon>
          );
        }}
      />
    </KeyboardAvoidingView>
  );
}
