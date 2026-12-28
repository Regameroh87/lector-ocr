// Control de recepción: la cámara lee los códigos de barra de los productos y los compara con el remito.
// La cámara es una ventana en la tapa azul con un visor que responde a cada lectura; abajo, la hoja rayada
// con lo que dice el remito y lo contado. La cantidad de una línea se puede escribir: desde la franja de la
// última lectura (una caja que trae varias) o tocando la cuenta del renglón.
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { FlatList, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { actualizarDocumento, useDocumentos } from "@/lib/almacen";
import { CONTROL_VACIO, cambiosDeEntrega, codigosNumericos, entregaDe, fijarCantidad, lecturaValida, quitarAjeno, registrarLectura, resumir, sumar, textoCorto, type ControlRecepcion, type LineaControl, type ResultadoLectura } from "@/lib/control";
import { titulo } from "@/lib/formato";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, derechaEncabezado, BotonTapa, colorControl, Icono, Renglon, Rotulo, type NombreIcono } from "@/ui/libreta";
import { ALTO_CAMARA, VisorCodigos, adentroDelVisor } from "@/ui/VisorCodigos";

// Códigos de producto y de bulto habituales (sin QR: en los remitos el QR es el fiscal, no un producto).
// Sin codabar: casi no se usa en productos y la cámara lo "ve" en cualquier raya.
const TIPOS = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "datamatrix"] as const;

/** Mientras el mismo código siga a la vista no se cuenta de nuevo: hay que sacarlo del cuadro este tiempo. */
const PAUSA_MS = 1200;
/** Un código se cuenta recién cuando la cámara lo lee estas veces seguidas: descarta lecturas a medias. */
const CONFIRMAR = 2;
/** Dos lecturas iguales valen como seguidas si no pasó más que esto entre una y otra. */
const SEGUIDAS_MS = 1000;
/** Después de contar algo, no se cuenta ningún otro código por este tiempo: que no se cuele el producto de al lado. */
const ESPERA_MS = 1000;

/** La hora de cada lectura de la cámara. Afuera del componente: el lint de React toma `Date.now()` adentro como si corriera al dibujar, y acá solo corre al leer un código. */
const ahoraMs = () => Date.now();

/** Un teclado que se cierra hasta este tiempo después de abrir la cantidad viene del campo anterior. */
const MARGEN_TECLADO_MS = 600;

/** Cómo se anota cada línea en el margen: la cuenta y una palabra, en el color del estado. */
const ESTADO: Record<LineaControl["estado"], { color: string; palabra: string }> = {
  ok: { color: L.ok, palabra: "Listo" },
  falta: { color: L.lapiz, palabra: "Falta" },
  sobra: { color: L.error, palabra: "Sobra" },
  sin_cantidad: { color: L.aviso, palabra: "Contar" },
};

/** La línea que se está escribiendo a mano, y el número tal como va en el campo. */
interface Edicion {
  docId: string;
  indice: number;
  valor: string;
}

const clave = (l: { docId: string; indice: number }) => `${l.docId}:${l.indice}`;

/** Con qué número arranca el campo: lo esperado (si vino todo, es tocar Listo); sin cantidad en el remito, lo contado. */
const inicial = (l: LineaControl) => String(l.esperado ?? l.contado);

/** Raya de lápiz punteada debajo de la cuenta: la pista de que se puede tocar para escribirla. */
function RayaPunteada({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 2, marginTop: 1 }}>
      {Array.from({ length: 6 }, (_, i) => (
        <View key={i} style={{ width: 3, height: 1.5, backgroundColor: color }} />
      ))}
    </View>
  );
}

/** Atajo debajo del renglón en edición: Todo o Ninguno. */
function Atajo({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={6}
      style={({ pressed }) => ({ height: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: L.renglon, backgroundColor: pressed ? L.seleccionado : L.papel, justifyContent: "center" })}
    >
      <Text style={{ fontSize: 14, fontWeight: "500", color: L.tapa, fontVariant: ["tabular-nums"] }}>{texto}</Text>
    </Pressable>
  );
}

/** − o + de una línea: 48 dp, solo el ícono en azul. */
function BotonCuenta({ icono, etiqueta, deshabilitado, onPress }: { icono: NombreIcono; etiqueta: string; deshabilitado?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: !!deshabilitado }}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent", opacity: deshabilitado ? 0.35 : 1 })}
    >
      <Icono nombre={icono} color={L.tapa} />
    </Pressable>
  );
}

export default function Controlar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Una entrega que trae varios remitos llega como "id1,id2,…" y se controla junta.
  // Un remito solo que ya se controló con otros abre la entrega entera.
  const todos = useDocumentos();
  const pedidos = (id ?? "").split(",").flatMap((i) => todos.filter((d) => d.id === i));
  const docs = pedidos.length === 1 ? entregaDe(pedidos[0], todos) : pedidos;
  const doc = docs[0];
  const varios = docs.length > 1;
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [linterna, setLinterna] = useState(false);
  const [ultimo, setUltimo] = useState<ResultadoLectura | null>(null);
  const [manual, setManual] = useState("");
  // Mientras se escribe un código a mano, la cámara se guarda para que el teclado no tape el renglón.
  const [escribiendo, setEscribiendo] = useState(false);
  // Si el teclado está abierto. Al cerrarse un campo, Android le pasa el foco al primero de la pantalla
  // (el del código) aunque nadie lo toque: con el foco solo, sin teclado, la cámara tiene que seguir.
  const [teclado, setTeclado] = useState(false);
  // La línea cuya cantidad se está escribiendo. Mientras tanto la cámara también se guarda.
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const campo = useRef<ComponentRef<typeof TextInput>>(null);
  const lista = useRef<FlatList<LineaControl>>(null);
  const campoCantidad = useRef<ComponentRef<typeof TextInput>>(null);
  // Cuándo se abrió la edición: el teclado que se cierra en ese instante es el del campo anterior, no un "cancelar".
  const abiertaEn = useRef(0);
  const insets = useSafeAreaInsets();
  // Códigos ya contados y cuándo se vieron por última vez.
  const vistos = useRef(new Map<string, number>());
  // El código que se está confirmando (cuántas veces seguidas se leyó) y hasta cuándo no se cuenta otro.
  const candidato = useRef<{ codigo: string; veces: number; visto: number } | null>(null);
  const bloqueo = useRef(0);
  // El ancho de la vista de la cámara, para saber si un código cae adentro del visor.
  const anchoCamara = useRef(0);
  // La entrega se anota en los remitos con el primer cambio (abrir y salir sin contar nada no la arma).
  const entregaAnotada = useRef(false);

  // Cerrar el teclado (con el gesto o la flecha de atrás de Android) no le saca el foco al renglón:
  // se lo saca acá para que vuelva la cámara. Con la cantidad pasa lo mismo: cerrar el teclado la deja
  // como estaba (se guarda con Listo o un atajo).
  useEffect(() => {
    const abre = Keyboard.addListener("keyboardDidShow", () => setTeclado(true));
    const cierra = Keyboard.addListener("keyboardDidHide", () => {
      setTeclado(false);
      campo.current?.blur();
      // Al pasar de un campo a otro el teclado se cierra un instante: eso no cancela la cantidad recién abierta.
      if (ahoraMs() - abiertaEn.current < MARGEN_TECLADO_MS) return;
      campoCantidad.current?.blur();
      setEdicion(null);
    });
    return () => {
      abre.remove();
      cierra.remove();
    };
  }, []);

  if (!doc) return null;
  const resumen = resumir(docs);
  const numerico = codigosNumericos(docs);

  function leer(codigo: string) {
    if (!doc) return;
    setEdicion(null);
    const { docId, control: nuevo, resultado } = registrarLectura(docs, codigo);
    guardar(docId, nuevo);
    setUltimo(resultado);
    Haptics.notificationAsync(
      resultado.tipo === "ok"
        ? Haptics.NotificationFeedbackType.Success
        : resultado.tipo === "sobra"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Error,
    );
  }

  function alLeer(r: BarcodeScanningResult) {
    const codigo = r.data.trim();
    if (!codigo || !lecturaValida(r.type, codigo)) return;
    // Un código fuera del visor (el producto de al lado) no cuenta ni corta la confirmación del que se apunta.
    if (!adentroDelVisor(r, anchoCamara.current)) return;
    const ahora = ahoraMs();
    // Ya contado y todavía a la vista: no se cuenta de nuevo hasta que salga del cuadro.
    const contado = vistos.current.get(codigo);
    if (contado !== undefined && ahora - contado <= PAUSA_MS) {
      vistos.current.set(codigo, ahora);
      return;
    }
    vistos.current.delete(codigo);
    // Si se lee otro código en el medio, la cuenta de lecturas seguidas vuelve a empezar.
    const c = candidato.current;
    const veces = c && c.codigo === codigo && ahora - c.visto <= SEGUIDAS_MS ? c.veces + 1 : 1;
    candidato.current = { codigo, veces, visto: ahora };
    if (veces < CONFIRMAR || ahora < bloqueo.current) return;
    candidato.current = null;
    vistos.current.set(codigo, ahora);
    bloqueo.current = ahora + ESPERA_MS;
    leer(codigo);
  }

  function cargarManual() {
    const codigo = manual.trim();
    if (!codigo) return;
    leer(codigo);
    setManual("");
  }

  /** Guarda el control de un remito. Con varios, la primera vez deja anotada la entrega en todos. */
  function guardar(docId: string, control: ControlRecepcion) {
    if (!varios) return actualizarDocumento(docId, { control });
    const ids = docs.map((d) => d.id);
    if (!entregaAnotada.current) {
      for (const c of cambiosDeEntrega(ids, todos)) if (c.id !== docId) actualizarDocumento(c.id, { control: c.control });
      entregaAnotada.current = true;
    }
    actualizarDocumento(docId, { control: { ...control, entrega: ids } });
  }

  // Lo contado se guarda en el remito de la línea. Si es la última leída, la franja ya no dice lo que hay: se va.
  function cambiar(l: LineaControl, delta: number) {
    const d = docs.find((x) => x.id === l.docId);
    if (!d) return;
    guardar(d.id, sumar(d.control ?? CONTROL_VACIO, l.indice, delta));
    olvidarLectura(l);
  }

  function olvidarLectura(l: { docId: string; indice: number }) {
    if (ultimo && ultimo.tipo !== "ajeno" && clave(ultimo.linea) === clave(l)) setUltimo(null);
  }

  /** Abre la línea para escribir su cantidad y la lleva arriba de la hoja, donde el teclado no la tapa. */
  function editar(l: LineaControl) {
    campo.current?.blur();
    abiertaEn.current = ahoraMs();
    setEdicion({ docId: l.docId, indice: l.indice, valor: inicial(l) });
    const i = resumen.lineas.findIndex((x) => clave(x) === clave(l));
    // Espera a que se guarde la cámara (cambia el alto de arriba) antes de correr la lista.
    if (i >= 0) setTimeout(() => lista.current?.scrollToIndex({ index: i, viewPosition: 0, animated: true }), 80);
  }

  function editarUltima() {
    if (!ultimo || ultimo.tipo === "ajeno") return;
    const l = resumen.lineas.find((x) => clave(x) === clave(ultimo.linea));
    if (l) editar(l);
  }

  /** Guarda la cantidad escrita (o la de un atajo). Un campo vacío o que no es un número deja la línea como estaba. */
  function fijar(cantidad: number) {
    if (!edicion) return;
    const d = docs.find((x) => x.id === edicion.docId);
    if (d && Number.isFinite(cantidad)) {
      guardar(d.id, fijarCantidad(d.control ?? CONTROL_VACIO, edicion.indice, Math.floor(cantidad)));
      olvidarLectura(edicion);
      Haptics.selectionAsync();
    }
    setEdicion(null);
    // Después de que se va el campo: si no, Android le pasa el foco (y el teclado) al del código.
    setTimeout(() => Keyboard.dismiss(), 80);
  }


  const confirmar = () => fijar(edicion && /^\d+$/.test(edicion.valor.trim()) ? Number(edicion.valor.trim()) : NaN);

  // Un código de afuera puede estar anotado en cualquiera de los remitos: se saca de todos.
  function quitar(codigo: string) {
    for (const d of docs) {
      if (!d.control) continue;
      const nuevo = quitarAjeno(d.control, codigo);
      if (nuevo !== d.control) guardar(d.id, nuevo);
    }
  }

  const cuentaProductos = (n: number) => `${n} ${n === 1 ? "producto" : "productos"}`;

  const progreso = resumen.esperado ? Math.min(1, resumen.lineas.reduce((s, l) => s + Math.min(l.contado, l.esperado ?? 0), 0) / resumen.esperado) : 0;
  const completo = resumen.estado === "ok";
  // Mismo color que en el inicio y en el documento: lápiz si solo falta, rojo si vino algo de más.
  const estadoTexto = !resumen.empezado
    ? null
    : { txt: textoCorto(resumen), color: colorControl(resumen) };

  const camara = (
    <View style={{ backgroundColor: L.tapa, paddingHorizontal: 16, paddingBottom: 16 }}>
      {permiso?.granted ? (
        <VisorCodigos lectura={ultimo} esperaMs={ESPERA_MS} linterna={linterna} onLinterna={() => setLinterna((v) => !v)} onCantidad={editarUltima}>
          <CameraView style={{ flex: 1 }} facing="back" enableTorch={linterna} barcodeScannerSettings={{ barcodeTypes: [...TIPOS] }} onBarcodeScanned={alLeer} onLayout={(e) => (anchoCamara.current = e.nativeEvent.layout.width)} />
        </VisorCodigos>
      ) : (
        <View style={{ height: ALTO_CAMARA, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.28)", alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 24 }}>
          <Icono nombre="camara" color={L.sobreTapa} tam={32} />
          <Text style={{ color: L.sobreTapa, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
            {permiso && !permiso.canAskAgain
              ? "Le sacaste el permiso de la cámara a Papelito. Activalo en Ajustes para leer los códigos de barra."
              : "Para leer los códigos de barra, Papelito necesita la cámara."}
          </Text>
          {permiso && (
            // Si el usuario ya lo negó, el sistema no vuelve a preguntar: hay que mandarlo a Ajustes.
            <View style={{ flexDirection: "row", width: 220 }}>
              <BotonTapa principal texto={permiso.canAskAgain ? "Permitir cámara" : "Abrir Ajustes"} onPress={permiso.canAskAgain ? pedirPermiso : () => Linking.openSettings()} />
            </View>
          )}
        </View>
      )}
    </View>
  );

  const cabecera = (
    <>
      <View>
        <Rotulo
          texto="Contado"
          derecha={
            <Text style={{ fontSize: 15, fontWeight: "600", color: L.tinta, fontVariant: ["tabular-nums"] }}>
              {resumen.contado} de {resumen.esperado}
              {estadoTexto ? <Text style={{ fontSize: 13, color: estadoTexto.color }}>{`  ·  ${estadoTexto.txt}`}</Text> : null}
            </Text>
          }
        />
        {/* La raya del rótulo se va llenando con lo recibido. */}
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progreso * 100) }}
          style={{ position: "absolute", left: 0, bottom: 0, height: 3, width: `${progreso * 100}%`, backgroundColor: completo ? L.ok : L.tapa }}
        />
      </View>
      <Renglon
        afuera={
          escribiendo && teclado ? (
            <Pressable
              onPress={() => campo.current?.blur()}
              accessibilityRole="button"
              accessibilityLabel="Volver a la cámara"
              hitSlop={4}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent" })}
            >
              <Icono nombre="camara" color={L.tapa} />
            </Pressable>
          ) : (
            <Icono nombre="teclado" color={L.lapiz} />
          )
        }
        derecha={
          <Pressable
            onPress={cargarManual}
            disabled={!manual.trim()}
            accessibilityRole="button"
            accessibilityLabel="Sumar el código escrito"
            hitSlop={4}
            style={({ pressed }) => ({ height: 48, justifyContent: "center", paddingHorizontal: 4, opacity: !manual.trim() ? 0.4 : pressed ? 0.7 : 1 })}
          >
            <Text style={{ fontSize: 16, fontWeight: "600", color: L.tapa }}>Sumar</Text>
          </Pressable>
        }
      >
        <TextInput
          ref={campo}
          value={manual}
          onChangeText={setManual}
          onSubmitEditing={cargarManual}
          placeholder="Escribí el código si no se lee"
          placeholderTextColor={L.lapiz}
          accessibilityLabel="Código a mano"
          keyboardType={numerico ? "number-pad" : "default"}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          onFocus={() => setEscribiendo(true)}
          onBlur={() => setEscribiendo(false)}
          cursorColor={L.tapa}
          selectionColor={L.renglon}
          style={{ height: 48, padding: 0, fontSize: 16, color: L.tinta, fontVariant: ["tabular-nums"] }}
        />
      </Renglon>
      {/* Con varios remitos, cada uno lleva su rótulo arriba de sus líneas. */}
      {!varios && <Rotulo texto={`Remito · ${cuentaProductos(resumen.lineas.length)}`} />}
    </>
  );

  const pie =
    resumen.ajenos.length > 0 ? (
      <>
        <Rotulo texto={varios ? "Fuera de los remitos" : "Fuera del remito"} derecha={<Text style={{ fontSize: 13, fontWeight: "600", color: L.error, fontVariant: ["tabular-nums"] }}>{resumen.ajenos.length}</Text>} />
        {resumen.ajenos.map((a) => (
          <Renglon
            key={a.codigo}
            afuera={<Icono nombre="aviso" color={L.error} tam={20} />}
            derecha={
              <Pressable
                onPress={() => quitar(a.codigo)}
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${a.codigo}`}
                style={({ pressed }) => ({ height: 48, justifyContent: "center", paddingHorizontal: 4, opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ fontSize: 15, fontWeight: "600", color: L.tapa }}>Quitar</Text>
              </Pressable>
            }
          >
            <Text style={{ fontSize: 15, color: L.tinta, fontVariant: ["tabular-nums"] }} selectable>
              {a.codigo}
            </Text>
            <Text style={{ fontSize: 13, color: L.lapiz }}>{a.veces === 1 ? "Leído una vez" : `Leído ${a.veces} veces`}</Text>
          </Renglon>
        ))}
      </>
    ) : undefined;

  return (
    // En Android el renglón queda arriba de todo al esconder la cámara: no hace falta correr nada.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: L.hoja }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: varios ? `Controlar ${docs.length} remitos` : "Controlar mercadería", ...derechaEncabezado(<BotonEncabezado icono="listo" etiqueta="Listo" onPress={() => router.back()} />) }} />
      {!(escribiendo && teclado) && !edicion && camara}
      <FlatList
        ref={lista}
        data={resumen.lineas}
        extraData={edicion}
        onScrollToIndexFailed={({ averageItemLength, index }) => lista.current?.scrollToOffset({ offset: averageItemLength * index, animated: true })}
        keyExtractor={(l) => `${l.docId}:${l.indice}`}
        contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={cabecera}
        ListFooterComponent={pie}
        ListEmptyComponent={
          <Renglon>
            <Text style={{ fontSize: 15, color: L.lapiz }}>{varios ? "Los remitos no tienen productos leídos." : "El remito no tiene productos leídos."}</Text>
          </Renglon>
        }
        renderItem={({ item: l, index }) => {
          const est = ESTADO[l.estado];
          const d = varios && (index === 0 || resumen.lineas[index - 1].docId !== l.docId) ? docs.find((x) => x.id === l.docId) : undefined;
          const enEdicion = edicion && clave(edicion) === clave(l);
          const renglon = enEdicion ? (
            <Renglon
              elegido
              afuera={
                // La cifra pasa a ser un campo, escrito sobre una raya azul.
                <TextInput
                  ref={campoCantidad}
                  value={edicion.valor}
                  onChangeText={(valor) => setEdicion({ ...edicion, valor: valor.replace(/\D/g, "") })}
                  onSubmitEditing={confirmar}
                  autoFocus
                  selectTextOnFocus
                  keyboardType="number-pad"
                  returnKeyType="done"
                  maxLength={5}
                  accessibilityLabel={`Cantidad recibida de ${l.descripcion}`}
                  cursorColor={L.tapa}
                  selectionColor={L.renglon}
                  style={{ width: 54, height: 44, padding: 0, borderBottomWidth: 2.5, borderColor: L.tapa, textAlign: "center", fontFamily: L.condensada, fontSize: 28, color: L.tinta, fontVariant: ["tabular-nums"] }}
                />
              }
              derecha={
                <Pressable
                  onPress={confirmar}
                  accessibilityRole="button"
                  accessibilityLabel={`Guardar la cantidad de ${l.descripcion}`}
                  hitSlop={4}
                  style={({ pressed }) => ({ height: 48, justifyContent: "center", paddingHorizontal: 4, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text style={{ fontSize: 16, fontWeight: "600", color: L.tapa }}>Listo</Text>
                </Pressable>
              }
            >
              <Text style={{ fontSize: 15, color: L.tinta }} numberOfLines={2}>
                {l.descripcion}
              </Text>
              <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
                {l.esperado !== null ? `Esperado ${l.esperado} · contado ${l.contado}` : `Contado ${l.contado}`}
              </Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8, marginBottom: 4 }}>
                {l.esperado !== null && <Atajo texto={`Todo (${l.esperado})`} onPress={() => fijar(l.esperado!)} />}
                <Atajo texto="Ninguno" onPress={() => fijar(0)} />
              </View>
            </Renglon>
          ) : (
            <Renglon
              afuera={
                // La cuenta se toca para escribirla; la raya punteada lo avisa.
                <Pressable
                  onPress={() => editar(l)}
                  accessibilityRole="button"
                  accessibilityLabel={`Escribir la cantidad de ${l.descripcion}: ${l.contado} de ${l.esperado ?? "sin cantidad"}`}
                  hitSlop={4}
                  style={({ pressed }) => ({ minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: pressed ? L.seleccionado : "transparent" })}
                >
                  <Text style={{ fontSize: 15, fontWeight: "700", color: est.color, fontVariant: ["tabular-nums"], paddingHorizontal: 4 }} numberOfLines={1} adjustsFontSizeToFit>
                    {l.contado}/{l.esperado ?? "?"}
                  </Text>
                  <RayaPunteada color={est.color} />
                  <Text style={{ fontSize: 12, fontWeight: "500", color: est.color }}>{est.palabra}</Text>
                </Pressable>
              }
              derecha={
                <View style={{ flexDirection: "row", alignItems: "center", marginRight: -8 }}>
                  <BotonCuenta icono="menos" etiqueta={`Restar uno a ${l.descripcion}`} deshabilitado={l.contado === 0} onPress={() => cambiar(l, -1)} />
                  <BotonCuenta icono="mas" etiqueta={`Sumar uno a ${l.descripcion}`} onPress={() => cambiar(l, 1)} />
                </View>
              }
            >
              <Text style={{ fontSize: 15, color: L.tinta }} numberOfLines={2}>
                {l.descripcion}
              </Text>
              <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
                {l.codigo ?? "Sin código: contalo a mano"}
              </Text>
            </Renglon>
          );
          if (!d) return renglon;
          return (
            <>
              <Rotulo texto={`${titulo(d)} · ${cuentaProductos(d.resultado?.factura.items.length ?? 0)}`} />
              {renglon}
            </>
          );
        }}
      />
    </KeyboardAvoidingView>
  );
}
