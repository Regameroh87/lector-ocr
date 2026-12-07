// La tira de hojas debajo del visor, sobre la tapa: una miniatura por hoja (la que se ve, recuadrada en blanco)
// y al final el lugar para agregar más. Mantener apretada una hoja entra en el modo elegir varias.
// Cuando se suman hojas, la tira se corre hasta el final: se ven la última y el "+".
import { Image } from "expo-image";
import { useEffect, useRef, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { libreta as L } from "./estilos";
import { Icono, Marca } from "./libreta";

const ANCHO = 48;
const ALTO = 66;
/** Recuadro de la hoja que se ve más el aire entre miniaturas. */
const PASO = ANCHO + 8 + 10;

export const ALTO_TIRA = 88;

export function TiraHojas({
  paginas,
  uri,
  actual,
  onVer,
  eligiendo,
  elegidas,
  onAlternar,
  onMantener,
  onAgregar,
  agregando,
  dudosas,
  derecha,
}: {
  paginas: string[];
  uri: (nombre: string) => string;
  actual: number;
  onVer: (i: number) => void;
  eligiendo: boolean;
  elegidas?: Set<string> | null;
  onAlternar: (nombre: string) => void;
  onMantener: (nombre: string) => void;
  onAgregar: () => void;
  /** Mientras se suman hojas, el "+" muestra que está trabajando. */
  agregando: boolean;
  /** Hojas cuyos bordes hay que mirar: llevan la marca de aviso. */
  dudosas?: Set<string>;
  derecha?: ReactNode;
}) {
  const reducir = useReducedMotion();
  const tira = useRef<ScrollViewInstance>(null);
  const hojasAntes = useRef(paginas.length);

  // La hoja que se ve queda a la vista en la tira (se pasó deslizando el visor).
  useEffect(() => {
    // La última: hasta el final, así también se ve el "+" (y no pelea con el corrimiento al sumar hojas).
    if (actual === paginas.length - 1) tira.current?.scrollToEnd({ animated: !reducir });
    else tira.current?.scrollTo({ x: Math.max(0, actual * PASO - PASO), animated: !reducir });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual, reducir]);

  return (
    <View style={{ height: ALTO_TIRA, flexDirection: "row", alignItems: "center", backgroundColor: L.tapa }}>
      <ScrollView
        ref={tira}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingLeft: 16, paddingRight: 12, gap: 10, alignItems: "center" }}
        onContentSizeChange={() => {
          if (paginas.length > hojasAntes.current) tira.current?.scrollToEnd({ animated: !reducir });
          hojasAntes.current = paginas.length;
        }}
      >
        {paginas.map((nombre, i) => {
          const vista = i === actual;
          const elegida = !!elegidas?.has(nombre);
          const dudosa = !!dudosas?.has(nombre);
          return (
            <Pressable
              key={nombre}
              onPress={() => (eligiendo ? onAlternar(nombre) : onVer(i))}
              onLongPress={eligiendo ? undefined : () => onMantener(nombre)}
              accessibilityRole={eligiendo ? "checkbox" : "button"}
              accessibilityState={eligiendo ? { checked: elegida } : { selected: vista }}
              accessibilityLabel={`Hoja ${i + 1} de ${paginas.length}${dudosa ? ", revisar los bordes" : ""}`}
              accessibilityHint={eligiendo ? undefined : "Tocá para verla arriba. Mantené apretado para elegir varias."}
              style={({ pressed }) => ({
                padding: 2,
                borderWidth: 2,
                borderColor: vista && !eligiendo ? L.sobreTapa : "transparent",
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <View style={{ width: ANCHO, height: ALTO, backgroundColor: L.papel }}>
                <Image source={{ uri: uri(nombre) }} style={{ flex: 1, opacity: eligiendo && !elegida ? 0.7 : 1 }} contentFit="cover" contentPosition="top" transition={0} />
                {dudosa && !eligiendo && (
                  // Sobre papel blanco para que el ámbar se lea también sobre la tapa azul.
                  <View pointerEvents="none" style={{ position: "absolute", top: 3, right: 3, width: 22, height: 22, borderRadius: 11, backgroundColor: L.papel, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: L.aviso }}>
                    <Icono nombre="aviso" color={L.aviso} tam={15} />
                  </View>
                )}
                {eligiendo && (
                  <View pointerEvents="none" style={{ position: "absolute", top: 4, left: 4, borderRadius: 13, backgroundColor: L.papel, padding: 1 }}>
                    <Marca activa={elegida} />
                  </View>
                )}
              </View>
            </Pressable>
          );
        })}
        {!eligiendo && (
          <Pressable
            onPress={onAgregar}
            disabled={agregando}
            accessibilityRole="button"
            accessibilityLabel="Agregar hojas"
            accessibilityState={{ busy: agregando }}
            style={({ pressed }) => ({
              width: ANCHO + 8,
              height: ALTO + 8,
              borderWidth: 1.5,
              borderStyle: "dashed",
              // Android no dibuja la raya punteada con esquinas rectas.
              borderRadius: 1,
              borderColor: "rgba(255,255,255,0.7)",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? "rgba(255,255,255,0.16)" : "transparent",
            })}
          >
            {agregando ? <ActivityIndicator color={L.sobreTapa} /> : <Icono nombre="mas" color={L.sobreTapa} tam={26} />}
          </Pressable>
        )}
      </ScrollView>
      {derecha}
    </View>
  );
}
