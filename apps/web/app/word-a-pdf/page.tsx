import PaginaHerramienta, { metadataDe } from "@/app/ui/herramienta/PaginaHerramienta";

export const metadata = metadataDe("word-a-pdf");

export default function Pagina() {
  return <PaginaHerramienta slug="word-a-pdf" />;
}
