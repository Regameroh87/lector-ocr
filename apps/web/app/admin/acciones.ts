"use server";

import { refresh } from "next/cache";
import { clerkClient } from "@clerk/nextjs/server";
import { accesoDe, exigirAdmin, olvidarAcceso } from "@/lib/auth/acceso";

/** acceso: "bloqueado" le quita el acceso; "" se lo devuelve. */
export async function cambiarAcceso(form: FormData) {
  const yo = await exigirAdmin();
  const userId = String(form.get("userId") ?? "");
  const bloquear = String(form.get("acceso") ?? "") === "bloqueado";
  if (!userId) throw new Error("Falta el usuario");
  if (bloquear) {
    if (userId === yo) throw new Error("No podés quitarte el acceso a vos mismo");
    if ((await accesoDe(userId)).admin) throw new Error("A un administrador no se le puede quitar el acceso: primero sacale admin en Clerk");
  }
  await (await clerkClient()).users.updateUserMetadata(userId, { publicMetadata: { acceso: bloquear ? "bloqueado" : null } });
  olvidarAcceso(userId);
  refresh();
}
