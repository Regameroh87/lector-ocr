import { useAuth } from "@clerk/expo";
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uriPagina, useDocumentos } from "@/lib/almacen";
import { esRemito, resumir, textoEstado } from "@/lib/control";
import { compartirExport, type Formato } from "@/lib/exportar";
import { fechaCorta, importe, tituloDocumento } from "@/lib/formato";
import { leerYEsperar, procesarPendientes } from "@/lib/procesar";
import { EstadoChip } from "@/ui/EstadoChip";
import { textoVersion } from "@/ui/Actualizador";
import { avisar } from "@/ui/avisos";
import { c, e } from "@/ui/estilos";

export default function Inicio() {
  const { getToken, signOut } = useAuth();
  const docs = useDocumentos();
  const insets = useSafeAreaInsets();
  // Documentos elegidos para exportar; null cuando no se está eligiendo.
  const [seleccion, setSeleccion] = useState<Set<string> | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const elegidos = seleccion ? docs.filter((d) => seleccion.has(d.id)) : [];

  // Retomar lo que quedó en cola (p. ej. si se cerró la app a mitad de camino).
  useEffect(() => {
    procesarPendientes(() => getToken());
  }, [getToken]);

  function salir() {
    Alert.alert("Cerrar sesión", "Los documentos escaneados quedan guardados en este teléfono.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: () => signOut() },
    ]);
  }

  function alternar(id: string) {
    setSeleccion((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  /** Lee los elegidos que todavía no tienen datos y comparte el archivo con los que se pudieron leer. */
  async function exportar(formato: Formato) {
    if (!elegidos.length) return avisar("aviso", "No elegiste ningún documento");
    try {
      const faltan = elegidos.filter((d) => d.estado !== "listo").length;
      if (faltan) setProgreso(`Leyendo 1 de ${faltan}…`);
      const leidos = await leerYEsperar(
        elegidos.map((d) => d.id),
        () => getToken(),
        (hechos, total) => setProgreso(`Leyendo ${Math.min(hechos + 1, total)} de ${total}…`),
      );
      const listos = leidos.filter((d) => d.estado === "listo");
      const fallaron = leidos.length - listos.length;
      setProgreso(null);
      if (!listos.length) return avisar("error", "No se pudo leer ningún documento", "Revisá la conexión y probá de nuevo.");
      await compartirExport(listos, formato);
      setSeleccion(null);
      if (fallaron) avisar("aviso", `${fallaron} ${fallaron === 1 ? "documento quedó" : "documentos quedaron"} afuera`, "No se pudieron leer. Abrilos para reintentar.");
    } catch (err) {
      avisar("error", "No se pudo exportar", err instanceof Error ? err.message : String(err));
    } finally {
      setProgreso(null);
    }
  }

  return (
    <View style={e.pantalla}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={salir} hitSlop={10}>
              <Text style={{ fontSize: 16, color: c.suave }}>Salir</Text>
            </Pressable>
          ),
        }}
      />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={docs}
        keyExtractor={(d) => d.id}
        contentContainerStyle={[e.contenido, { paddingBottom: seleccion ? 200 : 140 }]}
        ListEmptyComponent={
          <View style={{ alignItems: "center", paddingTop: 80, gap: 8, paddingHorizontal: 24 }}>
            <Text style={e.titulo}>Todavía no escaneaste nada</Text>
            <Text style={[e.suave, { textAlign: "center" }]}>
              Escaneá facturas, tickets o remitos para compartirlos en PDF o imprimirlos. Cuando necesites los datos, la app los lee y arma el Excel.
            </Text>
          </View>
        }
        ListFooterComponent={<Text style={[e.suave, { textAlign: "center", color: c.tenue, marginTop: 8 }]}>{textoVersion()}</Text>}
        renderItem={({ item: d }) => (
          <Pressable
            onPress={() => (seleccion ? alternar(d.id) : router.push({ pathname: "/documento/[id]", params: { id: d.id } }))}
            disabled={!!progreso}
            accessibilityRole={seleccion ? "checkbox" : "button"}
            accessibilityState={seleccion ? { checked: seleccion.has(d.id) } : undefined}
            style={({ pressed }) => [e.tarjeta, e.fila, { opacity: pressed ? 0.7 : 1, padding: 10 }, seleccion?.has(d.id) && { borderColor: c.primario }]}
          >
              {seleccion && <Marca activa={seleccion.has(d.id)} />}
              <Image source={{ uri: uriPagina(d.paginas[0]) }} style={{ width: 52, height: 68, borderRadius: 6, backgroundColor: "#f4f4f5" }} contentFit="cover" />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[e.texto, { fontWeight: "600" }]} numberOfLines={1}>
                  {tituloDocumento(d)}
                </Text>
                <Text style={e.suave} numberOfLines={1}>
                  {d.tipo.nombre} · {d.paginas.length} {d.paginas.length === 1 ? "pág." : "págs."}
                  {d.resultado?.factura.fechaEmision ? ` · ${fechaCorta(d.resultado.factura.fechaEmision)}` : ""}
                </Text>
                {d.control && esRemito(d) && (
                  <Text style={[e.suave, { color: resumir(d).estado === "ok" ? c.ok : c.error }]} numberOfLines={1}>
                    {textoEstado(resumir(d))}
                  </Text>
                )}
                {d.resultado?.factura.total != null && (
                  <Text style={[e.texto, { fontVariant: ["tabular-nums"] }]}>{importe(d.resultado.factura.total, d.resultado.factura.moneda)}</Text>
                )}
              </View>
              <EstadoChip doc={d} />
          </Pressable>
        )}
      />
      <View style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 12, gap: 8 }}>
        {seleccion ? (
          progreso ? (
            <View style={[e.tarjeta, e.fila, { justifyContent: "center" }]}>
              <ActivityIndicator />
              <Text style={e.texto}>{progreso}</Text>
            </View>
          ) : (
            <>
              <View style={[e.fila, { justifyContent: "space-between", paddingHorizontal: 4 }]}>
                <Text style={e.suave}>
                  {elegidos.length} {elegidos.length === 1 ? "elegido" : "elegidos"}
                  {elegidos.some((d) => d.estado !== "listo") ? " · se leen al exportar" : ""}
                </Text>
                <Pressable onPress={() => setSeleccion(new Set(elegidos.length === docs.length ? [] : docs.map((d) => d.id)))} hitSlop={8}>
                  <Text style={[e.suave, { color: c.texto, fontWeight: "600" }]}>{elegidos.length === docs.length ? "Ninguno" : "Todos"}</Text>
                </Pressable>
              </View>
              <View style={e.fila}>
                <Pressable style={({ pressed }) => [e.boton, { flex: 1, opacity: pressed ? 0.85 : 1 }]} onPress={() => exportar("xlsx")}>
                  <Text style={e.botonTexto}>Excel</Text>
                </Pressable>
                <Pressable style={[e.botonSecundario, { flex: 1, paddingVertical: 14 }]} onPress={() => exportar("csv")}>
                  <Text style={e.botonSecundarioTexto}>CSV</Text>
                </Pressable>
              </View>
              <Pressable style={{ alignItems: "center", paddingVertical: 6 }} onPress={() => setSeleccion(null)} hitSlop={6}>
                <Text style={e.suave}>Cancelar</Text>
              </Pressable>
            </>
          )
        ) : (
          <>
            {docs.length > 0 && (
              <Pressable style={e.botonSecundario} onPress={() => setSeleccion(new Set(docs.map((d) => d.id)))}>
                <Text style={e.botonSecundarioTexto}>Armar Excel o CSV</Text>
              </Pressable>
            )}
            <Pressable style={({ pressed }) => [e.boton, { opacity: pressed ? 0.85 : 1 }]} onPress={() => router.push("/escanear")}>
              <Text style={e.botonTexto}>Escanear</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

function Marca({ activa }: { activa: boolean }) {
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: activa ? 0 : 1.5,
        borderColor: c.tenue,
        backgroundColor: activa ? c.primario : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {activa && <Text style={{ color: c.sobrePrimario, fontSize: 13, fontWeight: "700" }}>✓</Text>}
    </View>
  );
}
