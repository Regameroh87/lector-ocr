import { accesoDe, exigirAcceso } from "@/lib/auth/acceso";
import { controlarCupo, registrarLectura } from "@/lib/cupo";
import { leerMovimientos, modeloMovimientos, tipoDeAudio, type Audio } from "@/lib/movimientos";
import { esFecha, MAX_BYTES_AUDIO, MAX_TEXTO_MOVIMIENTO, type RespuestaMovimientos } from "@lector/core/movimientos";

export const maxDuration = 60;

// Caja (gastos e ingresos). POST multipart/form-data:
// - audio: la grabación (m4a del teléfono, ogg de WhatsApp, mp3, aac, wav), o texto: lo mismo escrito.
// - hoy: el día en el teléfono, YYYY-MM-DD (para "ayer" o "el lunes").
// Devuelve RespuestaMovimientos. No guarda el audio ni los movimientos: quedan en el teléfono.
// Descuenta un movimiento del cupo por pedido (una lectura de regalo en el plan gratis).
export async function POST(req: Request) {
  const sinAcceso = await exigirAcceso();
  if (sinAcceso) return sinAcceso;
  try {
    const form = await req.formData();
    const pedido = form.get("hoy");
    const hoy = esFecha(pedido) ? pedido : new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

    let entrada: { audio: Audio } | { texto: string };
    const archivo = form.get("audio");
    const texto = form.get("texto");
    if (archivo instanceof File) {
      if (archivo.size > MAX_BYTES_AUDIO) return Response.json({ error: "El audio es demasiado largo. Grabá uno de hasta 2 minutos." }, { status: 413 });
      const data = new Uint8Array(await archivo.arrayBuffer());
      const mediaType = tipoDeAudio(data);
      if (!mediaType) return Response.json({ error: "Ese audio no se puede leer. Probá grabarlo desde Papelito." }, { status: 400 });
      entrada = { audio: { data, mediaType } };
    } else if (typeof texto === "string" && texto.trim()) {
      entrada = { texto: texto.trim().slice(0, MAX_TEXTO_MOVIMIENTO) };
    } else return Response.json({ error: "No se recibió el audio" }, { status: 400 });

    const cupo = await controlarCupo(1, "movimiento");
    if (cupo instanceof Response) return cupo;
    const r = await leerMovimientos(entrada, hoy, modeloMovimientos());
    await registrarLectura(cupo.userId, cupo.plan, "movimiento", r.uso.costoUsd);

    // Modelo, tokens y costo solo para un admin.
    const admin = (await accesoDe(cupo.userId)).admin;
    const body: RespuestaMovimientos = {
      ...r,
      uso: admin ? r.uso : { modelo: "", ms: r.uso.ms, inputTokens: null, outputTokens: null, costoUsd: null, intentos: r.uso.intentos },
    };
    return Response.json(body);
  } catch (err) {
    console.error("[movimientos]", err);
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
