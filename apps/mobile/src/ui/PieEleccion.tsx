// El pie mientras se eligen hojas de un documento: cuántas, Todas/Ninguna, mover, pasar a otro documento y sacar.
import { Pressable, Text, View } from "react-native";
import { libreta as L } from "./estilos";
import { BotonTapa } from "./libreta";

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
