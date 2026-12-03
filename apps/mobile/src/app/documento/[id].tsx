import { useAuth } from "@clerk/expo";
import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { borrarDocumento, uriPagina, useDocumento } from "@/lib/almacen";
import { compartirCsv } from "@/lib/exportar";
import { fechaCorta, importe, numeroComprobante } from "@/lib/formato";
import { reintentar } from "@/lib/procesar";
import type { EstadoArca } from "@/lib/tipos";
import { EstadoChip } from "@/ui/EstadoChip";
import { c, e } from "@/ui/estilos";

const ARCA: Record<EstadoArca["estado"], { txt: string; color: string; fondo: string } | null> = {
  valido: { txt: "Verificado en ARCA", color: c.ok, fondo: c.okFondo },
  rechazado: { txt: "ARCA lo rechazó", color: c.error, fondo: c.errorFondo },
  error: { txt: "No se pudo consultar ARCA", color: c.aviso, fondo: c.avisoFondo },
  pendiente: { txt: "ARCA: pendiente", color: c.suave, fondo: "#f4f4f5" },
  no_verificable: { txt: "ARCA: no verificable", color: c.suave, fondo: "#f4f4f5" },
  desactivado: null,
};

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string | number | null | undefined }) {
  if (valor === null || valor === undefined || valor === "") return null;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 6 }}>
      <Text style={e.suave}>{etiqueta}</Text>
      <Text style={[e.texto, { flexShrink: 1, textAlign: "right", fontVariant: ["tabular-nums"] }]} selectable>
        {String(valor)}
      </Text>
    </View>
  );
}

export default function DocumentoPantalla() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDocumento(id);
  const { getToken } = useAuth();
  const { width } = useWindowDimensions();

  if (!doc) return null;
  const r = doc.resultado;
  const f = r?.factura;
  const arca = r ? ARCA[r.arca.estado] : null;

  function borrar() {
    Alert.alert("Borrar documento", "Se borran las fotos y los datos de este teléfono.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: () => {
          router.back();
          borrarDocumento(doc!.id);
        },
      },
    ]);
  }

  return (
    <View style={e.pantalla}>
      <Stack.Screen
        options={{
          title: doc.tipo.nombre,
          headerRight: () => (
            <Pressable onPress={borrar} hitSlop={10}>
              <Text style={{ color: c.error, fontSize: 16 }}>Borrar</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={[e.contenido, { paddingBottom: 48 }]} contentInsetAdjustmentBehavior="automatic">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {doc.paginas.map((nombre) => (
            <Image
              key={nombre}
              source={{ uri: uriPagina(nombre) }}
              style={{ width: doc.paginas.length === 1 ? width - 32 : width * 0.6, aspectRatio: 0.72, borderRadius: 10, backgroundColor: "#f4f4f5" }}
              contentFit="contain"
            />
          ))}
        </ScrollView>

        <View style={[e.fila, { flexWrap: "wrap" }]}>
          <EstadoChip doc={doc} />
          {arca && (
            <View style={{ backgroundColor: arca.fondo, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: arca.color }}>{arca.txt}</Text>
            </View>
          )}
          {doc.qr && <Text style={e.suave}>QR fiscal leído</Text>}
        </View>

        {(doc.estado === "pendiente" || doc.estado === "procesando") && (
          <View style={[e.tarjeta, e.fila]}>
            <ActivityIndicator />
            <Text style={e.suave}>Leyendo el documento…</Text>
          </View>
        )}

        {doc.estado === "error" && (
          <View style={[e.tarjeta, { gap: 10, borderColor: c.errorFondo }]}>
            <Text style={[e.texto, { color: c.error }]}>{doc.error}</Text>
            <Pressable style={e.botonSecundario} onPress={() => reintentar(doc.id, () => getToken())}>
              <Text style={e.botonSecundarioTexto}>Reintentar</Text>
            </Pressable>
          </View>
        )}

        {r && f && (
          <>
            {r.advertencias.length > 0 && (
              <View style={[e.tarjeta, { gap: 6, backgroundColor: c.avisoFondo, borderColor: "#fde68a" }]}>
                {r.advertencias.map((a, i) => (
                  <Text key={i} style={[e.texto, { color: a.nivel === "error" ? c.error : c.aviso, fontSize: 14 }]}>
                    • {a.mensaje}
                  </Text>
                ))}
              </View>
            )}

            <View style={e.tarjeta}>
              <Text style={[e.subtitulo, { marginBottom: 4 }]}>Comprobante</Text>
              <Dato etiqueta="Número" valor={numeroComprobante(f)} />
              <Dato etiqueta="Fecha" valor={fechaCorta(f.fechaEmision)} />
              <Dato etiqueta="Emisor" valor={f.emisor.razonSocial} />
              <Dato etiqueta="CUIT emisor" valor={f.emisor.idFiscal} />
              <Dato etiqueta="Receptor" valor={f.receptor.razonSocial} />
              <Dato etiqueta="CUIT receptor" valor={f.receptor.idFiscal} />
              <Dato etiqueta="CAE" valor={f.cae} />
            </View>

            {r.campos.length > 0 && (
              <View style={e.tarjeta}>
                <Text style={[e.subtitulo, { marginBottom: 4 }]}>{doc.tipo.nombre}</Text>
                {r.campos.map((campo) => {
                  const v = f.extras?.[campo.clave] ?? null;
                  const txt = v === null ? "—" : campo.tipo === "fecha" && typeof v === "string" ? fechaCorta(v) : v;
                  return <Dato key={campo.clave} etiqueta={campo.nombre} valor={txt} />;
                })}
              </View>
            )}

            {(f.total !== null || f.iva.length > 0) && (
              <View style={e.tarjeta}>
                <Text style={[e.subtitulo, { marginBottom: 4 }]}>Importes</Text>
                <Dato etiqueta="Neto gravado" valor={f.netoGravado !== null ? importe(f.netoGravado, f.moneda) : null} />
                {f.iva.map((a) => (
                  <Dato key={a.alicuota} etiqueta={`IVA ${String(a.alicuota).replace(".", ",")}%`} valor={importe(a.importe, f.moneda)} />
                ))}
                <Dato etiqueta="Percepciones" valor={f.percepciones ? importe(f.percepciones, f.moneda) : null} />
                <Dato etiqueta="Total" valor={importe(f.total, f.moneda)} />
              </View>
            )}

            {f.items.length > 0 && (
              <View style={e.tarjeta}>
                <Text style={[e.subtitulo, { marginBottom: 4 }]}>Ítems ({f.items.length})</Text>
                {f.items.map((it, i) => (
                  <View key={i} style={{ flexDirection: "row", gap: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: c.borde }}>
                    <Text style={[e.texto, { width: 44, color: c.suave, fontVariant: ["tabular-nums"] }]}>{it.cantidad ?? ""}</Text>
                    <Text style={[e.texto, { flex: 1 }]}>{it.descripcion}</Text>
                    {it.subtotal !== null && <Text style={[e.texto, { fontVariant: ["tabular-nums"] }]}>{importe(it.subtotal, f.moneda)}</Text>}
                  </View>
                ))}
              </View>
            )}

            {f.notas ? <Text style={e.suave}>{f.notas}</Text> : null}

            <Pressable style={e.botonSecundario} onPress={() => compartirCsv([doc])}>
              <Text style={e.botonSecundarioTexto}>Exportar a CSV</Text>
            </Pressable>
            <Text style={[e.suave, { textAlign: "center", color: c.tenue }]}>
              {r.uso.modelo} · {(r.uso.ms / 1000).toFixed(1)} s
            </Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}
