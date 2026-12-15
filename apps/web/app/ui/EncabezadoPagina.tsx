"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Tapa, type Seccion } from "./Tapa";

/**
 * Encabezado de las pantallas secundarias: la tapa azul con la sección marcada y, sobre la hoja,
 * el título como rótulo de cuaderno con las acciones a la derecha. `ancho` tiene que ser el mismo max-w
 * del contenido, para que el título quede alineado con él.
 */
export default function EncabezadoPagina({ seccion: activa, titulo, volverA, acciones, ancho = "max-w-5xl" }: { seccion: Seccion; titulo: string; volverA?: string; acciones?: React.ReactNode; ancho?: string }) {
  const [admin, setAdmin] = useState(activa === "/admin");
  useEffect(() => {
    fetch("/api/yo")
      .then((r) => (r.ok ? r.json() : {}))
      .then((y: { admin?: boolean }) => setAdmin(!!y.admin))
      .catch(() => {});
  }, []);

  return (
    <>
      <Tapa activa={activa} admin={admin} sesion />
      <div className="border-b border-renglon bg-hoja">
        <div className={`mx-auto flex min-h-20 ${ancho} flex-wrap items-end gap-x-4 gap-y-2 px-4 pb-3 sm:px-6`}>
          <div className="mr-auto min-w-0">
            {volverA && volverA !== "/" && (
              <Link href={volverA} className="mb-0.5 inline-flex items-center gap-1.5 rounded text-sm text-lapiz underline-offset-4 hover:text-tapa hover:underline focus-visible:outline-2 focus-visible:outline-tapa">
                <ArrowLeft className="size-4" aria-hidden />
                Volver
              </Link>
            )}
            <h1 className="truncate font-cond text-[28px] leading-tight font-bold uppercase tracking-[0.02em] text-tapa">{titulo}</h1>
          </div>
          {acciones}
        </div>
      </div>
    </>
  );
}
