// Quién puede usar la app. Todo se decide con la metadata pública del usuario en Clerk:
//   - admin: true          → administrador (ve /admin, no tiene cupo y no se lo puede bloquear desde el panel)
//   - acceso: "bloqueado"  → no puede usar la app (se pone y se saca desde /admin)
// Cualquier otra persona con sesión entra. Para cerrar la app a una lista, se usa el modo
// restringido o la lista de permitidos del panel de Clerk: no hace falta tocar el código.

/** Estado guardado por el panel (publicMetadata.acceso). "habilitado" es de cuando la app era cerrada: hoy da igual que null. */
export type AccesoGuardado = "habilitado" | "bloqueado" | null;

export type OrigenAcceso = "admin" | "bloqueado" | "libre";

export function leerGuardado(meta: Record<string, unknown> | undefined): AccesoGuardado {
  const v = meta?.acceso;
  return v === "habilitado" || v === "bloqueado" ? v : null;
}

export function leerAdmin(meta: Record<string, unknown> | undefined): boolean {
  return meta?.admin === true;
}

/** Un admin nunca se queda afuera, aunque esté marcado como bloqueado. */
export function resolverAcceso(d: { admin: boolean; guardado: AccesoGuardado }): { permitido: boolean; origen: OrigenAcceso } {
  if (d.admin) return { permitido: true, origen: "admin" };
  if (d.guardado === "bloqueado") return { permitido: false, origen: "bloqueado" };
  return { permitido: true, origen: "libre" };
}
