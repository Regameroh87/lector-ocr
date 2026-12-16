import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Rotulo, claseBoton } from "../ui/libreta";
import { usuarioConAcceso } from "@/lib/auth/acceso";
import { listarPlantillas } from "@/lib/db/plantillas";
import { nombreTipo } from "@/lib/plantillas";

// Las plantillas de la cuenta, como renglones, para la sección "Plantillas" de Configuración.
// Va dentro de una sección que ya trae la raya de arriba: la lista solo cierra con la de abajo.

const botonNueva = claseBoton("principal");

export function BotonNuevaPlantilla({ texto = "Nueva plantilla" }: { texto?: string }) {
  return (
    <Link href="/plantillas/nueva" className={botonNueva}>
      <Plus className="size-4" aria-hidden />
      {texto}
    </Link>
  );
}

export default async function ListaPlantillas() {
  const { userId } = await usuarioConAcceso();
  const lista = await listarPlantillas(userId);

  if (!lista.length) {
    return (
      <div className="pb-2">
        <Rotulo como="p" className="text-lg">Todavía no hay plantillas</Rotulo>
        <p className="mt-1 max-w-md text-sm text-lapiz">Mientras no elijas una, se leen los datos fijos y el Excel sale con las columnas de siempre.</p>
        <div className="mt-5">
          <BotonNuevaPlantilla texto="Crear la primera" />
        </div>
      </div>
    );
  }

  return (
    <>
      <ul className="-mt-4 divide-y divide-renglon border-b border-renglon">
        {lista.map((p) => (
          <li key={p.id}>
            <Link
              href={`/plantillas/${p.id}`}
              className="flex min-h-16 items-center gap-3 px-3 py-2.5 hover:bg-elegido focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tapa"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-tinta">{p.nombre}</p>
                <p className="mt-0.5 truncate text-[13px] text-lapiz">
                  {nombreTipo(p.tipoDocumento)}
                  {" · "}
                  {p.campos.length ? `${p.campos.length} ${p.campos.length === 1 ? "campo" : "campos"}: ${p.campos.map((c) => c.nombre).join(", ")}` : "sin campos extra"}
                </p>
              </div>
              {p.cuitsEmisor.length > 0 && (
                <span className="hidden shrink-0 text-xs font-medium text-tapa sm:inline-flex" title={p.cuitsEmisor.join(", ")}>
                  Automática · {p.cuitsEmisor.length} CUIT{p.cuitsEmisor.length > 1 ? "s" : ""}
                </span>
              )}
              <ChevronRight className="size-4 shrink-0 text-tapa" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <BotonNuevaPlantilla />
      </div>
    </>
  );
}

export function CargandoPlantillas() {
  return <div className="-mt-4 h-48 animate-pulse border-b border-renglon bg-elegido/40" aria-label="Cargando plantillas" />;
}
