"use client";

// "Usar el teléfono", del lado de la compu: abre la conexión, arma el link del QR con la clave y va
// retirando y descifrando los pedazos que manda el teléfono. Ver @lector/core/pasar.
import { useEffect, useRef, useState } from "react";
import { descifrar, descifrarMeta, linkPasar, nuevaClave, type MetaArchivo, type ParteCifrada } from "@lector/core/pasar";

export type FaseRecibir = "abriendo" | "esperando" | "conectado" | "vencida" | "error";

export interface EstadoRecibir {
  fase: FaseRecibir;
  link: string | null;
  expira: Date | null;
  /** El archivo que está llegando (nombre recién cuando llegó su primer pedazo). */
  llegando: { nombre: string | null; partes: number; total: number } | null;
  recibidos: { nombre: string; tamano: number }[];
  error: string | null;
}

const PAUSA_MS = 1500;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Mientras `activo`, mantiene una conexión abierta y llama a `onArchivo` con cada archivo completo.
 * `reintentar` abre una conexión nueva (después de que venció), sin olvidar lo que ya llegó.
 */
export function useRecibirDelTelefono(activo: boolean, onArchivo: (f: File) => void): EstadoRecibir & { reintentar: () => void } {
  const [estado, setEstado] = useState<EstadoRecibir>({ fase: "abriendo", link: null, expira: null, llegando: null, recibidos: [], error: null });
  const [intento, setIntento] = useState(0);
  const alRecibir = useRef(onArchivo);
  useEffect(() => {
    alRecibir.current = onArchivo;
  }, [onArchivo]);

  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    let codigo: string | null = null;
    const clave = nuevaClave();
    const enCamino = new Map<string, { meta: MetaArchivo | null; total: number; partes: Map<number, Uint8Array> }>();
    const poner = (p: Partial<EstadoRecibir>) => vivo && setEstado((e) => ({ ...e, ...p }));
    function cerrar() {
      if (codigo) fetch(`/api/pasar/${codigo}`, { method: "DELETE", keepalive: true }).catch(() => {});
      codigo = null;
    }

    function guardar(p: ParteCifrada) {
      let a = enCamino.get(p.archivo);
      if (!a) enCamino.set(p.archivo, (a = { meta: null, total: p.total, partes: new Map() }));
      a.partes.set(p.parte, descifrar(clave, p.datos));
      if (p.meta) a.meta = descifrarMeta(clave, p.meta);
      if (a.partes.size < a.total || !a.meta) {
        poner({ llegando: { nombre: a.meta?.nombre ?? null, partes: a.partes.size, total: a.total } });
        return;
      }
      enCamino.delete(p.archivo);
      const trozos = Array.from({ length: a.total }, (_, i) => a.partes.get(i)!);
      const archivo = new File(trozos as BlobPart[], a.meta.nombre, { type: a.meta.tipo, lastModified: Date.now() });
      const meta = a.meta;
      setEstado((e) => (vivo ? { ...e, llegando: null, recibidos: [...e.recibidos, { nombre: meta.nombre, tamano: archivo.size }] } : e));
      alRecibir.current(archivo);
    }

    (async () => {
      try {
        const r = await fetch("/api/pasar", { method: "POST" });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "No se pudo abrir la conexión.");
        if (!vivo) {
          codigo = j.codigo;
          return cerrar();
        }
        codigo = j.codigo as string;
        poner({ fase: "esperando", link: linkPasar(window.location.origin, codigo, clave), expira: new Date(j.expira) });
        let fallos = 0;
        while (vivo && codigo) {
          const t = await fetch(`/api/pasar/${codigo}/tomar`, { method: "POST" })
            .then((x) => (x.ok ? x.json() : null))
            .catch(() => null);
          if (!vivo) break;
          if (!t) {
            // Sin internet un rato: se reintenta; si no vuelve, se avisa.
            if (++fallos >= 8) throw new Error("Se cortó la conexión con Papelito. Revisá tu internet.");
            await espera(PAUSA_MS * 2);
            continue;
          }
          fallos = 0;
          if (t.cerrada) {
            codigo = null;
            poner({ fase: "vencida", llegando: null });
            break;
          }
          if (t.conectado) setEstado((e) => (vivo && e.fase === "esperando" ? { ...e, fase: "conectado" } : e));
          if (t.parte) {
            try {
              guardar(t.parte as ParteCifrada);
            } catch {
              // No se pudo descifrar: no vino de un teléfono con este código. Se descarta.
            }
            continue;
          }
          await espera(PAUSA_MS);
        }
      } catch (e) {
        poner({ fase: "error", error: e instanceof Error ? e.message : "No se pudo abrir la conexión." });
      }
    })();

    window.addEventListener("pagehide", cerrar);
    return () => {
      vivo = false;
      window.removeEventListener("pagehide", cerrar);
      cerrar();
    };
  }, [activo, intento]);

  function reintentar() {
    setEstado((e) => ({ ...e, fase: "abriendo", link: null, expira: null, llegando: null, error: null }));
    setIntento((i) => i + 1);
  }

  return { ...estado, reintentar };
}
