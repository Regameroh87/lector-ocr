// Las hojas de un documento grandes, fijas arriba de los datos, para corroborar un dato contra el papel:
// se acercan con dos dedos o con dos toques y se pasa de hoja deslizando. Acercada, el dedo mueve la hoja.
import { useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { FlatList } from "react-native-gesture-handler";
import { useReducedMotion } from "react-native-reanimated";
import { libreta as L } from "./estilos";
import { HojaZoom } from "./HojaZoom";

export function VisorHojas({
  paginas,
  uri,
  indice,
  onIndice,
  alto,
}: {
  /** Nombres de las páginas, en orden. */
  paginas: string[];
  uri: (nombre: string) => string;
  /** La hoja que se ve. Si cambia desde afuera (se tocó una miniatura), el visor va hasta ella. */
  indice: number;
  onIndice: (i: number) => void;
  alto: number;
}) {
  const { width } = useWindowDimensions();
  const reducir = useReducedMotion();
  const [acercada, setAcercada] = useState(false);
  const lista = useRef<FlatList<string>>(null);
  // La hoja en la que quedó el visor: si `indice` ya es esa, el cambio vino de deslizar y no hay que moverse.
  const enPantalla = useRef(indice);

  useEffect(() => {
    if (indice === enPantalla.current || indice < 0 || indice >= paginas.length) return;
    enPantalla.current = indice;
    lista.current?.scrollToIndex({ index: indice, animated: !reducir });
  }, [indice, paginas.length, reducir]);

  return (
    <View style={{ height: alto, backgroundColor: L.tapa }}>
      <FlatList
        ref={lista}
        data={paginas}
        keyExtractor={(nombre) => nombre}
        horizontal
        pagingEnabled
        // Acercada, el dedo mueve la hoja y no pasa a la siguiente.
        scrollEnabled={!acercada}
        showsHorizontalScrollIndicator={false}
        // Solo la hoja que se ve y sus vecinas: cada una pesa en memoria.
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        initialScrollIndex={Math.min(indice, paginas.length - 1)}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          enPantalla.current = i;
          onIndice(i);
        }}
        renderItem={({ item, index }) => (
          <View style={{ width, height: alto }}>
            <HojaZoom uri={uri(item)} numero={index + 1} activa={index === indice} onAcercada={setAcercada} />
          </View>
        )}
      />
    </View>
  );
}
