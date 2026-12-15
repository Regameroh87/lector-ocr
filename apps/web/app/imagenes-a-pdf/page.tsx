import PaginaHerramienta, { metadataDe } from "@/app/ui/herramienta/PaginaHerramienta";

export const metadata = metadataDe("imagenes-a-pdf");

export default function Pagina() {
  return <PaginaHerramienta slug="imagenes-a-pdf" />;
}
