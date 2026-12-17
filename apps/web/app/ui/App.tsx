"use client";

import { ViewTransition, startTransition, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { AlertTriangle, FileSpreadsheet, FileText, Play, Trash2, Upload, X } from "lucide-react";
import type { ModeloConfig } from "@/lib/models";
import { esOtroDocumento, type Factura } from "@lector/core/schema";
import type { RespuestaExtraccion, EstadoServidorArca } from "@lector/core/types";
import type { EstadoArca } from "@/lib/arca/verificar";
import { cuitsEnTexto, validarFactura } from "@lector/core/validate";
import { parseQrFiscal } from "@lector/core/qr";
import { PLANTILLA_REMITO, plantillaPorCuit, type PlantillaCliente } from "@/lib/plantillas";
import { esPdf, leerPdf, preprocesarImagen } from "@/lib/client/preprocess";
import { paginasParaExtraer, separarPdf } from "@/lib/client/separar";
import { ajustarPeso, LIMITE_PEDIDO } from "@/lib/client/comprimir";
import { rangoPaginas } from "@lector/core/segmentar";
import { acumularItems, MAX_PAGINAS_REMITO, PAGINAS_POR_LECTURA, respuestaDeRemito, sumarUso, type ItemRemito, type RespuestaRemito } from "@lector/core/remito";
import { tieneTexto } from "@lector/core/texto-pdf";
import type { Uso } from "@lector/core/types";
import { toCSV, toXLSX, type FilaExport } from "@/lib/export";
import { usePreferenciaBooleana, usePreferenciaJson } from "@/lib/client/preferencias";
import { pasarConfigAPlantilla } from "@/lib/client/pasar-a-plantilla";
import { useYo } from "./useEsAdmin";
import { TIPO_TXT, marcaDe, nombreFila, numeroComprobante, paginasTxt, type Fila } from "./comun";
import ListaDocumentos, { contarFiltros, pasaFiltro, type Filtro } from "./ListaDocumentos";
import { Rotulo, claseBotonTapa } from "./libreta";
import { Tapa } from "./Tapa";
import { BotonTelefono, PanelTelefono } from "./Telefono";
import { olvidarArchivos, verArchivos } from "@/lib/herramientas/descargar";
import { tomarGuardados } from "@/lib/client/guardados";
import { guardarLote, traerLote } from "./lote";
import Visor from "./Visor";
import PanelDatos from "./PanelDatos";
import SelectorLectura from "./SelectorLectura";

const CONCURRENCIA = 3;
const validarId = (x: unknown) => (typeof x === "string" && x ? x : null);

/** Plantilla que corresponde sola a un comprobante, por el CUIT del QR o los CUIT que aparecen en el PDF. */
function detectarPlantilla(plantillas: PlantillaCliente[], pre: { qr: string | null; texto?: string | null }): PlantillaCliente | null {
  const conCuit = plantillas.filter((p) => p.cuitsEmisor.length);
  if (!conCuit.length) return null;
  const qr = pre.qr ? parseQrFiscal(pre.qr) : null;
  if (qr) return plantillaPorCuit(conCuit, [qr.cuit]);
  return pre.texto ? plantillaPorCuit(conCuit, cuitsEnTexto(pre.texto)) : null;
}
const ACEPTA = /\.(pdf|jpe?g|png|webp|heic)$/i;
const sePuedeLeer = (f: File) => f.type === "application/pdf" || f.type.startsWith("image/") || ACEPTA.test(f.name);

type Pre = NonNullable<Fila["pre"]>;

/** El servidor respondió 402: no quedan lecturas (se ofrece Pro). */
class SinCupo extends Error {}

/** Una plantilla de tipo remito: se leen todas las páginas, solo artículos, y se suman por código (/api/remito). */
const esPlantillaRemito = (p: Pick<PlantillaCliente, "tipoDocumento"> | null) => p?.tipoDocumento === "remito";

/** La nota de la separación, sin el aviso de páginas salteadas (un remito se lee entero). */
const sinAvisoDePaginas = (nota?: string) => nota?.replace(/El comprobante tiene \d+ páginas; al modelo se envían[^.]*\.\s*/, "").trim() || undefined;

function descargar(nombre: string, data: BlobPart, tipo: string) {
  const url = URL.createObjectURL(new Blob([data], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App({ modelos, modeloInicial }: { modelos: ModeloConfig[]; modeloInicial: string }) {
  const [yo] = useYo();
  const { userId: usuario } = useAuth();
  const esAdmin = yo.admin;
  // El modelo es uno para todas las cuentas: lo elige un admin en Configuración y lo aplica el servidor.
  // Acá solo sirve para mostrarlo; un admin puede además probar otro en un comprobante puntual.
  const eligeModelo = esAdmin;
  const existe = (id?: string | null) => !!id && modelos.some((m) => m.id === id);
  const modelo = existe(yo.modelo) ? yo.modelo! : modeloInicial;
  const modeloDe = (f: Fila) => (eligeModelo && existe(f.modelo) ? f.modelo! : modelo);
  const [filas, setFilas] = useState<Fila[]>([]);
  const filasRef = useRef(filas);
  useEffect(() => {
    filasRef.current = filas;
  });
  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  /** Abrir o cerrar el documento anima el cajón (transición de vista); pasar de uno a otro con el cajón abierto, no. */
  const elegir = useCallback(
    (id: string | null) => {
      if (!!id === !!seleccionada) setSeleccionada(id);
      else startTransition(() => setSeleccionada(id));
    },
    [seleccionada],
  );
  const [arrastrando, setArrastrando] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [verificarArca] = usePreferenciaBooleana("verificarArca", true);
  const [extraerAuto] = usePreferenciaBooleana("extraerAuto", false);
  // Remito viene de fábrica para todas las cuentas; las de la cuenta llegan después.
  const [plantillas, setPlantillas] = useState<PlantillaCliente[]>([PLANTILLA_REMITO]);
  const [plantillaGlobalId, setPlantillaGlobalId] = usePreferenciaJson<string | null>("plantilla", null, validarId);
  const plantillaGlobal = plantillas.find((p) => p.id === plantillaGlobalId) ?? null;
  /** Plantilla con la que se va a extraer este comprobante. */
  const plantillaDe = (f: Pick<Fila, "plantillaId">) => (f.plantillaId === undefined ? plantillaGlobal : (plantillas.find((p) => p.id === f.plantillaId) ?? null));
  const [servidorArca, setServidorArca] = useState<EstadoServidorArca | null>(null);
  const router = useRouter();

  const activos = useRef(0);
  const cola = useRef<{ id: string; modelo: string; arca: boolean; plantilla: PlantillaCliente | null }[]>([]);
  const preparados = useRef(new Map<string, Pre>());
  // Valores actuales para usar dentro de callbacks asíncronos
  const actuales = useRef({ modelo, extraerAuto, verificarArca, plantillas, plantillaGlobal });
  useEffect(() => {
    actuales.current = { modelo, extraerAuto, verificarArca, plantillas, plantillaGlobal };
  });

  useEffect(() => {
    const cargar = (primera: boolean) =>
      fetch("/api/plantillas")
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        })
        .then((xs: PlantillaCliente[]) => {
          const lista = Array.isArray(xs) ? xs : [];
          setPlantillas([PLANTILLA_REMITO, ...lista]);
          // Si las plantillas llegan después de leer los archivos, elegir igual la que corresponda por CUIT.
          if (lista.length)
            setFilas((fs) =>
              fs.map((f) => {
                if (f.plantillaId !== undefined || f.estado !== "esperando" || !f.pre) return f;
                const p = detectarPlantilla(lista, f.pre);
                return p ? { ...f, plantillaId: p.id, plantillaAuto: true } : f;
              }),
            );
        })
        // Si falla al volver a la pestaña, quedan las que ya estaban.
        .catch(() => primera && setPlantillas([PLANTILLA_REMITO]));
    // Si quedaban campos o columnas de la Configuración vieja, primero pasan a una plantilla ("Mis campos").
    pasarConfigAPlantilla().finally(() => cargar(true));
    // "Armar una plantilla" abre otra pestaña: al volver, la nueva ya aparece en "Leer como".
    const alVolver = () => {
      if (document.visibilityState === "visible") cargar(false);
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, []);

  useEffect(() => {
    fetch("/api/arca")
      .then((r) => r.json())
      .then(setServidorArca)
      .catch(() => setServidorArca(null));
  }, []);
  const arcaDisponible = servidorArca?.habilitada !== false;
  const cfg = modelos.find((m) => m.id === modelo);

  const actualizar = useCallback((id: string, cambio: Partial<Fila> | ((f: Fila) => Partial<Fila>)) => {
    setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, ...(typeof cambio === "function" ? cambio(f) : cambio) } : f)));
  }, []);

  /**
   * Un remito (plantilla de tipo remito): todas las páginas, solo código, descripción y cantidad.
   * Con texto en el PDF se manda el texto de todas en un pedido; si no, las páginas de a 5 (una lectura cada tanda).
   */
  const leerRemito = useCallback(
    async (id: string, pre: Pre, modeloAdmin: string | null) => {
      const urls = filasRef.current.find((f) => f.id === id)?.paginas ?? [];
      const total = pre.textos?.length || urls.length || pre.imagenes.length;
      if (total > MAX_PAGINAS_REMITO) throw new Error(`El remito tiene ${total} páginas y se leen hasta ${MAX_PAGINAS_REMITO}. Separalo en partes y leé cada una.`);
      const pedir = async (fd: FormData): Promise<Exclude<RespuestaRemito, { escaneado: true }>> => {
        if (modeloAdmin) fd.set("modeloAdmin", modeloAdmin);
        const r = await fetch("/api/remito", { method: "POST", body: fd });
        if (r.status === 401) router.push("/sign-in"); // la sesión venció
        if (r.status === 413) throw new Error("Las páginas pesan demasiado aun comprimidas (máx. 4,5 MB por envío).");
        const json = await r.json();
        if (r.status === 402) throw new SinCupo(json.error ?? "No te quedan lecturas.");
        if (!r.ok) throw new Error(json.error ?? `HTTP ${r.status}`);
        if (json.escaneado) throw new Error("Respuesta inesperada del servidor");
        return json;
      };

      if (pre.textos && tieneTexto(pre.textos)) {
        actualizar(id, { progreso: `Leyendo el texto de las ${total} páginas` });
        const fd = new FormData();
        fd.set("textos", JSON.stringify(pre.textos));
        const r = await pedir(fd);
        return respuestaDeRemito(r.items, r.uso);
      }

      // Escaneado: todas las páginas (las del visor), de a 5.
      const blobs = urls.length ? await Promise.all(urls.map((u) => fetch(u).then((r) => r.blob()))) : pre.imagenes;
      const partes: ItemRemito[][] = [];
      let uso: Uso | null = null;
      for (let i = 0; i < blobs.length; i += PAGINAS_POR_LECTURA) {
        const tanda = blobs.slice(i, i + PAGINAS_POR_LECTURA);
        actualizar(id, { progreso: `Leyendo páginas ${i + 1} a ${i + tanda.length} de ${blobs.length}` });
        const fd = new FormData();
        // La primera lleva el total: el servidor controla de entrada que alcancen las lecturas para todo el remito.
        if (i === 0) fd.set("paginasTotal", String(blobs.length));
        (await ajustarPeso(tanda, LIMITE_PEDIDO)).forEach((b, k) => fd.append("imagenes", b, `pagina-${i + k + 1}.jpg`));
        const r = await pedir(fd);
        partes.push(r.items);
        uso = sumarUso(uso, r.uso);
      }
      return respuestaDeRemito(acumularItems(...partes), uso!);
    },
    [actualizar, router],
  );

  // --- Extracción (cola con concurrencia limitada) ---
  const extraer = useCallback(
    async (id: string, modeloId: string, arca: boolean, plantilla: PlantillaCliente | null) => {
      const pre = preparados.current.get(id);
      if (!pre) return;
      actualizar(id, { estado: "extrayendo", modeloEnCurso: modeloId, error: undefined });
      try {
        if (esPlantillaRemito(plantilla)) {
          const res = await leerRemito(id, pre, modeloId !== actuales.current.modelo ? modeloId : null);
          actualizar(id, (f) => ({
            estado: "listo",
            sinCupo: undefined,
            res,
            progreso: undefined,
            nota: sinAvisoDePaginas(f.nota),
            modeloEnCurso: undefined,
            plantillaUsada: plantilla ? { id: plantilla.id, nombre: plantilla.nombre } : null,
          }));
          return;
        }
        const fd = new FormData();
        // Solo se manda si un admin eligió otro para este comprobante; si no, el servidor usa el global.
        if (modeloId !== actuales.current.modelo) fd.set("modeloAdmin", modeloId);
        if (pre.qr) fd.set("qr", pre.qr);
        if (pre.texto) fd.set("texto", pre.texto);
        fd.set("arca", arca ? "1" : "0");
        // Sin plantilla se leen solo los datos fijos; los datos extra se piden armando una plantilla.
        const pedidos = plantilla ? plantilla.campos : [];
        if (plantilla)
          fd.set("plantilla", JSON.stringify({ nombre: plantilla.nombre, tipoDocumento: plantilla.tipoDocumento, descripcion: plantilla.descripcion, fiscal: plantilla.fiscal }));
        if (pedidos.length) fd.set("campos", JSON.stringify(pedidos.map(({ nombre, descripcion, tipo }) => ({ nombre, descripcion, tipo }))));
        // Si las páginas pasan el límite de Vercel (4,5 MB por pedido), se comprimen y se guardan así para las próximas veces.
        const imagenes = await ajustarPeso(pre.imagenes, LIMITE_PEDIDO - new Blob([pre.texto ?? ""]).size);
        if (imagenes !== pre.imagenes) preparados.current.set(id, { ...pre, imagenes });
        imagenes.forEach((b, i) => fd.append("imagenes", b, `pagina-${i + 1}.jpg`));
        const r = await fetch("/api/extract", { method: "POST", body: fd });
        if (r.status === 401) router.push("/sign-in"); // la sesión venció
        if (r.status === 413) throw new Error("El comprobante pesa demasiado aun comprimido (máx. 4,5 MB por envío). Probá subirlo en menos páginas o a menor resolución.");
        const json = await r.json();
        if (r.status === 402) {
          // Sin lecturas: se ofrece Pro sin sacar a la persona del lote (lo abre en otra pestaña).
          actualizar(id, (f) => ({ estado: f.res ? "listo" : "error", error: json.error ?? "No te quedan lecturas.", sinCupo: true, modeloEnCurso: undefined }));
          return;
        }
        if (!r.ok) throw new Error(json.error ?? `HTTP ${r.status}`);
        actualizar(id, { estado: "listo", sinCupo: undefined, res: json as RespuestaExtraccion, modeloEnCurso: undefined, plantillaUsada: plantilla ? { id: plantilla.id, nombre: plantilla.nombre } : null });
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        // Si ya había datos, se conservan y se muestra el error aparte. Sin lecturas: se ofrece Pro.
        const sinCupo = e instanceof SinCupo || undefined;
        actualizar(id, (f) => ({ estado: f.res ? "listo" : "error", error, sinCupo, progreso: undefined, modeloEnCurso: undefined }));
      }
    },
    [actualizar, router, leerRemito],
  );

  const arrancarTrabajadores = useCallback(() => {
    const trabajador = async () => {
      while (cola.current.length) {
        const item = cola.current.shift()!;
        await extraer(item.id, item.modelo, item.arca, item.plantilla);
      }
    };
    while (activos.current < CONCURRENCIA && cola.current.length) {
      activos.current++;
      trabajador().finally(() => {
        activos.current--;
      });
    }
  }, [extraer]);

  /** Encola la extracción. `modeloPorId` permite un modelo distinto por comprobante. */
  const encolarExtraccion = useCallback(
    (items: { id: string; modelo: string; plantilla: PlantillaCliente | null }[]) => {
      const arca = actuales.current.verificarArca;
      const nuevos = items.filter((x) => preparados.current.has(x.id) && !cola.current.some((c) => c.id === x.id));
      if (!nuevos.length) return;
      setFilas((fs) =>
        fs.map((f) => {
          const it = nuevos.find((x) => x.id === f.id);
          return it ? { ...f, estado: "en_cola", modeloEnCurso: it.modelo, error: undefined } : f;
        }),
      );
      cola.current.push(...nuevos.map((x) => ({ ...x, arca })));
      arrancarTrabajadores();
    },
    [arrancarTrabajadores],
  );

  // --- Preparación: preview + QR (+ separación de PDFs con varios comprobantes) ---
  const preparar = useCallback(
    async (id: string, archivo: File, original: string) => {
      actualizar(id, { estado: "preparando", error: undefined, progreso: undefined });
      try {
        if (!esPdf(archivo)) {
          const pre = await preprocesarImagen(archivo);
          preparados.current.set(id, { imagenes: pre.imagenes, qr: pre.qr });
          const auto = detectarPlantilla(actuales.current.plantillas, pre);
          actualizar(id, { estado: "esperando", paginas: pre.paginas, pre: { imagenes: pre.imagenes, qr: pre.qr }, ...(auto && { plantillaId: auto.id, plantillaAuto: true }) });
          if (actuales.current.extraerAuto) encolarExtraccion([{ id, modelo: actuales.current.modelo, plantilla: auto ?? actuales.current.plantillaGlobal }]);
          return;
        }

        const paginas = await leerPdf(archivo, (h, t) => {
          if (t > 1) actualizar(id, { progreso: `Leyendo página ${Math.min(h + 1, t)} de ${t}` });
        });
        const sep = await separarPdf(paginas, (txt) => actualizar(id, { progreso: txt }));
        for (const i of sep.descartadas) URL.revokeObjectURL(paginas[i].url);
        if (!sep.grupos.length) throw new Error("No se encontraron comprobantes en el PDF");

        const varios = sep.grupos.length > 1;
        const nuevas: Fila[] = sep.grupos.map((g, k): Fila => {
          const pags = g.map((i) => paginas[i]);
          const enviar = paginasParaExtraer(pags);
          const notas: string[] = [];
          if (k === 0 && sep.descartadas.length)
            notas.push(`Del PDF se descartaron ${sep.descartadas.length === 1 ? "la página" : "las páginas"} ${rangoPaginas(sep.descartadas)} (copias DUPLICADO/TRIPLICADO o en blanco).`);
          const dudosas = g.filter((i) => sep.dudosas.includes(i));
          if (varios && dudosas.length) notas.push(`No se pudo confirmar que ${dudosas.length === 1 ? "la página" : "las páginas"} ${rangoPaginas(dudosas)} sean de este comprobante.`);
          if (pags.length > enviar.length) notas.push(`El comprobante tiene ${pags.length} páginas; al modelo se envían las primeras ${enviar.length - 2} y las últimas 2.`);
          if (sep.aviso) notas.push(sep.aviso);
          const pre = {
            imagenes: enviar.map((p) => p.imagen),
            qr: pags.find((p) => p.qr)?.qr ?? null,
            texto: pags.map((p) => p.texto.trim()).filter(Boolean).join("\n\n") || null,
            // Página por página, en renglones: con una plantilla de remito se manda esto en vez de las imágenes.
            textos: pags.map((p) => p.renglones),
          };
          const auto = detectarPlantilla(actuales.current.plantillas, pre);
          return {
            id: k === 0 ? id : crypto.randomUUID(),
            ...(auto && { plantillaId: auto.id, plantillaAuto: true }),
            archivo,
            original,
            estado: "esperando",
            paginas: pags.map((p) => p.url),
            pre,
            paginasOrigen: varios ? g : undefined,
            nota: notas.join(" ") || undefined,
            costoSeparacion: k === 0 && sep.costoUsd ? sep.costoUsd : undefined,
          };
        });
        for (const n of nuevas) preparados.current.set(n.id, n.pre!);
        setFilas((fs) => fs.flatMap((f) => (f.id === id ? nuevas : [f])));
        if (actuales.current.extraerAuto) {
          const { plantillas: ps, plantillaGlobal: global } = actuales.current;
          encolarExtraccion(nuevas.map((n) => ({ id: n.id, modelo: actuales.current.modelo, plantilla: n.plantillaId ? (ps.find((p) => p.id === n.plantillaId) ?? null) : global })));
        }
      } catch (e) {
        actualizar(id, { estado: "error", progreso: undefined, error: e instanceof Error ? e.message : String(e) });
      }
    },
    [actualizar, encolarExtraccion],
  );

  const [telefono, setTelefono] = useState(false);

  const agregar = (files: FileList | File[]) => {
    const nuevas: Fila[] = Array.from(files)
      .filter(sePuedeLeer)
      .map((f) => ({ id: crypto.randomUUID(), archivo: f, original: URL.createObjectURL(f), estado: "preparando" }));
    if (!nuevas.length) return;
    setFilas((fs) => [...fs, ...nuevas]);
    setSeleccionada((s) => s ?? nuevas[0].id);
    nuevas.forEach((n) => preparar(n.id, n.archivo, n.original));
  };

  /** Saca todo de la pantalla (no toca lo guardado). */
  const vaciar = () => {
    for (const f of filas) {
      URL.revokeObjectURL(f.original);
      f.paginas?.forEach((p) => URL.revokeObjectURL(p));
    }
    cola.current = [];
    preparados.current.clear();
    setFilas([]);
    setSeleccionada(null);
  };

  // Al entrar: primero vuelve el lote guardado en el navegador (lote.ts) y después se suman los archivos nuevos,
  // que llegan solo por la portada ("Leer documento con IA"), en memoria y sin subirse. Si los mandó alguien
  // sin sesión, esperan guardados en el navegador mientras crea la cuenta o ingresa.
  // Con cacheComponents, Next no desmonta esta pantalla al salir: la esconde (<Activity>) y al volver corre los
  // efectos otra vez con el estado intacto. Por eso se revisa cada vez que se muestra: si trae archivos se suman
  // al lote; si no trae y no hay lote, se vuelve a ese renglón de la portada.
  const cuantas = useRef(0);
  /** De qué cuenta se trajo (o se intentó traer) el lote guardado. */
  const traido = useRef<string | null>(null);
  /** De qué cuenta es el lote en pantalla, una vez traído bien lo guardado: recién ahí se guardan los cambios. */
  const duenio = useRef<string | null>(null);
  const entrando = useRef(false); // en desarrollo el efecto corre dos veces: la segunda no hace nada
  useEffect(() => {
    cuantas.current = filas.length;
  });
  useEffect(() => {
    if (!usuario || entrando.current) return;
    entrando.current = true;
    const desdePortada = verArchivos().filter(sePuedeLeer);
    olvidarArchivos();
    (async () => {
      let hay = cuantas.current;
      if (traido.current !== usuario) {
        // Otra cuenta en la misma pestaña (cerró sesión y entró otra): no mostrarle el lote de la anterior.
        if (traido.current) vaciar();
        traido.current = usuario;
        duenio.current = null;
        const lote = await traerLote(usuario);
        // Si no se pudo leer, no se guarda nada en esta visita: así no se pisa lo que había.
        if (lote) {
          for (const f of lote) if (f.pre) preparados.current.set(f.id, f.pre);
          setFilas(lote);
          // Al volver, el primero del lote queda abierto: el papel y sus datos, no la planilla sola.
          setSeleccionada((s) => s ?? lote[0]?.id ?? null);
          lote.filter((f) => f.estado === "preparando").forEach((f) => preparar(f.id, f.archivo, f.original));
          duenio.current = usuario;
          hay = lote.length;
        }
      }
      const nuevos = desdePortada.length ? desdePortada : (await tomarGuardados()).filter(sePuedeLeer);
      if (nuevos.length) agregar(nuevos);
      else if (hay === 0) router.replace("/#leer-factura");
    })().finally(() => {
      entrando.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario]);

  // Cada cambio queda guardado en el navegador, para volver a este lote después.
  useEffect(() => {
    if (usuario && duenio.current === usuario) guardarLote(usuario, filas);
  }, [filas, usuario]);

  /** Extraer (o volver a extraer) un comprobante con el modelo elegido para él. */
  const extraerUno = (fila: Fila) => {
    if (!preparados.current.has(fila.id)) return preparar(fila.id, fila.archivo, fila.original);
    encolarExtraccion([{ id: fila.id, modelo: modeloDe(fila), plantilla: plantillaDe(fila) }]);
  };

  const pendientes = filas.filter((f) => f.estado === "esperando");
  const extraerPendientes = () => encolarExtraccion(pendientes.map((f) => ({ id: f.id, modelo: modeloDe(f), plantilla: plantillaDe(f) })));

  const limpiar = () => {
    vaciar();
    if (usuario) guardarLote(usuario, []);
    router.push("/#leer-factura");
  };

  const editar = (id: string, f: Factura) => {
    setFilas((fs) =>
      // Un CV o un contrato no tiene CUIT ni CAE que controlar.
      fs.map((x) => (x.id === id && x.res ? { ...x, res: { ...x.res, factura: f, advertencias: esOtroDocumento(f) ? [] : validarFactura(f, x.res.qr, "editado") } } : x)),
    );
  };

  const reverificar = async (id: string) => {
    const fila = filas.find((f) => f.id === id);
    if (!fila?.res) return;
    const r = await fetch("/api/arca", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ factura: fila.res.factura, qr: fila.res.qr }),
    });
    const arca = (await r.json()) as EstadoArca;
    setFilas((fs) => fs.map((x) => (x.id === id && x.res ? { ...x, res: { ...x.res, arca } } : x)));
  };

  // Navegación con teclado entre comprobantes (fuera de campos de texto)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const delta = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
      const lista = filas.filter((f) => pasaFiltro(f, filtro, busqueda));
      if (!delta || !lista.length) return;
      e.preventDefault();
      const i = lista.findIndex((f) => f.id === seleccionada);
      const sig = lista[Math.min(lista.length - 1, Math.max(0, i === -1 ? 0 : i + delta))];
      elegir(sig.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filas, seleccionada, filtro, busqueda, elegir]);

  const conDatos = filas.filter((f) => f.res);
  const exportables: FilaExport[] = conDatos.map((f) => ({
    archivo: f.archivo.name,
    paginas: f.paginasOrigen ? paginasTxt(f.paginasOrigen) : null, // "págs. 3-4" (texto, para que Excel no lo tome como fecha)
    modelo: f.res!.uso.modelo,
    factura: f.res!.factura,
    campos: f.res!.campos ?? [],
    advertencias: f.res!.advertencias,
    arca: f.res!.arca,
    costoUsd: f.res!.uso.costoUsd,
  }));
  // Columnas del archivo: las de la plantilla si todos los comprobantes se extrajeron con la misma; si no, las de Configuración.
  const usadas = new Set(conDatos.map((f) => f.plantillaUsada?.id ?? null));
  const unica = usadas.size === 1 ? [...usadas][0] : undefined;
  const plantillaExport = unica ? (plantillas.find((p) => p.id === unica) ?? null) : null;
  const columnasExport = plantillaExport ? plantillaExport.columnas : null;
  const prefijo = plantillaExport ? plantillaExport.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "plantilla" : "facturas";
  const costoTotal = filas.reduce((s, f) => s + (f.res?.uso.costoUsd ?? 0) + (f.costoSeparacion ?? 0), 0);
  const enCurso = filas.filter((f) => f.estado === "en_cola" || f.estado === "extrayendo" || f.estado === "preparando").length;
  const hoy = () => new Date().toISOString().slice(0, 10);
  const actual = filas.find((f) => f.id === seleccionada) ?? null;

  const conteo = contarFiltros(filas);
  const visibles = filas.filter((f) => pasaFiltro(f, filtro, busqueda));
  const numeros = new Map(filas.map((f, i) => [f.id, i + 1]));

  return (
    <div
      className="flex min-h-dvh flex-col lg:h-dvh"
      onDragOver={(e) => {
        e.preventDefault();
        setArrastrando(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setArrastrando(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setArrastrando(false);
        agregar(e.dataTransfer.files);
      }}
    >
      <Tapa
        activa="/leer-facturas"
        admin={esAdmin}
        sesion
        debajo={
          // En el teléfono, sin comprobantes la fila queda vacía (Plantilla solo se ve en pantallas anchas).
          <div className={`${filas.length === 0 ? "hidden md:flex" : "flex"} flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 sm:px-6`}>
            {/* Con un lote abierto se pueden sumar más; el lote empieza siempre en la portada. */}
            {filas.length > 0 && (
              <label className={claseBotonTapa("principal", "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-white")}>
                <Upload className="size-4" aria-hidden />
                Sumar archivos
                <input
                  type="file"
                  multiple
                  accept="application/pdf,image/*"
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.files) agregar(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            {filas.length > 0 && !telefono && <BotonTelefono sobre="tapa" onClick={() => setTelefono(true)} />}
            {pendientes.length > 0 && (
              <button onClick={extraerPendientes} className={claseBotonTapa("secundario")}>
                <Play className="size-4" aria-hidden />
                Leer {pendientes.length === 1 ? "el pendiente" : `los ${pendientes.length} pendientes`}
              </button>
            )}
            <div className="hidden md:block">
              <SelectorLectura
                sobre="tapa"
                plantillas={plantillas}
                elegida={plantillaGlobal?.id ?? null}
                onElegir={setPlantillaGlobalId}
                nota="Para todo el lote, salvo los comprobantes que tengan otra elegida (a mano o por el CUIT del proveedor)."
              />
            </div>
            {filas.length > 0 && (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <p className="mr-1 hidden text-[13px] tabular-nums text-tapa-clara sm:block" aria-live="polite">
                  <span className="font-semibold text-white">{conDatos.length}</span> de {filas.length} leídos
                  {enCurso > 0 && <> · {enCurso} leyendo</>}
                  {eligeModelo && costoTotal > 0 && <> · US$ {costoTotal.toLocaleString("es-AR", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}</>}
                </p>
                <button
                  disabled={!conDatos.length}
                  onClick={async () => descargar(`${prefijo}-${hoy()}.xlsx`, await toXLSX(exportables, columnasExport, esAdmin), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
                  className={claseBotonTapa("secundario")}
                >
                  <FileSpreadsheet className="size-4" aria-hidden />
                  Excel
                </button>
                <button
                  disabled={!conDatos.length}
                  onClick={() => descargar(`${prefijo}-${hoy()}.csv`, toCSV(exportables, columnasExport, esAdmin), "text/csv;charset=utf-8")}
                  className={claseBotonTapa("secundario")}
                >
                  <FileText className="size-4" aria-hidden />
                  CSV
                </button>
                <button onClick={limpiar} aria-label="Quitar todos los comprobantes" title="Quitar todos" className={claseBotonTapa("secundario", "size-10 shrink-0 !px-0")}>
                  <Trash2 className="size-[18px] shrink-0" aria-hidden />
                </button>
              </div>
            )}
          </div>
        }
      />
      {cfg?.gratis && (
        <p className="flex shrink-0 items-center gap-2 border-b border-renglon bg-hoja px-4 py-2 text-[13px] text-aviso sm:px-6">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          Modelo gratis: tiene límites de uso y el proveedor puede guardar lo que se le manda. No lo uses con facturas de terceros.
        </p>
      )}

      {telefono && (
        <section aria-label="Pasar archivos desde el teléfono" className="con-margen max-h-[70dvh] shrink-0 overflow-y-auto border-b-[3px] border-tapa bg-hoja">
          <div className="max-w-3xl py-6 pr-4 pl-20 sm:pr-12">
            <PanelTelefono onArchivo={(f) => agregar([f])} onCerrar={() => setTelefono(false)} queAcepta="el PDF o la foto del comprobante" />
          </div>
        </section>
      )}

      {filas.length === 0 ? (
        // Un instante, mientras llegan los archivos de la portada (o se vuelve a ella).
        <main className="con-margen flex-1 bg-hoja" aria-busy="true" />
      ) : (
        // Tres columnas con un documento abierto: la lista angosta, el papel entero al medio y los datos a la derecha.
        <main className={`grid min-h-0 flex-1 grid-cols-1 ${actual ? "lg:grid-cols-[300px_minmax(0,1fr)_400px] 2xl:grid-cols-[340px_minmax(0,1fr)_460px]" : ""}`}>
          <ListaDocumentos
            filas={visibles}
            numeros={numeros}
            total={filas.length}
            seleccionada={seleccionada}
            onSeleccionar={elegir}
            filtro={filtro}
            onFiltro={setFiltro}
            busqueda={busqueda}
            onBusqueda={setBusqueda}
            conteo={conteo}
            angosta={!!actual}
          />
          {actual && (
            <ViewTransition enter="papel-entra" exit="papel-sale" default="none">
              <div className="flex min-h-80 flex-col border-renglon max-lg:h-[75dvh] max-lg:border-t lg:border-l">
                <Visor key={actual.id} fila={actual} />
              </div>
            </ViewTransition>
          )}
          {actual && (
            <ViewTransition enter="cajon-entra" exit="cajon-sale" default="none">
              <aside aria-label="Documento elegido" className="flex min-h-0 flex-col border-tapa bg-hoja max-lg:border-t-[3px] lg:border-l-[3px]">
                <div className="flex h-14 shrink-0 items-center gap-3 border-b border-renglon pr-2 pl-5">
                  <Rotulo className="min-w-0 flex-1 truncate text-base">{tituloCajon(actual)}</Rotulo>
                  <span className={`shrink-0 text-xs font-medium ${marcaDe(actual).cls}`}>{marcaDe(actual).txt}</span>
                  <button
                    onClick={() => elegir(null)}
                    aria-label="Cerrar el documento"
                    title="Cerrar"
                    className="inline-flex size-10 items-center justify-center rounded-lg text-lapiz hover:bg-elegido hover:text-tapa focus-visible:outline-2 focus-visible:outline-tapa"
                  >
                    <X className="size-5" />
                  </button>
                </div>
                <PanelDatos
                  key={actual.id}
                  fila={actual}
                  modelos={modelos}
                  modeloElegido={modeloDe(actual)}
                  onElegirModelo={eligeModelo ? (m) => actualizar(actual.id, { modelo: m }) : undefined}
                  onExtraer={() => extraerUno(actual)}
                  arcaDisponible={arcaDisponible}
                  camposPedidos={plantillaDe(actual)?.campos ?? []}
                  plantilla={{
                    plantillas,
                    elegida: plantillaDe(actual)?.id ?? null,
                    onElegir: (pid) => actualizar(actual.id, { plantillaId: pid, plantillaAuto: false }),
                  }}
                  onEditar={(f) => editar(actual.id, f)}
                  onReverificar={() => reverificar(actual.id)}
                />
              </aside>
            </ViewTransition>
          )}
        </main>
      )}

      {arrastrando && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-tapa/92 p-4">
          <div className="flex size-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-tapa-borde text-white">
            <Upload className="size-8" aria-hidden />
            <p className="font-cond text-3xl font-bold uppercase tracking-[0.03em]">Soltá para sumar al lote</p>
            <p className="text-sm text-tapa-clara">PDF, JPG o PNG, uno o muchos</p>
          </div>
        </div>
      )}
    </div>
  );
}

function tituloCajon(f: Fila): string {
  const fa = f.res?.factura;
  if (!fa) return nombreFila(f);
  if (esOtroDocumento(fa)) return fa.documento || "Documento";
  return `${TIPO_TXT[fa.tipoDocumento] ?? "Comprobante"}${fa.letra && fa.letra !== "otro" ? ` ${fa.letra}` : ""} ${numeroComprobante(fa.puntoVenta, fa.numero) ?? ""}`.trim();
}
