// La papelera de Caja: los movimientos borrados quedan 30 días, por si hacen falta.
import { Stack } from "expo-router";
import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { DIAS_PAPELERA } from "@/lib/almacen";
import { borrarCajaParaSiempre, recuperarMovimientos, usePapeleraCaja } from "@/lib/caja";
import { fechaCorta, plata } from "@/lib/formato";
import { NO_SE_GUARDO } from "@/lib/indice";
import { avisar } from "@/ui/avisos";
import { confirmar } from "@/ui/dialogos";
import { libreta as L } from "@/ui/estilos";
import { BotonTapa, Marca, Pie, Renglon, useColchonPie } from "@/ui/libreta";

export default function PapeleraCaja() {
  const movs = usePapeleraCaja();
  const colchon = useColchonPie();
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const elegidos = movs.filter((m) => seleccion.includes(m.id)).map((m) => m.id);
  const n = elegidos.length;

  function recuperar() {
    if (!recuperarMovimientos(elegidos)) return avisar("error", "No se pudo recuperar", NO_SE_GUARDO);
    setSeleccion([]);
    avisar("ok", n === 1 ? "Movimiento recuperado" : `${n} movimientos recuperados`, "Volvieron a su día.");
  }

  async function borrar() {
    const ids = n ? elegidos : movs.map((m) => m.id);
    const si = await confirmar({
      titulo: n ? "Borrar para siempre" : "Vaciar la papelera",
      texto: `${ids.length === 1 ? "Se borra 1 movimiento" : `Se borran ${ids.length} movimientos`} de este teléfono. No se puede deshacer.`,
      boton: n ? "Borrar" : "Vaciar",
      peligro: true,
    });
    if (!si) return;
    if (!borrarCajaParaSiempre(ids)) return avisar("error", "No se pudo borrar", NO_SE_GUARDO);
    setSeleccion([]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ title: n ? `${n} ${n === 1 ? "elegido" : "elegidos"}` : "Papelera de Caja" }} />
      <FlatList
        data={movs}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ paddingBottom: colchon }}
        ListHeaderComponent={
          movs.length ? (
            <Renglon>
              <Text style={{ fontSize: 15, lineHeight: 21, color: L.lapiz }}>Tocá los que quieras recuperar. A los {DIAS_PAPELERA} días se borran solos.</Text>
            </Renglon>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={{ paddingTop: 72, paddingLeft: L.margenX + 16, paddingRight: 24, gap: 8 }}>
            <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }}>LA PAPELERA ESTÁ VACÍA</Text>
            <Text style={{ fontSize: 15, lineHeight: 22, color: L.lapiz }}>Lo que borres de Caja queda acá {DIAS_PAPELERA} días.</Text>
          </View>
        }
        renderItem={({ item: m }) => {
          const elegido = seleccion.includes(m.id);
          return (
            <Renglon
              rol="checkbox"
              marcado={elegido}
              elegido={elegido}
              onPress={() => setSeleccion((s) => (elegido ? s.filter((x) => x !== m.id) : [...s, m.id]))}
              etiqueta={`${m.tipo === "gasto" ? "Gasto" : "Ingreso"}: ${m.detalle || m.categoria}, ${plata(m.monto, m.moneda)}`}
              afuera={<Marca activa={elegido} />}
              derecha={<Text style={{ fontSize: 17, fontWeight: "500", color: m.tipo === "ingreso" ? L.ok : L.tinta, fontVariant: ["tabular-nums"] }}>{`${m.tipo === "ingreso" && m.monto !== null ? "+ " : ""}${plata(m.monto, m.moneda)}`}</Text>}
            >
              <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }} numberOfLines={1}>
                {m.detalle || m.categoria}
              </Text>
              <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>
                {fechaCorta(m.fecha)} · {m.categoria}
              </Text>
            </Renglon>
          );
        }}
      />
      {movs.length > 0 && (
        <Pie>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {n ? (
              <>
                <BotonTapa texto="Borrar" icono="borrar" onPress={borrar} />
                <BotonTapa texto={n === 1 ? "Recuperar" : `Recuperar ${n}`} icono="recuperar" principal ancho={1.6} onPress={recuperar} />
              </>
            ) : (
              <BotonTapa texto="Vaciar papelera" icono="borrar" onPress={borrar} />
            )}
          </View>
        </Pie>
      )}
    </View>
  );
}
