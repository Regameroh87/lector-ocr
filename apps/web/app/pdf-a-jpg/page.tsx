import PaginaHerramienta, { metadataDe } from "@/app/ui/herramienta/PaginaHerramienta";

export const metadata = metadataDe("pdf-a-jpg");

export default function Pagina() {
  return <PaginaHerramienta slug="pdf-a-jpg" />;
}
