import { auth } from "@clerk/nextjs/server";
import { exigirAcceso } from "@/lib/auth/acceso";
import { resumenCupo } from "@/lib/cupo";

// GET: { plan, regaloTotal, regaloRestante, pausaGratis, proVence } de quien inició sesión.
export async function GET() {
  const sinAcceso = await exigirAcceso();
  if (sinAcceso) return sinAcceso;
  const { userId } = await auth();
  return Response.json(await resumenCupo(userId!));
}
