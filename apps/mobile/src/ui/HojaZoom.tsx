// Una hoja que se acerca con dos dedos o con dos toques, para corroborar un dato chico (un CUIT, un importe, el CAE).
// Acercada, se arrastra con un dedo; sin acercar, el dedo queda libre para pasar de hoja.
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDecay, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { libreta as L } from "./estilos";

/** Hasta dónde se acerca: a 6× se lee la letra chica de un ticket térmico. */
const MAXIMO = 6;
/** Cuánto acercan dos toques. */
const DOBLE_TOQUE = 2.5;
/** Aire entre la hoja entera y el borde de la pantalla (acercada, la hoja llega hasta el borde). */
const AIRE = 16;

/** Cuánto se puede correr la hoja para un lado sin que se vea el fondo de más. */
function limite(escala: number, hoja: number, lugar: number) {
  "worklet";
  return Math.max(0, (escala * hoja - lugar) / 2);
}

function acotar(v: number, m: number) {
  "worklet";
  return Math.min(m, Math.max(-m, v));
}

export function HojaZoom({ uri, numero, activa, onAcercada }: { uri: string; numero: number; activa: boolean; onAcercada: (acercada: boolean) => void }) {
  const reducir = useReducedMotion();
  const [falloEn, setFalloEn] = useState<string | null>(null);

  // Lugar disponible y tamaño de la hoja tal como se ve entera (contenida en el lugar, menos el aire).
  const lugarW = useSharedValue(0);
  const lugarH = useSharedValue(0);
  const fotoW = useSharedValue(0);
  const fotoH = useSharedValue(0);
  const hojaW = useSharedValue(0);
  const hojaH = useSharedValue(0);

  const escala = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const acercada = useSharedValue(false);

  function medir() {
    const w = lugarW.get() - AIRE * 2;
    const h = lugarH.get() - AIRE * 2;
    if (w <= 0 || h <= 0) return;
    if (!fotoW.get() || !fotoH.get()) {
      hojaW.set(w);
      hojaH.set(h);
      return;
    }
    const k = Math.min(w / fotoW.get(), h / fotoH.get());
    hojaW.set(fotoW.get() * k);
    hojaH.set(fotoH.get() * k);
  }

  const animar = (v: number) => {
    "worklet";
    return reducir ? v : withTiming(v, { duration: 260, easing: Easing.out(Easing.exp) });
  };

  // Al pasar a otra hoja, la que se deja vuelve a verse entera.
  useEffect(() => {
    if (activa) return;
    escala.set(1);
    x.set(0);
    y.set(0);
  }, [activa, escala, x, y]);

  useAnimatedReaction(
    () => escala.get() > 1.01,
    (ahora, antes) => {
      if (ahora === antes) return;
      acercada.set(ahora);
      scheduleOnRN(onAcercada, ahora);
    },
  );

  const pellizco = usePinchGesture({
    onUpdate: (e) => {
      const nueva = Math.min(MAXIMO, Math.max(1, escala.get() * e.scaleChange));
      const k = nueva / escala.get();
      // El punto entre los dedos se queda quieto: se corre la hoja lo que crece alrededor de él.
      const fx = e.focalX - lugarW.get() / 2;
      const fy = e.focalY - lugarH.get() / 2;
      x.set(acotar(fx - k * (fx - x.get()), limite(nueva, hojaW.get(), lugarW.get())));
      y.set(acotar(fy - k * (fy - y.get()), limite(nueva, hojaH.get(), lugarH.get())));
      escala.set(nueva);
    },
  });

  const arrastre = usePanGesture({
    enabled: acercada,
    averageTouches: true,
    onUpdate: (e) => {
      x.set(acotar(x.get() + e.changeX, limite(escala.get(), hojaW.get(), lugarW.get())));
      y.set(acotar(y.get() + e.changeY, limite(escala.get(), hojaH.get(), lugarH.get())));
    },
    onDeactivate: (e) => {
      if (reducir) return;
      // Se suelta con envión y frena sola contra el borde de la hoja.
      const mx = limite(escala.get(), hojaW.get(), lugarW.get());
      const my = limite(escala.get(), hojaH.get(), lugarH.get());
      x.set(withDecay({ velocity: e.velocityX, clamp: [-mx, mx] }));
      y.set(withDecay({ velocity: e.velocityY, clamp: [-my, my] }));
    },
  });

  const dosToques = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      if (escala.get() > 1.01) {
        escala.set(animar(1));
        x.set(animar(0));
        y.set(animar(0));
        return;
      }
      // Se acerca justo donde se tocó.
      const fx = e.x - lugarW.get() / 2;
      const fy = e.y - lugarH.get() / 2;
      escala.set(animar(DOBLE_TOQUE));
      x.set(animar(acotar(fx * (1 - DOBLE_TOQUE), limite(DOBLE_TOQUE, hojaW.get(), lugarW.get()))));
      y.set(animar(acotar(fy * (1 - DOBLE_TOQUE), limite(DOBLE_TOQUE, hojaH.get(), lugarH.get()))));
    },
  });

  const gesto = useSimultaneousGestures(pellizco, arrastre, dosToques);

  const estilo = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: escala.get() }],
  }));

  return (
    <GestureDetector gesture={gesto}>
      <View
        collapsable={false}
        style={{ flex: 1, overflow: "hidden" }}
        onLayout={(ev: LayoutChangeEvent) => {
          lugarW.set(ev.nativeEvent.layout.width);
          lugarH.set(ev.nativeEvent.layout.height);
          medir();
        }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Hoja ${numero}`}
      >
        {falloEn === uri ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <Text style={{ color: L.sobreTapa, fontSize: 15, textAlign: "center" }}>No se pudo abrir la foto de esta hoja.</Text>
          </View>
        ) : (
          <Animated.View style={[{ position: "absolute", left: AIRE, right: AIRE, top: AIRE, bottom: AIRE }, estilo]}>
            <Image
              source={{ uri }}
              style={{ flex: 1 }}
              contentFit="contain"
              // Por defecto expo-image decodifica la foto al tamaño de la vista y al acercar se estiraría
              // ese bitmap chico. La hoja que se ve se decodifica entera, para que el zoom use todos sus
              // píxeles; las de al lado, achicadas (entera, una hoja de 2400 px ocupa unos 30 MB).
              allowDownscaling={!activa}
              // Sin fundido: la hoja tiene que estar ahí apenas se abre o se pasa.
              transition={0}
              onLoad={(e) => {
                fotoW.set(e.source.width);
                fotoH.set(e.source.height);
                medir();
              }}
              onError={() => setFalloEn(uri)}
            />
          </Animated.View>
        )}
      </View>
    </GestureDetector>
  );
}
