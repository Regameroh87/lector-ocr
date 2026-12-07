// Ver las hojas de un documento grandes, para corroborar un dato contra el papel: se acercan con dos dedos
// o con dos toques y se pasa de hoja deslizando. Desde acá se va a acomodarla (puntas, giro, filtro).
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { FlatList } from "react-native-gesture-handler";
import { uriPagina, useDocumento } from "@/lib/almacen";
import { libreta as L } from "@/ui/estilos";
import { HojaZoom } from "@/ui/HojaZoom";
import { BotonTapa, Pie } from "@/ui/libreta";

export default function VerPantalla() {
  const params = useLocalSearchParams<{ doc: string; pagina?: string }>();
  const doc = useDocumento(params.doc);
  const { width } = useWindowDimensions();
  const [indice, setIndice] = useState(Number(params.pagina ?? 0));
  const [acercada, setAcercada] = useState(false);
  const [alto, setAlto] = useState(0);

  if (!doc) return null;
  const total = doc.paginas.length;
  // Si al volver de acomodar la hoja ya no está (se sacó), se queda en la última.
  const actual = Math.min(indice, total - 1);

  const pista = acercada
    ? "Tocá dos veces para verla entera."
    : total > 1
      ? "Pellizcá o tocá dos veces para acercar. Deslizá para pasar de hoja."
      : "Pellizcá o tocá dos veces para acercar.";

  return (
    <View style={{ flex: 1, backgroundColor: L.tapa }}>
      <Stack.Screen options={{ title: total > 1 ? `Hoja ${actual + 1} de ${total}` : "Hoja" }} />
      <View style={{ flex: 1 }} onLayout={(e) => setAlto(e.nativeEvent.layout.height)}>
        {alto > 0 && (
          <FlatList
            data={doc.paginas}
            keyExtractor={(nombre) => nombre}
            horizontal
            pagingEnabled
            // Acercada, el dedo mueve la hoja y no pasa a la siguiente.
            scrollEnabled={!acercada}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={actual}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => setIndice(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index }) => (
              <View style={{ width, height: alto }}>
                <HojaZoom uri={uriPagina(item)} numero={index + 1} activa={index === actual} onAcercada={setAcercada} />
              </View>
            )}
          />
        )}
      </View>
      <Pie flotante={false}>
        <Text style={{ color: L.sobreTapaSuave, fontSize: 13, textAlign: "center" }} accessibilityLiveRegion="polite">
          {pista}
        </Text>
        <BotonTapa
          texto="Acomodar hoja"
          icono="bordes"
          etiqueta="Acomodar esta hoja: puntas, giro y filtro"
          onPress={() => router.push({ pathname: "/hoja", params: { doc: doc.id, pagina: String(actual) } })}
        />
      </Pie>
    </View>
  );
}
