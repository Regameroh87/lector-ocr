import type { Metadata } from "next";
import { Suspense } from "react";
import EncabezadoPagina from "../ui/EncabezadoPagina";
import { MODELOS, modeloPorDefecto } from "@/lib/models";
import Configuracion from "./Configuracion";
import ListaPlantillas, { CargandoPlantillas } from "../plantillas/ListaPlantillas";

export const metadata: Metadata = { title: "Configuración · Papelito" };

export default function PaginaConfiguracion() {
  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <EncabezadoPagina seccion="/configuracion" titulo="Configuración" />
      <Configuracion
        modelos={MODELOS}
        modeloPorDefecto={modeloPorDefecto()}
        plantillas={
          <Suspense fallback={<CargandoPlantillas />}>
            <ListaPlantillas />
          </Suspense>
        }
      />
    </div>
  );
}
