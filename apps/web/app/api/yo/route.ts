import { auth } from "@clerk/nextjs/server";
import { accesoDe } from "@/lib/auth/acceso";
import { modeloGlobal } from "@/lib/modelo-global";

// GET: { admin, modelo? }: para mostrar lo de admin en la interfaz. `modelo` (el global) solo se le pasa a un admin.
export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ admin: false }, { status: 401 });
  const admin = (await accesoDe(userId)).admin;
  return Response.json(admin ? { admin, modelo: await modeloGlobal() } : { admin });
}
