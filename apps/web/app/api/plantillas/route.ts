import { usuarioConAcceso } from "@/lib/auth/acceso";
import { listarPlantillas } from "@/lib/db/plantillas";

// GET: las plantillas de quien está conectado (para "Leer como" en la web y los tipos de documento del teléfono).
export async function GET() {
  let yo;
  try {
    yo = await usuarioConAcceso();
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 401 });
  }
  try {
    return Response.json(await listarPlantillas(yo.userId));
  } catch (e) {
    console.error("[plantillas]", e);
    return Response.json({ error: "No se pudieron leer las plantillas" }, { status: 500 });
  }
}
