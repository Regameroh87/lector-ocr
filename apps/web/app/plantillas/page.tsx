import { redirect } from "next/navigation";

// Las plantillas viven en Configuración: esta dirección queda para los links viejos.
export default function PaginaPlantillas() {
  redirect("/configuracion#plantillas");
}
