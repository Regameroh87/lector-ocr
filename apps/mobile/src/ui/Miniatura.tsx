// Una hoja en miniatura (en Revisar y en el documento): la foto como papel suelto, su número abajo,
// una ✕ en la esquina para sacarla de un toque y, al elegir varias, el círculo de elección.
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { libreta as L } from "./estilos";
import { BotonTapa, Icono, Marca } from "./libreta";

export function Miniatura({
  uri,
  numero,
  ancho,
  aviso,
  eligiendo,
  elegida,
  onPress,
  onLongPress,
  onSacar,
  pista = "Tocá para acomodarla. Mantené apretado para elegir varias.",
  children,
}: {
  uri?: string | null;
  numero: number;
  ancho: number;
  /** Borde y número en ámbar: hay que mirarla (bordes dudosos). */
  aviso?: boolean;
  /** Modo elegir varias: se ve el círculo y no la ✕. */
  eligiendo?: boolean;
  elegida?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Sin esto no hay ✕ (por ejemplo, la única hoja de un documento). */
  onSacar?: () => void;
  /** Qué pasa al tocarla, para el lector de pantalla. */
  pista?: string;
  /** Lo que va encima de la foto (preparando, error). */
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={eligiendo ? "checkbox" : "button"}
      accessibilityState={eligiendo ? { checked: !!elegida } : undefined}
      accessibilityLabel={`Hoja ${numero}${aviso ? ", revisar bordes" : ""}`}
      accessibilityHint={eligiendo ? undefined : pista}
      style={({ pressed }) => ({ width: ancho, gap: 6, opacity: pressed ? 0.85 : 1 })}
    >
      <View
        style={{
          width: ancho,
          aspectRatio: 0.72,
          backgroundColor: L.papel,
          borderWidth: elegida ? 3 : aviso ? 2 : 1,
          borderColor: elegida ? L.tapa : aviso ? L.aviso : L.renglon,
        }}
      >
        {uri ? <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" /> : null}
        {children}
        {eligiendo ? (
          <View pointerEvents="none" style={{ position: "absolute", top: 8, left: 8, borderRadius: 13, backgroundColor: L.papel, padding: 2 }}>
            <Marca activa={!!elegida} />
          </View>
        ) : onSacar ? (
          <Pressable
            onPress={onSacar}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Sacar la hoja ${numero}`}
            style={({ pressed }) => ({
              position: "absolute",
              top: 6,
              right: 6,
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? L.seleccionado : L.papel,
              borderWidth: 1,
              borderColor: L.renglon,
            })}
          >
            <Icono nombre="cerrar" color={L.tinta} tam={18} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
        {aviso && <Icono nombre="aviso" color={L.aviso} tam={16} />}
        <Text style={{ fontSize: 12, color: aviso ? L.aviso : L.lapiz, fontWeight: aviso ? "600" : "400", fontVariant: ["tabular-nums"] }}>{numero}</Text>
      </View>
    </Pressable>
  );
}

/** "Elegir" / "Listo" a la derecha de un rótulo, para entrar y salir del modo elegir varias. */
export function AccionRotulo({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ minHeight: 48, justifyContent: "flex-end", paddingBottom: 0, paddingLeft: 12, opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ fontSize: 14, fontWeight: "600", color: L.tapa }}>{texto}</Text>
    </Pressable>
  );
}

/**
 * Lo que va en el pie mientras se eligen hojas: cuántas, Todas/Ninguna, mover (con una sola
 * elegida) y Sacar. `nota` explica por qué no se puede sacar (todas las hojas de un documento).
 */
export function PieEleccion({
  cantidad,
  total,
  onTodas,
  onCancelar,
  onSacar,
  onMover,
  onSeparar,
  puedeAntes,
  puedeDespues,
  nota,
}: {
  cantidad: number;
  total: number;
  onTodas: () => void;
  onCancelar: () => void;
  onSacar: () => void;
  onMover?: (delta: -1 | 1) => void;
  /** Pasar las hojas elegidas a un documento nuevo. */
  onSeparar?: () => void;
  puedeAntes?: boolean;
  puedeDespues?: boolean;
  nota?: string | null;
}) {
  const todas = cantidad === total && total > 0;
  return (
    <>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
        <Text style={{ color: L.sobreTapaSuave, fontSize: 13 }} accessibilityLiveRegion="polite">
          {nota ?? `${cantidad} ${cantidad === 1 ? "elegida" : "elegidas"}`}
        </Text>
        <Pressable onPress={onTodas} accessibilityRole="button" style={{ minHeight: 48, minWidth: 48, justifyContent: "center", alignItems: "flex-end", paddingHorizontal: 8 }}>
          <Text style={{ color: L.sobreTapa, fontSize: 13, fontWeight: "600" }}>{todas ? "Ninguna" : "Todas"}</Text>
        </Pressable>
      </View>
      {cantidad === 1 && onMover && (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BotonTapa texto="Antes" icono="izquierda" etiqueta="Mover la hoja antes" deshabilitado={!puedeAntes} onPress={() => onMover(-1)} />
          <BotonTapa texto="Después" icono="derecha" etiqueta="Mover la hoja después" deshabilitado={!puedeDespues} onPress={() => onMover(1)} />
        </View>
      )}
      {onSeparar && cantidad > 0 && !todas && (
        <View style={{ flexDirection: "row" }}>
          <BotonTapa texto={cantidad > 1 ? `Pasar ${cantidad} hojas a otro documento` : "Pasar a otro documento"} icono="archivo" etiqueta="Separar las hojas elegidas en un documento nuevo" onPress={onSeparar} />
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <BotonTapa texto="Cancelar" onPress={onCancelar} />
        <BotonTapa
          texto={cantidad > 1 ? `Sacar ${cantidad} hojas` : "Sacar hoja"}
          icono="borrar"
          principal
          peligro
          ancho={1.6}
          deshabilitado={!cantidad || !!nota}
          onPress={onSacar}
        />
      </View>
    </>
  );
}
