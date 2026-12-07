// Lo que hacen los botones Escanear e Importar (en el inicio y en "+ Hoja" de un documento),
// y lo que pasa con un archivo compartido a Papelito: de dónde salen las hojas y adónde van.
import { useAuth } from "@clerk/expo";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useState } from "react";
import { Platform } from "react-native";
import DocumentScanner, { ResponseType, ScanDocumentResponseStatus } from "react-native-document-scanner-plugin";
import { actualizarDocumento, cambiarPaginas, obtenerDocumentos } from "@/lib/almacen";
import {
  elegirArchivos,
  elegirFotos,
  esImagen,
  esPdf,
  lugarEnRevision,
  MAX_HOJAS,
  nombreDeArchivo,
  obtenerRevision,
  paginasDePdf,
  revisarFotos,
  sacarHojas,
  sinExtension,
  sumarARevision,
  type Archivo,
  type Destino,
} from "@/lib/entrada";
import { aPdf, claseDe } from "@/lib/convertir";
import { guardarHojas, importarHojas, type Duda, type Grupo, type ModoSeparacion } from "@/lib/procesar";
import { TIPO_DOCUMENTO, TIPO_FACTURA, TIPO_REMITO } from "@/lib/tipos-documento";
import { avisar } from "./avisos";
import { confirmar, elegir, pedirTexto, type Opcion } from "./dialogos";
import { errorDeClave } from "../../modules/hojas";

/** Con varias hojas, una sola pregunta: cómo se reparten. "Separar sola" lee las hojas en el teléfono (y con cuenta, las dudosas en el servidor). Si se cierra, van juntas. */
async function preguntarModo(hojas: number, conCuenta: boolean): Promise<ModoSeparacion> {
  const opciones: Opcion<ModoSeparacion>[] = [
    { texto: "Un documento", detalle: "Todas las hojas juntas", icono: "archivo", valor: "uno" },
    { texto: "Una por hoja", detalle: "Cada hoja es un documento aparte", icono: "fotos", valor: "cada" },
  ];
  opciones.push({ texto: "Separar sola", detalle: conCuenta ? "Papelito lee las hojas y ve dónde empieza cada comprobante" : "Papelito lee las hojas en el teléfono y ve dónde empieza cada comprobante", icono: "leer", valor: "auto" });
  return (await elegir(`Son ${hojas} hojas`, opciones)) ?? "uno";
}

const PAPEL = {
  remito: { uno: "un remito", varios: "remitos", tipo: "Remito", dice: "REMITO", falta: "la palabra REMITO", seccion: "Remitos" },
  factura: { uno: "una factura", varios: "facturas", tipo: "Factura", dice: "FACTURA o TICKET", falta: "FACTURA, TICKET ni CAE", seccion: "Facturas" },
} as const;

/**
 * Se eligió Factura o Remito y la hoja dice otra cosa, o no dice nada: se pregunta, no se cambia solo.
 * `si`: quedarse con lo elegido. `otra`: lo que dice la hoja o, si no dice nada, `sinClase` (Documento).
 */
export async function preguntarDuda({ elegida, clase }: Duda, cuantos: number, sinClase: string): Promise<"si" | "otra" | null> {
  const e = PAPEL[elegida];
  const varias = cuantos > 1;
  const texto = clase
    ? `${varias ? "Las hojas dicen" : "La hoja dice"} ${PAPEL[clase].dice}.`
    : `No encontré ${e.falta} en ${varias ? "las hojas" : "la hoja"}. Si es otro papel, como un resumen de tarjeta, dejalo como ${sinClase}: no entra en ${e.seccion}.`;
  return elegir(
    varias ? `¿Son ${cuantos} ${e.varios}?` : `¿Es ${e.uno}?`,
    [
      { texto: `Sí, ${varias ? "son" : "es"} ${varias ? e.varios : e.uno}`, icono: "listo", valor: "si" as const },
      { texto: `Cambiar a ${clase ? PAPEL[clase].tipo : sinClase}`, icono: "texto", valor: "otra" as const },
    ],
    texto,
  );
}

/**
 * Saca hojas de la revisión. Si son todas, no queda nada para guardar: se pregunta y, con Descartar,
 * la revisión se cierra (Revisar vuelve sola al quedar vacía). Devuelve si se sacaron.
 */
export async function sacarDeRevision(ids: Set<string>): Promise<boolean> {
  const hojas = obtenerRevision()?.hojas ?? [];
  if (hojas.length && hojas.every((h) => ids.has(h.id))) {
    const si = await confirmar({ titulo: "¿Descartar las fotos?", texto: "Sacaste todas: no queda nada para guardar.", boton: "Descartar", peligro: true });
    if (!si) return false;
  }
  sacarHojas(ids);
  return true;
}

function avisarLasQueNoEntraron(afuera: number) {
  if (afuera > 0) avisar("aviso", afuera === 1 ? "Una foto quedó afuera" : `${afuera} fotos quedaron afuera`, `Entran hasta ${MAX_HOJAS} hojas por vez.`);
}

export function useEntrada() {
  const { getToken, isSignedIn } = useAuth();
  const [ocupado, setOcupado] = useState<string | null>(null);

  /**
   * Guarda hojas ya listas (escaneadas o revisadas) en su destino.
   * `antes`: se llama justo antes de abrir el documento nuevo (la revisión lo usa para cerrarse).
   * `desdeRevision`: el documento nuevo reemplaza a la pantalla Revisar en lugar de quedar encima
   * (volver atrás y abrir otra pantalla a la vez dejaba Revisar vacía debajo).
   */
  async function guardar(hojas: string[], destino: Destino, reparto?: ModoSeparacion | Grupo[], antes?: () => void, desdeRevision = false) {
    if (!hojas.length) return;
    try {
      if (destino.tipo === "agregar") {
        setOcupado("Agregando hojas…");
        const doc = obtenerDocumentos().find((d) => d.id === destino.documento);
        if (!doc) return;
        const nuevas = await guardarHojas(hojas);
        cambiarPaginas(doc.id, [...doc.paginas, ...nuevas]);
        antes?.();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        return;
      }
      const modo = reparto ?? (hojas.length > 1 ? await preguntarModo(hojas.length, !!isSignedIn) : "uno");
      setOcupado("Guardando…");
      const tipo = destino.clase === "factura" ? TIPO_FACTURA : destino.clase === "remito" ? TIPO_REMITO : undefined;
      const { docs: nuevos, sospechas } = await importarHojas(hojas, modo, () => getToken(), setOcupado, destino.carpeta, tipo);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      antes?.();
      if (nuevos.length === 1) {
        const ir = { pathname: "/documento/[id]" as const, params: { id: nuevos[0].id } };
        if (desdeRevision) router.replace(ir);
        else router.push(ir);
      } else {
        if (desdeRevision) router.back();
        avisar("ok", `${nuevos.length} documentos`, "Quedaron en la lista.");
      }
      // Guardado con el chip Facturas o Remitos, pero la hoja dice otra cosa o nada: una pregunta por caso.
      for (const clase of ["remito", "factura", null] as const) {
        const grupo = sospechas.filter((x) => x.clase === clase);
        if (!grupo.length) continue;
        const r = await preguntarDuda(grupo[0], grupo.length, TIPO_DOCUMENTO.nombre);
        if (!r) continue;
        const otro = clase === "remito" ? TIPO_REMITO : clase === "factura" ? TIPO_FACTURA : TIPO_DOCUMENTO;
        grupo.forEach((x) => actualizarDocumento(x.id, r === "otra" ? { tipo: otro, tipoConfirmado: true } : { tipoConfirmado: true }));
      }
    } catch (err) {
      avisar("error", "No se pudieron guardar las hojas", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  }

  /**
   * Android: la cámara de Papelito (dispara solo cuando se toca el botón y las puntas siguen al papel);
   * las fotos siguen en Revisar. iPhone: el escáner de Apple, que ya marca el papel.
   */
  async function escanear(destino: Destino) {
    if (Platform.OS === "android") {
      router.push({ pathname: "/escanear", params: { destino: JSON.stringify(destino) } });
      return;
    }
    const r = await DocumentScanner.scanDocument({ croppedImageQuality: 90, responseType: ResponseType.ImageFilePath }).catch((err) => {
      avisar("error", "No se pudo abrir la cámara", err instanceof Error ? err.message : String(err));
      return null;
    });
    if (!r || r.status === ScanDocumentResponseStatus.Cancel || !r.scannedImages?.length) return;
    await guardar(r.scannedImages, destino);
  }

  async function importarFotos(destino: Destino) {
    setOcupado("Abriendo fotos…");
    try {
      const fotos = await elegirFotos();
      setOcupado(null);
      if (fotos.length) revisarFotos(fotos, destino);
    } catch (err) {
      setOcupado(null);
      avisar("error", "No se pudo abrir la galería", err instanceof Error ? err.message : String(err));
    }
  }

  /**
   * Word, planillas y texto se pasan a PDF y siguen como cualquier PDF. Lo que no se puede abrir
   * (un .doc viejo, un PowerPoint, un archivo roto o de otro tipo) queda afuera con un aviso que
   * dice qué hacer; el resto entra igual.
   */
  async function convertirArchivos(archivos: Archivo[]): Promise<Archivo[]> {
    const salida: Archivo[] = [];
    const viejos: string[] = [];
    const rotos: string[] = [];
    const otros: string[] = [];
    for (const a of archivos) {
      const clase = claseDe(a);
      if (!clase) {
        if (esPdf(a) || esImagen(a)) salida.push(a);
        else otros.push(a.nombre);
      } else if (clase === "viejo") viejos.push(a.nombre);
      else {
        setOcupado(clase === "planilla" ? "Pasando la planilla a PDF…" : clase === "word" ? "Pasando el Word a PDF…" : "Pasando el texto a PDF…");
        try {
          salida.push(await aPdf(a, clase));
        } catch (err) {
          console.warn("[convertir]", a.nombre, err);
          rotos.push(sinExtension(a.nombre));
        }
      }
    }
    setOcupado(null);
    if (viejos.length)
      avisar(
        "aviso",
        viejos.length === 1 ? "Ese archivo no se puede abrir acá" : `${viejos.length} archivos no se pueden abrir acá`,
        `${viejos.join(", ")}. Abrilo en su programa (Word, PowerPoint, Google Docs) y guardalo como PDF, o como .docx si es un Word viejo.`,
      );
    if (rotos.length) avisar("error", rotos.length === 1 ? "No se pudo pasar a PDF" : `No se pudieron pasar ${rotos.length} archivos a PDF`, `${rotos.join(", ")}. Puede estar dañado o vacío.`);
    if (otros.length)
      avisar("aviso", otros.length === 1 ? "Papelito no abre ese tipo de archivo" : `Papelito no abre ${otros.length} de esos archivos`, `${otros.join(", ")}. Entran PDF, fotos, Word, Excel y texto.`);
    return salida;
  }

  /**
   * PDF, fotos, Word, Excel y texto. Los PDF entran directo (cada uno un documento, o todos en uno
   * si se elige); los demás documentos se pasan antes a PDF; las imágenes van a la revisión como
   * cualquier foto.
   */
  async function recibirArchivos(recibidos: Archivo[], destino: Destino) {
    const archivos = await convertirArchivos(recibidos);
    const elegidos = archivos.filter(esPdf);
    const imagenes = archivos.filter((a) => !esPdf(a) && esImagen(a)).map((a) => a.uri);
    if (!elegidos.length && !imagenes.length) return;

    if (elegidos.length) {
      // De a uno: si uno no abre (roto, o con contraseña que no se sabe), los demás entran igual.
      const pdfs: Archivo[] = [];
      const paginas: string[][] = [];
      const abiertosConClave = new Set<string>();
      const sinSoporte: string[] = [];
      const rotos: string[] = [];
      setOcupado("Abriendo PDF…");
      for (const p of elegidos) {
        const nombre = sinExtension(p.nombre);
        let clave: string | undefined;
        for (;;) {
          try {
            paginas.push(await paginasDePdf(p.uri, clave));
            pdfs.push(p);
            if (clave) abiertosConClave.add(p.uri);
            break;
          } catch (err) {
            const motivo = errorDeClave(err);
            if (motivo === "pide") {
              // Con contraseña: se pide (los resúmenes de tarjeta suelen venir con el DNI). Cancelar lo saltea.
              setOcupado(null);
              const otra = await pedirTexto(
                "Contraseña del PDF",
                "",
                "Abrir",
                `${clave ? "Esa no es la contraseña. " : ""}«${nombre}» está protegido. En los resúmenes de tarjeta suele ser el DNI del titular, sin puntos.`,
                { secreto: true },
              );
              if (!otra) break;
              clave = otra;
              setOcupado("Abriendo PDF…");
              continue;
            }
            console.warn("[pdf]", p.nombre, err);
            // Con clave y otro error: el APK no sabe abrir con contraseña (uno compilado antes).
            (motivo === "sin-soporte" || clave ? sinSoporte : rotos).push(nombre);
            break;
          }
        }
      }
      setOcupado(null);
      if (sinSoporte.length)
        avisar(
          "error",
          sinSoporte.length === 1 ? "Este PDF tiene contraseña" : `${sinSoporte.length} PDF tienen contraseña`,
          `${sinSoporte.join(", ")}. Este teléfono no puede abrirlos: guardalo sin clave desde la app del banco o mandalo por captura.`,
        );
      if (rotos.length) avisar("error", rotos.length === 1 ? "No se pudo abrir el PDF" : `No se pudieron abrir ${rotos.length} PDF`, `${rotos.join(", ")}. Puede estar dañado.`);
      if (!pdfs.length) {
        if (imagenes.length) revisarFotos(imagenes, destino);
        return;
      }
      let hojas = paginas.flat();
      if (hojas.length > MAX_HOJAS) {
        avisar("aviso", `Se tomaron las primeras ${MAX_HOJAS} hojas`);
        hojas = hojas.slice(0, MAX_HOJAS);
      }
      let grupos: Grupo[];
      const juntos =
        destino.tipo === "nuevo" && pdfs.length > 1
          ? (await elegir(`Son ${pdfs.length} archivos`, [
              { texto: "Separados", detalle: "Cada archivo es un documento", icono: "archivo", valor: "separados" },
              { texto: "En uno solo", detalle: "Todas las hojas en un documento", icono: "tabla", valor: "uno" },
            ])) === "uno"
          : false;
      // Un PDF de varias hojas puede traer varios comprobantes: se pregunta como con las fotos.
      const modoPdf = destino.tipo === "nuevo" && pdfs.length === 1 && hojas.length > 1 ? await preguntarModo(hojas.length, !!isSignedIn) : "uno";
      if (modoPdf !== "uno") {
        const base = nombreDeArchivo(pdfs[0].nombre);
        await guardar(hojas, destino, modoPdf === "cada" ? hojas.map((_, i) => ({ hojas: [i], nombre: base ? `${base} (${i + 1})` : undefined })) : "auto");
        if (imagenes.length) revisarFotos(imagenes, destino);
        return;
      }
      if (juntos || pdfs.length === 1) {
        grupos = [{ hojas: hojas.map((_, i) => i), nombre: nombreDeArchivo(pdfs[0].nombre), original: pdfs.length === 1 && hojas.length === paginas[0].length && !abiertosConClave.has(pdfs[0].uri) ? pdfs[0].uri : undefined }];
      } else {
        let desde = 0;
        grupos = [];
        pdfs.forEach((p, k) => {
          const n = Math.min(paginas[k].length, hojas.length - desde);
          if (n > 0) grupos.push({ hojas: Array.from({ length: n }, (_, i) => desde + i), nombre: nombreDeArchivo(p.nombre), original: n === paginas[k].length && !abiertosConClave.has(p.uri) ? p.uri : undefined });
          desde += n;
        });
      }
      await guardar(hojas, destino, grupos);
    }
    if (imagenes.length) revisarFotos(imagenes, destino);
  }

  async function importarArchivos(destino: Destino) {
    setOcupado("Abriendo archivos…");
    const archivos = await elegirArchivos()
      .catch((err) => {
        avisar("error", "No se pudo abrir el selector", err instanceof Error ? err.message : String(err));
        return [];
      })
      .finally(() => setOcupado(null));
    if (archivos.length) await recibirArchivos(archivos, destino);
  }

  const importarDe = (de: "fotos" | "archivo", destino: Destino) => (de === "fotos" ? importarFotos(destino) : importarArchivos(destino));

  /** "Agregar hojas" en Revisar: más fotos, de la cámara o de la galería, al final de las que ya están. */
  async function sumarFotos() {
    if (!lugarEnRevision()) return avisar("aviso", `Ya hay ${MAX_HOJAS} hojas`, "Es el máximo por vez. Guardá estas y seguí después.");
    const de = await elegir("Agregar hojas", [
      { texto: "Escanear", detalle: "Con la cámara: sacás la foto cuando quieras", icono: "escanear", valor: "escanear" as const },
      { texto: "Fotos de la galería", detalle: "Se recortan solas y quedan como fotocopia", icono: "fotos", valor: "fotos" as const },
    ]);
    if (de === "escanear") {
      // Android: la cámara de Papelito, que al tocar Listo suma las fotos y vuelve a Revisar.
      if (Platform.OS === "android") return router.push({ pathname: "/escanear", params: { sumar: "1" } });
      const r = await DocumentScanner.scanDocument({ croppedImageQuality: 90, responseType: ResponseType.ImageFilePath }).catch((err) => {
        avisar("error", "No se pudo abrir la cámara", err instanceof Error ? err.message : String(err));
        return null;
      });
      if (r?.status === ScanDocumentResponseStatus.Success && r.scannedImages?.length) avisarLasQueNoEntraron(sumarARevision(r.scannedImages, true));
    } else if (de === "fotos") {
      try {
        const fotos = await elegirFotos(lugarEnRevision());
        if (fotos.length) avisarLasQueNoEntraron(sumarARevision(fotos));
      } catch (err) {
        avisar("error", "No se pudo abrir la galería", err instanceof Error ? err.message : String(err));
      }
    }
  }

  /** El menú de Importar: fotos de la galería o un archivo. */
  async function importar(destino: Destino) {
    const de = await elegir("Importar", [
      { texto: "Fotos de la galería", detalle: "Se recortan solas y quedan como fotocopia", icono: "fotos", valor: "fotos" as const },
      { texto: "Archivo", detalle: "PDF, Word, Excel o texto, con todas sus hojas", icono: "archivo", valor: "archivo" as const },
    ]);
    if (de === "fotos") await importarFotos(destino);
    else if (de === "archivo") await importarArchivos(destino);
  }

  return { ocupado, escanear, importar, importarDe, recibirArchivos, guardar, sumarFotos };
}
