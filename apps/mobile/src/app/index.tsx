import { useAuth } from "@clerk/expo";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, SectionList, Text, View } from "react-native";
import DocumentScanner, { ResponseType, ScanDocumentResponseStatus } from "react-native-document-scanner-plugin";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDocumentos, type Documento } from "@/lib/almacen";
import { esRemito, resumir, textoEstado } from "@/lib/control";
import { compartirExport, type Formato } from "@/lib/exportar";
import { importe, numeroComprobante } from "@/lib/formato";
import { importarEscaneo, leerYEsperar, procesarPendientes, type ModoSeparacion } from "@/lib/procesar";
import { TIPO_FACTURA } from "@/lib/tipos-documento";
import { textoVersion } from "@/ui/Actualizador";
import { avisar } from "@/ui/avisos";
import { libreta as L } from "@/ui/estilos";

/** Con varias hojas, una sola pregunta: cómo se reparten. Si se cierra el cartel, quedan como un documento. */
function preguntarModo(hojas: number): Promise<ModoSeparacion> {
  return new Promise((resolve) =>
    Alert.alert(
      `Escaneaste ${hojas} hojas`,
      "Un documento: todas juntas.\nUna por hoja: cada hoja es un documento.\nSeparar sola: la app detecta dónde empieza cada uno (usa internet).",
      [
        { text: "Separar sola", onPress: () => resolve("auto") },
        { text: "Una por hoja", onPress: () => resolve("cada") },
        { text: "Un documento", onPress: () => resolve("uno") },
      ],
      { cancelable: true, onDismiss: () => resolve("uno") },
    ),
  );
}

export default function Inicio() {
  const { getToken, signOut } = useAuth();
  const docs = useDocumentos();
  const insets = useSafeAreaInsets();
  // Documentos elegidos para exportar; null cuando no se está eligiendo.
  const [seleccion, setSeleccion] = useState<Set<string> | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  // Mientras se guardan las hojas recién escaneadas.
  const [guardando, setGuardando] = useState<string | null>(null);
  const [abriendoFotos, setAbriendoFotos] = useState(false);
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

  async function escanear() {
    const r = await DocumentScanner.scanDocument({ croppedImageQuality: 90, responseType: ResponseType.ImageFilePath }).catch((err) => {
      avisar("error", "No se pudo abrir la cámara", err instanceof Error ? err.message : String(err));
      return null;
    });
    if (!r || r.status === ScanDocumentResponseStatus.Cancel || !r.scannedImages?.length) return;
    await importar(r.scannedImages);
  }

  async function elegirFotos() {
    // El selector de fotos tarda un momento en aparecer: el botón muestra que se está abriendo.
    setAbriendoFotos(true);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true, selectionLimit: 40, quality: 1 }).finally(() =>
      setAbriendoFotos(false),
    );
    if (r.canceled || !r.assets.length) return;
    await importar(r.assets.map((a) => a.uri));
  }

  /** Guarda las hojas como documento (sin leer datos) y, si queda uno solo, lo abre. */
  async function importar(imagenes: string[]) {
    const modo = imagenes.length > 1 ? await preguntarModo(imagenes.length) : "uno";
    try {
      setGuardando("Guardando…");
      const nuevos = await importarEscaneo(imagenes, TIPO_FACTURA, modo, () => getToken(), setGuardando);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (nuevos.length === 1) router.push({ pathname: "/documento/[id]", params: { id: nuevos[0].id } });
      else avisar("ok", `${nuevos.length} documentos`, "Quedaron en la lista.");
    } catch (err) {
      avisar("error", "No se pudieron guardar las hojas", err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(null);
    }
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

  const secciones = agruparPorDia(docs);
  const sinLeer = docs.filter((d) => d.estado === "escaneado").length;

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <View style={{ backgroundColor: L.tapa, paddingTop: insets.top, paddingLeft: 20, paddingRight: 8, paddingBottom: 16 }}>
        <View style={{ height: 56, flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, color: L.sobreTapa, fontSize: 24, fontFamily: L.condensada }} accessibilityRole="header">
            Papelito
          </Text>
          <Pressable onPress={salir} hitSlop={8} style={{ minWidth: 48, height: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
            <Text style={{ color: L.sobreTapaSuave, fontSize: 15 }}>Salir</Text>
          </Pressable>
        </View>
        {docs.length > 0 && (
          <View style={{ marginRight: 12, marginTop: 4, backgroundColor: L.sobreTapa, borderRadius: 8, paddingVertical: 10, paddingLeft: 14, paddingRight: 6, flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: L.condensada, fontSize: 15, letterSpacing: 0.6, color: L.tinta }}>COMPROBANTES</Text>
              <Text style={{ fontSize: 13, color: L.lapiz }}>
                {docs.length} en total{sinLeer ? ` · ${sinLeer} sin leer` : ""}
              </Text>
            </View>
            {!seleccion && (
              <Pressable onPress={() => setSeleccion(new Set(docs.map((d) => d.id)))} style={{ height: 48, justifyContent: "center", paddingHorizontal: 10 }}>
                <Text style={{ color: L.tapa, fontSize: 15, fontWeight: "500" }}>Armar Excel</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      <SectionList
        sections={secciones}
        keyExtractor={(d) => d.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
        ListEmptyComponent={
          <View style={{ paddingTop: 72, paddingLeft: L.margenX + 16, paddingRight: 24, gap: 8 }}>
            <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }}>TODAVÍA NO ESCANEASTE NADA</Text>
            <Text style={{ fontSize: 15, color: L.lapiz, lineHeight: 22 }}>
              Escaneá facturas, tickets o remitos para compartirlos en PDF o imprimirlos. Cuando necesites los datos, la app los lee y arma el Excel.
            </Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ height: L.renglonAlto, flexDirection: "row", alignItems: "flex-end", paddingBottom: 8, paddingRight: 20, borderBottomWidth: 1, borderColor: L.renglon }}>
            <Margen />
            <Text style={{ flex: 1, paddingLeft: L.margenX + 12, fontFamily: L.condensada, fontSize: 14, letterSpacing: 0.7, color: L.tapa }}>{section.titulo}</Text>
            {section.llevamos > 0 && <Text style={{ fontFamily: L.lapizFuente, fontSize: 22, color: L.lapiz }}>llevamos {importe(section.llevamos)}</Text>}
          </View>
        )}
        renderItem={({ item: d }) => (
          <Renglon
            doc={d}
            elegido={seleccion ? seleccion.has(d.id) : null}
            deshabilitado={!!progreso}
            onPress={() => (seleccion ? alternar(d.id) : router.push({ pathname: "/documento/[id]", params: { id: d.id } }))}
          />
        )}
        ListFooterComponent={docs.length ? <Text style={{ textAlign: "center", color: L.lapiz, fontSize: 12, marginTop: 16 }}>{textoVersion()}</Text> : undefined}
      />

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: L.tapa, paddingTop: 12, paddingHorizontal: 16, paddingBottom: insets.bottom + 12, gap: 8 }}>
        {seleccion ? (
          progreso ? (
            <Estado texto={progreso} />
          ) : (
            <>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
                <Text style={{ color: L.sobreTapaSuave, fontSize: 13 }}>
                  {elegidos.length} {elegidos.length === 1 ? "elegido" : "elegidos"}
                  {elegidos.some((d) => d.estado !== "listo") ? " · se leen al exportar" : ""}
                </Text>
                <Pressable onPress={() => setSeleccion(new Set(elegidos.length === docs.length ? [] : docs.map((d) => d.id)))} hitSlop={12}>
                  <Text style={{ color: L.sobreTapa, fontSize: 13, fontWeight: "600" }}>{elegidos.length === docs.length ? "Ninguno" : "Todos"}</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Boton texto="Cancelar" onPress={() => setSeleccion(null)} />
                <Boton texto="CSV" onPress={() => exportar("csv")} />
                <Boton texto="Excel" principal onPress={() => exportar("xlsx")} />
              </View>
            </>
          )
        ) : guardando ? (
          <Estado texto={guardando} />
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Boton texto="Fotos" cargando={abriendoFotos} onPress={elegirFotos} etiqueta="Elegir fotos de la galería" />
            <Boton texto="Escanear" principal ancho={2} onPress={escanear} />
          </View>
        )}
      </View>
    </View>
  );
}

interface Seccion {
  titulo: string;
  llevamos: number;
  data: Documento[];
}

const DIAS = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];

/** Un encabezado por día de escaneo; "llevamos" suma los totales en pesos de lo que ya se leyó ese día. */
function agruparPorDia(docs: Documento[]): Seccion[] {
  const hoy = new Date();
  const secciones: Seccion[] = [];
  for (const d of docs) {
    const f = new Date(d.creadoEn);
    const titulo =
      f.toDateString() === hoy.toDateString()
        ? `HOY · ${DIAS[f.getDay()]} ${f.getDate()}`
        : `${DIAS[f.getDay()]} ${f.getDate()}/${f.getMonth() + 1}`;
    let s = secciones[secciones.length - 1];
    if (!s || s.titulo !== titulo) secciones.push((s = { titulo, llevamos: 0, data: [] }));
    const fac = d.resultado?.factura;
    if (fac?.total != null && (!fac.moneda || fac.moneda === "ARS")) s.llevamos += fac.total;
    s.data.push(d);
  }
  return secciones;
}

/** La línea roja del margen, de punta a punta de cada renglón. */
function Margen() {
  return <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: L.margenX, width: 2, backgroundColor: L.margen, opacity: 0.75 }} />;
}

function hora(iso: string): string {
  const f = new Date(iso);
  return `${String(f.getHours()).padStart(2, "0")}:${String(f.getMinutes()).padStart(2, "0")}`;
}

function Renglon({ doc: d, elegido, deshabilitado, onPress }: { doc: Documento; elegido: boolean | null; deshabilitado: boolean; onPress: () => void }) {
  const f = d.resultado?.factura;
  const numero = f ? numeroComprobante(f) : null;
  const titulo = numero ?? (f?.emisor.razonSocial || d.tipo.nombre);
  const debajo = numero ? f?.emisor.razonSocial || d.tipo.nombre : `${d.tipo.nombre === titulo ? "" : d.tipo.nombre + " · "}${d.paginas.length} ${d.paginas.length === 1 ? "hoja" : "hojas"}`;
  const revisar = d.estado === "listo" && d.resultado?.advertencias.some((a) => a.nivel === "error");
  const control = d.control && esRemito(d) ? resumir(d) : null;

  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado}
      accessibilityRole={elegido === null ? "button" : "checkbox"}
      accessibilityState={elegido === null ? undefined : { checked: elegido }}
      style={({ pressed }) => ({ minHeight: L.renglonAlto, flexDirection: "row", alignItems: "center", paddingRight: 20, borderBottomWidth: 1, borderColor: L.renglon, backgroundColor: pressed || elegido ? L.seleccionado : "transparent" })}
    >
      <Margen />
      <View style={{ width: L.margenX, alignItems: "center" }}>
        {elegido === null ? <Text style={{ fontSize: 12, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{hora(d.creadoEn)}</Text> : <Marca activa={elegido} />}
      </View>
      <View style={{ flex: 1, paddingLeft: 14, paddingVertical: 8, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "500", color: d.estado === "listo" ? L.tinta : L.lapiz, fontVariant: ["tabular-nums"] }}>
          {titulo}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 13, color: L.lapiz }}>
          {debajo}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", paddingLeft: 8 }}>
        {d.estado === "escaneado" && <Text style={{ fontSize: 13, color: L.lapiz, textDecorationLine: "underline" }}>Sin leer</Text>}
        {(d.estado === "pendiente" || d.estado === "procesando") && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <ActivityIndicator size="small" color={L.lapiz} />
            <Text style={{ fontSize: 13, color: L.lapiz }}>Leyendo</Text>
          </View>
        )}
        {d.estado === "error" && <Text style={{ fontSize: 13, fontWeight: "500", color: L.error }}>No se pudo leer</Text>}
        {d.estado === "listo" && (
          <>
            {f?.total != null && (
              <View>
                <Text style={{ fontSize: 17, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>{importe(f.total, f.moneda)}</Text>
                {revisar && (
                  <View style={{ marginTop: 1, gap: 2 }}>
                    <View style={{ height: 1.5, backgroundColor: L.aviso }} />
                    <View style={{ height: 1.5, backgroundColor: L.aviso }} />
                  </View>
                )}
              </View>
            )}
            <Text style={{ fontSize: 12, fontWeight: "500", marginTop: 2, color: revisar ? L.aviso : control && control.estado !== "ok" && control.empezado ? L.error : L.ok }}>
              {revisar ? "Revisar" : control?.empezado ? textoEstado(control) : d.resultado?.arca.estado === "valido" ? "Verificada" : "Lista"}
            </Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

/** Botón del pie, sobre la tapa azul: el principal es blanco, los demás con borde. */
function Boton({ texto, principal, ancho = 1, cargando, etiqueta, onPress }: { texto: string; principal?: boolean; ancho?: number; cargando?: boolean; etiqueta?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={cargando}
      accessibilityRole="button"
      accessibilityLabel={etiqueta ?? texto}
      style={({ pressed }) => ({
        flex: ancho,
        height: 56,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: principal ? L.sobreTapa : "transparent",
        borderWidth: principal ? 0 : 1.5,
        borderColor: L.tapaBorde,
        opacity: cargando ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      {cargando ? <ActivityIndicator color={L.sobreTapa} /> : <Text style={{ fontSize: 16, fontWeight: "600", color: principal ? L.tapa : L.sobreTapa }}>{texto}</Text>}
    </Pressable>
  );
}

function Estado({ texto }: { texto: string }) {
  return (
    <View style={{ height: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
      <ActivityIndicator color={L.sobreTapa} />
      <Text style={{ color: L.sobreTapa, fontSize: 15 }}>{texto}</Text>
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
        borderColor: L.lapiz,
        backgroundColor: activa ? L.tapa : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {activa && <View style={{ width: 10, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: L.sobreTapa, transform: [{ rotate: "-45deg" }], marginTop: -2 }} />}
    </View>
  );
}
