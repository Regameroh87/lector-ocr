import { View } from "react-native";
import type { Filtro } from "../../modules/hojas";
import { ChipTapa } from "./libreta";

const FILTROS: { valor: Filtro; texto: string }[] = [
  { valor: "fotocopia", texto: "Fotocopia" },
  { valor: "color", texto: "Color" },
  { valor: "original", texto: "Original" },
];

/** Fotocopia · Color · Original, sobre la tapa. */
export function SelectorFiltro({ valor, onCambio }: { valor: Filtro; onCambio: (f: Filtro) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }} accessibilityRole="radiogroup" accessibilityLabel="Filtro de la hoja">
      {FILTROS.map((f) => (
        <ChipTapa key={f.valor} texto={f.texto} activo={f.valor === valor} onPress={() => onCambio(f.valor)} />
      ))}
    </View>
  );
}
