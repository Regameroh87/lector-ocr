import { crearSesion, huellaIp, respuestaError } from "@/lib/pasar";

// "Usar el teléfono": la compu abre una conexión y recibe su código (la clave la arma ella y no viaja acá).
// Público: las herramientas PDF se usan sin cuenta.
export async function POST(req: Request) {
  try {
    return Response.json(await crearSesion(huellaIp(req)));
  } catch (e) {
    return respuestaError(e);
  }
}
