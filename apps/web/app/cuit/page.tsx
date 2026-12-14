import type { Metadata } from "next";
import EncabezadoPagina from "../ui/EncabezadoPagina";
import ConsultaCuit from "./ConsultaCuit";

export const metadata: Metadata = { title: "Consultar CUIT · Papelito" };

export default function PaginaCuit() {
  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <EncabezadoPagina seccion="/cuit" titulo="Consultar CUIT" ancho="max-w-2xl" />
      <ConsultaCuit />
    </div>
  );
}
