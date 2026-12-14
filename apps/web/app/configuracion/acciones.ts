"use server";

import { exigirAdmin } from "@/lib/auth/acceso";
import { guardarModeloGlobal } from "@/lib/modelo-global";

/** Cambia el modelo de lectura de todas las cuentas (web y teléfono). Solo admin. */
export async function elegirModeloGlobal(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const userId = await exigirAdmin();
    await guardarModeloGlobal(id, userId);
    return { ok: true };
  } catch (err) {
    console.error("[configuracion] modelo", err);
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo guardar el modelo" };
  }
}
