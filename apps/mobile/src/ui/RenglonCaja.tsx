// El acceso a Caja: el primer renglón del inicio. Tocar el renglón la abre; el micrófono, graba directo.
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { totalesDe } from "@lector/core/movimientos";
import { hoyLocal, useMovimientos } from "@/lib/caja";
import { plata } from "@/lib/formato";
import { libreta as L } from "./estilos";
import { Icono, Margen } from "./libreta";

export function RenglonCaja() {
  const movs = useMovimientos();
  const mes = hoyLocal().slice(0, 7);
  const delMes = movs.filter((m) => m.fecha.startsWith(mes));
  const t = totalesDe(delMes, "ARS");
  const detalle = delMes.length ? `Este mes salió ${plata(Math.round(t.salio))}${t.entro ? ` y entró ${plata(Math.round(t.entro))}` : ""}` : "Anotá gastos e ingresos hablando";
  return (
    <View style={{ minHeight: L.renglonAlto, flexDirection: "row", alignItems: "stretch", borderBottomWidth: 1, borderColor: L.renglon }}>
      <Margen />
      <Pressable
        onPress={() => router.push("/grabar")}
        accessibilityRole="button"
        accessibilityLabel="Grabar un gasto o un ingreso"
        style={({ pressed }) => ({ width: L.margenX, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent" })}
      >
        <Icono nombre="microfono" color={L.tapa} tam={28} />
      </Pressable>
      <Pressable
        onPress={() => router.push("/caja")}
        accessibilityRole="button"
        accessibilityLabel={`Caja. ${detalle}`}
        style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 20, paddingVertical: 8, backgroundColor: pressed ? L.seleccionado : "transparent" })}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: L.tapa }}>Caja</Text>
          <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{detalle}</Text>
        </View>
        <Icono nombre="derecha" color={L.lapiz} tam={20} />
      </Pressable>
    </View>
  );
}
