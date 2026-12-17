// "Enviar a la compu": la contracara de "Usar el teléfono" de la web. Se escanea el QR que muestra la compu y se
// mandan documentos como PDF, cifrados con la clave del QR (el servidor no los puede abrir). Se entra desde el
// encabezado del inicio (elegís después qué mandar o escaneás uno nuevo), desde "Elegir" en el inicio o desde el
// menú de un documento (con `ids`: se mandan apenas se conecta).
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cifrarArchivo, leerLinkPasar } from "@lector/core/pasar";
import { useDocumentos, type Documento } from "@/lib/almacen";
import { API_URL } from "@/lib/config";
import { titulo } from "@/lib/formato";
import { armarPdf, textoPeso } from "@/lib/pdf";
import { avisar } from "@/ui/avisos";
import { libreta as L } from "@/ui/estilos";
import { BotonTapa, EstadoTapa, Icono, Marca, Pie, Renglon, Rotulo, encabezadoTapa, useColchonPie } from "@/ui/libreta";
import { useEntrada } from "@/ui/usar-entrada";

type Conexion = { codigo: string; clave: Uint8Array };
type EstadoEnvio = { fase: "espera" } | { fase: "mandando"; avance: number } | { fase: "listo"; peso: number } | { fase: "error"; mensaje: string };

class Vencida extends Error {}

/** Arma el PDF del documento, lo cifra y lo sube en pedazos. */
async function mandar(c: Conexion, doc: Documento, avance: (x: number) => void): Promise<number> {
  const pdf = await armarPdf(doc);
  const bytes = await pdf.bytes();
  const partes = cifrarArchivo(c.clave, bytes, { nombre: pdf.name, tipo: "application/pdf", tamano: bytes.length });
  for (const [i, parte] of partes.entries()) {
    avance(i / partes.length);
    let r: Response | null = null;
    for (let intento = 0; intento < 3 && !r?.ok; intento++) {
      if (intento) await new Promise((x) => setTimeout(x, 1500 * intento));
      r = await fetch(`${API_URL}/api/pasar/${c.codigo}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parte) }).catch(() => null);
      if (r && r.status < 500 && !r.ok) break;
    }
    if (!r) throw new Error("Sin conexión. Revisá internet y probá de nuevo.");
    if (r.status === 410) throw new Vencida();
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo mandar.");
  }
  return bytes.length;
}

export default function Enviar() {
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const pedidos = useMemo(() => (ids ? ids.split(",").filter(Boolean) : []), [ids]);
  const docs = useDocumentos();
  const entrada = useEntrada();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [conexion, setConexion] = useState<Conexion | null>(null);
  const [vencida, setVencida] = useState(false);
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [envios, setEnvios] = useState<Record<string, EstadoEnvio>>({});
  const colchon = useColchonPie(2);
  const insets = useSafeAreaInsets();

  // Se entra para escanear un código: el permiso se pide solo (si ya lo negó, queda el botón a Ajustes).
  const pidio = useRef(false);
  useEffect(() => {
    if (permiso && !permiso.granted && permiso.canAskAgain && !pidio.current) {
      pidio.current = true;
      void pedirPermiso();
    }
  }, [permiso, pedirPermiso]);

  // ---- Leer el QR ----
  const leyendo = useRef(false);
  const ultimoMalo = useRef(0);
  async function alLeer({ data }: BarcodeScanningResult) {
    if (leyendo.current || conexion) return;
    const link = leerLinkPasar(data);
    if (!link) {
      if (Date.now() - ultimoMalo.current > 4000) avisar("aviso", "Ese código no es de Papelito", "Apuntá al código que aparece en la compu, en «Usar el teléfono».");
      ultimoMalo.current = Date.now();
      return;
    }
    leyendo.current = true;
    try {
      const r = await fetch(`${API_URL}/api/pasar/${link.codigo}/hola`, { method: "POST" });
      if (r.status === 410 || r.status === 404) {
        avisar("error", "El código venció", "En la compu tocá «Otro código» y escaneá el nuevo.");
        return;
      }
      if (!r.ok) throw new Error();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setConexion(link);
    } catch {
      avisar("error", "No se pudo conectar", "Revisá que el teléfono tenga internet y probá de nuevo.");
    } finally {
      // Una pausa antes de volver a leer, para no repetir el aviso con el mismo código.
      setTimeout(() => (leyendo.current = false), 2500);
    }
  }

  // ---- Mandar ----
  const cola = useRef<Promise<void>>(Promise.resolve());
  const enviados = useRef(new Set<string>());
  function encolar(lista: string[]) {
    const c = conexion;
    if (!c) return;
    const nuevos = lista.filter((id) => !enviados.current.has(id));
    nuevos.forEach((id) => enviados.current.add(id));
    if (!nuevos.length) return;
    setEnvios((e) => ({ ...e, ...Object.fromEntries(nuevos.map((id) => [id, { fase: "espera" } as EstadoEnvio])) }));
    for (const id of nuevos)
      cola.current = cola.current.then(async () => {
        const doc = docs.find((d) => d.id === id) ?? docsRef.current.find((d) => d.id === id);
        if (!doc) return;
        const poner = (s: EstadoEnvio) => setEnvios((e) => ({ ...e, [id]: s }));
        try {
          poner({ fase: "mandando", avance: 0 });
          const peso = await mandar(c, doc, (avance) => poner({ fase: "mandando", avance }));
          poner({ fase: "listo", peso });
        } catch (e) {
          enviados.current.delete(id);
          if (e instanceof Vencida) {
            setVencida(true);
            poner({ fase: "error", mensaje: "El código venció" });
          } else poner({ fase: "error", mensaje: e instanceof Error ? e.message : "No se pudo mandar" });
        }
      });
  }
  const docsRef = useRef(docs);
  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  // Venían elegidos (desde el inicio o un documento): se mandan apenas se conecta.
  useEffect(() => {
    if (conexion && pedidos.length) encolar(pedidos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conexion]);

  // "Escanear y mandar": lo que se guarde mientras tanto se manda solo.
  const antesDeEscanear = useRef<Set<string> | null>(null);
  useEffect(() => {
    const antes = antesDeEscanear.current;
    if (!antes || !conexion) return;
    const nuevos = docs.filter((d) => !antes.has(d.id)).map((d) => d.id);
    if (!nuevos.length) return;
    antesDeEscanear.current = null;
    encolar(nuevos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs, conexion]);
  function escanearYMandar() {
    antesDeEscanear.current = new Set(docs.map((d) => d.id));
    void entrada.escanear({ tipo: "nuevo", carpeta: null });
  }

  const listos = Object.values(envios).filter((e) => e.fase === "listo").length;
  const mandando = Object.values(envios).some((e) => e.fase === "espera" || e.fase === "mandando");
  const conEnvios = docs.filter((d) => envios[d.id]);
  const paraElegir = docs.filter((d) => !envios[d.id] || envios[d.id].fase === "error");

  // ---- Pantallas ----
  if (!conexion) {
    return (
      <View style={{ flex: 1, backgroundColor: L.tapa }}>
        <Stack.Screen options={{ ...encabezadoTapa, title: "Enviar a la compu", contentStyle: { backgroundColor: L.tapa } }} />
        <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: insets.bottom + 16, gap: 16 }}>
          <Text style={{ color: L.sobreTapa, fontSize: 16, lineHeight: 23 }}>
            En la compu, entrá a Papelito y tocá <Text style={{ fontWeight: "700" }}>Usar el teléfono</Text>. Después apuntá la cámara al código que aparece.
          </Text>
          <View style={{ flex: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.28)" }}>
            {permiso?.granted ? (
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={alLeer} />
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 24 }}>
                <Icono nombre="camara" color={L.sobreTapa} tam={32} />
                <Text style={{ color: L.sobreTapa, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
                  {permiso && !permiso.canAskAgain
                    ? "Le sacaste el permiso de la cámara a Papelito. Activalo en Ajustes para leer el código."
                    : "Para leer el código de la compu, Papelito necesita la cámara."}
                </Text>
                {permiso && (
                  <View style={{ flexDirection: "row", width: 220 }}>
                    <BotonTapa principal texto={permiso.canAskAgain ? "Permitir cámara" : "Abrir Ajustes"} onPress={permiso.canAskAgain ? pedirPermiso : () => Linking.openSettings()} />
                  </View>
                )}
              </View>
            )}
          </View>
          <Text style={{ color: L.sobreTapaSuave, fontSize: 13, lineHeight: 19 }}>
            Viajan cifrados: solo esa compu puede abrirlos, ni Papelito los ve. Se borran del servidor apenas llegan.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ ...encabezadoTapa, title: "Enviar a la compu" }} />
      <ScrollView contentContainerStyle={{ paddingBottom: colchon }}>
        <Renglon afuera={<Icono nombre={vencida ? "aviso" : "listo"} color={vencida ? L.error : L.ok} />}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: vencida ? L.error : L.ok }} accessibilityLiveRegion="polite">
            {vencida ? "El código venció" : "Conectado con la compu"}
          </Text>
          <Text style={{ fontSize: 13, color: L.lapiz }}>
            {vencida ? "En la compu tocá «Otro código» y volvé a escanear." : pedidos.length ? "Lo que elegiste se manda solo." : "Elegí qué mandar, o escaneá algo nuevo."}
          </Text>
        </Renglon>

        {conEnvios.length > 0 && (
          <>
            <Rotulo texto="Mandados" derecha={<Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{listos} de {conEnvios.length} en la compu</Text>} />
            {conEnvios.map((d) => {
              const e = envios[d.id];
              return (
                <Renglon
                  key={d.id}
                  afuera={<Icono nombre={e.fase === "listo" ? "tildado" : e.fase === "error" ? "aviso" : "archivo"} color={e.fase === "listo" ? L.ok : e.fase === "error" ? L.error : L.tapa} />}
                >
                  <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }} numberOfLines={1}>
                    {titulo(d)}
                  </Text>
                  <Text style={{ fontSize: 13, fontVariant: ["tabular-nums"], color: e.fase === "listo" ? L.ok : e.fase === "error" ? L.error : L.tapa }}>
                    {e.fase === "listo"
                      ? `En la compu · ${textoPeso(e.peso)}`
                      : e.fase === "error"
                        ? e.mensaje
                        : e.fase === "mandando"
                          ? e.avance > 0
                            ? `Mandando · ${Math.round(e.avance * 100)} %`
                            : "Mandando…"
                          : "En espera"}
                  </Text>
                </Renglon>
              );
            })}
          </>
        )}

        {!pedidos.length && !vencida && paraElegir.length > 0 && (
          <>
            <Rotulo texto="Tus documentos" />
            {paraElegir.map((d) => {
              const on = elegidos.includes(d.id);
              return (
                <Renglon
                  key={d.id}
                  elegido={on}
                  etiqueta={`${on ? "Sacar" : "Elegir"} ${titulo(d)}`}
                  onPress={() => setElegidos((l) => (on ? l.filter((x) => x !== d.id) : [...l, d.id]))}
                  afuera={<Marca activa={on} />}
                >
                  <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }} numberOfLines={1}>
                    {titulo(d)}
                  </Text>
                  <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>
                    {d.paginas.length} {d.paginas.length === 1 ? "hoja" : "hojas"}
                  </Text>
                </Renglon>
              );
            })}
          </>
        )}
      </ScrollView>

      <Pie>
        {entrada.ocupado ? (
          <EstadoTapa texto={entrada.ocupado} />
        ) : vencida ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <BotonTapa texto="Listo" onPress={() => router.back()} />
            <BotonTapa
              texto="Escanear otro código"
              icono="camara"
              principal
              ancho={1.8}
              onPress={() => {
                setVencida(false);
                setConexion(null);
              }}
            />
          </View>
        ) : pedidos.length || (!elegidos.length && listos > 0 && !mandando) ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            {!pedidos.length && <BotonTapa texto="Escanear y mandar" icono="escanear" onPress={escanearYMandar} />}
            <BotonTapa texto="Listo" icono="listo" principal deshabilitado={mandando} onPress={() => router.back()} />
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <BotonTapa texto="Escanear y mandar" icono="escanear" onPress={escanearYMandar} />
            <BotonTapa
              texto={elegidos.length > 1 ? `Mandar ${elegidos.length}` : "Mandar"}
              icono="compartir"
              principal
              deshabilitado={!elegidos.length}
              onPress={() => {
                encolar(elegidos);
                setElegidos([]);
              }}
            />
          </View>
        )}
      </Pie>
    </View>
  );
}
