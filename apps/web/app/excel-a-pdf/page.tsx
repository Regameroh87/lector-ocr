import PaginaHerramienta, { metadataDe } from "@/app/ui/herramienta/PaginaHerramienta";

export const metadata = metadataDe("excel-a-pdf");

export default function Pagina() {
  return <PaginaHerramienta slug="excel-a-pdf" />;
}
