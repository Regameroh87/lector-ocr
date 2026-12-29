// Papelera: lo borrado queda acá DIAS_PAPELERA días con sus fotos y sus datos. Se eligen renglones
// (como en Enviar a la compu) para recuperarlos o borrarlos para siempre.
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { borrarParaSiempre, DIAS_PAPELERA, diasEnPapelera, limpiarPapelera, recuperarDocumentos, uriPagina, usePapelera, type Documento } from "@/lib/almacen";
import { titulo } from "@/lib/formato";
import { avisar } from "@/ui/avisos";
import { confirmar } from "@/ui/dialogos";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, BotonTapa, derechaEncabezado, encabezadoTapa, Marca, Pie, Renglon, useColchonPie } from "@/ui/libreta";

/** Con esto o menos, los días que quedan se marcan en ámbar. */
const POCOS_DIAS = 3;

export default function PapeleraPantalla() {
  const docs = usePapelera();
  const colchon = useColchonPie();
  const [seleccion, setSeleccion] = useState<string[]>([]);
  useEffect(() => limpiarPapelera(), []);

  const elegidos = docs.filter((d) => seleccion.includes(d.id)).map((d) => d.id);
  const n = elegidos.length;
  const todos = n === docs.length && n > 0;

  function recuperar() {
    if (!recuperarDocumentos(elegidos)) {
      avisar("error", "No se pudo completar la recuperación", "Revisá la lista y volvé a intentar.");
      return;
    }
    setSeleccion([]);
    if (n === 1) {
      const id = elegidos[0];
      avisar("ok", "Documento recuperado", "Volvió a la lista.", { texto: "Abrir", onPress: () => router.push({ pathname: "/documento/[id]", params: { id } }) });
    } else avisar("ok", `${n} documentos recuperados`, "Volvieron a la lista.");
  }

  /** Con renglones elegidos, esos; si no, la papelera entera. */
  async function borrar() {
    const ids = n ? elegidos : docs.map((d) => d.id);
    const uno = ids.length === 1;
    const si = await confirmar({
      titulo: !n ? "Vaciar la papelera" : uno ? "Borrar para siempre" : `Borrar ${ids.length} para siempre`,
      texto: `${uno ? "Se borra 1 documento" : `Se borran ${ids.length} documentos`} de este teléfono, con sus fotos y sus datos. No se puede deshacer.`,
      boton: n ? "Borrar" : "Vaciar",
      peligro: true,
    });
    if (!si) return;
    if (!borrarParaSiempre(ids)) {
      avisar("error", "No se pudieron borrar los documentos", "Volvé a intentar.");
      return;
    }
    setSeleccion([]);
    avisar("ok", uno ? "Documento borrado para siempre" : `${ids.length} documentos borrados para siempre`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen
        options={{
          ...encabezadoTapa,
          title: n ? `${n} ${n === 1 ? "elegido" : "elegidos"}` : "Papelera",
          ...derechaEncabezado(
            docs.length ? <BotonEncabezado icono={todos ? "ninguno" : "todos"} etiqueta={todos ? "No elegir ninguno" : "Elegir todos"} onPress={() => setSeleccion(todos ? [] : docs.map((d) => d.id))} /> : null,
          ),
        }}
      />
      <FlatList
        data={docs}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ paddingBottom: colchon }}
        ListHeaderComponent={
          docs.length ? (
            <Renglon>
              <Text style={{ fontSize: 15, lineHeight: 21, color: L.lapiz }}>Tocá los que quieras recuperar. A los {DIAS_PAPELERA} días se borran solos.</Text>
            </Renglon>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={{ paddingTop: 72, paddingLeft: L.margenX + 16, paddingRight: 24, gap: 8 }}>
            <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }}>LA PAPELERA ESTÁ VACÍA</Text>
            <Text style={{ fontSize: 15, color: L.lapiz, lineHeight: 22 }}>Lo que borres queda acá {DIAS_PAPELERA} días, por si lo necesitás de nuevo.</Text>
          </View>
        }
        renderItem={({ item: d }) => (
          <Borrado doc={d} elegido={seleccion.includes(d.id)} onPress={() => setSeleccion((s) => (s.includes(d.id) ? s.filter((x) => x !== d.id) : [...s, d.id]))} />
        )}
      />
      {docs.length > 0 && (
        <Pie>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {n ? (
              <>
                <BotonTapa texto="Borrar" icono="borrar" etiqueta="Borrar los elegidos para siempre" onPress={borrar} />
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

function Borrado({ doc: d, elegido, onPress }: { doc: Documento; elegido: boolean; onPress: () => void }) {
  const dias = Math.max(1, diasEnPapelera(d));
  const queda = dias === 1 ? "Queda 1 día" : `Quedan ${dias} días`;
  const hojas = `${d.paginas.length} ${d.paginas.length === 1 ? "hoja" : "hojas"}`;
  return (
    <Renglon
      elegido={elegido}
      onPress={onPress}
      rol="checkbox"
      marcado={elegido}
      etiqueta={`${titulo(d)}, ${d.tipo.nombre}, ${hojas}. ${queda}`}
      afuera={<Marca activa={elegido} />}
      // La hoja en chico: "Escaneo 05/12 16:40" solo no alcanza para reconocer cuál era.
      derecha={
        d.paginas.length ? (
          <View style={{ width: 40, height: 52, backgroundColor: L.papel, borderWidth: 1, borderColor: L.renglon }}>
            <Image source={{ uri: uriPagina(d.paginas[0]) }} style={{ flex: 1 }} contentFit="cover" contentPosition="top" transition={0} recyclingKey={d.id} />
          </View>
        ) : undefined
      }
    >
      <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
        {titulo(d)}
      </Text>
      <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
        {d.tipo.nombre} · {hojas}
      </Text>
      <Text style={{ fontSize: 13, color: dias <= POCOS_DIAS ? L.aviso : L.lapiz, fontWeight: dias <= POCOS_DIAS ? "500" : "400", fontVariant: ["tabular-nums"] }}>{queda}</Text>
    </Renglon>
  );
}
