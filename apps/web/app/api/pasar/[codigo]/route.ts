import { cerrarSesion, codigoValido, guardarParte, respuestaError, validarParte } from "@/lib/pasar";

// PUT: el teléfono manda un pedazo cifrado de un archivo. DELETE: la compu cierra la conexión y se borra todo.
export async function PUT(req: Request, ctx: RouteContext<"/api/pasar/[codigo]">) {
  const { codigo } = await ctx.params;
  if (!codigoValido(codigo)) return Response.json({ error: "Código inválido" }, { status: 404 });
  try {
    const parte = validarParte(await req.json().catch(() => null));
    await guardarParte(codigo, parte);
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/pasar/[codigo]">) {
  const { codigo } = await ctx.params;
  if (!codigoValido(codigo)) return Response.json({ ok: true });
  try {
    await cerrarSesion(codigo);
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
