import { useAuth } from "@clerk/expo";
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { useEffect } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uriPagina, useDocumentos } from "@/lib/almacen";
import { esRemito, resumir, textoEstado } from "@/lib/control";
import { compartirCsv } from "@/lib/exportar";
import { fechaCorta, importe, tituloDocumento } from "@/lib/formato";
import { procesarPendientes } from "@/lib/procesar";
import { EstadoChip } from "@/ui/EstadoChip";
import { avisar } from "@/ui/avisos";
import { c, e } from "@/ui/estilos";

export default function Inicio() {
  const { getToken, signOut } = useAuth();
  const docs = useDocumentos();
  const insets = useSafeAreaInsets();
  const listos = docs.filter((d) => d.estado === "listo");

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

  async function exportar() {
    if (!listos.length) return avisar("aviso", "Nada para exportar", "Todavía no hay documentos leídos.");
    try {
      await compartirCsv(listos);
    } catch (err) {
      avisar("error", "No se pudo exportar", err instanceof Error ? err.message : String(err));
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
        contentContainerStyle={[e.contenido, { paddingBottom: 140 }]}
        ListEmptyComponent={
          <View style={{ alignItems: "center", paddingTop: 80, gap: 8, paddingHorizontal: 24 }}>
            <Text style={e.titulo}>Todavía no escaneaste nada</Text>
            <Text style={[e.suave, { textAlign: "center" }]}>
              Escaneá facturas, tickets o remitos. Podés sacar varias hojas seguidas y la app separa los documentos y extrae los datos.
            </Text>
          </View>
        }
        renderItem={({ item: d }) => (
          <Pressable
            onPress={() => router.push({ pathname: "/documento/[id]", params: { id: d.id } })}
            style={({ pressed }) => [e.tarjeta, e.fila, { opacity: pressed ? 0.7 : 1, padding: 10 }]}
          >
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
        {listos.length > 0 && (
          <Pressable style={e.botonSecundario} onPress={exportar}>
            <Text style={e.botonSecundarioTexto}>Exportar {listos.length} a CSV</Text>
          </Pressable>
        )}
        <Pressable style={({ pressed }) => [e.boton, { opacity: pressed ? 0.85 : 1 }]} onPress={() => router.push("/escanear")}>
          <Text style={e.botonTexto}>Escanear</Text>
        </Pressable>
      </View>
    </View>
  );
}
