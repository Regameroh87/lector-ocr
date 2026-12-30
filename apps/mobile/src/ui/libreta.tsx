// Piezas de "La libreta del almacén" (DESIGN.md) para todas las pantallas:
// tapa azul arriba y abajo, hoja rayada cada 64 dp con el margen rojo, rótulos en condensada.
// Nada flota sobre la hoja: sin tarjetas ni sombras. El azul solo en la tapa, los rótulos y la marca.
import type { ReactElement, ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tonoControl, type ResumenControl } from "@/lib/control";
import { libreta as L } from "./estilos";
import { Esquina, ProgresoPapel } from "./origami";

// ---- Íconos ----
// Material Symbols dibujados con su fuente (cargada en el layout con useFonts). No se usa expo-symbols:
// en Android rompe la app al cargarse ("Cannot read property 'EventEmitter' of undefined") y la deja en negro.

const ICONOS = {
  mas: 0xe145,
  menu: 0xe5d4,
  cerrar: 0xe5cd,
  aviso: 0xe002,
  girar: 0xe41a,
  bordes: 0xe663,
  entera: 0xe3c2,
  borrar: 0xe872,
  recuperar: 0xe938,
  compartir: 0xe80d,
  imprimir: 0xe8ad,
  buscar: 0xe8b6,
  listo: 0xe5ca,
  luz: 0xf00b,
  luzApagada: 0xf00a,
  teclado: 0xe312,
  codigoBarras: 0xe70b,
  camara: 0xe412,
  menos: 0xe15b,
  escanear: 0xe5fa,
  importar: 0xe9fc,
  carpeta: 0xe2c7,
  fotos: 0xe413,
  archivo: 0xe415,
  leer: 0xf02f,
  tabla: 0xf1be,
  derecha: 0xe5cc,
  izquierda: 0xe5cb,
  todos: 0xe877,
  ninguno: 0xe9d3,
  mover: 0xe675,
  renombrar: 0xe3c9,
  texto: 0xe873,
  info: 0xe88e,
  atras: 0xe5c4,
  banco: 0xe84f,
  bloqueado: 0xe14b,
  tendencia: 0xe8e3,
  denuncia: 0xe160,
  credencial: 0xea67,
  tildado: 0xe86c,
  abrir: 0xe5cf,
  cerrarLista: 0xe5ce,
  cheque: 0xf1b6,
  numeros: 0xe0bc,
  compu: 0xe30c,
  microfono: 0xe31d,
  widget: 0xe1bd,
} as const;

export type NombreIcono = keyof typeof ICONOS;

export const FUENTE_ICONOS = "MaterialSymbols_400Regular";

export function Icono({ nombre, color = L.tinta, tam = 24 }: { nombre: NombreIcono; color?: string; tam?: number }) {
  return (
    // Sin allowFontScaling el dibujo crecía con la letra del teléfono y la caja no: se cortaba.
    <Text aria-hidden accessible={false} allowFontScaling={false} style={{ fontFamily: FUENTE_ICONOS, fontSize: tam, lineHeight: tam, width: tam, height: tam, color, textAlign: "center", includeFontPadding: false }}>
      {String.fromCodePoint(ICONOS[nombre])}
    </Text>
  );
}

/** El mismo color para el control de un remito en el inicio, el documento y Controlar. */
export function colorControl(r: ResumenControl): string {
  const tono = tonoControl(r);
  return tono === "ok" ? L.ok : tono === "diferencia" ? L.error : L.lapiz;
}

// ---- Hoja ----

/** La línea roja del margen, de punta a punta del renglón. */
export function Margen() {
  return <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: L.margenX, width: 2, backgroundColor: L.margen, opacity: 0.75 }} />;
}

/** Encabezado de una parte de la hoja: mayúsculas condensadas en azul, apoyadas sobre la raya. */
export function Rotulo({ texto, derecha }: { texto: string; derecha?: ReactNode }) {
  return (
    <View style={{ height: L.renglonAlto, flexDirection: "row", alignItems: "flex-end", paddingBottom: 8, paddingRight: 20, borderBottomWidth: 1, borderColor: L.renglon }}>
      <Margen />
      <Text style={{ flex: 1, paddingLeft: L.margenX + 12, fontFamily: L.condensada, fontSize: 14, letterSpacing: 0.7, color: L.tapa }} accessibilityRole="header" numberOfLines={1}>
        {texto.toUpperCase()}
      </Text>
      {derecha}
    </View>
  );
}

/**
 * Un renglón de la hoja: 64 dp o más, margen rojo y raya celeste abajo.
 * `afuera` va del lado de afuera del margen (hora, marca, ícono); el resto, adentro.
 */
export function Renglon({
  afuera,
  children,
  derecha,
  onPress,
  onLongPress,
  elegido,
  deshabilitado,
  etiqueta,
  estilo,
  rol,
  marcado,
}: {
  afuera?: ReactNode;
  children: ReactNode;
  derecha?: ReactNode;
  onPress?: (e: GestureResponderEvent) => void;
  onLongPress?: () => void;
  elegido?: boolean;
  deshabilitado?: boolean;
  etiqueta?: string;
  estilo?: StyleProp<ViewStyle>;
  /** "radio" para elegir una opción entre varias, "checkbox" para elegir varios (con `marcado`): TalkBack dice cuál está elegida. */
  rol?: "radio" | "checkbox";
  marcado?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={deshabilitado || (!onPress && !onLongPress)}
      accessibilityRole={rol ?? (onPress ? "button" : undefined)}
      accessibilityState={rol ? { checked: !!marcado } : undefined}
      accessibilityLabel={etiqueta}
      style={({ pressed }) => [
        { minHeight: L.renglonAlto, flexDirection: "row", alignItems: "center", paddingRight: 20, borderBottomWidth: 1, borderColor: L.renglon, backgroundColor: pressed || elegido ? L.seleccionado : "transparent" },
        estilo,
      ]}
    >
      <Margen />
      <View style={{ width: L.margenX, alignItems: "center" }}>{afuera}</View>
      <View style={{ flex: 1, paddingLeft: 14, paddingVertical: 8, minWidth: 0 }}>{children}</View>
      {/* Un valor largo (una razón social) se parte en renglones en lugar de empujar la etiqueta afuera. */}
      {derecha ? <View style={{ flexShrink: 1, maxWidth: "62%", alignItems: "flex-end", paddingLeft: 8 }}>{derecha}</View> : null}
    </Pressable>
  );
}

/** Dato anotado en un renglón: qué es en lápiz, el valor en tinta y con cifras tabulares. */
export function Dato({ etiqueta, valor }: { etiqueta: string; valor: string | number | null | undefined }) {
  if (valor === null || valor === undefined || valor === "") return null;
  return (
    <Renglon derecha={<Text style={{ flexShrink: 1, fontSize: 16, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"], textAlign: "right" }} selectable>{String(valor)}</Text>}>
      <Text style={{ fontSize: 13, color: L.lapiz }}>{etiqueta}</Text>
    </Renglon>
  );
}

/** Acción escrita sobre la hoja: texto azul de rótulo con un ícono, sin botón dibujado. */
export function AccionHoja({ icono, texto, detalle, onPress, cargando, peligro }: { icono: NombreIcono; texto: string; detalle?: string; onPress: (e: GestureResponderEvent) => void; cargando?: boolean; peligro?: boolean }) {
  const color = peligro ? L.error : L.tapa;
  return (
    <Renglon onPress={onPress} deshabilitado={cargando} etiqueta={texto} afuera={cargando ? <ActivityIndicator color={color} /> : <Icono nombre={icono} color={color} />} derecha={<Icono nombre="derecha" color={L.lapiz} tam={20} />}>
      <Text style={{ fontSize: 16, fontWeight: "600", color }}>{texto}</Text>
      {detalle ? <Text style={{ fontSize: 13, color: L.lapiz }}>{detalle}</Text> : null}
    </Renglon>
  );
}

// ---- Tapa ----

/** El pie azul de la pantalla, con el área segura de abajo. */
export function Pie({ children, flotante = true }: { children: ReactNode; flotante?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        { backgroundColor: L.tapa, paddingTop: 12, paddingHorizontal: 16, paddingBottom: insets.bottom + 12, gap: 10 },
        flotante && { position: "absolute", left: 0, right: 0, bottom: 0 },
      ]}
    >
      {children}
    </View>
  );
}

/** Lo que tiene que dejar libre una lista para que el pie no tape el último renglón. */
export function useColchonPie(filas = 1): number {
  return 24 + filas * 66 + useSafeAreaInsets().bottom;
}

/** Botón sobre la tapa: el principal es blanco con texto azul (rojo si `peligro`: borrar, sacar); los demás, con contorno. */
export function BotonTapa({
  texto,
  icono,
  principal,
  peligro,
  ancho = 1,
  cargando,
  deshabilitado,
  etiqueta,
  onPress,
}: {
  texto: string;
  icono?: NombreIcono;
  principal?: boolean;
  peligro?: boolean;
  ancho?: number;
  cargando?: boolean;
  deshabilitado?: boolean;
  etiqueta?: string;
  onPress: () => void;
}) {
  const color = principal ? (peligro ? L.error : L.tapa) : L.sobreTapa;
  return (
    <Pressable
      onPress={onPress}
      disabled={cargando || deshabilitado}
      accessibilityRole="button"
      accessibilityLabel={etiqueta ?? texto}
      accessibilityState={{ disabled: !!(cargando || deshabilitado), busy: !!cargando }}
      style={({ pressed }) => ({
        // flex reparte el ancho en una fila; minHeight evita que, solo en una columna, quede con alto 0.
        flex: ancho,
        height: 56,
        minHeight: 56,
        borderRadius: 16,
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 8,
        backgroundColor: principal ? L.sobreTapa : "transparent",
        borderWidth: principal ? 0 : 1.5,
        borderColor: L.tapaBorde,
        opacity: cargando || deshabilitado ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      {cargando ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icono && <Icono nombre={icono} color={color} tam={20} />}
          <Text style={{ flexShrink: 1, fontSize: 16, fontWeight: "600", color }} numberOfLines={1} adjustsFontSizeToFit>
            {texto}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * Lo que pasa mientras se guarda o se lee, en lugar de los botones del pie: una hojita que dobla la punta.
 * Con `avance` (leyendo varios), una hojita por comprobante y las leídas se vuelven barquitos.
 */
export function EstadoTapa({ texto, avance }: { texto: string; avance?: { hechos: number; total: number } | null }) {
  return (
    <View style={{ height: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }} accessibilityLiveRegion="polite">
      {avance && avance.total > 1 && avance.total <= 6 ? <ProgresoPapel hechos={avance.hechos} total={avance.total} /> : <Esquina color={L.sobreTapa} />}
      <Text style={{ color: L.sobreTapa, fontSize: 15 }}>{texto}</Text>
    </View>
  );
}

/** Opción sobre la tapa (filtros, carpetas, fotocopia/color/original). */
export function ChipTapa({ texto, activo, etiqueta, onPress, onLongPress }: { texto: string; activo: boolean; etiqueta?: string; onPress: () => void; onLongPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ selected: activo }}
      accessibilityLabel={etiqueta ?? texto}
      hitSlop={6}
      style={({ pressed }) => ({
        height: 36,
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: activo ? L.sobreTapa : "transparent",
        borderWidth: 1.5,
        borderColor: activo ? L.sobreTapa : L.tapaBorde,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ fontSize: 14, fontWeight: "600", color: activo ? L.tapa : L.sobreTapa }}>{texto}</Text>
    </Pressable>
  );
}

/** Círculo de elección: vacío con contorno lápiz, lleno de azul con un tilde, o con una raya (`media`: algunos sí y otros no). */
export function Marca({ activa, media }: { activa: boolean; media?: boolean }) {
  const llena = activa || media;
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: llena ? 0 : 1.5, borderColor: L.lapiz, backgroundColor: llena ? L.tapa : "transparent", alignItems: "center", justifyContent: "center" }}>
      {activa ? (
        <View style={{ width: 10, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: L.sobreTapa, transform: [{ rotate: "-45deg" }], marginTop: -2 }} />
      ) : media ? (
        <View style={{ width: 10, height: 2, backgroundColor: L.sobreTapa }} />
      ) : null}
    </View>
  );
}

/**
 * Acción de una barra de abajo: ícono arriba y nombre abajo, sobre la tapa.
 * `destacada` (una sola por barra) lleva el ícono en una pastilla blanca, como el botón principal.
 */
export function AccionTapa({
  icono,
  texto,
  etiqueta,
  deshabilitado,
  cargando,
  destacada,
  onPress,
}: {
  icono: NombreIcono;
  texto: string;
  etiqueta?: string;
  deshabilitado?: boolean;
  cargando?: boolean;
  destacada?: boolean;
  onPress: () => void;
}) {
  const color = destacada ? L.tapa : L.sobreTapa;
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado || cargando}
      accessibilityRole="button"
      accessibilityLabel={etiqueta ?? texto}
      accessibilityState={{ disabled: !!(deshabilitado || cargando), busy: !!cargando }}
      style={{ flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", gap: 4, opacity: deshabilitado ? 0.45 : 1 }}
    >
      {({ pressed }) => (
        <>
          <View
            style={{
              width: 56,
              height: 32,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: destacada ? (pressed ? L.sobreTapaSuave : L.sobreTapa) : pressed ? "rgba(255,255,255,0.16)" : "transparent",
            }}
          >
            {cargando ? <ActivityIndicator color={color} /> : <Icono nombre={icono} color={color} />}
          </View>
          <Text style={{ fontSize: 12, fontWeight: destacada ? "700" : "500", color: L.sobreTapa }} numberOfLines={1}>
            {texto}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** Opciones del encabezado de todas las pantallas internas: tapa azul con el título en condensada. */
export const encabezadoTapa = {
  headerStyle: { backgroundColor: L.tapa },
  headerTintColor: L.sobreTapa,
  headerTitleStyle: { fontFamily: L.condensada, fontSize: 20, color: L.sobreTapa },
  headerShadowVisible: false,
  statusBarStyle: "light" as const,
  contentStyle: { backgroundColor: L.hoja },
  headerBackButtonDisplayMode: "minimal" as const,
};

/**
 * Lo que va a la derecha del encabezado (`...derechaEncabezado(<BotonEncabezado … />)` en las opciones).
 * Desde iOS 26 el sistema le pone abajo una cápsula clara y el ícono blanco casi no se ve: se la saca.
 */
export function derechaEncabezado(elemento: ReactElement | null) {
  return {
    headerRight: elemento ? () => elemento : undefined,
    ...(Platform.OS === "ios" && {
      unstable_headerRightItems: elemento ? () => [{ type: "custom" as const, element: elemento, hidesSharedBackground: true }] : undefined,
    }),
  };
}

/** Botón de ícono para el encabezado (sobre la tapa; sobre la hoja, con `color`). */
export function BotonEncabezado({ icono, etiqueta, color = L.sobreTapa, onPress }: { icono: NombreIcono; etiqueta: string; color?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={etiqueta} style={({ pressed }) => ({ width: 48, height: 48, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
      <Icono nombre={icono} color={color} />
    </Pressable>
  );
}
