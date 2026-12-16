import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { usuarioConAcceso } from "@/lib/auth/acceso";
import { obtenerPlantilla } from "@/lib/db/plantillas";
import EncabezadoPagina from "../../ui/EncabezadoPagina";
import EditorPlantilla from "../EditorPlantilla";

export const metadata: Metadata = { title: "Plantilla · Papelito" };

export default function PaginaPlantilla({ params }: PageProps<"/plantillas/[id]">) {
  return (
    <Suspense fallback={<Cargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await usuarioConAcceso();
  const plantilla = z.uuid().safeParse(id).success ? await obtenerPlantilla(id, userId) : null;
  if (!plantilla) {
    return (
      <div className="flex min-h-dvh flex-col bg-hoja">
        <EncabezadoPagina seccion="/plantillas" titulo="Plantilla" volverA="/configuracion#plantillas" ancho="max-w-3xl" />
        <main className="mx-auto w-full max-w-3xl px-4 py-10 text-sm text-lapiz sm:px-6">
          <p className="font-medium text-tinta">No encontramos esa plantilla.</p>
          <p className="mt-1">Puede que la hayas borrado o que sea de otra cuenta.</p>
          <Link href="/configuracion#plantillas" className="mt-4 inline-block font-medium text-tapa underline underline-offset-4">Ver todas las plantillas</Link>
        </main>
      </div>
    );
  }
  return <EditorPlantilla key={plantilla.id + plantilla.actualizadaEn} inicial={plantilla} />;
}

function Cargando() {
  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <EncabezadoPagina seccion="/plantillas" titulo="Plantilla" volverA="/configuracion#plantillas" ancho="max-w-3xl" />
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-10 sm:px-6" aria-label="Cargando plantilla">
        <div className="h-48 animate-pulse border-y border-renglon bg-elegido/40" />
        <div className="h-32 animate-pulse border-y border-renglon bg-elegido/40" />
      </div>
    </div>
  );
}
