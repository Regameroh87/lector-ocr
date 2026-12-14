"use client";

import { useCallback, useEffect, useState } from "react";

export interface Yo {
  admin: boolean;
  /** Modelo global de lectura (solo llega para un admin). */
  modelo: string | null;
}

/** Quién soy (de /api/yo). Arranca sin admin: lo de admin aparece cuando llega la respuesta. `actualizar` cambia el dato local tras guardarlo. */
export function useYo(): [Yo, (cambio: Partial<Yo>) => void] {
  const [yo, setYo] = useState<Yo>({ admin: false, modelo: null });
  useEffect(() => {
    fetch("/api/yo")
      .then((r) => (r.ok ? r.json() : {}))
      .then((y: { admin?: boolean; modelo?: string }) => setYo({ admin: !!y.admin, modelo: y.modelo ?? null }))
      .catch(() => {});
  }, []);
  const actualizar = useCallback((cambio: Partial<Yo>) => setYo((y) => ({ ...y, ...cambio })), []);
  return [yo, actualizar];
}

export function useEsAdmin(): boolean {
  return useYo()[0].admin;
}
