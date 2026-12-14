import type { Metadata } from "next";
import EncabezadoPagina from "../ui/EncabezadoPagina";
import ConsultaCheque from "./ConsultaCheque";

export const metadata: Metadata = { title: "Consultar cheque · Papelito" };

export default function PaginaCheque() {
  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <EncabezadoPagina seccion="/cheque" titulo="Consultar cheque" ancho="max-w-2xl" />
      <ConsultaCheque />
    </div>
  );
}
