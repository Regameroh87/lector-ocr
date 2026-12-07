// La foto con las 4 esquinas del papel para arrastrar con el dedo.
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { Image as RNImage, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import type { Esquinas } from "../../modules/hojas";
import { libreta as L } from "./estilos";

const MANIJA = 36;
// Sobre la tapa azul: líneas y puntos blancos, con el centro azul para verse sobre el papel.
const COLOR = L.sobreTapa;

interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Dónde queda la imagen dentro del lugar disponible con `contain`. */
function cajaContenida(lugar: { w: number; h: number }, img: { w: number; h: number }): Caja {
  const k = Math.min(lugar.w / img.w, lugar.h / img.h);
  const w = img.w * k;
  const h = img.h * k;
  return { x: (lugar.w - w) / 2, y: (lugar.h - h) / 2, w, h };
}

export function EditorEsquinas({ uri, esquinas, onCambio }: { uri: string; esquinas: Esquinas; onCambio: (e: Esquinas) => void }) {
  const [lugar, setLugar] = useState<{ w: number; h: number } | null>(null);
  const [tam, setTam] = useState<{ w: number; h: number } | null>(null);
  // La foto que no se pudo abrir (si se cambia de foto, el aviso se va solo).
  const [falloEn, setFalloEn] = useState<string | null>(null);
  const fallo = falloEn === uri;

  useEffect(() => {
    RNImage.getSize(
      uri,
      (w, h) => setTam({ w, h }),
      () => {
        setTam(null);
        setFalloEn(uri);
      },
    );
  }, [uri]);

  const caja = lugar && tam ? cajaContenida(lugar, tam) : null;
  const puntos = caja ? [0, 1, 2, 3].map((i) => ({ x: caja.x + esquinas[i * 2] * caja.w, y: caja.y + esquinas[i * 2 + 1] * caja.h })) : [];

  return (
    <View style={{ flex: 1 }} onLayout={(ev: LayoutChangeEvent) => setLugar({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height })}>
      {fallo && (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: L.sobreTapa, fontSize: 15, textAlign: "center" }}>No se pudo abrir la foto de esta hoja.</Text>
        </View>
      )}
      {caja && (
        <>
          <Image source={{ uri }} style={{ position: "absolute", left: caja.x, top: caja.y, width: caja.w, height: caja.h }} contentFit="fill" />
          {puntos.map((p, i) => {
            const q = puntos[(i + 1) % 4];
            const largo = Math.hypot(q.x - p.x, q.y - p.y);
            const angulo = Math.atan2(q.y - p.y, q.x - p.x);
            return (
              <View
                key={`l${i}`}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: (p.x + q.x) / 2 - largo / 2,
                  top: (p.y + q.y) / 2 - 1,
                  width: largo,
                  height: 2,
                  backgroundColor: COLOR,
                  opacity: 0.9,
                  transform: [{ rotate: `${angulo}rad` }],
                }}
              />
            );
          })}
          {puntos.map((p, i) => (
            <Manija key={i} indice={i} x={p.x} y={p.y} caja={caja} esquinas={esquinas} onCambio={onCambio} />
          ))}
        </>
      )}
    </View>
  );
}

const NOMBRES = ["arriba a la izquierda", "arriba a la derecha", "abajo a la derecha", "abajo a la izquierda"];

function Manija({ indice, x, y, caja, esquinas, onCambio }: { indice: number; x: number; y: number; caja: Caja; esquinas: Esquinas; onCambio: (e: Esquinas) => void }) {
  // Dónde estaba la esquina y el dedo al empezar a arrastrar.
  const inicio = useRef({ x: 0, y: 0, dedoX: 0, dedoY: 0 });

  const handlers = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (ev: GestureResponderEvent) => {
      inicio.current = { x: esquinas[indice * 2], y: esquinas[indice * 2 + 1], dedoX: ev.nativeEvent.pageX, dedoY: ev.nativeEvent.pageY };
    },
    onResponderMove: (ev: GestureResponderEvent) => {
      const i0 = inicio.current;
      const nuevas = [...esquinas];
      nuevas[indice * 2] = Math.min(1, Math.max(0, i0.x + (ev.nativeEvent.pageX - i0.dedoX) / caja.w));
      nuevas[indice * 2 + 1] = Math.min(1, Math.max(0, i0.y + (ev.nativeEvent.pageY - i0.dedoY) / caja.h));
      onCambio(nuevas);
    },
  };

  return (
    <View
      {...handlers}
      accessibilityLabel={`Esquina ${NOMBRES[indice]}`}
      hitSlop={12}
      style={{
        position: "absolute",
        left: x - MANIJA / 2,
        top: y - MANIJA / 2,
        width: MANIJA,
        height: MANIJA,
        borderRadius: MANIJA / 2,
        borderWidth: 3,
        borderColor: COLOR,
        backgroundColor: "rgba(31,58,147,0.45)",
      }}
    />
  );
}
