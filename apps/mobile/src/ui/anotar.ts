// Lo que pasa después de dictar o escribir en Caja: se lee, se avisa qué quedó anotado y se pregunta el importe si faltó.
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { leerImporte } from "@lector/core/movimientos";
import type { Cupo, ObtenerToken } from "@/lib/api";
import { borrarMovimientos, cajaGuardada, corregirMovimiento, encolarAudio, encolarTexto, leerPendiente, type Movimiento } from "@/lib/caja";
import { abrirPlanes, refrescarCupo } from "@/lib/cobros";
import type { Archivo } from "@/lib/entrada";
import { plata } from "@/lib/formato";
import { NO_SE_GUARDO } from "@/lib/indice";
import { avisar } from "./avisos";
import { pedirTexto } from "./dialogos";

/** Caja es de Pro; las lecturas de regalo sirven para probarla. Sin el dato (sin internet) se deja: decide el servidor. */
export function puedeAnotar(cupo: Cupo | null): boolean {
  if (!cupo || cupo.plan !== "gratis") return true;
  return (cupo.regaloRestante ?? 0) > 0 && !cupo.pausaGratis;
}

const esAudio = (a: { nombre: string; mime?: string | null }) => !!a.mime?.startsWith("audio/") || /\.(ogg|opus|m4a|mp3|aac|wav)$/i.test(a.nombre);

/** Aparta los audios de lo que llega compartido: van a Caja, no a los documentos. */
export function apartarAudios<T extends Archivo>(archivos: T[]): { audios: T[]; otros: T[] } {
  return { audios: archivos.filter(esAudio), otros: archivos.filter((a) => !esAudio(a)) };
}

/** El importe que faltó, por diálogo. Si se cancela, el renglón queda marcado "Sin importe". */
async function pedirImporte(m: Movimiento): Promise<void> {
  const t = await pedirTexto("¿Cuánto fue?", "", "Guardar", `No entendí el importe de «${m.detalle}».`, { numero: true });
  if (!t) return;
  const monto = leerImporte(t);
  if (monto === null) return avisar("aviso", "Eso no es un importe", "Tocá el renglón para corregirlo.");
  if (!corregirMovimiento(m.id, { monto })) avisar("error", "No se guardó el importe", NO_SE_GUARDO);
}

/** Lee lo recién dictado y cuenta qué quedó. */
export async function leerYAvisar(id: string, getToken: ObtenerToken): Promise<void> {
  const r = await leerPendiente(id, getToken);
  void refrescarCupo(getToken);
  if (r.estado === "anotado") {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const ms = r.movimientos;
    for (const m of ms.filter((x) => x.monto === null)) await pedirImporte(m);
    // Un "Gasto anotado" acá sería mentira: al cerrar la app se pierde.
    if (!cajaGuardada()) return avisar("error", "Se entendió, pero no se guardó", "Liberá espacio en el teléfono antes de cerrar Papelito.");
    const deshacer = { texto: "Deshacer", onPress: () => {
      if (!borrarMovimientos(ms.map((m) => m.id))) avisar("error", "No se pudo deshacer", NO_SE_GUARDO);
    } };
    if (ms.length > 1) avisar("ok", `Anoté ${ms.length} movimientos`, undefined, deshacer);
    else if (ms[0].monto !== null) avisar("ok", ms[0].tipo === "gasto" ? "Gasto anotado" : "Ingreso anotado", `${ms[0].detalle} · ${plata(ms[0].monto, ms[0].moneda)}`, deshacer);
  } else if (r.estado === "nada") avisar("aviso", "No encontré ningún gasto ni ingreso", r.texto ? `Entendí: «${r.texto}»` : "No se escuchó nada. Probá de nuevo más cerca del micrófono.");
  else if (r.estado === "espera" && !cajaGuardada()) avisar("error", "No se pudo guardar", "Liberá espacio en el teléfono antes de cerrar Papelito.");
  else if (r.estado === "espera") avisar("aviso", "Quedó guardado", r.fallo ? "Ahora no se pudo leer. Papelito lo intenta de nuevo solo." : "Se anota solo cuando vuelva la conexión.");
  else if (r.estado === "sin-cupo") abrirPlanes();
  else avisar("error", "No se pudo leer", r.mensaje);
}

/** Pide el texto y lo anota, para cuando no se puede hablar. */
export async function escribir(getToken: ObtenerToken): Promise<void> {
  const t = await pedirTexto("¿Qué anotamos?", "", "Anotar", "Escribilo como lo dirías: «15 lucas de nafta».");
  if (t) await leerYAvisar(encolarTexto(t), getToken);
}

/** Audios compartidos desde WhatsApp u otra app. Sin cuenta quedan en la cola y se leen al ingresar. */
export async function recibirAudios(audios: Archivo[], conCuenta: boolean, getToken: ObtenerToken): Promise<void> {
  const ids: string[] = [];
  for (const a of audios) {
    try {
      ids.push(await encolarAudio(a.uri));
    } catch (e) {
      console.warn("[caja] audio compartido", e);
      avisar("error", "No se pudo abrir el audio", a.nombre);
    }
  }
  if (!ids.length) return;
  router.push("/caja");
  if (!conCuenta) return router.push("/ingresar");
  for (const id of ids) await leerYAvisar(id, getToken);
}
