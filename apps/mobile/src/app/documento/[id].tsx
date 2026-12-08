import { useAuth } from "@clerk/expo";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { actualizarDocumento, borrarDocumento, cambiarPaginas, hojasDudosas, uriFoto, uriPagina, useCarpetas, useDocumento, useDocumentos, useFuentes } from "@/lib/almacen";
import { entregaDe, esRemito, resumir, textoCorto, tipoSugerido } from "@/lib/control";
import { compartirExport, type Formato } from "@/lib/exportar";
import { fechaCorta, importe, numeroComprobante, titulo } from "@/lib/formato";
import { compartirPdf, imprimir } from "@/lib/pdf";
import { elegirPeso } from "@/ui/compartir";
import { dudaDeDocumento, guardarHojas, leer, separarGuardado } from "@/lib/procesar";
import { procesarHoja, type Filtro } from "../../../modules/hojas";
import { esFactura, seLee, TIPO_FACTURA, TIPO_REMITO } from "@/lib/tipos-documento";
import { useTipos } from "@/lib/usar-tipos";
import type { EstadoArca } from "@/lib/tipos";
import { avisar } from "@/ui/avisos";
import { PieEleccion } from "@/ui/PieEleccion";
import { ALTO_TIRA, TiraHojas } from "@/ui/TiraHojas";
import { VisorHojas } from "@/ui/VisorHojas";
import { moverACarpeta } from "@/ui/carpetas";
import { confirmar, elegir, pedirTexto } from "@/ui/dialogos";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, AccionTapa, BotonEncabezado, colorControl, BotonTapa, Dato, EstadoTapa, Icono, Pie, Renglon, Rotulo, useColchonPie } from "@/ui/libreta";
import { preguntarDuda, useEntrada } from "@/ui/usar-entrada";
import { preguntarSeparacion } from "@/ui/separar";
import { Esquina, volarAvion } from "@/ui/origami";

/** Lo que dijo ARCA, como palabra en su color (no como pastilla). */
const ARCA: Record<EstadoArca["estado"], { txt: string; color: string } | null> = {
  valido: { txt: "Verificada", color: L.ok },
  rechazado: { txt: "La rechazó", color: L.error },
  error: { txt: "No respondió", color: L.aviso },
  pendiente: { txt: "Pendiente", color: L.lapiz },
  no_verificable: { txt: "No verificable", color: L.lapiz },
  desactivado: null,
};

/** Un renglón que se toca para cambiar un dato del documento (tipo, carpeta). */
function Campo({ etiqueta, valor, onPress }: { etiqueta: string; valor: string; onPress: () => void }) {
  return (
    <Renglon
      onPress={onPress}
      etiqueta={`${etiqueta}: ${valor}. Cambiar`}
      derecha={
        <View style={{ flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ flexShrink: 1, fontSize: 16, fontWeight: "500", color: L.tinta }} numberOfLines={2}>{valor}</Text>
          <Icono nombre="derecha" color={L.lapiz} tam={20} />
        </View>
      }
    >
      <Text style={{ fontSize: 13, color: L.lapiz }}>{etiqueta}</Text>
    </Renglon>
  );
}

type Pestana = "datos" | "importes" | "items";

/** "1, 3 y 4" (números de hoja, contando desde 1). */
function listaHojas(indices: number[]): string {
  const n = indices.map((i) => String(i + 1));
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}` : n[0];
}

/** En qué pestaña se ve el dato que señala un aviso (`campo` viene de la validación: "total", "iva", "emisor.idFiscal"…). */
function pestanaDe(campo: string): Pestana {
  if (/^(total|iva|netoGravado|netoNoGravado|exento|percepciones)/.test(campo)) return "importes";
  if (campo.startsWith("items")) return "items";
  return "datos";
}

export default function DocumentoPantalla() {
  const { id, elegir: elegirAlAbrir } = useLocalSearchParams<{ id: string; elegir?: string }>();
  const doc = useDocumento(id);
  const todos = useDocumentos();
  const { getToken, isSignedIn } = useAuth();
  const { height } = useWindowDimensions();
  const [ocupado, setOcupado] = useState<"pdf" | "imprimir" | "separar" | "filtro" | null>(null);
  // Modo elegir hojas (sacar varias o mover una): null cuando no se está eligiendo.
  // Desde la lista ("Separar" → "Elegir hojas") se abre ya eligiendo.
  const [elegidas, setElegidas] = useState<Set<string> | null>(elegirAlAbrir ? new Set() : null);
  const tipos = useTipos();
  const carpetas = useCarpetas();
  const entrada = useEntrada();
  const colchon = useColchonPie(elegidas ? 3 : 1);
  // La hoja ocupa casi la mitad de la pantalla (con la tira); los datos se desplazan abajo.
  const altoHoja = Math.max(220, Math.round(height * 0.44) - ALTO_TIRA);
  const [hoja, setHoja] = useState(0);
  const [pestana, setPestana] = useState<Pestana>("datos");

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
  const carpeta = carpetas.find((x) => x.id === doc.carpeta);

  function leerDatos() {
    if (!isSignedIn) return router.push("/ingresar");
    leer([doc!.id], () => getToken());
  }

  async function menu() {
    const que = await elegir(titulo(doc!), [
      { texto: "Renombrar", valor: "renombrar" as const },
      { texto: "Mover a carpeta", valor: "mover" as const },
      { texto: "Cambiar tipo", valor: "tipo" as const },
      ...(doc!.paginas.length > 1 ? [{ texto: "Separar hojas", valor: "separar" as const }] : []),
      ...(doc!.paginas.some((p) => fuentes[p]) ? [{ texto: "Filtro de todas las hojas", valor: "filtro" as const }] : []),
      { texto: "Borrar documento", valor: "borrar" as const, peligro: true },
    ]);
    if (que === "renombrar") {
      await renombrar();
    } else if (que === "mover") await moverACarpeta([doc!.id]);
    else if (que === "tipo") await cambiarTipo();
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
      cambiarPaginas(doc!.id, paginas);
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
    cambiarPaginas(doc!.id, doc!.paginas.filter((p) => !elegidas.has(p)));
    setElegidas(null);
  }

  function moverElegida(delta: -1 | 1) {
    const i = doc!.paginas.findIndex((p) => elegidas?.has(p));
    const j = i + delta;
    if (i < 0 || j < 0 || j >= doc!.paginas.length) return;
    const p = [...doc!.paginas];
    [p[i], p[j]] = [p[j], p[i]];
    cambiarPaginas(doc!.id, p);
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
  const r = doc.resultado;
  const f = r?.factura;
  const arca = r ? ARCA[r.arca.estado] : null;
  // Si se controló junto con otros remitos, lo que se ve y se sigue es la entrega entera.
  const entrega = entregaDe(doc, todos);
  const control = f && esRemito(doc) && f.items.length > 0 ? resumir(entrega) : null;
  const sugerido = tipoSugerido(doc);

  async function reiniciarControl() {
    const texto = entrega.length > 1 ? `Se borra lo contado en los ${entrega.length} remitos de la entrega, y cada uno vuelve a controlarse solo.` : "Se borra lo contado en este remito.";
    if (await confirmar({ titulo: "Empezar de nuevo", texto, boton: "Borrar conteo", peligro: true })) for (const d of entrega) actualizarDocumento(d.id, { control: undefined });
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

  async function exportar(formato: Formato, desde: { x: number; y: number }) {
    try {
      // El avión sale de donde se tocó y el menú de compartir se abre cuando ya está volando.
      await volarAvion(desde);
      await compartirExport([doc!], formato);
    } catch (err) {
      avisar("error", "No se pudo exportar", err instanceof Error ? err.message : String(err));
    }
  }

  async function borrar() {
    if (!(await confirmar({ titulo: "Borrar documento", texto: "Se borran las fotos y los datos de este teléfono.", boton: "Borrar", peligro: true }))) return;
    borrarDocumento(doc!.id); // la pantalla vuelve sola al quedarse sin documento
  }

  // Cada aviso va a la pestaña del dato que señala; esa pestaña se marca con la doble raya ámbar.
  const avisos = r?.advertencias ?? [];
  // Si esa pestaña no está (no hay importes leídos), el aviso queda en Datos.
  const avisosDe = (p: Pestana) => avisos.filter((a) => (pestanas.some((x) => x.clave === pestanaDe(a.campo)) ? pestanaDe(a.campo) : "datos") === p);
  const conImportes = !!f && (f.total !== null || f.iva.length > 0);
  const conItems = !!f && f.items.length > 0;
  const pestanas: { clave: Pestana; texto: string }[] = [
    { clave: "datos", texto: "Datos" },
    ...(conImportes ? [{ clave: "importes" as const, texto: "Importes" }] : []),
    ...(conItems ? [{ clave: "items" as const, texto: `Ítems · ${f!.items.length}` }] : []),
  ];
  const vista: Pestana = pestanas.some((p) => p.clave === pestana) ? pestana : "datos";
  const actual = Math.min(hoja, doc.paginas.length - 1);
  // Hojas cuyos bordes no se encontraron bien al prepararlas: se marcan en la tira y en Datos.
  const dudosas = hojasDudosas(doc.paginas, fuentes);

  const paraRevisar = (p: Pestana) => {
    const lista = avisosDe(p);
    if (!lista.length) return null;
    return (
      <>
        <Rotulo texto="Para revisar" />
        {lista.map((a, i) => (
          <Renglon key={i} afuera={<Icono nombre="aviso" color={a.nivel === "error" ? L.error : L.aviso} tam={20} />}>
            <Text style={{ fontSize: 15, color: a.nivel === "error" ? L.error : L.aviso }}>{a.mensaje}</Text>
          </Renglon>
        ))}
      </>
    );
  };

  const paraElContador =
    f && esFactura(doc.tipo) ? (
      <>
        <Rotulo texto="Para el contador" />
        <AccionHoja icono="tabla" texto="Excel" detalle="Esta factura en una planilla" onPress={(e) => exportar("xlsx", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })} />
        <AccionHoja icono="tabla" texto="CSV" detalle="Para importar en el sistema contable" onPress={(e) => exportar("csv", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })} />
      </>
    ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ title: titulo(doc), headerRight: () => <BotonEncabezado icono="menu" etiqueta="Más opciones" onPress={menu} /> }} />

      {/* La hoja fija arriba, sobre la tapa: se corrobora el dato contra el papel sin cambiar de pantalla. */}
      <VisorHojas paginas={doc.paginas} uri={uriPagina} indice={actual} onIndice={setHoja} alto={altoHoja} />
      <TiraHojas
        paginas={doc.paginas}
        uri={uriPagina}
        actual={actual}
        onVer={setHoja}
        eligiendo={!!elegidas}
        elegidas={elegidas}
        onAlternar={alternar}
        onMantener={(nombre) => setElegidas(new Set([nombre]))}
        dudosas={new Set(dudosas.map((i) => doc.paginas[i]))}
        onAgregar={agregarHoja}
        agregando={!!entrada.ocupado}
        derecha={
          entrada.ocupado ? (
            <Text style={{ maxWidth: 120, paddingRight: 16, fontSize: 13, color: L.sobreTapaSuave }} accessibilityLiveRegion="polite" numberOfLines={2}>
              {entrada.ocupado}
            </Text>
          ) : elegidas ? null : (
            // Acciones de la hoja, sobre la tapa (nada flota sobre el papel). Eligiendo, la salida es Cancelar en el pie.
            <View style={{ flexDirection: "row", paddingRight: 4 }}>
              <View style={{ width: 76 }}>
                <AccionTapa icono="bordes" texto="Acomodar" etiqueta={`Acomodar la hoja ${actual + 1}: puntas, giro y filtro`} onPress={() => router.push({ pathname: "/hoja", params: { doc: doc.id, pagina: String(actual) } })} />
              </View>
              {doc.paginas.length > 1 && (
                <View style={{ width: 76 }}>
                  <AccionTapa icono="todos" texto="Elegir" etiqueta="Elegir hojas para mover, sacar o separar" onPress={() => setElegidas(new Set())} />
                </View>
              )}
            </View>
          )
        }
      />

      {pestanas.length > 1 && (
        <View accessibilityRole="tablist" style={{ height: 52, flexDirection: "row", borderBottomWidth: 1, borderColor: L.renglon }}>
          {pestanas.map((p) => {
            const activa = p.clave === vista;
            const revisar = avisosDe(p.clave).length > 0 || (p.clave === "datos" && dudosas.length > 0);
            return (
              <Pressable
                key={p.clave}
                onPress={() => setPestana(p.clave)}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                accessibilityLabel={revisar ? `${p.texto}, hay algo para revisar` : p.texto}
                style={({ pressed }) => ({ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent" })}
              >
                <View>
                  <Text style={{ fontFamily: L.condensada, fontSize: 14, letterSpacing: 0.7, color: activa ? L.tapa : L.lapiz }}>{p.texto.toUpperCase()}</Text>
                  {/* Algo para revisar en esta pestaña: la misma doble raya ámbar que bajo un importe en la lista. */}
                  {revisar && (
                    <View style={{ marginTop: 2, gap: 1.5 }}>
                      <View style={{ height: 1.5, backgroundColor: L.aviso }} />
                      <View style={{ height: 1.5, backgroundColor: L.aviso }} />
                    </View>
                  )}
                </View>
                {activa && <View style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 3, backgroundColor: L.tapa }} />}
              </Pressable>
            );
          })}
        </View>
      )}

      <ScrollView key={vista} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: colchon }}>
        {vista === "datos" && (
          <>
            {dudosas.length > 0 && (
              <Renglon
                afuera={<Icono nombre="aviso" color={L.aviso} />}
                onPress={() => router.push({ pathname: "/hoja", params: { doc: doc.id, pagina: String(dudosas[0]) } })}
                etiqueta={`Acomodar la hoja ${dudosas[0] + 1}`}
                derecha={<Icono nombre="derecha" color={L.lapiz} tam={20} />}
              >
                <Text style={{ fontSize: 15, fontWeight: "600", color: L.aviso }}>
                  {dudosas.length === 1 ? `En la hoja ${dudosas[0] + 1} no encontré bien los bordes` : `En las hojas ${listaHojas(dudosas)} no encontré bien los bordes`}
                </Text>
                <Text style={{ fontSize: 13, color: L.lapiz }}>Tocá para acomodar{dudosas.length > 1 ? " la primera" : "la"}. Si está bien, tocá Listo.</Text>
              </Renglon>
            )}
            <Campo etiqueta="Nombre" valor={titulo(doc)} onPress={renombrar} />
            <Campo etiqueta="Tipo" valor={doc.tipo.nombre} onPress={cambiarTipo} />
            <Campo etiqueta="Carpeta" valor={carpeta?.nombre ?? "Ninguna"} onPress={() => moverACarpeta([doc.id])} />

            {sugerido && (
              // Lo leído no cuadra con el tipo elegido: se avisa y decide el usuario. Lo leído se conserva.
              <>
                <Renglon afuera={<Icono nombre="aviso" color={L.aviso} />}>
                  <Text style={{ fontSize: 15, fontWeight: "600", color: L.aviso }}>{sugerido === "remito" ? "Parece un remito, no una factura" : "Parece una factura, no un remito"}</Text>
                  <Text style={{ fontSize: 13, color: L.lapiz }}>
                    {sugerido === "remito" ? "No tiene importes, IVA ni CAE. Mientras sea factura, no entra al Excel." : "Tiene CAE o IVA discriminado, como una factura."}
                  </Text>
                </Renglon>
                <AccionHoja
                  icono="listo"
                  texto={sugerido === "remito" ? "Cambiar a Remito" : "Cambiar a Factura"}
                  onPress={() => actualizarDocumento(doc.id, { tipo: sugerido === "remito" ? TIPO_REMITO : TIPO_FACTURA, tipoConfirmado: true })}
                />
                <AccionHoja icono="cerrar" texto={sugerido === "remito" ? "Es una factura, dejarla así" : "Es un remito, dejarlo así"} onPress={() => actualizarDocumento(doc.id, { tipoConfirmado: true })} />
              </>
            )}

            {doc.estado === "escaneado" && seLee(doc.tipo) && (
              <AccionHoja
                icono="leer"
                texto={isSignedIn ? "Leer datos" : "Ingresar para leer datos"}
                detalle={esRemito(doc) ? "Para controlar la mercadería o pasarlo a Excel" : "CUIT, importes y CAE, para el Excel o para verlos acá"}
                onPress={leerDatos}
              />
            )}

            {(doc.estado === "pendiente" || doc.estado === "procesando") && (
              <Renglon afuera={<Esquina color={L.lapiz} />}>
                <Text style={{ fontSize: 16, color: L.lapiz }}>Leyendo el documento…</Text>
              </Renglon>
            )}

            {doc.estado === "error" && (
              <>
                <Renglon afuera={<Icono nombre="aviso" color={L.error} />}>
                  <Text style={{ fontSize: 15, color: L.error }}>{doc.error}</Text>
                </Renglon>
                <AccionHoja icono="leer" texto="Reintentar" onPress={leerDatos} />
              </>
            )}

            {r && f && (
              <>
                {paraRevisar("datos")}

                {control && (
                  <>
                    <Rotulo
                      texto={entrega.length > 1 ? `Control de la entrega · ${entrega.length} remitos` : "Control de recepción"}
                      derecha={<Text style={{ fontSize: 13, fontWeight: "600", color: colorControl(control) }}>{textoCorto(control)}</Text>}
                    />
                    {control.empezado && <Dato etiqueta="Escaneado" valor={`${control.contado} de ${control.esperado} unidades`} />}
                    {control.empezado &&
                      control.lineas
                        .filter((l) => l.estado === "falta" || l.estado === "sobra")
                        .slice(0, 6)
                        .map((l) => (
                          <Renglon key={`${l.docId}-${l.indice}`} afuera={<Text style={{ fontSize: 13, fontWeight: "600", color: l.estado === "falta" ? L.lapiz : L.error }}>{l.estado === "falta" ? "Falta" : "Sobra"}</Text>}>
                            <Text style={{ fontSize: 15, color: L.tinta }} numberOfLines={1}>
                              {Math.abs((l.esperado ?? 0) - l.contado)} · {l.descripcion}
                            </Text>
                            {/* De otro remito de la entrega: se dice de cuál. */}
                            {l.docId !== doc.id && (
                              <Text style={{ fontSize: 13, color: L.lapiz }} numberOfLines={1}>
                                {titulo(entrega.find((d) => d.id === l.docId) ?? doc)}
                              </Text>
                            )}
                          </Renglon>
                        ))}
                    {/* Lo que llegó y no está en el remito: con el texto corto arriba, acá se ve qué fue. */}
                    {control.empezado &&
                      control.ajenos.slice(0, 3).map((a) => (
                        <Renglon key={`ajeno-${a.codigo}`} afuera={<Text style={{ fontSize: 13, fontWeight: "600", color: L.error }}>Afuera</Text>}>
                          <Text style={{ fontSize: 15, color: L.tinta, fontVariant: ["tabular-nums"] }} numberOfLines={1}>
                            {a.veces} · {a.codigo}
                          </Text>
                        </Renglon>
                      ))}
                    {control.sinCodigo > 0 && (
                      <Renglon>
                        <Text style={{ fontSize: 13, color: L.lapiz }}>
                          {control.sinCodigo === control.lineas.length
                            ? `${entrega.length > 1 ? "Los remitos no muestran" : "El remito no muestra"} códigos: se cuenta a mano con + y −.`
                            : `${control.sinCodigo} ${control.sinCodigo === 1 ? "producto no tiene" : "productos no tienen"} código en ${entrega.length > 1 ? "los remitos" : "el remito"}: se cuentan a mano.`}
                        </Text>
                      </Renglon>
                    )}
                    <AccionHoja icono="escanear" texto={control.empezado ? "Seguir controlando" : "Controlar mercadería"} onPress={() => router.push({ pathname: "/controlar/[id]", params: { id: entrega.map((d) => d.id).join(",") } })} />
                    {control.empezado && <AccionHoja icono="borrar" texto="Empezar de nuevo" peligro onPress={reiniciarControl} />}
                  </>
                )}

                <Rotulo texto="Comprobante" derecha={arca && <Text style={{ fontSize: 13, fontWeight: "600", color: arca.color }}>ARCA: {arca.txt}</Text>} />
                <Dato etiqueta="Número" valor={numeroComprobante(f)} />
                <Dato etiqueta="Fecha" valor={fechaCorta(f.fechaEmision)} />
                <Dato etiqueta="Emisor" valor={f.emisor.razonSocial} />
                <Dato etiqueta="CUIT emisor" valor={f.emisor.idFiscal} />
                <Dato etiqueta="Receptor" valor={f.receptor.razonSocial} />
                <Dato etiqueta="CUIT receptor" valor={f.receptor.idFiscal} />
                <Dato etiqueta="CAE" valor={f.cae} />
                {doc.qr && <Dato etiqueta="QR fiscal" valor="Leído" />}

                {r.campos.length > 0 && (
                  <>
                    <Rotulo texto={doc.tipo.nombre} />
                    {r.campos.map((campo) => {
                      const v = f.extras?.[campo.clave] ?? null;
                      const txt = v === null ? "—" : campo.tipo === "fecha" && typeof v === "string" ? fechaCorta(v) : v;
                      return <Dato key={campo.clave} etiqueta={campo.nombre} valor={txt} />;
                    })}
                  </>
                )}

                {f.notas ? (
                  <Renglon>
                    <Text style={{ fontSize: 13, color: L.lapiz }}>{f.notas}</Text>
                  </Renglon>
                ) : null}

                {!conImportes && paraElContador}
                <Text style={{ fontSize: 12, color: L.lapiz, textAlign: "center", marginTop: 16 }}>
                  Leída con {r.uso.modelo} · {(r.uso.ms / 1000).toFixed(1).replace(".", ",")} s
                </Text>
              </>
            )}
          </>
        )}

        {vista === "importes" && f && (
          <>
            {paraRevisar("importes")}
            <Rotulo texto="Importes" />
            <Dato etiqueta="Neto gravado" valor={f.netoGravado !== null ? importe(f.netoGravado, f.moneda) : null} />
            {f.iva.map((a) => (
              <Dato key={a.alicuota} etiqueta={`IVA ${String(a.alicuota).replace(".", ",")}%`} valor={importe(a.importe, f.moneda)} />
            ))}
            <Dato etiqueta="Percepciones" valor={f.percepciones ? importe(f.percepciones, f.moneda) : null} />
            {f.total !== null && (
              <Renglon derecha={<Text style={{ fontSize: 20, fontWeight: "700", color: L.tinta, fontVariant: ["tabular-nums"] }} selectable>{importe(f.total, f.moneda)}</Text>}>
                <Text style={{ fontSize: 16, fontWeight: "600", color: L.tinta }}>Total</Text>
              </Renglon>
            )}
            {paraElContador}
          </>
        )}

        {vista === "items" && f && (
          <>
            {paraRevisar("items")}
            {f.items.map((it, i) => (
              <Renglon
                key={i}
                afuera={<Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{it.cantidad ?? ""}</Text>}
                derecha={it.subtotal !== null ? <Text style={{ fontSize: 15, color: L.tinta, fontVariant: ["tabular-nums"] }}>{importe(it.subtotal, f.moneda)}</Text> : undefined}
              >
                <Text style={{ fontSize: 15, color: L.tinta }}>{it.descripcion}</Text>
                {it.codigo ? <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{it.codigo}</Text> : null}
              </Renglon>
            ))}
          </>
        )}
      </ScrollView>

      <Pie>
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
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BotonTapa texto="Imprimir" icono="imprimir" cargando={ocupado === "imprimir"} deshabilitado={!!ocupado} onPress={() => accion("imprimir")} />
          <BotonTapa texto="Compartir PDF" icono="compartir" principal ancho={1.6} cargando={ocupado === "pdf"} deshabilitado={!!ocupado} onPress={() => accion("pdf")} />
        </View>
        )}
      </Pie>
    </View>
  );
}
