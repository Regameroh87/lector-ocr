// La hoja de abajo de la libreta: el único diálogo de la app. Sirve para elegir entre opciones,
// confirmar algo (borrar, unir, salir) o escribir un nombre. Se monta una vez en el layout
// (<Dialogos />) y se pide con promesas: `elegir`, `confirmar`, `pedirTexto`.
//
// No usa el Modal de React Native a propósito: desde un Modal, en Android, la galería, el selector
// de archivos y el escáner no abrían. Es una capa encima de todo, dibujada en la misma ventana.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { libreta as L } from "./estilos";
import { BotonTapa, Icono, Pie, Renglon, Rotulo, type NombreIcono } from "./libreta";

export interface Opcion<T> {
  texto: string;
  valor: T;
  /** Una línea a lápiz debajo, para explicar qué pasa al elegirla. */
  detalle?: string;
  peligro?: boolean;
  icono?: NombreIcono;
}

type Pedido =
  | { tipo: "opciones"; titulo: string; texto?: string; opciones: Opcion<unknown>[]; resolver: (v: unknown) => void }
  | { tipo: "confirmar"; titulo: string; texto?: string; boton: string; peligro: boolean; resolver: (v: boolean) => void }
  | { tipo: "texto"; titulo: string; texto?: string; valor: string; boton: string; secreto: boolean; numero: boolean; resolver: (v: string | null) => void };

const ENTRADA_MS = 240;
const SALIDA_MS = 180;

let actual: Pedido | null = null;
const oyentes = new Set<() => void>();

function poner(p: Pedido | null) {
  // Si llega un pedido con otro abierto, el anterior se da por cancelado.
  if (actual && p) responder(actual, null);
  actual = p;
  oyentes.forEach((f) => f());
}

function responder(p: Pedido, valor: unknown) {
  if (p.tipo === "confirmar") p.resolver(valor === true);
  else p.resolver(valor as never);
}

let sinMovimiento = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => (sinMovimiento = v));
AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => (sinMovimiento = v));

/** Opciones desde abajo. Devuelve el valor elegido, o null si se cierra sin elegir. */
export function elegir<T>(titulo: string, opciones: Opcion<T>[], texto?: string): Promise<T | null> {
  return new Promise((resolve) => poner({ tipo: "opciones", titulo, texto, opciones: opciones as Opcion<unknown>[], resolver: (v) => resolve(v as T | null) }));
}

/** Pregunta antes de hacer algo. `peligro`: el botón va en rojo (borrar, sacar). Devuelve true si se acepta. */
export function confirmar({ titulo, texto, boton, peligro = false }: { titulo: string; texto?: string; boton: string; peligro?: boolean }): Promise<boolean> {
  return new Promise((resolve) => poner({ tipo: "confirmar", titulo, texto, boton, peligro, resolver: resolve }));
}

/**
 * Pide un texto (nombre de carpeta, nombre de documento). `texto`: una explicación arriba del campo.
 * `secreto`: una contraseña (se tapa, con "Ver" para mostrarla). `numero`: teclado de importes. Devuelve null si se cancela o queda vacío.
 */
export function pedirTexto(titulo: string, valor = "", boton = "Guardar", texto?: string, { secreto = false, numero = false }: { secreto?: boolean; numero?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => poner({ tipo: "texto", titulo, texto, valor, boton, secreto, numero, resolver: resolve }));
}

/**
 * Alto del teclado abierto (0 si está cerrado). Hace falta a mano: con la app de borde a borde,
 * Android ya no achica la ventana al abrir el teclado y la hoja de abajo quedaba tapada.
 */
function useAltoTeclado(): number {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const abre = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const cierra = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(abre, (e) => setAlto(e.endCoordinates.height));
    const c = Keyboard.addListener(cierra, () => setAlto(0));
    return () => {
      a.remove();
      c.remove();
    };
  }, []);
  return alto;
}

export function Dialogos() {
  const pedido = useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => actual,
  );
  const insets = useSafeAreaInsets();
  const avance = useRef(new Animated.Value(0)).current;
  const [altoHoja, setAltoHoja] = useState(400);
  const teclado = useAltoTeclado();

  useEffect(() => {
    if (!pedido) return;
    avance.setValue(0);
    Animated.timing(avance, { toValue: 1, duration: sinMovimiento ? 0 : ENTRADA_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    // El botón Atrás de Android cierra la hoja en lugar de salir de la pantalla.
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      cerrar(null);
      return true;
    });
    return () => sub.remove();
    // cerrar solo usa refs y el estado del módulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);

  /** Baja la hoja y recién después responde: lo que se abra a continuación (la galería) no la ve encima. */
  function cerrar(valor: unknown) {
    const p = actual;
    if (!p) return;
    Animated.timing(avance, { toValue: 0, duration: sinMovimiento ? 0 : SALIDA_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      if (actual !== p) return;
      actual = null;
      oyentes.forEach((f) => f());
      responder(p, valor);
    });
  }

  if (!pedido) return null;
  const subida = avance.interpolate({ inputRange: [0, 1], outputRange: [altoHoja, 0] });

  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 900 }} pointerEvents="box-none">
      <Animated.View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(28,35,51,0.5)", opacity: avance }}>
        <Pressable style={{ flex: 1 }} onPress={() => cerrar(null)} accessibilityLabel="Cerrar" accessibilityRole="button" />
      </Animated.View>
      {/* Una hoja arrancada de la libreta: rótulo, renglones y, si hay que decidir, la tapa abajo. */}
      <Animated.View
        onLayout={(ev) => setAltoHoja(ev.nativeEvent.layout.height)}
        accessibilityViewIsModal
        style={{ position: "absolute", left: 0, right: 0, bottom: teclado, backgroundColor: L.hoja, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden", transform: [{ translateY: subida }] }}
      >
        <View style={{ alignItems: "center", paddingTop: 10 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: L.renglon }} />
        </View>
        <Rotulo texto={pedido.titulo} />
        {"texto" in pedido && pedido.texto ? (
          <Renglon>
            <Text style={{ fontSize: 15, lineHeight: 21, color: L.lapiz }}>{pedido.texto}</Text>
          </Renglon>
        ) : null}
        {pedido.tipo === "opciones" ? (
          <ScrollView style={{ maxHeight: 448 }} contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}>
            {pedido.opciones.map((o, i) => (
              <Renglon
                key={i}
                onPress={() => cerrar(o.valor)}
                etiqueta={o.detalle ? `${o.texto}. ${o.detalle}` : o.texto}
                afuera={o.icono ? <Icono nombre={o.icono} color={o.peligro ? L.error : L.tapa} /> : undefined}
                derecha={<Icono nombre="derecha" color={L.lapiz} tam={20} />}
              >
                <Text style={{ fontSize: 16, fontWeight: "600", color: o.peligro ? L.error : L.tinta }}>{o.texto}</Text>
                {o.detalle ? <Text style={{ fontSize: 13, color: L.lapiz }}>{o.detalle}</Text> : null}
              </Renglon>
            ))}
          </ScrollView>
        ) : pedido.tipo === "confirmar" ? (
          <Pie flotante={false}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <BotonTapa texto="Cancelar" onPress={() => cerrar(false)} />
              <BotonTapa texto={pedido.boton} principal peligro={pedido.peligro} onPress={() => cerrar(true)} />
            </View>
          </Pie>
        ) : (
          <CampoTexto key={pedido.titulo + pedido.valor} inicial={pedido.valor} boton={pedido.boton} secreto={pedido.secreto} numero={pedido.numero} onListo={cerrar} />
        )}
      </Animated.View>
    </View>
  );
}

function CampoTexto({ inicial, boton, secreto, numero, onListo }: { inicial: string; boton: string; secreto: boolean; numero: boolean; onListo: (v: string | null) => void }) {
  const [texto, setTexto] = useState(inicial);
  const [ver, setVer] = useState(false);
  return (
    <>
      <Renglon
        derecha={
          secreto ? (
            <Pressable onPress={() => setVer((v) => !v)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 48, minWidth: 48, alignItems: "flex-end", justifyContent: "center" }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: L.tapa }}>{ver ? "Ocultar" : "Ver"}</Text>
            </Pressable>
          ) : undefined
        }
      >
        <TextInput
          secureTextEntry={secreto && !ver}
          keyboardType={numero ? "decimal-pad" : "default"}
          autoCapitalize={secreto ? "none" : "sentences"}
          autoCorrect={!secreto}
          accessibilityLabel={secreto ? "Contraseña" : undefined}
          value={texto}
          onChangeText={setTexto}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={() => onListo(texto.trim() || null)}
          cursorColor={L.tapa}
          selectionColor={L.renglon}
          style={{ fontSize: 18, fontWeight: "500", color: L.tinta, paddingVertical: 8 }}
        />
      </Renglon>
      <Pie flotante={false}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BotonTapa texto="Cancelar" onPress={() => onListo(null)} />
          <BotonTapa texto={boton} principal deshabilitado={!texto.trim()} onPress={() => onListo(texto.trim() || null)} />
        </View>
      </Pie>
    </>
  );
}
