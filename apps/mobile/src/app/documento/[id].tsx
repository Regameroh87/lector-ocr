import { useAuth } from "@clerk/expo";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { actualizarDocumento, cambiarPaginas, hojasDudosas, mandarAPapelera, uriFoto, uriPagina, useCarpetas, useDocumento, useDocumentos, useFuentes } from "@/lib/almacen";
import { entregaDe, esRemito, resumir, textoCorto } from "@/lib/control";
import type { TipoMovimiento } from "@lector/core/movimientos";
import { anotarDocumento, movimientoDeDocumento } from "@/lib/caja";
import { NO_SE_GUARDO } from "@/lib/indice";
import { abrirPlanes, useCupo } from "@/lib/cobros";
import { importe, numeroComprobante, plata, titulo } from "@/lib/formato";
import { compartirPdf, imprimir } from "@/lib/pdf";
import { elegirPeso } from "@/ui/compartir";
import { dudaDeDocumento, guardarHojas, leer, separarGuardado } from "@/lib/procesar";
import { procesarHoja, type Filtro } from "../../../modules/hojas";
import { esFactura, seLee, TIPO_FACTURA, TIPO_REMITO } from "@/lib/tipos-documento";
import { useTipos } from "@/lib/usar-tipos";
import { puedeAnotar } from "@/ui/anotar";
import { avisar } from "@/ui/avisos";
import { PieEleccion } from "@/ui/PieEleccion";
import { TiraHojas } from "@/ui/TiraHojas";
import { VisorHojas } from "@/ui/VisorHojas";
import { moverACarpeta } from "@/ui/carpetas";
import { confirmar, elegir, pedirTexto } from "@/ui/dialogos";
import { avisarBorrados, textoBorrar } from "@/ui/papelera";
import { ESTADO_ARCA } from "@/ui/estado-arca";
import { libreta as L } from "@/ui/estilos";
import { AccionTapa, BotonEncabezado, derechaEncabezado, colorControl, EstadoTapa, Icono, Pie } from "@/ui/libreta";
import { preguntarDuda, useEntrada, yaSeAbrio } from "@/ui/usar-entrada";
import { preguntarSeparacion } from "@/ui/separar";
import { Esquina } from "@/ui/origami";

// El detalle de un documento es la hoja escaneada, grande, como en un escáner: abajo, una línea con lo leído
// y la barra de acciones. Los datos se ven en su propia pantalla (datos/[id]).

/** "1, 3 y 4" (números de hoja, contando desde 1). */
function listaHojas(indices: number[]): string {
  const n = indices.map((i) => String(i + 1));
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}` : n[0];
}

/** La línea sobre la barra: lo leído, lo que se está haciendo o lo que hay que mirar. */
function LineaTapa({ children, onPress, etiqueta }: { children: ReactNode; onPress?: () => void; etiqueta?: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={etiqueta}
      accessibilityLiveRegion="polite"
      style={({ pressed }) => ({
        minHeight: 56,
        marginHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderTopWidth: 1,
        borderColor: "rgba(255,255,255,0.16)",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

export default function DocumentoPantalla() {
  const { id, elegir: elegirAlAbrir } = useLocalSearchParams<{ id: string; elegir?: string }>();
  // Si el inicio estaba por abrir este documento (recién importado), ya está abierto.
  useEffect(() => yaSeAbrio(id), [id]);
  const doc = useDocumento(id);
  const todos = useDocumentos();
  const { getToken, isSignedIn } = useAuth();
  const cupo = useCupo();
  const { width } = useWindowDimensions();
  const [ocupado, setOcupado] = useState<"pdf" | "imprimir" | "separar" | "filtro" | null>(null);
  // Modo elegir hojas (sacar varias o mover una): null cuando no se está eligiendo.
  // Desde la lista ("Separar" → "Elegir hojas") se abre ya eligiendo.
  const [elegidas, setElegidas] = useState<Set<string> | null>(elegirAlAbrir ? new Set() : null);
  const tipos = useTipos();
  const carpetas = useCarpetas();
  const entrada = useEntrada();
  // La hoja ocupa todo el alto que dejan el encabezado, la línea del resumen y la barra: se mide al armar la pantalla.
  const [altoVisor, setAltoVisor] = useState(0);
  const [hoja, setHoja] = useState(0);

  const fuentes = useFuentes();

  // El documento dejó de existir (se borró, o se tocó "Deshacer" recién guardado): se vuelve.
  const existio = useRef(false);
  useEffect(() => {
    if (doc) existio.current = true;
    else if (existio.current && router.canGoBack()) router.back();
  }, [doc]);

  // Se sumaron hojas (escaneadas o importadas): se muestra la última. Al abrir (de 0 a las que tenga) se queda en la primera.
  const cuenta = doc?.paginas.length ?? 0;
  const cuentaAntes = useRef(cuenta);
  useEffect(() => {
    if (cuentaAntes.current > 0 && cuenta > cuentaAntes.current) setHoja(cuenta - 1);
    cuentaAntes.current = cuenta;
  }, [cuenta]);

  if (!doc) return null;

  function verDatos() {
    router.push({ pathname: "/datos/[id]", params: { id: doc!.id } });
  }

  /** Lee los datos y abre su pantalla, donde se ve "Leyendo…" hasta que llegan. */
  function extraer() {
    if (!isSignedIn) return router.push("/ingresar");
    leer([doc!.id], () => getToken());
    verDatos();
  }

  const carpetaActual = carpetas.find((x) => x.id === doc.carpeta)?.nombre;

  /** El total ya leído pasa a Caja, sin gastar otra lectura. */
  async function anotarEnCaja() {
    const ya = movimientoDeDocumento(doc!.id);
    if (ya) return router.push({ pathname: "/movimiento/[id]", params: { id: ya.id } });
    if (!puedeAnotar(cupo)) return abrirPlanes();
    const f = doc!.resultado!.factura;
    const tipo = await elegir<TipoMovimiento>("Anotar en Caja", [
      { texto: "La pagué", detalle: "Va como gasto", valor: "gasto" },
      { texto: "La cobré", detalle: "Va como ingreso", valor: "ingreso" },
    ], importe(f.total, f.moneda));
    if (!tipo) return;
    const m = anotarDocumento(doc!, tipo);
    if (m === false) return avisar("error", "No se pudo anotar", NO_SE_GUARDO);
    if (!m) return avisar("aviso", "No se pudo anotar", "Caja lleva pesos y dólares, y la factura tiene que tener un total.");
    avisar("ok", tipo === "gasto" ? "Gasto anotado" : "Ingreso anotado", `${m.detalle} · ${plata(m.monto, m.moneda)}`, { texto: "Ver", onPress: () => router.push({ pathname: "/movimiento/[id]", params: { id: m.id } }) });
  }

  async function menu() {
    const anotado = !!movimientoDeDocumento(doc!.id);
    const que = await elegir(titulo(doc!), [
      { texto: "Renombrar", valor: "renombrar" as const },
      { texto: "Enviar a la compu", detalle: "Escaneás el código de Papelito en la compu", valor: "compu" as const },
      ...(esFactura(doc!.tipo) && doc!.resultado?.factura.total ? [{ texto: anotado ? "Ver en Caja" : "Anotar en Caja", detalle: anotado ? "Ya está anotada" : "Como gasto o ingreso, con su total", valor: "caja" as const }] : []),
      { texto: "Mover a carpeta", detalle: carpetaActual ?? "Ninguna", valor: "mover" as const },
      { texto: "Cambiar tipo", detalle: doc!.tipo.nombre, valor: "tipo" as const },
      ...(doc!.paginas.length > 1 ? [{ texto: "Elegir hojas", detalle: "Para mover, sacar o separar", valor: "elegir" as const }] : []),
      ...(doc!.paginas.length > 1 ? [{ texto: "Separar hojas", valor: "separar" as const }] : []),
      ...(doc!.paginas.some((p) => fuentes[p]) ? [{ texto: "Filtro de todas las hojas", valor: "filtro" as const }] : []),
      { texto: "Borrar documento", valor: "borrar" as const, peligro: true },
    ]);
    if (que === "renombrar") {
      await renombrar();
    } else if (que === "compu") router.push({ pathname: "/enviar", params: { ids: doc!.id } });
    else if (que === "caja") await anotarEnCaja();
    else if (que === "mover") await moverACarpeta([doc!.id]);
    else if (que === "tipo") await cambiarTipo();
    else if (que === "elegir") setElegidas(new Set());
    else if (que === "separar") await separar();
    else if (que === "filtro") await filtroDeTodas();
    else if (que === "borrar") await borrar();
  }

  async function renombrar() {
    const nombre = await pedirTexto("Nombre del documento", titulo(doc!));
    if (nombre?.trim()) actualizarDocumento(doc!.id, { nombre: nombre.trim() });
  }

  async function cambiarTipo() {
    const clave = await elegir(
      "Tipo",
      tipos.map((t) => ({ texto: t.nombre, valor: t.clave })),
    );
    let t = tipos.find((x) => x.clave === clave);
    if (!t || t.clave === doc!.tipo.clave) return;
    // Pasarlo a Factura o Remito: se mira qué dice la hoja (en el teléfono, gratis) antes de aceptarlo.
    const duda = await dudaDeDocumento(doc!, t);
    if (duda) {
      const r = await preguntarDuda(duda, 1, doc!.tipo.nombre);
      if (!r) return;
      if (r === "otra") {
        if (!duda.clase) return; // queda como estaba
        t = duda.clase === "remito" ? TIPO_REMITO : TIPO_FACTURA;
        if (t.clave === doc!.tipo.clave) return;
      }
    }
    // Otro tipo pide otros datos: lo leído antes no sirve.
    actualizarDocumento(doc!.id, { tipo: t, tipoConfirmado: true, estado: "escaneado", resultado: undefined, error: undefined, control: undefined });
  }

  /** El mismo filtro a todas las hojas, rehecho desde la foto de cada una (sin perder calidad). */
  async function filtroDeTodas() {
    const filtro = await elegir<Filtro>("Filtro de todas las hojas", [
      { texto: "Fotocopia", valor: "fotocopia" },
      { texto: "Color", valor: "color" },
      { texto: "Original", detalle: "La foto como salió", valor: "original" },
    ]);
    if (!filtro) return;
    setOcupado("filtro");
    try {
      const paginas = [...doc!.paginas];
      let sinFoto = 0;
      for (let i = 0; i < paginas.length; i++) {
        const f = fuentes[paginas[i]];
        if (!f) {
          sinFoto++;
          continue;
        }
        if (f.filtro === filtro) continue;
        const base = uriFoto(f.foto);
        const resultado = await procesarHoja(base, f.esquinas, filtro);
        [paginas[i]] = await guardarHojas([resultado], [{ resultado, base, esquinas: f.esquinas, filtro, confianza: f.confianza }]);
      }
      if (!cambiarPaginas(doc!.id, paginas)) throw new Error(NO_SE_GUARDO);
      if (sinFoto) avisar("aviso", sinFoto === 1 ? "Una hoja quedó como estaba" : `${sinFoto} hojas quedaron como estaban`, "Vienen de un PDF o se guardaron antes, sin la foto entera.");
    } catch (err) {
      avisar("error", "No se pudo cambiar el filtro", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  }

  function alternar(nombre: string) {
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(nombre)) n.delete(nombre);
      else n.add(nombre);
      return n;
    });
  }

  /** Un documento de varias hojas en varios documentos: una por hoja, separado solo, o eligiendo las hojas. */
  async function separar() {
    const n = doc!.paginas.length;
    const como = await preguntarSeparacion(n, !!isSignedIn);
    if (!como) return;
    if (como === "elegir") return setElegidas(new Set());
    await partir(como);
  }

  async function partir(modo: "cada" | "auto" | string[][]) {
    setOcupado("separar");
    try {
      const partes = await separarGuardado(doc!.id, modo, titulo(doc!), () => getToken());
      setElegidas(null);
      if (partes.length > 1) avisar("ok", `Quedaron ${partes.length} documentos`, "Los nuevos están en la lista, al lado de este.");
      else avisar("aviso", "No hubo nada que separar", "Papelito vio un solo comprobante en estas hojas.");
    } catch (err) {
      avisar("error", "No se pudo separar", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  }

  async function sacarElegidas() {
    if (!elegidas?.size) return;
    const n = elegidas.size;
    const si = await confirmar({ titulo: n === 1 ? "Sacar la hoja" : `Sacar ${n} hojas`, texto: "Se borran de este documento.", boton: "Sacar", peligro: true });
    if (!si) return;
    if (!cambiarPaginas(doc!.id, doc!.paginas.filter((p) => !elegidas.has(p)))) return avisar("error", n === 1 ? "No se pudo sacar la hoja" : "No se pudieron sacar las hojas", NO_SE_GUARDO);
    setElegidas(null);
  }

  function moverElegida(delta: -1 | 1) {
    const i = doc!.paginas.findIndex((p) => elegidas?.has(p));
    const j = i + delta;
    if (i < 0 || j < 0 || j >= doc!.paginas.length) return;
    const p = [...doc!.paginas];
    [p[i], p[j]] = [p[j], p[i]];
    if (!cambiarPaginas(doc!.id, p)) avisar("error", "No se pudo mover la hoja", NO_SE_GUARDO);
  }

  async function agregarHoja() {
    const destino = { tipo: "agregar" as const, documento: doc!.id };
    const de = await elegir("Agregar hojas", [
      { texto: "Escanear", detalle: "Con la cámara: sacás la foto cuando quieras", icono: "escanear", valor: "escanear" as const },
      { texto: "Fotos de la galería", detalle: "Se recortan solas y quedan como fotocopia", icono: "fotos", valor: "fotos" as const },
      { texto: "Archivo", detalle: "PDF, Word, Excel o texto: se suman todas sus hojas", icono: "archivo", valor: "archivo" as const },
    ]);
    if (de === "escanear") await entrada.escanear(destino);
    else if (de) await entrada.importarDe(de, destino);
  }
  async function accion(que: "pdf" | "imprimir") {
    const peso = que === "pdf" ? await elegirPeso([doc!]) : null;
    if (que === "pdf" && !peso) return;
    setOcupado(que);
    try {
      await (que === "pdf" ? compartirPdf(doc!, peso!) : imprimir(doc!));
    } catch (err) {
      avisar("error", que === "pdf" ? "No se pudo armar el PDF" : "No se pudo imprimir", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  }

  async function borrar() {
    if (!(await confirmar({ titulo: "Borrar documento", texto: textoBorrar(1), boton: "Borrar", peligro: true }))) return;
    if (!mandarAPapelera([doc!.id])) {
      avisar("error", "No se pudo borrar el documento", "Volvé a intentar.");
      return;
    } // la pantalla vuelve sola al quedarse sin documento
    avisarBorrados([doc!.id]);
  }

  const r = doc.resultado;
  const f = r?.factura;
  const actual = Math.min(hoja, doc.paginas.length - 1);
  // Hojas cuyos bordes no se encontraron bien al prepararlas: se marcan en la tira y en la línea de abajo.
  const dudosas = hojasDudosas(doc.paginas, fuentes);

  // Lo leído en una línea: "Factura C · $ 379.500,00" y, al costado, lo que hay que saber en su color
  // (el control del remito, "Revisar" si la lectura dejó avisos, o lo que dijo ARCA). Es la misma marca que en el inicio.
  const letra = f?.letra && f.letra !== "otro" && esFactura(doc.tipo) ? ` ${f.letra}` : "";
  const resumen = f ? [`${doc.tipo.nombre}${letra}`, f.total !== null ? importe(f.total, f.moneda) : numeroComprobante(f)].filter(Boolean).join(" · ") : "";
  const control = f && esRemito(doc) && f.items.length > 0 ? resumir(entregaDe(doc, todos)) : null;
  const arca = r ? ESTADO_ARCA[r.arca.estado] : null;
  const marca = control
    ? { txt: textoCorto(control), color: colorControl(control) }
    : r?.advertencias.length
      ? { txt: "Revisar", color: L.aviso }
      : arca;

  let linea: ReactNode = null;
  if (entrada.ocupado) {
    linea = (
      <LineaTapa>
        <Esquina color={L.sobreTapa} />
        <Text style={{ flex: 1, fontSize: 14, color: L.sobreTapaSuave }} numberOfLines={2}>
          {entrada.ocupado}
        </Text>
      </LineaTapa>
    );
  } else if (dudosas.length > 0 && !elegidas) {
    const texto = dudosas.length === 1 ? `En la hoja ${dudosas[0] + 1} no encontré bien los bordes` : `En las hojas ${listaHojas(dudosas)} no encontré bien los bordes`;
    linea = (
      <LineaTapa onPress={() => router.push({ pathname: "/hoja", params: { doc: doc.id, pagina: String(dudosas[0]) } })} etiqueta={`${texto}. Acomodar`}>
        <Icono nombre="aviso" color={L.sobreTapaSuave} tam={20} />
        <Text style={{ flex: 1, fontSize: 14, color: L.sobreTapa }} numberOfLines={2}>
          {texto}
        </Text>
        <Text style={{ fontSize: 14, fontWeight: "600", color: L.sobreTapa }}>Acomodar</Text>
      </LineaTapa>
    );
  } else if (doc.estado === "pendiente" || doc.estado === "procesando") {
    linea = (
      <LineaTapa onPress={verDatos} etiqueta="Leyendo el documento. Ver datos">
        <Esquina color={L.sobreTapa} />
        <Text style={{ flex: 1, fontSize: 15, color: L.sobreTapa }} numberOfLines={1}>
          {doc.progreso ?? "Leyendo el documento…"}
        </Text>
      </LineaTapa>
    );
  } else if (doc.estado === "error") {
    linea = (
      <LineaTapa onPress={verDatos} etiqueta="No se pudo leer. Ver el error y reintentar">
        <Icono nombre="aviso" color={L.sobreTapaSuave} tam={20} />
        <Text style={{ flex: 1, fontSize: 15, color: L.sobreTapa }}>No se pudo leer</Text>
        <Text style={{ fontSize: 14, fontWeight: "600", color: L.sobreTapa }}>Reintentar</Text>
      </LineaTapa>
    );
  } else if (f) {
    linea = (
      <LineaTapa onPress={verDatos} etiqueta={`${resumen}${marca ? `. ${marca.txt}` : ""}. Ver datos`}>
        <Text style={{ flex: 1, fontFamily: L.condensada, fontSize: 17, letterSpacing: 0.3, color: L.sobreTapa, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
          {resumen.toUpperCase()}
        </Text>
        {/* Una hoja de papel blanca con la palabra en su color: el verde, el ámbar y el rojo no se leen sobre la tapa. */}
        {marca && (
          <View style={{ backgroundColor: L.papel, borderRadius: 8, paddingVertical: 5, paddingHorizontal: 9 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: marca.color }}>{marca.txt}</Text>
          </View>
        )}
      </LineaTapa>
    );
  }

  // La acción de los datos va destacada: Extraer si todavía no se leyó; si no, Ver datos.
  const accionDatos = !seLee(doc.tipo)
    ? null
    : doc.estado === "escaneado"
      ? { icono: "leer" as const, texto: "Extraer", etiqueta: isSignedIn ? "Extraer los datos: CUIT, importes y CAE" : "Ingresar para extraer los datos", onPress: extraer }
      : { icono: "tabla" as const, texto: "Ver datos", etiqueta: "Ver los datos leídos", onPress: verDatos };

  return (
    <View style={{ flex: 1, backgroundColor: L.tapa }}>
      <Stack.Screen
        options={{
          title: titulo(doc),
          // El nombre se cambia tocándolo, como en un escáner: el lápiz lo avisa.
          headerTitle: () => (
            <Pressable
              onPress={renombrar}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${titulo(doc)}. Cambiar el nombre`}
              style={({ pressed }) => ({ maxWidth: width - 136, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.7 : 1 })}
            >
              <Text style={{ flexShrink: 1, fontFamily: L.condensada, fontSize: 20, color: L.sobreTapa }} numberOfLines={1}>
                {titulo(doc)}
              </Text>
              <Icono nombre="renombrar" color={L.sobreTapaSuave} tam={18} />
            </Pressable>
          ),
          ...derechaEncabezado(<BotonEncabezado icono="menu" etiqueta="Más opciones" onPress={menu} />),
        }}
      />

      <View style={{ flex: 1 }} onLayout={(e) => setAltoVisor(Math.round(e.nativeEvent.layout.height))}>
        {altoVisor > 0 && <VisorHojas paginas={doc.paginas} uri={uriPagina} indice={actual} onIndice={setHoja} alto={altoVisor} />}
        {doc.paginas.length > 1 && (
          <View
            pointerEvents="none"
            accessibilityLabel={`Hoja ${actual + 1} de ${doc.paginas.length}`}
            style={{ position: "absolute", top: 8, left: 16, paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8, backgroundColor: "rgba(13,16,23,0.55)" }}
          >
            <Text style={{ fontSize: 13, fontWeight: "500", color: L.sobreTapa, fontVariant: ["tabular-nums"] }}>
              {actual + 1}/{doc.paginas.length}
            </Text>
          </View>
        )}
      </View>

      {/* Eligiendo hojas (desde el menú o desde la lista), aparece la tira para marcarlas. */}
      {elegidas && (
        <TiraHojas
          paginas={doc.paginas}
          uri={uriPagina}
          actual={actual}
          onVer={setHoja}
          eligiendo
          elegidas={elegidas}
          onAlternar={alternar}
          onMantener={(nombre) => setElegidas(new Set([nombre]))}
          dudosas={new Set(dudosas.map((i) => doc.paginas[i]))}
          onAgregar={agregarHoja}
          agregando={!!entrada.ocupado}
        />
      )}

      {linea}

      <Pie flotante={false}>
        {ocupado === "separar" || ocupado === "filtro" ? (
          <EstadoTapa texto={ocupado === "separar" ? "Separando…" : "Aplicando el filtro…"} />
        ) : elegidas ? (
          <PieEleccion
            cantidad={elegidas.size}
            total={doc.paginas.length}
            onTodas={() => setElegidas(elegidas.size === doc.paginas.length ? new Set() : new Set(doc.paginas))}
            onCancelar={() => setElegidas(null)}
            onSacar={sacarElegidas}
            onMover={moverElegida}
            onSeparar={() => partir([doc.paginas.filter((p) => !elegidas.has(p)), doc.paginas.filter((p) => elegidas.has(p))])}
            puedeAntes={doc.paginas.findIndex((p) => elegidas.has(p)) > 0}
            puedeDespues={(() => {
              const i = doc.paginas.findIndex((p) => elegidas.has(p));
              return i >= 0 && i < doc.paginas.length - 1;
            })()}
            nota={elegidas.size === doc.paginas.length ? "Para sacar todas, borrá el documento (menú ⋯)" : null}
          />
        ) : (
          <View style={{ flexDirection: "row", marginHorizontal: -8 }}>
            <AccionTapa icono="mas" texto="Agregar" etiqueta="Agregar hojas" cargando={!!entrada.ocupado} deshabilitado={!!ocupado} onPress={agregarHoja} />
            <AccionTapa
              icono="bordes"
              texto="Acomodar"
              etiqueta={`Acomodar la hoja ${actual + 1}: puntas, giro y filtro`}
              deshabilitado={!!ocupado}
              onPress={() => router.push({ pathname: "/hoja", params: { doc: doc.id, pagina: String(actual) } })}
            />
            <AccionTapa icono="imprimir" texto="Imprimir" cargando={ocupado === "imprimir"} deshabilitado={!!ocupado} onPress={() => accion("imprimir")} />
            <AccionTapa icono="compartir" texto="Compartir" etiqueta="Compartir en PDF" cargando={ocupado === "pdf"} deshabilitado={!!ocupado} onPress={() => accion("pdf")} />
            {accionDatos && <AccionTapa destacada icono={accionDatos.icono} texto={accionDatos.texto} etiqueta={accionDatos.etiqueta} deshabilitado={!!ocupado} onPress={accionDatos.onPress} />}
          </View>
        )}
      </Pie>
    </View>
  );
}
