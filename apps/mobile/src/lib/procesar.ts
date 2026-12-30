// Del escaneo a los datos: comprimir páginas, leer QR y separar documentos al escanear;
// extraer los datos recién cuando hacen falta (Excel, CSV o "Leer datos").
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { scanFromURLAsync } from "expo-camera";
import { parseQrFiscal } from "@lector/core/qr";
import { agrupar, combinarSenales, necesitaModelo, senalesDeTexto, type SenalesPagina } from "@lector/core/segmentar";
import { File } from "expo-file-system";
import { acumularItems, MAX_PAGINAS_REMITO, PAGINAS_POR_LECTURA, respuestaDeRemito, sumarUso, type ItemRemito, type RespuestaRemito } from "@lector/core/remito";
import type { Uso } from "@lector/core/types";
import { esSinCupo, extraer, remitoDeImagenes, remitoDePdf, segmentar, type ObtenerToken } from "./api";
import { abrirPlanes, refrescarCupo } from "./cobros";
import { MAX_PAGINAS_EXTRAER, MAX_PAGINAS_SEGMENTAR } from "./config";
import { actualizarDocumento, agregarDocumentos, guardarOriginal, guardarPagina, nuevoId, obtenerDocumentos, ponerFuente, separarDocumento, suscribir, uriOriginal, uriPagina, type Documento } from "./almacen";
import { NO_SE_GUARDO } from "./indice";
import { esRemito } from "./control";
import { claseDeTexto, type Clase } from "@lector/core/clasificar";
import { detectarBordes, esPaginaDePdf, leerTexto, procesarHoja, type Esquinas, type Filtro } from "../../modules/hojas";
import { TIPO_DOCUMENTO, TIPO_FACTURA, TIPO_REMITO } from "./tipos-documento";
import type { TipoElegido } from "./tipos";

/** Cómo se reparten las páginas de un escaneo en documentos. */
export type ModoSeparacion = "uno" | "cada" | "auto";

/** Un documento armado de antemano (p. ej. un archivo importado): qué hojas lleva, su PDF original y su nombre. */
export interface Grupo {
  hojas: number[];
  original?: string;
  nombre?: string;
}

export async function achicar(uri: string, ancho: number, calidad: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: ancho });
  const img = await ctx.renderAsync();
  const r = await img.saveAsync({ format: SaveFormat.JPEG, compress: calidad });
  return r.uri;
}

/** Ancho con que se guarda cada hoja: alcanza para leer la letra chica de un ticket con el zoom del visor. */
const ANCHO_HOJA = 2400;
/** Ancho de la copia que se manda a leer: al modelo le sobra con esto y la subida queda liviana. */
const ANCHO_SUBIDA = 1600;

/**
 * La hoja lista para guardar. Si ya es un JPG de hasta 2400 px (lo que sale de enderezar, de un PDF o
 * del escáner) se guarda tal cual: volver a comprimirla solo le saca detalle. Si es más grande, se achica.
 */
async function paraGuardar(uri: string): Promise<string> {
  // Las páginas de PDF ya salen a 2400 px en JPG: no hace falta abrirlas para medirlas (con 100 hojas se nota).
  if (esPaginaDePdf(uri)) return uri;
  const { width } = await ImageManipulator.manipulate(uri).renderAsync();
  if (/\.jpe?g$/i.test(uri) && width <= ANCHO_HOJA) return uri;
  return achicar(uri, Math.min(width, ANCHO_HOJA), 0.9);
}

/** La copia de la hoja que se sube a leer: achicada si hace falta, sin tocar la guardada. */
export async function paraSubir(uri: string): Promise<string> {
  const { width } = await ImageManipulator.manipulate(uri).renderAsync();
  return width <= ANCHO_SUBIDA ? uri : achicar(uri, ANCHO_SUBIDA, 0.7);
}

/** El QR fiscal de cada hoja, de a una: con un PDF largo, todas a la vez no entran en la memoria del teléfono. */
async function leerQrs(uris: string[], onHoja?: (hecha: number) => void): Promise<(string | null)[]> {
  const qrs: (string | null)[] = [];
  for (const uri of uris) {
    qrs.push(await leerQr(uri));
    onHoja?.(qrs.length);
  }
  return qrs;
}

/** Texto del QR fiscal de ARCA en la imagen, o null. */
async function leerQr(uri: string): Promise<string | null> {
  try {
    const codigos = await scanFromURLAsync(uri, ["qr"]);
    return codigos.map((c) => c.data).find((d) => parseQrFiscal(d)) ?? null;
  } catch {
    return null;
  }
}

/** Si el documento tiene más de 5 páginas: las primeras 3 y las últimas 2 (los totales suelen ir al final). */
function paginasParaExtraer(paginas: string[]): string[] {
  if (paginas.length <= MAX_PAGINAS_EXTRAER) return paginas;
  return [...paginas.slice(0, 3), ...paginas.slice(-2)];
}

/**
 * Dónde empieza cada comprobante. Primero, en el teléfono y gratis: el QR fiscal y el texto impreso
 * de cada hoja (OCR de ML Kit / Vision): número de comprobante, CAE, ORIGINAL/DUPLICADO, "Pág. 1/2".
 * Solo las hojas que siguen sin pistas van al modelo del servidor, y solo con cuenta; sin cuenta,
 * esas hojas siguen al comprobante de la hoja anterior.
 */
async function separarConModelo(paginas: string[], qrs: (string | null)[], getToken: ObtenerToken): Promise<number[][]> {
  // De a una: con un PDF largo, todas a la vez no entran en la memoria del teléfono.
  const textos: string[] = [];
  for (const p of paginas) textos.push(await leerTexto(p));
  const senales: SenalesPagina[] = qrs.map((qr, i) => senalesDeTexto(textos[i], qr ? parseQrFiscal(qr) : null));
  const faltan = senales.flatMap((s, i) => (necesitaModelo(s) ? [i] : []));
  const conCuenta = faltan.length > 0 && !!(await getToken().catch(() => null));
  for (let k = 0; conCuenta && k < faltan.length; k += MAX_PAGINAS_SEGMENTAR) {
    const tanda = faltan.slice(k, k + MAX_PAGINAS_SEGMENTAR);
    const minis = await Promise.all(tanda.map((i) => achicar(paginas[i], 1000, 0.6)));
    let r: Awaited<ReturnType<typeof segmentar>>;
    try {
      r = await segmentar(minis, getToken);
    } catch (e) {
      // Sin cupo para la IA: se separa igual que sin cuenta (las hojas sin pistas siguen a la anterior).
      if (esSinCupo(e)) break;
      throw e;
    }
    r.senales.forEach((s, j) => (senales[tanda[j]] = combinarSenales(senales[tanda[j]], s)));
  }
  return agrupar(senales).grupos;
}

/** Una foto lista para guardar: la hoja recortada y filtrada, y de qué foto y con qué puntas salió. */
export interface FotoPreparada {
  /** La hoja enderezada y con filtro: lo que se guarda como página. */
  resultado: string;
  /** La foto como llegó (rotación aplicada, lado largo hasta 2400 px). Las esquinas se refieren a esta. */
  base: string;
  esquinas: Esquinas | null;
  filtro: Filtro;
  confianza: number;
}

/**
 * Prepara fotos de la cámara o de la galería, de a una: endereza la foto, busca los bordes del papel
 * y le pone el filtro de fotocopia. Si una falla, queda la foto tal cual y marcada para mirarla.
 */
export async function prepararFotos(fotos: string[], onProgreso?: (hecha: number, total: number) => void): Promise<FotoPreparada[]> {
  const listas: FotoPreparada[] = [];
  for (let i = 0; i < fotos.length; i++) {
    onProgreso?.(i + 1, fotos.length);
    let base = fotos[i];
    try {
      base = await achicar(fotos[i], 2400, 0.92); // aplica la rotación de la foto (EXIF)
      const { puntos, confianza } = await detectarBordes(base);
      const resultado = await procesarHoja(base, puntos, "fotocopia");
      listas.push({ resultado, base, esquinas: puntos, filtro: "fotocopia", confianza });
    } catch (e) {
      console.warn("[preparar]", e);
      listas.push({ resultado: base, base, esquinas: null, filtro: "original", confianza: 0 });
    }
  }
  return listas;
}

/** Anota la foto de cada página guardada (si la hoja salió de una foto). Si falla, la hoja queda igual. */
async function anotarFuentes(nombres: string[], fuentes?: (FotoPreparada | null)[]) {
  for (let i = 0; i < nombres.length; i++) {
    const f = fuentes?.[i];
    if (!f) continue;
    await ponerFuente(nombres[i], f.base, { esquinas: f.esquinas, filtro: f.filtro, confianza: f.confianza }).catch((e) => console.warn("[fuente]", e));
  }
}

/**
 * Hojas nuevas para sumar a un documento que ya existe: guardadas (achicadas si vienen muy grandes). Devuelve los nombres.
 * `fuentes`: de qué foto salió cada una (en el mismo orden), para poder volver a acomodarla.
 */
export async function guardarHojas(imagenes: string[], fuentes?: (FotoPreparada | null)[]): Promise<string[]> {
  const lote = nuevoId();
  const nombres: string[] = [];
  for (let i = 0; i < imagenes.length; i++) nombres.push(await guardarPagina(await paraGuardar(imagenes[i]), `${lote}-${i + 1}.jpg`));
  await anotarFuentes(nombres, fuentes);
  return nombres;
}

/** Se eligió Factura o Remito, pero la hoja dice otra cosa (`clase`) o no dice ninguna de las dos (null). */
export interface Duda {
  elegida: Clase;
  clase: Clase | null;
}

/**
 * Compara el tipo elegido con las palabras de la hoja. Sin texto (no se pudo leer) no hay duda:
 * no se molesta por algo que no se sabe. Una factura con QR fiscal tampoco se discute.
 */
export function dudaDeTipo(tipo: TipoElegido, texto: string, qr: string | null): Duda | null {
  const elegida: Clase | null = tipo.clave === TIPO_REMITO.clave ? "remito" : tipo.clave === TIPO_FACTURA.clave ? "factura" : null;
  if (!elegida || !texto.trim() || (elegida === "factura" && qr)) return null;
  const clase = claseDeTexto(texto);
  return clase === elegida ? null : { elegida, clase };
}

/** Lo mismo, para un documento ya guardado: lee su primera hoja en el teléfono. */
export async function dudaDeDocumento(doc: Documento, tipo: TipoElegido): Promise<Duda | null> {
  if (!doc.paginas.length) return null;
  return dudaDeTipo(tipo, await leerTexto(uriPagina(doc.paginas[0])), doc.qr);
}

/**
 * Toma las hojas (escaneadas, fotos o páginas de PDF), las guarda y arma los documentos, sin leer los datos.
 * `reparto`: cómo separarlas, o los grupos ya armados. Un documento con QR fiscal entra como Factura;
 * el resto, como Documento. Devuelve los documentos que quedaron.
 */
export async function importarHojas(
  escaneadas: string[],
  reparto: ModoSeparacion | Grupo[],
  getToken: ObtenerToken,
  onProgreso?: (txt: string) => void,
  carpeta?: string | null,
  /** El tipo ya elegido (escaneado desde el chip Facturas o Remitos). Sin esto: por las palabras de la hoja o el QR fiscal. */
  tipoElegido?: TipoElegido,
  /** De qué foto salió cada hoja (mismo orden que `escaneadas`), si salieron de fotos. */
  fuentes?: FotoPreparada[],
): Promise<{ docs: Documento[]; sospechas: (Duda & { id: string })[] }> {
  const lote = nuevoId();
  onProgreso?.("Preparando páginas…");
  const nombres: string[] = [];
  for (let i = 0; i < escaneadas.length; i++) {
    if (escaneadas.length > 10) onProgreso?.(`Guardando hojas… ${i + 1} de ${escaneadas.length}`);
    nombres.push(await guardarPagina(await paraGuardar(escaneadas[i]), `${lote}-${i + 1}.jpg`));
  }
  await anotarFuentes(nombres, fuentes);
  const paginas = nombres.map(uriPagina);
  onProgreso?.("Buscando códigos QR…");
  const qrs = await leerQrs(paginas, (hecha) => paginas.length > 10 && onProgreso?.(`Buscando códigos QR… hoja ${hecha} de ${paginas.length}`));

  let grupos: Grupo[];
  if (typeof reparto !== "string") grupos = reparto;
  else if (reparto === "uno" || paginas.length === 1) grupos = [{ hojas: paginas.map((_, i) => i) }];
  else if (reparto === "cada") grupos = paginas.map((_, i) => ({ hojas: [i] }));
  else {
    onProgreso?.("Separando documentos…");
    try {
      grupos = (await separarConModelo(paginas, qrs, getToken)).map((hojas) => ({ hojas }));
    } catch (e) {
      console.warn("[separar]", e);
      grupos = paginas.map((_, i) => ({ hojas: [i] })); // si falla, una página por documento
    }
  }

  const creadoEn = new Date().toISOString();
  const docs: Documento[] = [];
  const sospechas: (Duda & { id: string })[] = [];
  onProgreso?.("Mirando qué papel es…");
  for (const g of grupos) {
    const id = nuevoId();
    const qr = g.hojas.map((i) => qrs[i]).find(Boolean) ?? null;
    // Lo que dicen las palabras impresas de la primera hoja, leídas en el teléfono (gratis, sin internet).
    const texto = await leerTexto(paginas[g.hojas[0]]);
    const porTexto = claseDeTexto(texto);
    let tipo: TipoElegido;
    if (tipoElegido) {
      tipo = tipoElegido;
      const duda = dudaDeTipo(tipoElegido, texto, qr);
      if (duda) sospechas.push({ id, ...duda });
    } else if (porTexto === "remito") tipo = TIPO_REMITO;
    else if (porTexto === "factura" || qr) tipo = TIPO_FACTURA;
    else tipo = TIPO_DOCUMENTO;
    docs.push({
      id,
      creadoEn,
      nombre: g.nombre,
      carpeta: carpeta ?? null,
      original: g.original ? await guardarOriginal(g.original, `${id}.pdf`) : undefined,
      paginas: g.hojas.map((i) => nombres[i]),
      qr,
      tipo,
      estado: "escaneado",
    });
  }
  if (!agregarDocumentos(docs)) throw new Error(NO_SE_GUARDO);
  return { docs, sospechas };
}

/**
 * Separa un documento guardado: una hoja por documento, en los grupos que diga el servidor ("auto",
 * con cuenta) o en los grupos dados (hojas por nombre). Vuelve a buscar el QR fiscal de cada parte.
 * Devuelve los documentos que quedaron (el primero es el mismo documento).
 */
export async function separarGuardado(id: string, modo: "cada" | "auto" | string[][], nombreBase: string, getToken: ObtenerToken): Promise<Documento[]> {
  const doc = obtenerDocumentos().find((d) => d.id === id);
  if (!doc || doc.paginas.length < 2) return [];
  const uris = doc.paginas.map(uriPagina);
  const qrs = await leerQrs(uris);
  let grupos: number[][];
  if (Array.isArray(modo)) grupos = modo.map((g) => g.map((n) => doc.paginas.indexOf(n)).filter((i) => i >= 0));
  else if (modo === "cada") grupos = doc.paginas.map((_, i) => [i]);
  else {
    try {
      grupos = await separarConModelo(uris, qrs, getToken);
      // Separando algo ya guardado no se tira ninguna hoja (agrupar descarta los DUPLICADO):
      // cada hoja que quedó afuera vuelve al comprobante de la hoja anterior.
      const usadas = new Set(grupos.flat());
      doc.paginas.forEach((_, i) => {
        if (usadas.has(i)) return;
        const g = grupos.find((x) => x.includes(i - 1)) ?? grupos[0];
        if (g) g.push(i);
        else grupos.push([i]);
        g?.sort((a, b) => a - b);
        usadas.add(i);
      });
    } catch (e) {
      console.warn("[separar]", e);
      grupos = doc.paginas.map((_, i) => [i]);
    }
  }
  const partes = separarDocumento(
    id,
    grupos.map((g) => ({ paginas: g.map((i) => doc.paginas[i]), qr: g.map((i) => qrs[i]).find(Boolean) ?? null })),
    nombreBase,
  );
  if (!partes) throw new Error(NO_SE_GUARDO);
  return partes;
}

/** Lo que acepta Vercel por pedido, con margen. Un PDF más pesado casi seguro es escaneado: va por imágenes. */
const MAX_BYTES_PDF = 4.4 * 1024 * 1024;
/** Tandas de hojas escaneadas que se leen a la vez. */
const TANDAS_A_LA_VEZ = 2;

/**
 * Un remito (o una factura usada como remito) para controlar stock: se leen TODAS las hojas, solo código,
 * descripción y cantidad, y se suman por código. Si hay PDF original con texto, se manda ese (un pedido, barato);
 * si no, las hojas de a 5 (una lectura cada una). La lista de artículos se va guardando mientras se lee.
 */
async function leerRemito(doc: Documento, getToken: ObtenerToken) {
  const total = doc.paginas.length;
  if (total > MAX_PAGINAS_REMITO) throw new Error(`El remito tiene ${total} hojas y se leen hasta ${MAX_PAGINAS_REMITO}. Separalo en partes y leé cada una.`);

  if (doc.original) {
    const pdf = uriOriginal(doc.original);
    let pesa = Infinity;
    try {
      pesa = new File(pdf).size ?? Infinity;
    } catch {
      // sin el archivo, se sigue por imágenes
    }
    if (pesa <= MAX_BYTES_PDF) {
      actualizarDocumento(doc.id, { progreso: "Leyendo el texto del PDF…" });
      const r = await remitoDePdf(pdf, getToken);
      if (!r.escaneado) return respuestaDeRemito(r.items, r.uso);
    }
  }

  const tandas: number[][] = [];
  for (let i = 0; i < total; i += PAGINAS_POR_LECTURA) tandas.push(Array.from({ length: Math.min(PAGINAS_POR_LECTURA, total - i) }, (_, k) => i + k));
  const leidas: { items: ItemRemito[]; uso: Uso }[] = [];
  let hechas = 0;
  let cortado = false; // si una tanda falla, la que corría al lado no sigue escribiendo
  const avance = () => {
    if (cortado) return;
    const ok = leidas.filter(Boolean);
    const uso = ok.reduce<Uso | null>((a, r) => sumarUso(a, r.uso), null);
    actualizarDocumento(doc.id, {
      progreso: `Leyendo… ${Math.min(hechas * PAGINAS_POR_LECTURA, total)} de ${total} hojas`,
      // La lista crece mientras se lee (en el orden de las hojas).
      ...(uso && { resultado: respuestaDeRemito(acumularItems(...ok.map((r) => r.items)), uso) }),
    });
  };
  const leerTanda = async (k: number) => {
    const subir = await Promise.all(tandas[k].map((i) => paraSubir(uriPagina(doc.paginas[i]))));
    // La primera lleva el total: el servidor controla de entrada que alcancen las lecturas para todo el remito.
    const r: RespuestaRemito = await remitoDeImagenes(subir, k === 0 ? total : null, getToken);
    if (r.escaneado) throw new Error("Respuesta inesperada del servidor");
    leidas[k] = { items: r.items, uso: r.uso };
    hechas++;
    avance();
  };
  actualizarDocumento(doc.id, { progreso: `Leyendo… 0 de ${total} hojas` });
  try {
    await leerTanda(0);
    for (let k = 1; k < tandas.length; k += TANDAS_A_LA_VEZ) {
      await Promise.all(tandas.slice(k, k + TANDAS_A_LA_VEZ).map((_, j) => leerTanda(k + j)));
    }
  } catch (e) {
    cortado = true;
    throw e;
  }
  const uso = leidas.reduce<Uso | null>((a, r) => sumarUso(a, r.uso), null)!;
  return respuestaDeRemito(acumularItems(...leidas.map((r) => r.items)), uso);
}

let corriendo = false;

/** Extrae los documentos pendientes de a uno. Se puede llamar las veces que sea: corre una sola cola. */
export async function procesarPendientes(getToken: ObtenerToken) {
  if (corriendo) return;
  corriendo = true;
  let leidos = 0;
  try {
    for (;;) {
      const doc = obtenerDocumentos().find((d) => d.estado === "pendiente");
      if (!doc) break;
      actualizarDocumento(doc.id, { estado: "procesando", error: undefined });
      try {
        let resultado;
        if (esRemito(doc)) resultado = await leerRemito(doc, getToken);
        else {
          const subir = await Promise.all(paginasParaExtraer(doc.paginas).map((p) => paraSubir(uriPagina(p))));
          resultado = await extraer(subir, doc.tipo, doc.qr, getToken);
        }
        actualizarDocumento(doc.id, { estado: "listo", resultado, progreso: undefined });
        leidos++;
      } catch (e) {
        if (esSinCupo(e)) {
          // Sin lecturas: este y los que esperaban vuelven a "sin leer" (no es un error del papel)
          // y se ofrece Pro. Se leen cuando la persona vuelva a tocar Leer.
          for (const d of obtenerDocumentos())
            if (d.id === doc.id || d.estado === "pendiente") actualizarDocumento(d.id, { estado: "escaneado", error: undefined, progreso: undefined, ...(d.id === doc.id && { resultado: undefined }) });
          refrescarCupo(getToken);
          abrirPlanes();
          break;
        }
        actualizarDocumento(doc.id, { estado: "error", error: e instanceof Error ? e.message : String(e), progreso: undefined, ...(esRemito(doc) && { resultado: undefined }) });
      }
    }
  } finally {
    corriendo = false;
    // Cada lectura de regalo descuenta: el renglón del inicio muestra lo que queda.
    if (leidos) refrescarCupo(getToken);
  }
}

/** Manda a leer los documentos que todavía no tienen datos (sin leer o con error). */
export function leer(ids: string[], getToken: ObtenerToken) {
  for (const d of obtenerDocumentos())
    if (ids.includes(d.id) && d.tipo.clave !== TIPO_DOCUMENTO.clave && (d.estado === "escaneado" || d.estado === "error")) actualizarDocumento(d.id, { estado: "pendiente", error: undefined });
  procesarPendientes(getToken);
}

/**
 * Lee los que falten y espera a que terminen todos (listos o con error).
 * `onProgreso` recibe cuántos van y cuántos había que leer.
 */
export function leerYEsperar(ids: string[], getToken: ObtenerToken, onProgreso?: (hechos: number, total: number) => void): Promise<Documento[]> {
  const aLeer = obtenerDocumentos()
    .filter((d) => ids.includes(d.id) && d.estado !== "listo" && d.tipo.clave !== TIPO_DOCUMENTO.clave)
    .map((d) => d.id);
  leer(ids, getToken);
  return new Promise((resolve) => {
    const revisar = () => {
      const docs = obtenerDocumentos().filter((d) => ids.includes(d.id));
      // Uno borrado mientras se leía cuenta como terminado.
      const hechos = aLeer.filter((id) => {
        const d = docs.find((x) => x.id === id);
        return !d || d.estado === "listo" || d.estado === "error";
      }).length;
      onProgreso?.(hechos, aLeer.length);
      if (hechos < aLeer.length) return false;
      dejar();
      resolve(docs);
      return true;
    };
    const dejar = suscribir(() => void revisar());
    revisar();
  });
}

/** Gira la imagen a la derecha (90, 180 o 270 grados). Devuelve un JPG nuevo. */
export async function girar(uri: string, grados = 90): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.rotate(grados);
  const img = await ctx.renderAsync();
  const r = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
  return r.uri;
}
