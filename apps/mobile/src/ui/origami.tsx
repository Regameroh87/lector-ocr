// Origami de la libreta: el mismo papel de la hoja (rayas celestes, margen rojo) doblado.
// - Barquito: las esperas largas de pantalla completa (arranque, "Actualizando Papelito…").
// - Esquina: una hojita que dobla la punta mientras se lee (renglón y pie).
// - Bollo: el renglón borrado se arruga y cae en el botón Borrar.
// - Avión: el Excel listo sale volando desde donde se tocó, antes de abrir el menú de compartir.
// Con "Quitar animaciones" del teléfono: las hojitas quedan quietas y apenas laten; el bollo y el avión no aparecen.
import { useEffect, useId, useState, type ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  ZoomIn,
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { ClipPath, Defs, G as Grupo, Line, Path, Pattern, Polygon, Rect } from "react-native-svg";
import { libreta as L } from "./estilos";

const APath = Animated.createAnimatedComponent(Path);

// ---- Geometría (worklets) ----

type Pt = [number, number];
/** 0 lineal, 1 entra y sale, 2 acelera (el papel cae), 3 frena (el papel se apoya). */
type Curva = 0 | 1 | 2 | 3;
type Paso = [t: number, pts: Pt[], curva?: Curva];
type PasoNum = [t: number, v: number, curva?: Curva];

function curvar(t: number, c: Curva): number {
  "worklet";
  if (c === 1) return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  if (c === 2) return t * t * t;
  if (c === 3) return 1 - Math.pow(1 - t, 3);
  return t;
}

function avance(p: number, t0: number, t1: number): number {
  "worklet";
  return Math.min(1, Math.max(0, (p - t0) / (t1 - t0 || 1)));
}

/** Los puntos de una forma en el momento `p`, entre los pasos de la línea de tiempo. */
function forma(p: number, pasos: Paso[]): Pt[] {
  "worklet";
  let i = 0;
  while (i < pasos.length - 2 && p >= pasos[i + 1][0]) i++;
  const a = pasos[i][1];
  const b = pasos[i + 1][1];
  const k = curvar(avance(p, pasos[i][0], pasos[i + 1][0]), pasos[i + 1][2] ?? 1);
  return a.map((q, j) => [q[0] + (b[j][0] - q[0]) * k, q[1] + (b[j][1] - q[1]) * k] as Pt);
}

function numero(p: number, pasos: PasoNum[]): number {
  "worklet";
  let i = 0;
  while (i < pasos.length - 2 && p >= pasos[i + 1][0]) i++;
  const k = curvar(avance(p, pasos[i][0], pasos[i + 1][0]), pasos[i + 1][2] ?? 1);
  return pasos[i][1] + (pasos[i + 1][1] - pasos[i][1]) * k;
}

function camino(pts: Pt[], cerrar = true): string {
  "worklet";
  let d = "";
  for (let i = 0; i < pts.length; i++) d += `${i ? "L" : "M"}${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
  return cerrar ? d + "Z" : d;
}

/** Un id que sirve dentro de url(#…): useId trae dos puntos. */
function useIdSvg(prefijo: string): string {
  return prefijo + useId().replace(/[^a-zA-Z0-9]/g, "");
}

/** Una vuelta que se repite. Con "Quitar animaciones" queda quieta en `fijo`. */
function useBucle(duracion: number, fijo: number) {
  const reducido = useReducedMotion();
  const p = useSharedValue(reducido ? fijo : 0);
  const pulso = useSharedValue(1);
  useEffect(() => {
    if (reducido) {
      p.value = fijo;
      // Quieta, pero se ve que algo está pasando: solo late la opacidad.
      pulso.value = withRepeat(withTiming(0.55, { duration: 900, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }), -1, true, undefined, ReduceMotion.Never);
      return () => cancelAnimation(pulso);
    }
    p.value = 0;
    p.value = withRepeat(withTiming(1, { duration: duracion, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(p);
  }, [duracion, fijo, reducido, p, pulso]);
  const estilo = useAnimatedStyle(() => ({ opacity: pulso.value }));
  return { p, estilo };
}

// ---- Barquito ----
// Viewbox de 120: la hoja se dobla al medio, las puntas bajan (gorrito), se abre en barquito y se mece.

const S: Pt[] = [[24, 22], [60, 22], [96, 22], [96, 60], [96, 98], [60, 98], [24, 98], [24, 60]];
const H: Pt[] = [[24, 60], [60, 60], [96, 60], [96, 60], [96, 98], [60, 98], [24, 98], [24, 60]];
const G: Pt[] = [[24, 84], [60, 58], [96, 84], [96, 84], [96, 98], [60, 98], [24, 98], [24, 84]];
const B: Pt[] = [[12, 83], [60, 47], [108, 83], [108, 83], [88, 111], [60, 111], [32, 111], [12, 83]];
const F0: Pt[] = [[24, 22], [96, 22], [96, 60], [24, 60]];
const FM: Pt[] = [[24, 60], [96, 60], [96, 60], [24, 60]];
const FB: Pt[] = [[24, 98], [96, 98], [96, 60], [24, 60]];
const ALA: Pt[] = [[24, 84], [96, 84]];
const VELA: Pt[] = [[40, 83], [60, 47], [80, 83]];
const CASCO: Pt[] = [[12, 83], [108, 83]];

const HOJA: Paso[] = [[0, S], [0.14, S], [0.22, H, 2], [0.42, H], [0.56, G], [0.64, G], [0.78, B], [0.96, B], [0.97, S, 0], [1, S]];
const SOLAPA: Paso[] = [[0, F0], [0.14, F0], [0.22, FM, 2], [0.97, FM], [0.98, F0, 0], [1, F0]];
const DORSO: Paso[] = [[0, FM], [0.22, FM], [0.3, FB, 3], [1, FB]];

/** Sube la hoja doblada al centro y mece el barquito. */
function ubicar(pts: Pt[], p: number): Pt[] {
  "worklet";
  const giro = (numero(p, [[0, 0], [0.78, 0], [0.83, -4], [0.88, 3], [0.93, 0], [1, 0]]) * Math.PI) / 180;
  const sube = numero(p, [[0, 0], [0.3, 0], [0.4, -19], [0.96, -19], [0.97, 0, 0], [1, 0]]);
  const c = Math.cos(giro);
  const s = Math.sin(giro);
  return pts.map((q) => {
    const x = q[0] - 60;
    const y = q[1] - 111;
    return [60 + x * c - y * s, 111 + x * s + y * c + sube] as Pt;
  });
}

function visible(p: number): number {
  "worklet";
  return numero(p, [[0, 1], [0.92, 1], [0.955, 0], [0.975, 0], [1, 1]]);
}

const CONTORNO = "rgba(17,24,39,0.22)";

export function Barquito({ tam = 160 }: { tam?: number }) {
  const { p, estilo } = useBucle(3600, 0.86);
  const rayas = useIdSvg("rayas");

  const agua = useAnimatedProps(() => ({ opacity: numero(p.value, [[0, 0], [0.76, 0], [0.8, 1], [0.92, 1], [0.955, 0], [1, 0]]) }));
  const base = useAnimatedProps(() => ({ d: camino(ubicar(forma(p.value, HOJA), p.value)), opacity: visible(p.value) }));
  const frente = useAnimatedProps(() => ({ d: camino(ubicar(forma(p.value, HOJA), p.value)), opacity: p.value < 0.3 || p.value >= 0.97 ? visible(p.value) : 0 }));
  const solapa = useAnimatedProps(() => ({ d: camino(ubicar(forma(p.value, SOLAPA), p.value)), opacity: p.value < 0.22 || p.value >= 0.975 ? visible(p.value) : 0 }));
  const dorso = useAnimatedProps(() => ({ d: camino(ubicar(forma(p.value, DORSO), p.value)), opacity: p.value >= 0.22 && p.value < 0.3 ? 1 : 0 }));
  const ala = useAnimatedProps(() => ({ d: camino(ubicar(ALA, p.value), false), opacity: numero(p.value, [[0, 0], [0.5, 0], [0.56, 1], [0.66, 1], [0.72, 0], [1, 0]]) }));
  const velaOp = (v: number) => {
    "worklet";
    return numero(v, [[0, 0], [0.74, 0], [0.8, 1], [0.93, 1], [0.955, 0], [1, 0]]);
  };
  const vela = useAnimatedProps(() => ({ d: camino(ubicar(VELA, p.value)), opacity: velaOp(p.value) }));
  const casco = useAnimatedProps(() => ({ d: camino(ubicar(CASCO, p.value), false), opacity: velaOp(p.value) }));

  return (
    <Animated.View style={estilo} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={tam} height={tam} viewBox="0 0 120 120">
        <Defs>
          <Pattern id={rayas} patternUnits="userSpaceOnUse" width={120} height={9}>
            <Rect width={120} height={9} fill={L.papel} />
            <Line x1={0} x2={120} y1={8.5} y2={8.5} stroke={L.renglon} strokeWidth={1} />
            <Line x1={34} x2={34} y1={0} y2={9} stroke={L.margen} strokeOpacity={0.75} strokeWidth={1.5} />
          </Pattern>
        </Defs>
        <APath animatedProps={agua} d="M14 94H106" stroke="rgba(255,255,255,0.5)" strokeWidth={1.5} strokeLinecap="round" />
        <APath animatedProps={base} fill="#eef2f8" stroke={CONTORNO} strokeLinejoin="round" />
        <APath animatedProps={frente} fill={`url(#${rayas})`} stroke={CONTORNO} strokeLinejoin="round" />
        <APath animatedProps={solapa} fill={`url(#${rayas})`} stroke={CONTORNO} strokeLinejoin="round" />
        <APath animatedProps={dorso} fill="#e2e9f4" stroke={CONTORNO} strokeLinejoin="round" />
        <APath animatedProps={ala} stroke="#b9c6dc" fill="none" />
        <APath animatedProps={vela} fill="#dde5f2" stroke={CONTORNO} strokeLinejoin="round" />
        <APath animatedProps={casco} stroke="#b9c6dc" fill="none" />
      </Svg>
    </Animated.View>
  );
}

// ---- Marca ----

/**
 * El logo de la tapa, al lado de "Papelito": el barquito de los "cargando", quieto.
 * Casco rayado como la hoja, un pedacito de margen rojo y la vela del lado de adentro del papel.
 */
export function MarcaBarquito({ tam = 28 }: { tam?: number }) {
  const casco = useIdSvg("casco");
  return (
    <Svg width={tam} height={tam} viewBox="0 0 32 32" accessible={false}>
      <Defs>
        <ClipPath id={casco}>
          <Path d="M2.5 17.5h27l-5.5 9H8z" />
        </ClipPath>
      </Defs>
      <Path d="M2.5 17.5h27l-5.5 9H8z" fill={L.hoja} />
      <Grupo clipPath={`url(#${casco})`}>
        <Path d="M0 21h32M0 24.5h32" stroke={L.renglon} strokeWidth={1.1} />
        <Path d="M7 17v10" stroke={L.margen} strokeWidth={1.4} />
      </Grupo>
      <Path d="M9.5 17.5 16 4.5l6.5 13z" fill={L.sobreTapaSuave} />
      <Path d="M16 4.5v13" stroke={L.renglon} strokeWidth={0.9} />
      <Path d="M5 29.5h22" stroke="rgba(255,255,255,0.45)" strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}

// ---- Esquina doblada ----
// Viewbox 20 × 24: la punta de arriba a la derecha baja sobre la hoja y vuelve.

const SANA: Pt[] = [[2, 2], [13, 2], [18, 2], [18, 22], [2, 22]];
const DOBLADA: Pt[] = [[2, 2], [13, 2], [18, 7], [18, 22], [2, 22]];
const PUNTA: Pt[] = [[13, 2], [18, 2], [18, 7]];
const PUNTA_MEDIO: Pt[] = [[13, 2], [15.5, 4.5], [18, 7]];
const PUNTA_ABAJO: Pt[] = [[13, 2], [13, 7], [18, 7]];
const ESQ_HOJA: Paso[] = [[0, SANA], [0.15, SANA], [0.45, DOBLADA], [0.75, DOBLADA], [1, SANA]];
const ESQ_PUNTA: Paso[] = [[0, PUNTA], [0.15, PUNTA], [0.3, PUNTA_MEDIO, 2], [0.45, PUNTA_ABAJO, 3], [0.75, PUNTA_ABAJO], [0.88, PUNTA_MEDIO, 2], [1, PUNTA, 3]];

/** Reemplaza a la ruedita mientras se lee o se guarda. */
export function Esquina({ color, tam = 18 }: { color: string; tam?: number }) {
  const { p, estilo } = useBucle(1400, 0.6);
  const hoja = useAnimatedProps(() => ({ d: camino(forma(p.value, ESQ_HOJA)) }));
  const punta = useAnimatedProps(() => ({ d: camino(forma(p.value, ESQ_PUNTA)) }));
  return (
    <Animated.View style={estilo} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={tam} height={tam * 1.2} viewBox="0 0 20 24">
        <APath animatedProps={hoja} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
        <Path d="M5 11h6M5 15h10M5 19h10" stroke={color} strokeWidth={1.3} strokeLinecap="round" opacity={0.55} />
        <APath animatedProps={punta} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}

function Hojita() {
  return (
    <Svg width={18} height={21.6} viewBox="0 0 20 24" opacity={0.6}>
      <Polygon points="2,2 18,2 18,22 2,22" fill="none" stroke={L.sobreTapa} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}

function BarquitoChico() {
  return (
    <Svg width={22} height={24} viewBox="0 0 22 24">
      <Polygon points="1,12 11,3 21,12 17,20 5,20" fill={L.sobreTapa} />
      <Polygon points="7,12 11,3 15,12" fill={L.sobreTapaSuave} />
    </Svg>
  );
}

/** En el pie: una hojita por comprobante; la que se está leyendo dobla la punta y las leídas son barquitos. */
export function ProgresoPapel({ hechos, total }: { hechos: number; total: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 6 }} accessible={false} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: total }, (_, i) => {
        const estado = i < hechos ? "listo" : i === hechos ? "leyendo" : "falta";
        return (
          <Animated.View key={`${i}-${estado}`} entering={estado === "falta" ? undefined : ZoomIn.duration(240)} style={{ width: 22, height: 24, alignItems: "center", justifyContent: "center" }}>
            {estado === "listo" ? <BarquitoChico /> : estado === "leyendo" ? <Esquina color={L.sobreTapa} /> : <Hojita />}
          </Animated.View>
        );
      })}
    </View>
  );
}

// ---- Bollo ----

/** Un renglón que se borra: dónde estaba (relativo a la capa del bollo) y cómo se veía. */
export interface PiezaBollo {
  id: string;
  y: number;
  alto: number;
  demora: number;
  renglon: ReactNode;
}

const BOLLO_TAM = 50;
/** Lo que dura un bollo desde que se arruga hasta que cae en el botón. */
export const BOLLO_MS = 670;

/**
 * El renglón se arruga en el lugar, se vuelve un bollo de papel y cae en el botón Borrar (`destino`).
 * Va en una capa absoluta, encima del pie, que no toma toques.
 */
export function Bollo({ pieza, ancho, destino }: { pieza: PiezaBollo; ancho: number; destino: { x: number; y: number } }) {
  const arruga = useSharedValue(0);
  const queda = useSharedValue(1);
  const aparece = useSharedValue(0);
  const vuelo = useSharedValue(0);

  useEffect(() => {
    const d = pieza.demora;
    arruga.value = withDelay(d, withTiming(1, { duration: 230, easing: Easing.bezier(0.5, 0, 0.5, 1) }));
    queda.value = withDelay(d + 175, withTiming(0, { duration: 80 }));
    aparece.value = withDelay(d + 160, withTiming(1, { duration: 80 }));
    vuelo.value = withDelay(d + 230, withTiming(1, { duration: 440, easing: Easing.linear }));
  }, [pieza.demora, arruga, queda, aparece, vuelo]);

  const hoja = useAnimatedStyle(() => {
    const k = arruga.value;
    return {
      opacity: queda.value,
      transform: [
        { translateY: interpolate(k, [0, 0.45, 1], [0, -5, -8]) },
        { scaleX: interpolate(k, [0, 0.45, 1], [1, 0.56, 0.19]) },
        { scaleY: interpolate(k, [0, 0.45, 1], [1, 0.96, 0.8]) },
        { rotate: `${interpolate(k, [0, 0.45, 1], [0, -3, 7])}deg` },
      ],
    };
  });
  const arrugas = useAnimatedStyle(() => ({ opacity: arruga.value }));

  const cx = ancho / 2;
  const cy = pieza.y + pieza.alto / 2 - 8;
  const dx = destino.x - cx;
  const dy = destino.y - cy;
  const bollo = useAnimatedStyle(() => {
    const v = vuelo.value;
    // Sube un poco y cae en el botón: parábola, el giro sigue todo el vuelo.
    const y = v < 0.32 ? -56 * curvar(v / 0.32, 3) : -56 + (dy + 56) * curvar((v - 0.32) / 0.68, 2);
    return {
      opacity: aparece.value * (v > 0.86 ? 1 - (v - 0.86) / 0.14 : 1),
      transform: [{ translateX: dx * v }, { translateY: y }, { rotate: `${330 * v}deg` }, { scale: 1 - 0.45 * Math.max(0, (v - 0.32) / 0.68) }],
    };
  });

  return (
    <>
      <Animated.View style={[{ position: "absolute", left: 0, top: pieza.y, width: ancho, height: pieza.alto, overflow: "hidden", backgroundColor: L.hoja }, hoja]}>
        {pieza.renglon}
        <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, arrugas]}>
          <Svg width="100%" height="100%" viewBox="0 0 340 64" preserveAspectRatio="none">
            <Rect width={340} height={64} fill={L.tinta} fillOpacity={0.07} />
            <Path d="M18 0 64 34 40 64M120 0 96 26 150 64M170 0 210 30 186 64M250 0 232 38 284 64M300 0 330 30 316 64M0 22 90 40 200 18 340 44" fill="none" stroke={L.tinta} strokeOpacity={0.25} strokeWidth={1.3} />
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[{ position: "absolute", left: cx - BOLLO_TAM / 2, top: cy - BOLLO_TAM / 2, width: BOLLO_TAM, height: BOLLO_TAM }, bollo]}>
        <PapelArrugado />
      </Animated.View>
    </>
  );
}

const CARAS: [string, string][] = [
  ["24,3 33,5 30,13", "#ffffff"], ["24,3 30,13 19,15", "#eef2f8"], ["15,5 24,3 19,15", "#ffffff"], ["8,11 15,5 19,15", "#e3e9f3"],
  ["33,5 41,11 30,13", "#e9eef6"], ["41,11 37,24 30,13", "#ffffff"], ["41,11 45,20 37,24", "#dfe6f1"], ["45,20 44,30 37,24", "#d3dceb"],
  ["44,30 39,39 29,34 37,24", "#c9d3e4"], ["39,39 30,45 29,34", "#d6deeb"], ["30,45 19,45 16,32 29,34", "#e7ecf4"], ["19,45 10,40 16,32", "#d9e0ec"],
  ["10,40 4,31 16,32", "#eef2f8"], ["4,31 3,21 16,32", "#f4f7fb"], ["3,21 8,11 19,15", "#ffffff"], ["3,21 19,15 24,23 16,32", "#e9eef6"],
  ["19,15 30,13 24,23", "#f7f9fc"], ["30,13 37,24 24,23", "#e4eaf3"], ["37,24 29,34 24,23", "#dbe2ee"], ["29,34 16,32 24,23", "#edf1f7"],
];

/** El bollo: caras de papel, pedazos de rayas celestes y uno del margen rojo. */
function PapelArrugado() {
  return (
    <Svg width={BOLLO_TAM} height={BOLLO_TAM} viewBox="0 0 48 48">
      {CARAS.map(([puntos, color]) => (
        <Polygon key={puntos} points={puntos} fill={color} stroke="#c3cde0" strokeWidth={0.6} strokeLinejoin="round" />
      ))}
      <Path d="M12 18 20 20M26 28 35 27M8 28 14 30M21 8 28 9" stroke="#b9cbe6" strokeLinecap="round" />
      <Path d="M31 16 34 22" stroke={L.margen} strokeOpacity={0.75} strokeWidth={1.2} strokeLinecap="round" />
      <Polygon points="24,3 33,5 41,11 45,20 44,30 39,39 30,45 19,45 10,40 4,31 3,21 8,11 15,5" fill="none" stroke="#a9b6cc" />
    </Svg>
  );
}

// ---- Avión ----

interface Vuelo {
  x: number;
  y: number;
  /** Sobre la tapa azul la raya va clara; sobre la hoja, en lápiz. */
  sobreTapa: boolean;
  n: number;
}

let despegar: ((v: Vuelo) => boolean) | null = null;
let vuelos = 0;
const VUELO_MS = 1900;
/** El menú de compartir se abre cuando el avión ya está volando. */
const DESPEGUE_MS = 640;

/**
 * Hace volar el avión de papel desde (x, y) de la pantalla, donde se tocó.
 * Se resuelve cuando ya despegó; con "Quitar animaciones" se resuelve enseguida.
 */
export function volarAvion(desde: { x: number; y: number }, sobreTapa = false): Promise<void> {
  if (!despegar?.({ ...desde, sobreTapa, n: ++vuelos })) return Promise.resolve();
  return new Promise((listo) => setTimeout(listo, DESPEGUE_MS));
}

const HOJA_AVION: Pt[] = [[2, 7], [38, 7], [38, 20], [38, 33], [2, 33], [2, 20]];
const AVION: Pt[] = [[2, 4], [38, 20], [38, 20], [38, 20], [2, 36], [12, 20]];

/** Va una sola vez en el layout raíz, encima de todo, sin tomar toques. */
export function Avion() {
  const reducido = useReducedMotion();
  const [vuelo, setVuelo] = useState<Vuelo | null>(null);

  useEffect(() => {
    despegar = (v) => {
      if (reducido) return false;
      setVuelo(v);
      return true;
    };
    return () => {
      despegar = null;
    };
  }, [reducido]);

  useEffect(() => {
    if (!vuelo) return;
    const id = setTimeout(() => setVuelo(null), VUELO_MS + 50);
    return () => clearTimeout(id);
  }, [vuelo]);

  if (!vuelo) return null;
  return <VueloDeAvion key={vuelo.n} vuelo={vuelo} />;
}

function VueloDeAvion({ vuelo }: { vuelo: Vuelo }) {
  const { width: W, height: Alto } = useWindowDimensions();
  const t = useSharedValue(0);
  const patron = useIdSvg("rayasAvion");

  useEffect(() => {
    t.value = withTiming(VUELO_MS, { duration: VUELO_MS, easing: Easing.linear });
  }, [t]);

  // Sube derecho desde el dedo, dobla y sale por arriba hacia la izquierda.
  const x0 = vuelo.x;
  const y0 = vuelo.y - 28;
  const c1: Pt = [x0, y0 - 160];
  const c2: Pt = [x0 - W * 0.55, y0 - 150];
  const p3: Pt = [-80, Math.min(-80, y0 - 320)];

  const punto = (f: number): Pt => {
    "worklet";
    const u = 1 - f;
    return [
      u * u * u * x0 + 3 * u * u * f * c1[0] + 3 * u * f * f * c2[0] + f * f * f * p3[0],
      u * u * u * y0 + 3 * u * u * f * c1[1] + 3 * u * f * f * c2[1] + f * f * f * p3[1],
    ];
  };
  const tramoVuelo = (ms: number) => {
    "worklet";
    const f = avance(ms, 620, 620 + 820);
    return f * f;
  };

  const avion = useAnimatedStyle(() => {
    const ms = t.value;
    const sube = curvar(avance(ms, 0, 240), 3);
    const f = tramoVuelo(ms);
    let x = x0;
    let y = vuelo.y - 28 * sube;
    let angulo = -Math.PI / 2;
    if (f > 0) {
      const a = punto(f);
      const b = punto(Math.min(1, f + 0.01));
      x = a[0];
      y = a[1];
      angulo = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    return {
      opacity: sube,
      transform: [{ translateX: x - 22 }, { translateY: y - 22 }, { rotate: `${angulo}rad` }, { scale: 0.6 + 0.4 * sube }],
    };
  });
  const plegado = useAnimatedProps(() => {
    const k = curvar(avance(t.value, 260, 600), 1);
    return { d: camino(HOJA_AVION.map((q, j) => [q[0] + (AVION[j][0] - q[0]) * k, q[1] + (AVION[j][1] - q[1]) * k] as Pt)) };
  });
  const pliegue = useAnimatedProps(() => ({ opacity: avance(t.value, 260, 600) }));
  const estela = useAnimatedProps(() => {
    const ms = t.value;
    const f = tramoVuelo(ms);
    const pts: Pt[] = [];
    for (let i = 0; i <= 28; i++) pts.push(punto((f * i) / 28));
    return { d: f > 0 ? camino(pts, false) : "M0 0", opacity: ms < 1100 ? 1 : Math.max(0, 1 - (ms - 1100) / 800) };
  });

  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 2000 }}>
      <Svg width={W} height={Alto} style={{ position: "absolute" }}>
        <APath animatedProps={estela} fill="none" stroke={vuelo.sobreTapa ? L.sobreTapaSuave : L.lapiz} strokeWidth={1.6} strokeDasharray={[3, 6]} strokeLinecap="round" />
      </Svg>
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: 44, height: 44 }, avion]}>
        <Svg width={44} height={44} viewBox="0 0 40 40">
          <Defs>
            <Pattern id={patron} patternUnits="userSpaceOnUse" width={5} height={40}>
              <Rect width={5} height={40} fill={L.papel} />
              <Line x1={4.5} x2={4.5} y1={0} y2={40} stroke={L.renglon} />
            </Pattern>
          </Defs>
          <APath animatedProps={plegado} fill={`url(#${patron})`} stroke={L.tapa} strokeWidth={1.2} strokeLinejoin="round" />
          <APath animatedProps={pliegue} d="M12 20H38" stroke={L.tapa} strokeWidth={1} />
        </Svg>
      </Animated.View>
    </View>
  );
}
