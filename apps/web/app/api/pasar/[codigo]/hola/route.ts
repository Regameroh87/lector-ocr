import { codigoValido, marcarConectado, respuestaError } from "@/lib/pasar";

// El teléfono abrió el link: la compu pasa a mostrar "Teléfono conectado".
export async function POST(_req: Request, ctx: RouteContext<"/api/pasar/[codigo]/hola">) {
  const { codigo } = await ctx.params;
  if (!codigoValido(codigo)) return Response.json({ error: "Código inválido" }, { status: 404 });
  try {
    if (!(await marcarConectado(codigo))) return Response.json({ error: "La conexión se cerró. Escaneá el código de nuevo." }, { status: 410 });
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
