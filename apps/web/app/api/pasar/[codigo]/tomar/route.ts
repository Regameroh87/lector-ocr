import { codigoValido, respuestaError, tomarParte } from "@/lib/pasar";

// La compu retira el próximo pedazo (se borra del servidor en el mismo paso). Es POST porque borra.
export async function POST(_req: Request, ctx: RouteContext<"/api/pasar/[codigo]/tomar">) {
  const { codigo } = await ctx.params;
  if (!codigoValido(codigo)) return Response.json({ cerrada: true, conectado: false, parte: null });
  try {
    return Response.json(await tomarParte(codigo));
  } catch (e) {
    return respuestaError(e);
  }
}
