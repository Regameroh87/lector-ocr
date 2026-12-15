import PaginaHerramienta, { metadataDe } from "@/app/ui/herramienta/PaginaHerramienta";

export const metadata = metadataDe("comprimir-pdf");

export default function Pagina() {
  return <PaginaHerramienta slug="comprimir-pdf" />;
}
