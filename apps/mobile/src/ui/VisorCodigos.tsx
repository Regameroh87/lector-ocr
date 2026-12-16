// La ventana de la cámara de Controlar. Un visor de cuatro esquinas que late mientras espera y se pinta
// del color de la lectura durante la espera entre códigos; abajo, adentro de la misma ventana, la franja
// con la cuenta de lo último que se leyó (con el botón para cambiar la cantidad, si se puede). La linterna
// va en la esquina de la ventana.
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import type { ResultadoLectura } from "@/lib/control";
import { libreta as L } from "./estilos";
import { Icono, type NombreIcono } from "./libreta";

export const ALTO_CAMARA = 292;
/** El recuadro donde apuntar: ancho, porque los códigos de barra son anchos. Deja lugar arriba para la linterna. */
const VISOR = { lado: 24, arriba: 64, alto: 112 };
/** Cuánto se le perdona a un código que cae apenas afuera del visor (en puntos de pantalla). */
const TOLERANCIA = 12;
const ESQUINA = 28;
const GROSOR = 4;
/** Lo que queda afuera del visor se oscurece, así se ve dónde apuntar. */
const VELO = "rgba(8,12,28,0.48)";
const FONDO_FRANJA = "rgba(8,12,28,0.84)";
const FONDO_BOTON = "rgba(8,12,28,0.55)";
/** Cuánto queda a la vista la franja de la última lectura. Con el botón Cantidad queda hasta la próxima. */
const FRANJA_MS = 2400;

interface Textos {
  arriba: string;
  cuenta: string;
  palabra: string | null;
  icono: NombreIcono;
  color: string;
  mal: boolean;
}

function textos(r: ResultadoLectura): Textos {
  if (r.tipo === "ajeno") {
    return { arriba: `${r.codigo} · se anotó abajo`, cuenta: "No está en el remito", palabra: null, icono: "cerrar", color: L.error, mal: true };
  }
  const { linea } = r;
  const cuenta = linea.esperado !== null ? `${linea.contado} de ${linea.esperado}` : `${linea.contado} contados`;
  if (r.tipo === "sobra") return { arriba: linea.descripcion, cuenta, palabra: "Sobra", icono: "aviso", color: L.error, mal: true };
  return { arriba: linea.descripcion, cuenta, palabra: linea.estado === "ok" ? "Listo" : "Contado", icono: "listo", color: L.ok, mal: false };
}

interface Punto {
  x: number;
  y: number;
}

/**
 * Si el código leído cae adentro del visor: la cámara ve todo el cuadro y, sin esto, contaba el producto
 * de al lado. Vale el centro del código, en puntos de la vista de la cámara (`ancho` es el de esa vista).
 * Si la cámara no dice dónde está el código (pasa con algunos tipos), se acepta.
 */
export function adentroDelVisor(
  lectura: { cornerPoints?: Punto[]; bounds?: { origin: Punto; size: { width: number; height: number } } },
  ancho: number,
): boolean {
  const puntos = lectura.cornerPoints ?? [];
  let centro: Punto | null = null;
  if (puntos.length > 0) {
    centro = { x: puntos.reduce((s, p) => s + p.x, 0) / puntos.length, y: puntos.reduce((s, p) => s + p.y, 0) / puntos.length };
  } else if (lectura.bounds && lectura.bounds.size.width > 0 && lectura.bounds.size.height > 0) {
    const { origin, size } = lectura.bounds;
    centro = { x: origin.x + size.width / 2, y: origin.y + size.height / 2 };
  }
  if (!centro || ancho <= 0) return true;
  const { lado, arriba, alto } = VISOR;
  return (
    centro.x >= lado - TOLERANCIA &&
    centro.x <= ancho - lado + TOLERANCIA &&
    centro.y >= arriba - TOLERANCIA &&
    centro.y <= arriba + alto + TOLERANCIA
  );
}

/** Las cuatro esquinas del visor: dos lados de un cuadrado con la punta redondeada. */
const ESQUINAS: ViewStyle[] = [
  { top: -2, left: -2, borderTopWidth: GROSOR, borderLeftWidth: GROSOR, borderTopLeftRadius: 12 },
  { top: -2, right: -2, borderTopWidth: GROSOR, borderRightWidth: GROSOR, borderTopRightRadius: 12 },
  { bottom: -2, left: -2, borderBottomWidth: GROSOR, borderLeftWidth: GROSOR, borderBottomLeftRadius: 12 },
  { bottom: -2, right: -2, borderBottomWidth: GROSOR, borderRightWidth: GROSOR, borderBottomRightRadius: 12 },
];

export function VisorCodigos({
  children,
  lectura,
  esperaMs,
  linterna,
  onLinterna,
  onCantidad,
}: {
  /** La cámara. */
  children: ReactNode;
  lectura: ResultadoLectura | null;
  /** Mientras dura la espera entre códigos, las esquinas quedan del color de la lectura. */
  esperaMs: number;
  linterna: boolean;
  onLinterna: () => void;
  /** Para escribir cuántas unidades vinieron del producto recién leído (no aparece si no está en el remito). */
  onCantidad?: () => void;
}) {
  const reducir = useReducedMotion();
  // La lectura cuya espera ya pasó: con ella las esquinas vuelven a blanco.
  const [esperada, setEsperada] = useState<ResultadoLectura | null>(null);
  const tono = lectura && lectura !== esperada ? (textos(lectura).mal ? "mal" : "ok") : null;
  const latido = useSharedValue(1);
  const golpe = useSharedValue(1);
  const salto = useSharedValue(1);
  const franja = useSharedValue(0);

  // Esperando un código, las esquinas laten despacio; con una lectura en curso quedan firmes.
  useEffect(() => {
    cancelAnimation(latido);
    if (reducir || tono) {
      latido.value = 1;
      return;
    }
    latido.value = 0.55;
    latido.value = withRepeat(withTiming(1, { duration: 800, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [reducir, tono, latido]);

  // Con botón, la franja espera a la próxima lectura: que dé tiempo a contar la caja antes de tocarlo.
  const conBoton = !!onCantidad && !!lectura && lectura.tipo !== "ajeno";

  useEffect(() => {
    if (!lectura) {
      franja.value = 0;
      return;
    }
    if (!reducir) {
      golpe.value = withSequence(withTiming(1.035, { duration: 110, easing: Easing.out(Easing.quad) }), withTiming(1, { duration: 180, easing: Easing.out(Easing.exp) }));
      salto.value = withSequence(withTiming(1.15, { duration: 110, easing: Easing.out(Easing.quad) }), withTiming(1, { duration: 200, easing: Easing.out(Easing.exp) }));
    }
    franja.value = withTiming(1, { duration: reducir ? 0 : 220, easing: Easing.out(Easing.exp) });
    const volver = setTimeout(() => setEsperada(lectura), esperaMs);
    const esconder = conBoton
      ? undefined
      : setTimeout(() => {
          franja.value = withTiming(0, { duration: reducir ? 0 : 400 });
        }, FRANJA_MS);
    return () => {
      clearTimeout(volver);
      clearTimeout(esconder);
    };
  }, [lectura, conBoton, reducir, esperaMs, golpe, salto, franja]);

  const estiloVisor = useAnimatedStyle(() => ({ opacity: latido.value, transform: [{ scale: golpe.value }] }));
  const estiloCuenta = useAnimatedStyle(() => ({ transform: [{ scale: salto.value }] }));
  const estiloFranja = useAnimatedStyle(() => ({ opacity: franja.value, transform: [{ translateY: (1 - franja.value) * 12 }] }));
  const estiloConsigna = useAnimatedStyle(() => ({ opacity: 1 - franja.value }));

  const t = lectura ? textos(lectura) : null;
  const colorEsquinas = tono === "ok" ? L.okSobreCamara : tono === "mal" ? L.errorSobreCamara : L.sobreTapa;
  const { lado, arriba, alto } = VISOR;

  return (
    <View style={{ height: ALTO_CAMARA, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.28)" }}>
      {children}
      <View pointerEvents="box-none" style={{ position: "absolute", inset: 0 }}>
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: arriba, backgroundColor: VELO }} />
        <View style={{ position: "absolute", top: arriba + alto, left: 0, right: 0, bottom: 0, backgroundColor: VELO }} />
        <View style={{ position: "absolute", top: arriba, height: alto, left: 0, width: lado, backgroundColor: VELO }} />
        <View style={{ position: "absolute", top: arriba, height: alto, right: 0, width: lado, backgroundColor: VELO }} />
        <Animated.View style={[{ position: "absolute", top: arriba, height: alto, left: lado, right: lado }, estiloVisor]}>
          {ESQUINAS.map((e, i) => (
            <View key={i} style={[{ position: "absolute", width: ESQUINA, height: ESQUINA, borderColor: colorEsquinas }, e]} />
          ))}
        </Animated.View>
        <Animated.Text style={[{ position: "absolute", left: 16, right: 16, bottom: 24, textAlign: "center", color: L.sobreTapa, fontSize: 14 }, estiloConsigna]}>
          Apuntá al código de barras
        </Animated.Text>
        {t && (
          <Animated.View
            accessibilityLiveRegion="polite"
            style={[{ position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, backgroundColor: FONDO_FRANJA }, estiloFranja]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 13, color: L.sobreTapaSuave }} numberOfLines={1}>
                {t.arriba}
              </Text>
              <Animated.Text
                style={[{ alignSelf: "flex-start", fontFamily: L.condensada, fontSize: t.palabra ? 24 : 20, lineHeight: 30, color: L.sobreTapa, fontVariant: ["tabular-nums"] }, estiloCuenta]}
                numberOfLines={1}
              >
                {t.cuenta}
              </Animated.Text>
            </View>
            {conBoton ? (
              <Pressable
                onPress={onCantidad}
                accessibilityRole="button"
                accessibilityLabel={`Cambiar la cantidad de ${t.arriba}`}
                style={({ pressed }) => ({ height: 48, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 16, backgroundColor: L.sobreTapa, opacity: pressed ? 0.85 : 1 })}
              >
                <Icono nombre="numeros" color={L.tapa} tam={20} />
                <Text style={{ fontSize: 15, fontWeight: "600", color: L.tapa }}>Cantidad</Text>
              </Pressable>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 28, paddingLeft: 6, paddingRight: t.palabra ? 10 : 6, borderRadius: 8, backgroundColor: L.papel }}>
                <Icono nombre={t.icono} color={t.color} tam={18} />
                {t.palabra ? <Text style={{ fontSize: 13, fontWeight: "600", color: t.color }}>{t.palabra}</Text> : null}
              </View>
            )}
          </Animated.View>
        )}
      </View>
      <Pressable
        onPress={onLinterna}
        accessibilityRole="switch"
        accessibilityLabel="Linterna"
        accessibilityState={{ checked: linterna }}
        hitSlop={4}
        style={({ pressed }) => ({
          position: "absolute",
          top: 8,
          right: 8,
          width: 48,
          height: 48,
          borderRadius: 24,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: linterna ? L.sobreTapa : FONDO_BOTON,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Icono nombre={linterna ? "luz" : "luzApagada"} color={linterna ? L.tapa : L.sobreTapa} />
      </Pressable>
    </View>
  );
}
