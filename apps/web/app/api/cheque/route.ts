import { exigirAcceso } from "@/lib/auth/acceso";
import { controlarCupo, registrarLectura } from "@/lib/cupo";
import { informeLibrador } from "@/lib/bcra";
import { getArcaConfig } from "@/lib/arca/config";
import { situacionEnArca } from "@/lib/arca/padron";
import { arcaHabilitadaEnServidor } from "@/lib/arca/verificar";
import { extraerCheque } from "@/lib/cheque";
import { getModeloConfig, modeloPorDefecto } from "@/lib/models";
import { evaluarRiesgo, type RespuestaChequeLeido, type RespuestaConsulta } from "@lector/core/cheque";
import { cuitValido } from "@lector/core/validate";

export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;

function limpiarCuit(x: unknown): string | null {
  const s = String(x ?? "").replace(/\D/g, "");
  return cuitValido(s) ? s : null;
}

/** Inscripción en ARCA. Sin certificado (o con ARCA apagada) no se muestra; si falla, el informe del BCRA sale igual. */
async function consultarArca(cuit: string): Promise<Pick<RespuestaConsulta, "arca" | "arcaError">> {
  if (!arcaHabilitadaEnServidor()) return { arca: null, arcaError: null };
  try {
    const cfg = getArcaConfig();
    if (!cfg) return { arca: null, arcaError: null };
    return { arca: await situacionEnArca(cfg, cuit), arcaError: null };
  } catch (err) {
    console.error("[cheque] padrón ARCA", err);
    return { arca: null, arcaError: "No pudimos consultar ARCA. Probá de nuevo en un rato." };
  }
}

async function consultar(cuit: string, cheque?: { codigoBanco: number; numero: number } | null): Promise<RespuestaConsulta> {
  const [informe, arca] = await Promise.all([informeLibrador(cuit, cheque), consultarArca(cuit)]);
  return { informe, veredicto: evaluarRiesgo(informe), ...arca };
}

// GET ?cuit=30712345671[&banco=7&numero=75239501]: consulta al librador. Gratis (no descuenta lecturas).
export async function GET(req: Request) {
  const sinAcceso = await exigirAcceso();
  if (sinAcceso) return sinAcceso;
  const url = new URL(req.url);
  const cuit = limpiarCuit(url.searchParams.get("cuit"));
  if (!cuit) return Response.json({ error: "El CUIT no es válido: revisá los 11 números" }, { status: 400 });
  const banco = Number(url.searchParams.get("banco"));
  const numero = Number(url.searchParams.get("numero"));
  const cheque = banco > 0 && numero > 0 ? { codigoBanco: banco, numero } : null;
  try {
    return Response.json(await consultar(cuit, cheque));
  } catch (err) {
    console.error("[cheque]", err);
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}

// POST multipart/form-data: imagen (foto del cheque), modelo (opcional).
// Lee el cheque (descuenta una lectura) y, si el CUIT es válido, consulta al librador.
export async function POST(req: Request) {
  const sinAcceso = await exigirAcceso();
  if (sinAcceso) return sinAcceso;
  const cupo = await controlarCupo();
  if (cupo instanceof Response) return cupo;
  try {
    const form = await req.formData();
    const modelo = String(form.get("modelo") || modeloPorDefecto());
    try {
      getModeloConfig(modelo);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 });
    }
    const f = form.get("imagen");
    if (!(f instanceof File)) return Response.json({ error: "No se recibió la foto del cheque" }, { status: 400 });
    if (!f.type.startsWith("image/")) return Response.json({ error: `Tipo no soportado: ${f.type}` }, { status: 400 });
    if (f.size > MAX_BYTES) return Response.json({ error: "La foto es demasiado grande" }, { status: 413 });

    const r = await extraerCheque({ data: new Uint8Array(await f.arrayBuffer()), mediaType: f.type }, modelo);
    // Cuenta como una lectura más (mismo cupo que un comprobante).
    await registrarLectura(cupo.userId, cupo.plan, "extract", r.costoUsd);

    const cuit = limpiarCuit(r.cheque.cuitLibrador);
    const datosCheque = r.cheque.codigoBanco && r.cheque.numero ? { codigoBanco: r.cheque.codigoBanco, numero: r.cheque.numero } : null;
    let consulta: RespuestaConsulta | null = null;
    let error: string | null = null;
    if (!cuit) error = "No pudimos leer el CUIT del librador. Tipealo para consultar.";
    else {
      try {
        consulta = await consultar(cuit, datosCheque);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    }
    const body: RespuestaChequeLeido = { cheque: { ...r.cheque, cuitLibrador: cuit ?? r.cheque.cuitLibrador }, consulta, error };
    return Response.json(body);
  } catch (err) {
    console.error("[cheque]", err);
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
