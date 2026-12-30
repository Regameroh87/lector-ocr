import { useAuth } from "@clerk/expo";
import { UserButton } from "@clerk/expo/native-components";
import { router, useNavigationContainerRef, useRootNavigationState } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { tomarAbierto, useAbiertoPendiente } from "@/lib/abrir-con";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import * as Haptics from "expo-haptics";
import { LayoutAnimation, Pressable, ScrollView, SectionList, Text, TextInput, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { actualizarDocumento, mandarAPapelera, unirDocumentos, useCarpetas, useDocumentos, usePapelera, type Documento } from "@/lib/almacen";
import { NO_SE_GUARDO } from "@/lib/indice";
import { entregaDe, esRemito, resumir, textoCorto, tipoSugerido, tonoControl } from "@/lib/control";
import { compartirExport, type Formato } from "@/lib/exportar";
import { importe, nombreAutomatico, numeroComprobante, titulo } from "@/lib/formato";
import { compartirPdfs } from "@/lib/pdf";
import { preguntarSeparacion } from "@/ui/separar";
import { elegirPeso } from "@/ui/compartir";
import { leerYEsperar, procesarPendientes, separarGuardado } from "@/lib/procesar";
import { esFactura, seLee } from "@/lib/tipos-documento";
import { mostrarDiagnostico, textoVersion } from "@/ui/Actualizador";
import { avisar } from "@/ui/avisos";
import { moverACarpeta, nuevaCarpeta, opcionesCarpeta } from "@/ui/carpetas";
import { confirmar, elegir, pedirTexto } from "@/ui/dialogos";
import { avisarBorrados, textoBorrar } from "@/ui/papelera";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, BotonEncabezado, BotonTapa as Boton, ChipTapa as Chip, AccionTapa, colorControl, EstadoTapa as Estado, Icono, Margen, Marca } from "@/ui/libreta";
import { useCupo } from "@/lib/cobros";
import { BOLLO_MS, Bollo, Esquina, MarcaBarquito, volarAvion, type PiezaBollo } from "@/ui/origami";
import { useEntrada, usePorAbrir } from "@/ui/usar-entrada";
import { apartarAudios, recibirAudios } from "@/ui/anotar";
import { RenglonCaja } from "@/ui/RenglonCaja";

/** Qué se muestra: todo, un tipo o una carpeta del usuario. */
type Filtro = { tipo: "todos" } | { tipo: "facturas" } | { tipo: "remitos" } | { tipo: "carpeta"; id: string };

function pasaFiltro(d: Documento, f: Filtro): boolean {
  if (f.tipo === "facturas") return esFactura(d.tipo);
  if (f.tipo === "remitos") return esRemito(d);
  if (f.tipo === "carpeta") return d.carpeta === f.id;
  return true;
}

/** Busca en el nombre y, en lo ya leído, en proveedor, CUIT y número. */
function coincide(d: Documento, buscar: string): boolean {
  if (!buscar) return true;
  const f = d.resultado?.factura;
  const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const donde = [titulo(d), d.tipo.nombre, f?.emisor.razonSocial, f?.emisor.idFiscal, f?.emisor.idFiscal?.replace(/\D/g, ""), f ? numeroComprobante(f) : null, f?.numero?.toString()]
    .filter(Boolean)
    .join(" ");
  return sinAcentos(donde).includes(sinAcentos(buscar.trim()));
}

// Lo último que llegó de otra app. Android puede montar el inicio dos veces seguidas con el mismo
// archivo (p. ej. al relanzar la pantalla): sin esto se importaba repetido.
let ultimoRecibido = { clave: "", cuando: 0 };
// El último documento que se mandó a abrir (ver usePorAbrir, más abajo).
let abriendo = { id: "", cuando: 0 };

function esRepetido(archivos: { path: string; fileName: string; size: number | null }[]): boolean {
  const clave = archivos.map((f) => `${f.fileName}|${f.size ?? ""}|${f.path}`).join("\n");
  const ahora = Date.now();
  const repetido = clave === ultimoRecibido.clave && ahora - ultimoRecibido.cuando < 15_000;
  ultimoRecibido = { clave, cuando: ahora };
  return repetido;
}

export default function Inicio() {
  const { getToken, isSignedIn } = useAuth();
  const docs = useDocumentos();
  const carpetas = useCarpetas();
  const borrados = usePapelera().length;
  const insets = useSafeAreaInsets();
  const entrada = useEntrada();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [elegido, setElegido] = useState<{ filtro: Filtro; en: string }>(() => ({ filtro: { tipo: "todos" }, en: new Date().toISOString() }));
  const setFiltro = (f: Filtro) => setElegido({ filtro: f, en: new Date().toISOString() });
  // Se vuelve a Todos si se borra la carpeta que se estaba mirando, o si entró un documento nuevo
  // que el filtro esconde (una foto guardada con "Remitos" puesto no aparecía en ningún lado).
  const filtro = useMemo<Filtro>(() => {
    const f = elegido.filtro;
    if (f.tipo === "carpeta" && !carpetas.some((c) => c.id === f.id)) return { tipo: "todos" };
    if (docs.some((d) => d.creadoEn > elegido.en && !pasaFiltro(d, f))) return { tipo: "todos" };
    return f;
  }, [elegido, carpetas, docs]);
  const [buscar, setBuscar] = useState("");
  // Documentos elegidos (unir, mover, exportar); null cuando no se está eligiendo.
  const [seleccion, setSeleccion] = useState<Set<string> | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  // Leyendo varias para el Excel: una hojita por factura en el pie.
  const [avance, setAvance] = useState<{ hechos: number; total: number } | null>(null);

  // ---- Borrar al bollo: cada renglón borrado se arruga y cae en el botón Borrar ----
  const reducido = useReducedMotion();
  const { width: anchoPantalla } = useWindowDimensions();
  const raiz = useRef<Nodo>(null);
  const botonBorrar = useRef<Nodo>(null);
  const [bollos, setBollos] = useState<{ piezas: PiezaBollo[]; destino: { x: number; y: number } } | null>(null);
  const hundido = useSharedValue(1);
  const estiloBorrar = useAnimatedStyle(() => ({ flex: 1, transform: [{ scale: hundido.get() }] }));

  const visibles = useMemo(() => docs.filter((d) => pasaFiltro(d, filtro) && coincide(d, buscar)), [docs, filtro, buscar]);
  const elegidos = seleccion ? visibles.filter((d) => seleccion.has(d.id)) : [];
  const todosVisibles = elegidos.length === visibles.length && visibles.length > 0;

  // ---- Elegir arrastrando el dedo por la columna de los círculos (como en Google Fotos) ----
  const lista = useRef<SectionList<Documento, Seccion>>(null);
  const filas = useRef(new Map<string, Nodo>());
  const posiciones = useRef<{ id: string; y0: number; y1: number }[]>([]);
  const caja = useRef({ y0: 0, y1: 0 });
  const desplazamiento = useRef(0);
  const pintando = useRef<{ pintar: boolean; y: number } | null>(null);
  const auto = useRef<ReturnType<typeof setInterval> | null>(null);
  const [arrastrando, setArrastrando] = useState(false);

  /** Dónde está cada renglón en la pantalla (solo los que están dibujados). */
  function medir() {
    const res: { id: string; y0: number; y1: number }[] = [];
    filas.current.forEach((v, id) => v.measureInWindow((_x, y, _w, h) => res.push({ id, y0: y, y1: y + h })));
    posiciones.current = res;
  }

  function pintarEn(y: number) {
    const p = pintando.current;
    if (!p) return;
    p.y = y;
    const fila = posiciones.current.find((f) => y >= f.y0 && y < f.y1);
    if (!fila) return;
    setSeleccion((s) => {
      if (!s || s.has(fila.id) === p.pintar) return s;
      const n = new Set(s);
      if (p.pintar) n.add(fila.id);
      else n.delete(fila.id);
      return n;
    });
  }

  /** Cerca del borde de arriba o de abajo, la lista se mueve sola para seguir eligiendo. */
  function moverSiHaceFalta(y: number) {
    const borde = 72;
    const paso = y > caja.current.y1 - borde ? 18 : y < caja.current.y0 + borde ? -18 : 0;
    if (!paso) {
      if (auto.current) clearInterval(auto.current);
      auto.current = null;
      return;
    }
    if (auto.current) return;
    auto.current = setInterval(() => {
      desplazamiento.current = Math.max(0, desplazamiento.current + paso);
      lista.current?.getScrollResponder()?.scrollTo({ y: desplazamiento.current, animated: false });
      medir();
      if (pintando.current) pintarEn(pintando.current.y);
    }, 40);
  }

  const arrastre: Arrastre = {
    inicio(id, y) {
      const pintar = !seleccion?.has(id);
      pintando.current = { pintar, y };
      setArrastrando(true);
      setSeleccion((s) => {
        const n = new Set(s);
        if (pintar) n.add(id);
        else n.delete(id);
        return n;
      });
      medir();
    },
    mover(y) {
      pintarEn(y);
      moverSiHaceFalta(y);
    },
    fin() {
      pintando.current = null;
      if (auto.current) clearInterval(auto.current);
      auto.current = null;
      setArrastrando(false);
    },
  };
  const carpetaActual = filtro.tipo === "carpeta" ? filtro.id : null;
  // Lo nuevo entra en la carpeta que se está mirando.
  // Escanear o importar con el chip Facturas o Remitos puesto ya dice qué es el papel.
  const destino = { tipo: "nuevo" as const, carpeta: carpetaActual, clase: filtro.tipo === "facturas" ? ("factura" as const) : filtro.tipo === "remitos" ? ("remito" as const) : undefined };

  // Retomar lo que quedó en cola (p. ej. si se cerró la app a mitad de camino).
  useEffect(() => {
    if (isSignedIn) procesarPendientes(() => getToken());
  }, [getToken, isSignedIn]);

  // Lo que llega de otra app puede llegar con la app recién abierta: se espera a que la navegación
  // esté lista, porque al guardar se abre el documento.
  const navegacionLista = !!useRootNavigationState()?.key;

  // Archivos compartidos a Papelito desde otra app (Android, y en iPhone por la extensión de compartir).
  useEffect(() => {
    if (!navegacionLista || !hasShareIntent || !shareIntent.files?.length) return;
    const recibidos = shareIntent.files;
    resetShareIntent();
    if (esRepetido(recibidos)) return;
    const archivos = recibidos.map((f) => ({ uri: f.path, nombre: f.fileName, mime: f.mimeType }));
    // Un audio (de WhatsApp, por ejemplo) es para Caja; lo demás, un documento.
    const { audios, otros } = apartarAudios(archivos);
    if (otros.length) void entrada.recibirArchivos(otros, { tipo: "nuevo", carpeta: null });
    if (audios.length) void recibirAudios(audios, !!isSignedIn, () => getToken());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent, navegacionLista]);

  // Un archivo abierto con Papelito ("Abrir con") desde otra app, en el iPhone.
  const abierto = useAbiertoPendiente();
  useEffect(() => {
    if (!navegacionLista || !abierto) return;
    void tomarAbierto(abierto)
      .then((a) => entrada.recibirArchivos([a], { tipo: "nuevo", carpeta: null }))
      .catch((err) => avisar("error", "No se pudo abrir el archivo", err instanceof Error ? err.message : String(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, navegacionLista]);

  // El documento recién importado se abre desde acá (ver usePorAbrir). Con la app recién relanzada
  // desde otra, el router tarda un momento en estar: se reintenta unos segundos. El pedido sigue en
  // pie hasta que la pantalla del documento se muestra (ella lo da por abierto): si Android relanza
  // la app en el medio, el inicio nuevo lo vuelve a abrir.
  const porAbrir = usePorAbrir();
  const contenedor = useNavigationContainerRef();
  useEffect(() => {
    if (!porAbrir) return;
    let vivo = true;
    const intentar = (vez: number) => {
      if (!vivo) return;
      if (contenedor.isReady()) {
        // Si ya se está mostrando (dos inicios montados a la vez), no se apila otra vez.
        const actual = contenedor.getCurrentRoute() as { name?: string; params?: { id?: string } } | undefined;
        if (actual?.name === "documento/[id]" && actual.params?.id === porAbrir) return;
        // Dos inicios montados a la vez (comparten este módulo): abre uno solo.
        if (abriendo.id === porAbrir && Date.now() - abriendo.cuando < 3000) return;
        try {
          router.push({ pathname: "/documento/[id]", params: { id: porAbrir } });
          abriendo = { id: porAbrir, cuando: Date.now() };
          return;
        } catch {
          // Todavía no: se reintenta.
        }
      }
      if (vez < 30) setTimeout(() => intentar(vez + 1), 150);
    };
    intentar(0);
    return () => {
      vivo = false;
    };
  }, [porAbrir, contenedor]);

  function alternar(id: string) {
    setSeleccion((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function borrarElegidos() {
    const n = elegidos.length;
    if (!n) return avisar("aviso", "No elegiste ningún documento");
    const si = await confirmar({
      titulo: n === 1 ? "Borrar el documento" : `Borrar ${n} documentos`,
      texto: textoBorrar(n),
      boton: "Borrar",
      peligro: true,
    });
    if (!si) return;
    const ids = elegidos.map((d) => d.id);
    const piezas = reducido ? [] : await piezasDelBollo(elegidos);
    if (piezas.length) {
      setBollos({ piezas, destino: await centroDe(botonBorrar.current) });
      // La lista se cierra cuando el renglón ya se empezó a arrugar encima.
      await esperar(180);
    }
    if (!reducido) LayoutAnimation.configureNext({
      duration: 260,
      update: { type: LayoutAnimation.Types.easeInEaseOut },
      delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
    });
    if (!mandarAPapelera(ids)) {
      setBollos(null);
      avisar("error", "No se pudieron borrar los documentos", "Volvé a intentar.");
      return;
    }
    if (piezas.length) {
      // Cuando cae el primer bollo, el botón se hunde un poco.
      await esperar(BOLLO_MS - 180);
      hundido.set(withSequence(withTiming(0.92, { duration: 90 }), withTiming(1, { duration: 140 })));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await esperar(60 * (piezas.length - 1) + 80);
      setBollos(null);
    }
    setSeleccion(null);
    avisarBorrados(ids);
  }

  /** Dónde está, dentro de la pantalla, el centro de algo ya dibujado. */
  function centroDe(nodo: Nodo | null): Promise<{ x: number; y: number }> {
    return new Promise((listo) => {
      if (!nodo || !raiz.current) return listo({ x: anchoPantalla / 2, y: 0 });
      raiz.current.measureInWindow((_rx, ry) => nodo.measureInWindow((x, y, w, h) => listo({ x: x + w / 2, y: y - ry + h / 2 })));
    });
  }

  /** Los renglones elegidos que se ven (hasta 8): cada uno se vuelve un bollo. Los demás se borran sin más. */
  async function piezasDelBollo(docs: Documento[]): Promise<PiezaBollo[]> {
    const r = raiz.current;
    if (!r) return [];
    const ry = await new Promise<number>((listo) => r.measureInWindow((_x, y) => listo(y)));
    const medidos = await Promise.all(
      docs.map(
        (d) =>
          new Promise<{ d: Documento; y: number; alto: number } | null>((listo) => {
            const nodo = filas.current.get(d.id);
            if (!nodo) return listo(null);
            nodo.measureInWindow((_x, y, _w, alto) => listo(alto ? { d, y: y - ry, alto } : null));
          }),
      ),
    );
    return medidos
      .filter((m): m is { d: Documento; y: number; alto: number } => !!m && m.y + m.alto > caja.current.y0 && m.y < caja.current.y1)
      .sort((a, b) => a.y - b.y)
      .slice(0, 8)
      .map((m, i) => ({
        id: m.d.id,
        y: m.y,
        alto: m.alto,
        demora: i * 60,
        renglon: <Renglon doc={m.d} elegido deshabilitado onPress={() => {}} onLongPress={() => {}} registrar={() => {}} />,
      }));
  }

  /** Un PDF por documento elegido, todos juntos en el mismo envío (WhatsApp, mail…). La selección queda. */
  async function compartirElegidos() {
    const n = elegidos.length;
    if (!n) return avisar("aviso", "No elegiste ningún documento");
    const peso = await elegirPeso(elegidos);
    if (!peso) return;
    try {
      setProgreso(n === 1 ? "Armando el PDF…" : `Armando 1 de ${n} PDF…`);
      await compartirPdfs(
        elegidos,
        (hechos, total) => {
          setProgreso(total === 1 ? "Armando el PDF…" : `Armando ${hechos + 1} de ${total} PDF…`);
          setAvance(total > 1 ? { hechos, total } : null);
        },
        peso,
      );
    } catch (err) {
      avisar("error", "No se pudieron compartir", err instanceof Error ? err.message : String(err));
    } finally {
      setProgreso(null);
      setAvance(null);
    }
  }

  /** Un solo documento de varias hojas elegido: se separa sin entrar (o se entra a elegir las hojas). */
  async function separarElegido() {
    const d = elegidos[0];
    if (elegidos.length !== 1 || d.paginas.length < 2) return;
    const como = await preguntarSeparacion(d.paginas.length, !!isSignedIn);
    if (!como) return;
    if (como === "elegir") {
      setSeleccion(null);
      return router.push({ pathname: "/documento/[id]", params: { id: d.id, elegir: "1" } });
    }
    try {
      setProgreso("Separando…");
      const partes = await separarGuardado(d.id, como, titulo(d), () => getToken());
      setSeleccion(null);
      if (partes.length > 1) avisar("ok", `Quedaron ${partes.length} documentos`, "Están juntos en la lista.");
      else avisar("aviso", "No hubo nada que separar", "Papelito vio un solo comprobante en estas hojas.");
    } catch (err) {
      avisar("error", "No se pudo separar", err instanceof Error ? err.message : String(err));
    } finally {
      setProgreso(null);
    }
  }

  const controlables = elegidos.length > 1 && elegidos.every((d) => esRemito(d) && d.estado === "listo" && !!d.resultado?.factura.items.length);

  function controlarJuntos() {
    const ids = elegidos.map((d) => d.id).join(",");
    setSeleccion(null);
    router.push({ pathname: "/controlar/[id]", params: { id: ids } });
  }

  async function unir() {
    if (elegidos.length < 2) return avisar("aviso", "Elegí al menos dos documentos");
    // En el orden de la lista de arriba hacia abajo queda lo más nuevo primero: se unen del más viejo al más nuevo.
    // En el orden en que se eligieron (el Set lo guarda). Por día o con Todos se agregan del más viejo al más nuevo.
    const visiblesIds = new Set(elegidos.map((d) => d.id));
    const ids = [...(seleccion ?? [])].filter((id) => visiblesIds.has(id));
    // El nombre del primero que se eligió (el que encabeza el documento unido); se puede cambiar.
    const primero = elegidos.find((d) => d.id === ids[0]);
    const propuesto = primero ? titulo(primero) : nombreAutomatico(new Date().toISOString());
    const nombre = await pedirTexto(`Unir ${ids.length} documentos`, propuesto, "Unir", "Quedan en uno solo, con las hojas en el orden en que los elegiste. Los de antes desaparecen y los datos leídos se borran.");
    if (!nombre) return;
    const nuevo = unirDocumentos(ids, nombre);
    setSeleccion(null);
    if (!nuevo) return avisar("error", "No se pudieron unir los documentos", NO_SE_GUARDO);
    router.push({ pathname: "/documento/[id]", params: { id: nuevo.id } });
  }

  async function renombrar() {
    const d = elegidos[0];
    if (elegidos.length !== 1 || !d) return;
    const nombre = await pedirTexto("Nombre del documento", titulo(d));
    if (!nombre?.trim()) return;
    actualizarDocumento(d.id, { nombre: nombre.trim() });
    setSeleccion(null);
  }

  async function mover() {
    if (!elegidos.length) return avisar("aviso", "No elegiste ningún documento");
    if (await moverACarpeta(elegidos.map((d) => d.id))) setSeleccion(null);
  }

  /** Lee las facturas elegidas que falten y comparte el archivo con las que se pudieron leer. Por ahora, solo facturas. */
  /**
   * Arma el Excel (o CSV) con las facturas que se ven en la sección. Antes avisa cuántas faltan leer,
   * porque leerlas usa el servidor; si están todas leídas se arma sin gastar nada.
   */
  async function armarExcel(facturas: Documento[], desde: { x: number; y: number }) {
    const n = facturas.length;
    if (!n) return;
    const sinLeer = facturas.filter((d) => d.estado !== "listo").length;
    if (sinLeer && !isSignedIn) return router.push("/ingresar");
    const formato = await elegir<Formato>(
      `Armar Excel · ${n} ${n === 1 ? "factura" : "facturas"}`,
      [
        { texto: "Excel", detalle: "Para el contador: IVA por alícuota, como el Libro IVA Compras", icono: "tabla", valor: "xlsx" },
        { texto: "CSV", detalle: "Para importar en el sistema contable", icono: "texto", valor: "csv" },
      ],
      sinLeer ? `${sinLeer === 1 ? "1 factura todavía no se leyó" : `${sinLeer} facturas todavía no se leyeron`}. Se ${sinLeer === 1 ? "lee" : "leen"} ahora con tu cuenta (usa internet, unos segundos cada una).` : undefined,
    );
    if (!formato) return;
    try {
      if (sinLeer) {
        setProgreso(`Leyendo 1 de ${sinLeer}…`);
        setAvance({ hechos: 0, total: sinLeer });
      }
      const leidos = await leerYEsperar(
        facturas.map((d) => d.id),
        () => getToken(),
        (hechos, total) => {
          setProgreso(`Leyendo ${Math.min(hechos + 1, total)} de ${total}…`);
          setAvance({ hechos, total });
        },
      );
      const leidas = leidos.filter((d) => d.estado === "listo");
      // Las que parecen remitos no entran hasta que el usuario lo confirme en el documento.
      const listos = leidas.filter((d) => tipoSugerido(d) !== "remito");
      const fallaron = leidos.length - leidas.length;
      const dudosas = leidas.length - listos.length;
      setProgreso(null);
      setAvance(null);
      if (!listos.length) return avisar("error", fallaron ? "No se pudo leer ninguna factura" : "Ninguna parece factura", fallaron ? "Revisá la conexión y probá de nuevo." : "Entrá a cada una para confirmar el tipo.");
      // El avión sale del botón que se tocó; el menú de compartir se abre cuando ya está volando.
      await volarAvion(desde, true);
      await compartirExport(listos, formato);
      const afuera = [fallaron ? `${fallaron} no se ${fallaron === 1 ? "pudo" : "pudieron"} leer` : "", dudosas ? `${dudosas} ${dudosas === 1 ? "parece remito" : "parecen remitos"}` : ""].filter(Boolean);
      if (afuera.length) avisar("aviso", `${fallaron + dudosas} ${fallaron + dudosas === 1 ? "quedó" : "quedaron"} afuera`, `${afuera.join(" · ")}. Revisalas en la lista.`);
    } catch (err) {
      avisar("error", "No se pudo armar el Excel", err instanceof Error ? err.message : String(err));
    } finally {
      setProgreso(null);
      setAvance(null);
    }
  }


  const secciones = agruparPorDia(visibles);
  const ocupado = progreso ?? entrada.ocupado;

  return (
    <View ref={raiz} style={{ flex: 1, backgroundColor: L.hoja }}>
      <View style={{ backgroundColor: L.tapa, paddingTop: insets.top, paddingBottom: 12 }}>
        {seleccion ? (
          // Eligiendo: la barra de arriba es la de la elección.
          <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingLeft: 4, paddingRight: 8 }}>
            <Pressable onPress={() => setSeleccion(null)} accessibilityRole="button" accessibilityLabel="Dejar de elegir" style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? "rgba(255,255,255,0.12)" : "transparent" })}>
              <Icono nombre="cerrar" color={L.sobreTapa} />
            </Pressable>
            <Text style={{ flex: 1, paddingLeft: 8, color: L.sobreTapa, fontSize: 22, fontFamily: L.condensada, fontVariant: ["tabular-nums"] }} accessibilityRole="header" accessibilityLiveRegion="polite">
              {elegidos.length} {elegidos.length === 1 ? "elegido" : "elegidos"}
            </Text>
            <Pressable
              onPress={() => setSeleccion(new Set(todosVisibles ? [] : [...visibles].reverse().map((d) => d.id)))}
              accessibilityRole="button"
              accessibilityLabel={todosVisibles ? "No elegir ninguno" : "Elegir todos los que se ven"}
              style={({ pressed }) => ({ height: 48, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 24, backgroundColor: pressed ? "rgba(255,255,255,0.12)" : "transparent" })}
            >
              <Icono nombre={todosVisibles ? "ninguno" : "todos"} color={L.sobreTapa} tam={22} />
              <Text style={{ color: L.sobreTapa, fontSize: 15, fontWeight: "600" }}>{todosVisibles ? "Ninguno" : "Todos"}</Text>
            </Pressable>
          </View>
        ) : (
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 16, paddingRight: 4 }}>
          <MarcaBarquito />
          {/* Con PRO y los dos íconos, en teléfonos angostos no entra: se achica un poco en vez de partirse. */}
          <Text style={{ flex: 1, color: L.sobreTapa, fontSize: 24, fontFamily: L.condensada }} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            Papelito
          </Text>
          {isSignedIn && <RotuloPro />}
          <BotonEncabezado icono="compu" etiqueta="Enviar a la compu: escaneá el código de Papelito en la web" onPress={() => router.push("/enviar")} />
          <BotonEncabezado icono="credencial" etiqueta="Consultar CUIT: deudas, cheques rechazados e inscripción en ARCA" onPress={() => router.push("/cuit")} />
          {/* Con sesión, la foto de la cuenta: tocarla abre el perfil de Clerk (datos, cerrar sesión). */}
          {isSignedIn ? (
            <View accessibilityLabel="Tu cuenta" style={{ width: 48, height: 48, marginRight: 4, alignItems: "center", justifyContent: "center" }}>
              <View style={{ borderRadius: 20, borderWidth: 2, borderColor: L.sobreTapaSuave, padding: 0 }}>
                <UserButton />
              </View>
            </View>
          ) : (
            <Pressable onPress={() => router.push("/ingresar")} hitSlop={8} style={{ minWidth: 48, height: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
              <Text style={{ color: L.sobreTapa, fontSize: 15, fontWeight: "500" }}>Ingresar</Text>
            </Pressable>
          )}
        </View>
        )}
        {/* Con todo borrado también está: es cuando más falta hace la papelera. */}
        {(docs.length > 0 || borrados > 0) && (
          <View style={{ marginHorizontal: 16, flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1, height: 48, backgroundColor: L.sobreTapa, borderRadius: 8, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }}>
            <Icono nombre="buscar" color={L.lapiz} tam={20} />
            <TextInput
              value={buscar}
              onChangeText={setBuscar}
              placeholder="Buscar nombre, CUIT o número"
              placeholderTextColor={L.lapiz}
              returnKeyType="search"
              accessibilityLabel="Buscar"
              style={{ flex: 1, fontSize: 15, color: L.tinta, paddingVertical: 0 }}
            />
            {buscar ? (
              <Pressable onPress={() => setBuscar("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Borrar búsqueda" style={{ width: 40, height: 40, marginRight: -8, alignItems: "center", justifyContent: "center" }}>
                <Icono nombre="cerrar" color={L.lapiz} tam={20} />
              </Pressable>
            ) : null}
          </View>
          {/* Eligiendo se va: abajo ya hay un tacho, el de Borrar. */}
          {!seleccion && (
            <Pressable
              onPress={() => router.push("/papelera")}
              accessibilityRole="button"
              accessibilityLabel={borrados ? `Papelera: ${borrados} ${borrados === 1 ? "documento borrado" : "documentos borrados"}` : "Papelera"}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 8, borderWidth: 1.5, borderColor: L.tapaBorde, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? "rgba(255,255,255,0.12)" : "transparent" })}
            >
              <Icono nombre="borrar" color={L.sobreTapa} />
            </Pressable>
          )}
          </View>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
          <Chip texto="Todos" activo={filtro.tipo === "todos"} onPress={() => setFiltro({ tipo: "todos" })} />
          <Chip texto="Facturas" activo={filtro.tipo === "facturas"} onPress={() => setFiltro({ tipo: "facturas" })} />
          <Chip texto="Remitos" activo={filtro.tipo === "remitos"} onPress={() => setFiltro({ tipo: "remitos" })} />
          {carpetas.map((c) => (
            <Chip key={c.id} texto={c.nombre} etiqueta={`Carpeta ${c.nombre}`} activo={carpetaActual === c.id} onPress={() => setFiltro({ tipo: "carpeta", id: c.id })} onLongPress={() => opcionesCarpeta(c)} />
          ))}
          <Chip
            texto="+ Carpeta"
            activo={false}
            etiqueta="Nueva carpeta"
            onPress={async () => {
              const c = await nuevaCarpeta();
              if (c) setFiltro({ tipo: "carpeta", id: c.id });
            }}
          />
        </ScrollView>
        {!seleccion && <EtiquetaSeccion filtro={filtro} docs={visibles} todos={docs} carpeta={carpetas.find((c) => c.id === carpetaActual)?.nombre} ocupado={!!ocupado} onExcel={armarExcel} />}
      </View>

      <SectionList
        ref={lista}
        sections={secciones}
        scrollEnabled={!arrastrando}
        // Para mover la lista sola al arrastrar cerca del borde (abajo la tapa la cubre).
        onLayout={(e) => {
          const { y, height } = e.nativeEvent.layout;
          caja.current = { y0: y, y1: y + height - (80 + insets.bottom) };
        }}
        onScroll={(e) => (desplazamiento.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        keyExtractor={(d) => d.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
        ListHeaderComponent={
          seleccion ? undefined : (
            <>
              {!buscar && <RenglonCaja />}
              <RenglonCupo />
            </>
          )
        }
        ListEmptyComponent={
          <View style={{ paddingTop: 72, paddingLeft: L.margenX + 16, paddingRight: 24, gap: 8 }}>
            {docs.length === 0 && borrados > 0 ? (
              <>
                <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }}>NO QUEDAN DOCUMENTOS</Text>
                <Text style={{ fontSize: 15, color: L.lapiz, lineHeight: 22 }}>
                  {borrados === 1 ? "Hay 1 documento en la papelera. Tocá el tacho de arriba para recuperarlo." : `Hay ${borrados} documentos en la papelera. Tocá el tacho de arriba para recuperarlos.`}
                </Text>
              </>
            ) : docs.length === 0 ? (
              <>
                <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }}>TODAVÍA NO HAY NADA</Text>
                <Text style={{ fontSize: 15, color: L.lapiz, lineHeight: 22 }}>
                  Escaneá cualquier papel, o importá fotos y PDF. Se guardan en el teléfono para compartirlos o imprimirlos. De las facturas y los remitos, la app además lee los datos y arma el Excel.
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: 15, color: L.lapiz, lineHeight: 22 }}>{buscar
                  ? "No encontré nada con esa búsqueda."
                  : filtro.tipo === "facturas" || filtro.tipo === "remitos"
                    ? `Todavía no hay ${filtro.tipo}. Lo que escanees o importes desde acá se guarda como ${filtro.tipo === "facturas" ? "factura" : "remito"}.`
                    : `No hay documentos acá. Tocá "Todos" para ver los ${docs.length}.`}</Text>
            )}
          </View>
        }
        renderSectionHeader={({ section }) => {
          const delDia = seleccion ? section.data.filter((d) => seleccion.has(d.id)).length : 0;
          const todoElDia = delDia === section.data.length && delDia > 0;
          return (
            <View style={{ height: L.renglonAlto, flexDirection: "row", alignItems: "flex-end", paddingBottom: 8, paddingRight: 20, borderBottomWidth: 1, borderColor: L.renglon }}>
              <Margen />
              <Text style={{ flex: 1, paddingLeft: L.margenX + 12, fontFamily: L.condensada, fontSize: 14, letterSpacing: 0.7, color: L.tapa }}>{section.titulo}</Text>
              {seleccion && (
                // Un toque elige todo el día; si ya estaba todo, lo suelta.
                <Pressable
                  onPress={() =>
                    setSeleccion((s) => {
                      const n = new Set(s);
                      // Del más viejo al más nuevo: es el orden en que quedan las hojas al unir.
                      [...section.data].reverse().forEach((d) => (todoElDia ? n.delete(d.id) : n.add(d.id)));
                      return n;
                    })
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: todoElDia ? true : delDia ? "mixed" : false }}
                  accessibilityLabel={`${todoElDia ? "Soltar" : "Elegir"} todo el día ${section.titulo.toLowerCase()}`}
                  hitSlop={8}
                  style={{ height: 40, marginBottom: -8, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: L.tapa }}>{todoElDia ? "Soltar el día" : "Elegir el día"}</Text>
                  <Marca activa={todoElDia} media={delDia > 0 && !todoElDia} />
                </Pressable>
              )}
            </View>
          );
        }}
        renderItem={({ item: d }) => (
          <Renglon
            doc={d}
            entrega={entregaDe(d, docs)}
            elegido={seleccion ? seleccion.has(d.id) : null}
            deshabilitado={!!progreso}
            onPress={() => (seleccion ? alternar(d.id) : router.push({ pathname: "/documento/[id]", params: { id: d.id } }))}
            onLongPress={() => (seleccion ? alternar(d.id) : setSeleccion(new Set([d.id])))}
            registrar={(v) => {
              if (v) filas.current.set(d.id, v);
              else filas.current.delete(d.id);
            }}
            arrastre={seleccion ? arrastre : undefined}
          />
        )}
        ListFooterComponent={
          <>
          {seleccion && visibles.length > 1 && (
            <Text style={{ marginTop: 16, marginLeft: L.margenX + 14, marginRight: 20, fontSize: 13, lineHeight: 19, color: L.lapiz }}>Arrastrá el dedo por los círculos para elegir varios seguidos.</Text>
          )}
          <Pressable onPress={mostrarDiagnostico} hitSlop={8} accessibilityRole="button" accessibilityLabel="Ver detalles de la versión" style={{ alignSelf: "center", marginTop: 16, padding: 8 }}>
            <Text style={{ color: L.lapiz, fontSize: 12 }}>{textoVersion()}</Text>
          </Pressable>
          </>
        }
      />

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: L.tapa, paddingTop: seleccion && !ocupado ? 4 : 12, paddingHorizontal: seleccion && !ocupado ? 8 : 16, paddingBottom: insets.bottom + (seleccion && !ocupado ? 8 : 12), gap: 8 }}>
        {ocupado ? (
          <Estado texto={ocupado} avance={progreso ? avance : null} />
        ) : seleccion ? (
          <View style={{ flexDirection: "row" }}>
            <AccionTapa icono="compartir" texto="Compartir" etiqueta="Compartir los elegidos en PDF" deshabilitado={!elegidos.length} onPress={compartirElegidos} />
            <AccionTapa icono="mover" texto="Mover" etiqueta="Mover a carpeta" deshabilitado={!elegidos.length} onPress={mover} />
            {/* Un solo documento: en lugar de Unir, Renombrar (y Separar si tiene varias hojas). */}
            {elegidos.length === 1 ? (
              <>
                <AccionTapa icono="renombrar" texto="Renombrar" etiqueta="Cambiar el nombre del documento" onPress={renombrar} />
                {elegidos[0].paginas.length > 1 && <AccionTapa icono="fotos" texto="Separar" etiqueta="Separar en varios documentos" onPress={separarElegido} />}
              </>
            ) : (
              <AccionTapa icono="archivo" texto="Unir" etiqueta="Unir en un documento" deshabilitado={elegidos.length < 2} onPress={unir} />
            )}
            {/* Varios remitos leídos: una entrega que trae varios se controla de una sola vez. */}
            {controlables && <AccionTapa icono="escanear" texto="Controlar" etiqueta={`Controlar la mercadería de los ${elegidos.length} remitos juntos`} onPress={controlarJuntos} />}
            {/* Mientras caen los bollos el botón queda como estaba: es donde aterrizan. */}
            <Animated.View ref={botonBorrar} style={estiloBorrar}>
              <AccionTapa icono="borrar" texto="Borrar" etiqueta="Borrar los elegidos" deshabilitado={!elegidos.length && !bollos} onPress={borrarElegidos} />
            </Animated.View>
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Boton texto="Importar" icono="importar" onPress={() => entrada.importar(destino)} etiqueta="Importar fotos o un archivo" />
            <Boton texto="Escanear" icono="escanear" principal ancho={2} onPress={() => entrada.escanear(destino)} />
          </View>
        )}
      </View>

      {bollos && (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          {bollos.piezas.map((p) => (
            <Bollo key={p.id} pieza={p} ancho={anchoPantalla} destino={bollos.destino} />
          ))}
        </View>
      )}
    </View>
  );
}

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

interface Seccion {
  titulo: string;
  data: Documento[];
}

const DIAS = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];

/** Un encabezado por día. */
function agruparPorDia(docs: Documento[]): Seccion[] {
  const hoy = new Date();
  const secciones: Seccion[] = [];
  for (const d of docs) {
    const f = new Date(d.creadoEn);
    const t = f.toDateString() === hoy.toDateString() ? `HOY · ${DIAS[f.getDay()]} ${f.getDate()}` : `${DIAS[f.getDay()]} ${f.getDate()}/${f.getMonth() + 1}`;
    let s = secciones[secciones.length - 1];
    if (!s || s.titulo !== t) secciones.push((s = { titulo: t, data: [] }));
    s.data.push(d);
  }
  return secciones;
}

function hora(iso: string): string {
  const f = new Date(iso);
  return `${String(f.getHours()).padStart(2, "0")}:${String(f.getMinutes()).padStart(2, "0")}`;
}

/** Un View ya dibujado (para medir dónde quedó en la pantalla). */
type Nodo = ComponentRef<typeof View>;

interface Arrastre {
  inicio: (id: string, y: number) => void;
  mover: (y: number) => void;
  fin: () => void;
}

function Renglon({
  doc: d,
  entrega,
  elegido,
  deshabilitado,
  onPress,
  onLongPress,
  registrar,
  arrastre,
}: {
  doc: Documento;
  /** Los remitos que se controlaron junto con este (él incluido): el estado es el de la entrega. */
  entrega?: Documento[];
  elegido: boolean | null;
  deshabilitado: boolean;
  onPress: () => void;
  onLongPress: () => void;
  registrar: (v: Nodo | null) => void;
  arrastre?: Arrastre;
}) {
  const f = d.resultado?.factura;
  const debajo = `${d.tipo.nombre} · ${d.paginas.length} ${d.paginas.length === 1 ? "hoja" : "hojas"}`;
  const revisar = d.estado === "listo" && d.resultado?.advertencias.some((a) => a.nivel === "error");
  const control = d.control && esRemito(d) ? resumir(entrega ?? d) : null;
  const sugerido = tipoSugerido(d);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={deshabilitado}
      accessibilityRole={elegido === null ? "button" : "checkbox"}
      accessibilityState={elegido === null ? undefined : { checked: elegido }}
      accessibilityHint={elegido === null ? "Mantené apretado para elegir varios" : undefined}
      style={({ pressed }) => ({ minHeight: L.renglonAlto, flexDirection: "row", alignItems: "center", paddingRight: 20, borderBottomWidth: 1, borderColor: L.renglon, backgroundColor: pressed || elegido ? L.seleccionado : "transparent" })}
    >
      <Margen />
      {/* Eligiendo, la columna del círculo toma el dedo: tocar alterna, arrastrar elige de corrido. */}
      <View
        ref={registrar}
        style={{ width: L.margenX, alignSelf: "stretch", alignItems: "center", justifyContent: "center" }}
        onStartShouldSetResponder={() => !!arrastre}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => arrastre?.inicio(d.id, e.nativeEvent.pageY)}
        onResponderMove={(e) => arrastre?.mover(e.nativeEvent.pageY)}
        onResponderRelease={() => arrastre?.fin()}
        onResponderTerminate={() => arrastre?.fin()}
      >
        {elegido === null ? <Text style={{ fontSize: 12, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{hora(d.creadoEn)}</Text> : <Marca activa={elegido} />}
      </View>
      <View style={{ flex: 1, paddingLeft: 14, paddingVertical: 8, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>
          {titulo(d)}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 13, color: L.lapiz }}>
          {debajo}
        </Text>
      </View>
      {/* El nombre manda: el estado de la derecha no pasa de la mitad del renglón. */}
      <View style={{ alignItems: "flex-end", paddingLeft: 8, maxWidth: "50%" }}>
        {d.estado === "escaneado" && seLee(d.tipo) && <Text style={{ fontSize: 13, color: L.lapiz, textDecorationLine: "underline" }}>Sin leer</Text>}
        {(d.estado === "pendiente" || d.estado === "procesando") && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Esquina color={L.lapiz} tam={14} />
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
            {sugerido ? (
              <Text style={{ fontSize: 12, fontWeight: "600", marginTop: 2, color: L.aviso }}>{sugerido === "remito" ? "¿Es remito?" : "¿Es factura?"}</Text>
            ) : (
              <Text style={{ fontSize: 12, fontWeight: "500", marginTop: 2, color: revisar ? L.aviso : control?.empezado ? colorControl(control) : L.ok }}>
                {revisar ? "Revisar" : control?.empezado ? textoCorto(control) : d.resultado?.arca.estado === "valido" ? "Verificada" : "Lista"}
              </Text>
            )}
          </>
        )}
      </View>
    </Pressable>
  );
}

/**
 * La etiqueta blanca de la sección, abajo de los chips. Con Facturas: cuántas y cuántas faltan leer,
 * y Armar Excel. Con Remitos: cómo viene el control. En una carpeta con facturas: cuántas, lo que
 * suman las leídas y Armar Excel. Con Todos no hay etiqueta: es el escáner.
 */
function EtiquetaSeccion({ filtro, docs, todos, carpeta, ocupado, onExcel }: { filtro: Filtro; docs: Documento[]; todos: Documento[]; carpeta?: string; ocupado: boolean; onExcel: (facturas: Documento[], desde: { x: number; y: number }) => void }) {
  let titulo: string;
  let detalle: string;
  let facturas: Documento[] = [];
  const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if (filtro.tipo === "facturas") {
    facturas = docs;
    const sinLeer = docs.filter((d) => d.estado !== "listo").length;
    titulo = cuenta(docs.length, "factura", "facturas");
    detalle = sinLeer ? cuenta(sinLeer, "sin leer", "sin leer") : "Todas leídas";
  } else if (filtro.tipo === "remitos") {
    const resumenes = docs.map((d) => resumir(entregaDe(d, todos)));
    const sinControlar = resumenes.filter((r) => !r.empezado).length;
    const conDif = resumenes.filter((r) => tonoControl(r) === "diferencia").length;
    titulo = cuenta(docs.length, "remito", "remitos");
    detalle = [sinControlar ? cuenta(sinControlar, "sin controlar", "sin controlar") : "", conDif ? cuenta(conDif, "con diferencias", "con diferencias") : ""].filter(Boolean).join(" · ") || "Todos controlados";
  } else if (filtro.tipo === "carpeta" && carpeta) {
    facturas = docs.filter((d) => esFactura(d.tipo));
    if (!facturas.length) return null;
    // Solo en pesos: sumar monedas distintas no dice nada.
    const total = facturas.reduce((s, d) => {
      const f = d.resultado?.factura;
      return f?.total != null && (!f.moneda || f.moneda === "ARS") ? s + f.total : s;
    }, 0);
    titulo = carpeta;
    detalle = [cuenta(facturas.length, "factura", "facturas"), total ? `${importe(total)} leídos` : ""].filter(Boolean).join(" · ");
  } else return null;
  if (!docs.length) return null;

  return (
    <View style={{ marginTop: 12, marginHorizontal: 16, minHeight: 60, backgroundColor: L.papel, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingLeft: 14, paddingRight: 6 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: L.condensada, fontSize: 15, letterSpacing: 0.6, color: L.tinta }}>
          {titulo.toUpperCase()}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>
          {detalle}
        </Text>
      </View>
      {facturas.length > 0 && (
        <Pressable
          onPress={(e: GestureResponderEvent) => onExcel(facturas, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
          disabled={ocupado}
          accessibilityRole="button"
          accessibilityLabel={`Armar Excel con ${cuenta(facturas.length, "factura", "facturas")}`}
          style={({ pressed }) => ({ height: 48, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 24, backgroundColor: L.tapa, opacity: ocupado ? 0.5 : pressed ? 0.85 : 1 })}
        >
          <Icono nombre="tabla" color={L.sobreTapa} tam={20} />
          <Text style={{ fontSize: 14, fontWeight: "600", color: L.sobreTapa }}>Armar Excel</Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * En la tapa, al lado de la cuenta: rótulo "PRO" que abre los planes. Lleno (blanco) si ya tiene Pro
 * o es admin; solo el contorno si no. Es la única entrada a Planes para quien ya es Pro (ver o
 * cancelar la suscripción).
 */
function RotuloPro() {
  const cupo = useCupo();
  if (!cupo) return null;
  const tiene = cupo.plan !== "gratis";
  return (
    <Pressable
      onPress={() => router.push("/planes")}
      accessibilityRole="button"
      accessibilityLabel={tiene ? "Papelito Pro: ver tu plan" : "Pasarte a Papelito Pro"}
      style={({ pressed }) => ({ minWidth: 48, height: 48, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.75 : 1 })}
    >
      <View
        style={{
          height: 28,
          paddingHorizontal: 10,
          justifyContent: "center",
          borderRadius: 8,
          borderWidth: 1.5,
          borderColor: tiene ? L.sobreTapa : L.tapaBorde,
          backgroundColor: tiene ? L.sobreTapa : "transparent",
        }}
      >
        <Text style={{ fontFamily: L.condensada, fontSize: 15, letterSpacing: 0.6, color: tiene ? L.tapa : L.sobreTapa }}>PRO</Text>
      </View>
    </Pressable>
  );
}

/** Arriba de la lista, con el plan gratis: cuántas lecturas de regalo quedan. Abre los planes. */
function RenglonCupo() {
  const cupo = useCupo();
  if (cupo?.plan !== "gratis" || cupo.regaloRestante === null) return null;
  const r = cupo.regaloRestante;
  const texto = r === 0 ? "Se terminaron tus lecturas de regalo" : cupo.pausaGratis ? "Lecturas de regalo en pausa" : r === 1 ? "Te queda 1 lectura de regalo" : `Te quedan ${r} lecturas de regalo`;
  return <AccionHoja icono="leer" texto={texto} detalle="Con Papelito Pro leés todos los que quieras" onPress={() => router.push("/planes")} />;
}
