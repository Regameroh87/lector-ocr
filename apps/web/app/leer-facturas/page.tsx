import { MODELOS, modeloPorDefecto } from "@/lib/models";
import type { Metadata } from "next";
import App from "../ui/App";

export const metadata: Metadata = { title: "Leer facturas · Papelito" };

export default function LeerFacturas() {
  return <App modelos={MODELOS} modeloInicial={modeloPorDefecto()} />;
}
