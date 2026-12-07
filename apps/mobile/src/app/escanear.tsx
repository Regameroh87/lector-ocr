// Escanear con la cámara de Papelito: la foto sale solo cuando se toca el botón (el escáner del
// sistema arrancaba en automático y no deja elegir). Mientras se apunta, las puntas de la guía se
// pegan a las esquinas del papel (módulo nativo Hojas, en Android). Se sacan varias hojas seguidas y,
// con Listo, se recortan, se enderezan, se les pone el filtro y se guardan; se abre el documento.
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Linking, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { scheduleOnUI } from "react-native-worklets";
import { CamaraHojas, type CamaraHojasRef, type Esquinas } from "../../modules/hojas";
import { MAX_HOJAS, type Destino } from "@/lib/entrada";
import { confirmar } from "@/ui/dialogos";
import { avisar } from "@/ui/avisos";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, BotonTapa, EstadoTapa, Icono } from "@/ui/libreta";
import { useEntrada } from "@/ui/usar-entrada";

/** Proporción de una hoja A4 (alto / ancho): la guía del visor. */
const A4 = 297 / 210;
const DISPARADOR = 76;
/** Desde esta confianza del detector se toma como papel (el documento marca para revisar por debajo de 0,6). */
const PAPEL = 0.55;

const APath = Animated.createAnimatedComponent(Path);

export default function Escanear() {
  const insets = useSafeAreaInsets();
  const navegacion = useNavigation();
  const { destino: crudo } = useLocalSearchParams<{ destino?: string }>();
  const destino: Destino = crudo ? JSON.parse(crudo) : { tipo: "nuevo", carpeta: null };
  const entrada = useEntrada();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const camara = useRef<CameraView>(null);
  const enVivo = useRef<CamaraHojasRef>(null);
  const [encontrada, setEncontrada] = useState(false);
  const racha = useRef({ buenas: 0, malas: 0, fija: false, avisada: 0 });
  const puntas = usePuntas();
  const [lista, setLista] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [fotos, setFotos] = useState<string[]>([]);
  const [sacando, setSacando] = useState(false);
  const [linterna, setLinterna] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [visor, setVisor] = useState({ w: 0, h: 0 });
  const reducido = useReducedMotion();
  const destello = useSharedValue(0);
  const caida = useSharedValue(1);

  // La primera vez se pide el permiso solo; si ya se negó para siempre, el visor manda a Ajustes.
  useEffect(() => {
    if (permiso && !permiso.granted && permiso.canAskAgain) pedirPermiso();
  }, [permiso, pedirPermiso]);

  // Salir con fotos sacadas las pierde: se pregunta antes (cerrar, atrás del sistema o el gesto).
  usePreventRemove(fotos.length > 0 && !saliendo, ({ data }) => {
    void confirmar({ titulo: `¿Descartar ${fotos.length === 1 ? "la hoja" : `las ${fotos.length} hojas`}?`, texto: fotos.length === 1 ? "Todavía no se guardó." : "Todavía no se guardaron.", boton: "Descartar", peligro: true }).then((si) => {
      if (si) navegacion.dispatch(data.action);
    });
  });

  // Con Listo se deja de proteger la salida, se preparan y se guardan las fotos y el documento toma el
  // lugar de la cámara (al sumar hojas, se vuelve al documento). Si no se pudo guardar, las fotos siguen acá.
  useEffect(() => {
    if (!saliendo) return;
    void entrada.guardarFotos(fotos, destino, true).then((ok) => !ok && setSaliendo(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saliendo]);

  const lleno = fotos.length >= MAX_HOJAS;

  async function sacar() {
    if ((!camara.current && !enVivo.current) || sacando || lleno) return;
    setSacando(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    destello.value = withSequence(withTiming(0.75, { duration: 40 }), withTiming(0, { duration: 260, easing: Easing.out(Easing.exp) }));
    try {
      const uri = enVivo.current ? await enVivo.current.sacar() : (await camara.current?.takePictureAsync({ quality: 0.9 }))?.uri;
      if (uri) {
        setFotos((f) => [...f, uri]);
        if (!reducido) {
          caida.value = 0;
          caida.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.exp) });
        }
      }
    } catch (err) {
      console.warn("[escanear] foto", err);
      avisar("error", "No se pudo sacar la foto", "Probá de nuevo. Si sigue pasando, cerrá la cámara y volvé a abrirla.");
    } finally {
      setSacando(false);
    }
  }

  const estiloDestello = useAnimatedStyle(() => ({ opacity: destello.value }));
  // La foto nueva cae sobre la pila desde arriba (desde el visor), un poco más grande.
  const estiloCaida = useAnimatedStyle(() => ({
    opacity: 0.2 + caida.value * 0.8,
    transform: [{ translateY: (1 - caida.value) * -70 }, { scale: 1 + (1 - caida.value) * 0.5 }, { rotate: `${(1 - caida.value) * -6}deg` }],
  }));

  // La guía: una hoja A4 parada, lo más grande que entre con aire alrededor (en proporción del visor).
  const guiaAncho = Math.min(visor.w * 0.8, (visor.h * 0.86) / A4);
  const gx = visor.w ? (1 - guiaAncho / visor.w) / 2 : 0.1;
  const gy = visor.h ? (1 - (guiaAncho * A4) / visor.h) / 2 : 0.07;
  const guia: Esquinas = [gx, gy, 1 - gx, gy, 1 - gx, 1 - gy, gx, 1 - gy];

  // Con el visor medido, las puntas arrancan en la guía.
  useEffect(() => {
    if (visor.w) puntas.ir(guia, false, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visor.w, visor.h]);

  /**
   * Cada cuadro trae dónde está el papel. Dos cuadros buenos seguidos y las puntas se pegan a la hoja;
   * cuatro malos seguidos y vuelven a la guía. Así no tiemblan con un cuadro suelto.
   */
  function alBordes(puntos: Esquinas, confianza: number) {
    const r = racha.current;
    if (confianza >= PAPEL) {
      r.buenas++;
      r.malas = 0;
      if (r.buenas >= 2) {
        r.fija = true;
        puntas.ir(puntos, true, reducido ? 0 : 120);
      }
    } else {
      r.malas++;
      r.buenas = 0;
      if (r.fija && r.malas >= 4) {
        r.fija = false;
        puntas.ir(guia, false, reducido ? 0 : 220);
      }
    }
    if (r.fija !== encontrada) {
      setEncontrada(r.fija);
      // Una sola vez por hoja encontrada: una vibración corta y, con TalkBack, el aviso.
      // Con una pausa: si la hoja se pierde y se vuelve a encontrar enseguida, no vibra ni avisa de nuevo.
      if (r.fija && Date.now() - r.avisada > 1500) {
        r.avisada = Date.now();
        Haptics.selectionAsync();
        AccessibilityInfo.announceForAccessibility("Hoja encontrada");
      }
    }
  }

  const ayuda = lleno
    ? `Llegaste a ${MAX_HOJAS} hojas en total. Tocá Listo.`
    : encontrada
      ? "Hoja encontrada. Tocá el botón."
      : fotos.length === 0
        ? "Encuadrá la hoja y tocá el botón"
        : `${fotos.length} ${fotos.length === 1 ? "hoja" : "hojas"}. Poné la siguiente o tocá Listo.`;

  return (
    <View style={{ flex: 1, backgroundColor: L.tapa }}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Barra de tapa: cerrar, título y linterna. */}
      <View style={{ paddingTop: insets.top, paddingHorizontal: 4, height: insets.top + 56, flexDirection: "row", alignItems: "center" }}>
        <BotonEncabezado icono="cerrar" etiqueta="Cerrar" onPress={() => router.back()} />
        <Text accessibilityRole="header" style={{ flex: 1, marginLeft: 8, fontFamily: L.condensada, fontSize: 20, color: L.sobreTapa }}>
          Escanear
        </Text>
        {permiso?.granted && <Linterna prendida={linterna} onPress={() => setLinterna((v) => !v)} />}
      </View>

      {/* El visor: una ventana recortada en la tapa. */}
      <View
        onLayout={(e: LayoutChangeEvent) => setVisor({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        style={{ flex: 1, marginHorizontal: 16, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.28)" }}
      >
        {permiso?.granted && !falla ? (
          <>
            {CamaraHojas ? (
              <CamaraHojas
                ref={enVivo}
                style={{ flex: 1 }}
                linterna={linterna}
                onLista={() => setLista(true)}
                onFalla={(e) => {
                  console.warn("[escanear] cámara", e.nativeEvent.mensaje);
                  setFalla(e.nativeEvent.mensaje);
                }}
                onBordes={(e) => alBordes(e.nativeEvent.puntos, e.nativeEvent.confianza)}
              />
            ) : (
              <CameraView
                ref={camara}
                style={{ flex: 1 }}
                facing="back"
                enableTorch={linterna}
                animateShutter={false}
                onCameraReady={() => setLista(true)}
                onMountError={(e) => {
                  console.warn("[escanear] cámara", e.message);
                  setFalla(e.message);
                }}
              />
            )}
            {lista && visor.w > 0 && <Puntas ancho={visor.w} alto={visor.h} {...puntas} />}
            <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: L.sobreTapa }, estiloDestello]} />
          </>
        ) : !permiso ? null : (
          <SinCamara
            texto={
              falla
                ? "No se pudo abrir la cámara. Puede que otra app la esté usando."
                : permiso && !permiso.canAskAgain
                  ? "Le sacaste el permiso de la cámara a Papelito. Activalo en Ajustes para escanear."
                  : "Para escanear, Papelito necesita la cámara."
            }
            boton={falla ? { texto: "Reintentar", onPress: () => setFalla(null) } : permiso.canAskAgain ? { texto: "Permitir cámara", onPress: pedirPermiso } : { texto: "Abrir Ajustes", onPress: () => Linking.openSettings() }}
          />
        )}
      </View>

      {/* TalkBack lee solo cuando cambia la cantidad de hojas (texto oculto abajo); "Hoja encontrada" se anuncia aparte. */}
      <Text accessibilityLiveRegion="polite" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
        {fotos.length ? `${fotos.length} ${fotos.length === 1 ? "hoja" : "hojas"}${lleno ? ". Llegaste al máximo" : ""}` : ""}
      </Text>
      <Text accessibilityLiveRegion="none" style={{ color: L.sobreTapaSuave, fontSize: 15, lineHeight: 20, minHeight: 40, textAlign: "center", textAlignVertical: "center", marginTop: 8, marginHorizontal: 20 }} numberOfLines={2}>
        {ayuda}
      </Text>

      {/* Pie: la pila de hojas sacadas, el disparador y Listo. Con Listo, cómo va la preparación. */}
      {saliendo ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 16 }}>
          <EstadoTapa texto={entrada.ocupado ?? "Preparando las hojas…"} />
        </View>
      ) : (
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 16 }}>
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          {fotos.length > 0 && <Pila fotos={fotos} estiloCaida={estiloCaida} onPress={() => setSaliendo(true)} />}
        </View>
        <Disparador deshabilitado={!lista || sacando || lleno || !permiso?.granted} onPress={sacar} />
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          {fotos.length > 0 && (
            <View style={{ width: 112, flexDirection: "row" }}>
              <BotonTapa principal texto="Listo" icono="listo" etiqueta={`Listo, guardar ${fotos.length} ${fotos.length === 1 ? "hoja" : "hojas"}`} onPress={() => setSaliendo(true)} />
            </View>
          )}
        </View>
      </View>
      )}
    </View>
  );
}

/** Mezcla de dos juegos de puntas (t de 0 a 1). */
function mezclar(a: number[], b: number[], t: number): number[] {
  "worklet";
  return a.map((v, i) => v + (b[i] - v) * t);
}

/**
 * Las puntas animadas: van de donde están hacia `destino` (en proporción del visor). `lleno`: la hoja
 * quedó encontrada y se pinta. Corre en el hilo de la interfaz para que sigan al papel sin saltos.
 */
function usePuntas() {
  const desde = useSharedValue<number[]>([0.1, 0.07, 0.9, 0.07, 0.9, 0.93, 0.1, 0.93]);
  const hasta = useSharedValue<number[]>([0.1, 0.07, 0.9, 0.07, 0.9, 0.93, 0.1, 0.93]);
  const t = useSharedValue(1);
  const lleno = useSharedValue(0);
  function ir(destino: Esquinas, encontrada: boolean, ms: number) {
    scheduleOnUI(
      (d: number[], f: number, duracion: number) => {
        "worklet";
        desde.value = mezclar(desde.value, hasta.value, t.value);
        hasta.value = d;
        t.value = 0;
        t.value = withTiming(1, { duration: duracion, easing: Easing.out(Easing.quad) });
        lleno.value = withTiming(f, { duration: duracion ? 180 : 0 });
      },
      destino,
      encontrada ? 1 : 0,
      ms,
    );
  }
  return { desde, hasta, t, lleno, ir };
}

/**
 * Las cuatro puntas blancas sobre el visor: en la guía mientras no hay hoja, y pegadas a sus esquinas
 * (con la hoja pintada de azul) cuando la encuentra. Es una ayuda: al guardar se vuelven a buscar los bordes en la foto.
 */
function Puntas({ ancho, alto, desde, hasta, t, lleno }: { ancho: number; alto: number; desde: SharedValue<number[]>; hasta: SharedValue<number[]>; t: SharedValue<number>; lleno: SharedValue<number> }) {
  const relleno = useAnimatedProps(() => {
    const p = mezclar(desde.value, hasta.value, t.value);
    let d = "";
    for (let i = 0; i < 4; i++) d += `${i ? "L" : "M"}${(p[i * 2] * ancho).toFixed(1)} ${(p[i * 2 + 1] * alto).toFixed(1)} `;
    return { d: d + "Z", fillOpacity: 0.26 * lleno.value, strokeOpacity: 0.5 * lleno.value };
  });
  const esquinas = useAnimatedProps(() => {
    const p = mezclar(desde.value, hasta.value, t.value);
    const x = (i: number) => p[(i % 4) * 2] * ancho;
    const y = (i: number) => p[(i % 4) * 2 + 1] * alto;
    let d = "";
    for (let i = 0; i < 4; i++) {
      // Dos tramos cortos desde la esquina, sobre los dos lados que llegan a ella.
      const tramo = (j: number) => {
        const dx = x(j) - x(i);
        const dy = y(j) - y(i);
        const largo = Math.hypot(dx, dy) || 1;
        // Con la hoja encontrada, las puntas se alargan: se ve que agarraron las esquinas.
        const k = Math.min(26 + 10 * lleno.value, largo * 0.3) / largo;
        return `${(x(i) + dx * k).toFixed(1)} ${(y(i) + dy * k).toFixed(1)}`;
      };
      d += `M${tramo(i + 3)} L${x(i).toFixed(1)} ${y(i).toFixed(1)} L${tramo(i + 1)} `;
    }
    return { d };
  });
  return (
    <Svg pointerEvents="none" width={ancho} height={alto} style={{ position: "absolute", top: 0, left: 0 }}>
      <APath animatedProps={relleno} fill={L.tapa} stroke={L.sobreTapa} strokeWidth={1} strokeLinejoin="round" />
      {/* Debajo de las puntas blancas, un trazo azul de tapa: se ven también sobre papel o una mesa blanca. */}
      <APath animatedProps={esquinas} fill="none" stroke={L.tapa} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
      <APath animatedProps={esquinas} fill="none" stroke={L.sobreTapa} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** El botón de sacar la foto: un aro blanco con el disco adentro, que se hunde al tocarlo. */
function Disparador({ deshabilitado, onPress }: { deshabilitado: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado}
      accessibilityRole="button"
      accessibilityLabel="Sacar foto"
      accessibilityState={{ disabled: deshabilitado }}
      style={{ width: DISPARADOR, height: DISPARADOR, borderRadius: DISPARADOR / 2, borderWidth: 4, borderColor: L.sobreTapa, alignItems: "center", justifyContent: "center", opacity: deshabilitado ? 0.5 : 1 }}
    >
      {({ pressed }) => <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: L.sobreTapa, transform: [{ scale: pressed ? 0.86 : 1 }] }} />}
    </Pressable>
  );
}

/** Las hojas sacadas, apiladas como papeles sueltos: la última arriba y la cuenta en la punta. Tocarla es como Listo. */
function Pila({ fotos, estiloCaida, onPress }: { fotos: string[]; estiloCaida: object; onPress: () => void }) {
  const n = fotos.length;
  const hoja = { position: "absolute" as const, left: 0, top: 4, width: 46, height: 62, borderRadius: 3, borderWidth: 2, borderColor: L.papel, backgroundColor: L.papel };
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${n} ${n === 1 ? "hoja sacada" : "hojas sacadas"}. Guardar`} hitSlop={8} style={({ pressed }) => ({ width: 64, height: 72, opacity: pressed ? 0.8 : 1 })}>
      {n > 1 && <View style={[hoja, { transform: [{ rotate: "-7deg" }], opacity: 0.55 }]} />}
      <Animated.View style={[hoja, { overflow: "hidden" }, estiloCaida]}>
        <Image source={{ uri: fotos[n - 1] }} style={{ flex: 1 }} contentFit="cover" />
      </Animated.View>
      <View style={{ position: "absolute", right: 0, top: -4, minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, backgroundColor: L.sobreTapa, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: L.tapa }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: L.tapa, fontVariant: ["tabular-nums"] }}>{n}</Text>
      </View>
    </Pressable>
  );
}

function Linterna({ prendida, onPress }: { prendida: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityLabel="Linterna"
      accessibilityState={{ checked: prendida }}
      hitSlop={4}
      style={({ pressed }) => ({ width: 48, height: 48, marginRight: 4, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: prendida ? L.sobreTapa : "transparent", opacity: pressed ? 0.8 : 1 })}
    >
      <Icono nombre={prendida ? "luz" : "luzApagada"} color={prendida ? L.tapa : L.sobreTapa} />
    </Pressable>
  );
}

function SinCamara({ texto, boton }: { texto: string; boton: { texto: string; onPress: () => void } | null }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 28 }}>
      <Icono nombre="camara" color={L.sobreTapa} tam={32} />
      <Text style={{ color: L.sobreTapa, fontSize: 15, lineHeight: 21, textAlign: "center" }}>{texto}</Text>
      {boton && (
        <View style={{ flexDirection: "row", width: 220 }}>
          <BotonTapa principal texto={boton.texto} onPress={boton.onPress} />
        </View>
      )}
    </View>
  );
}
