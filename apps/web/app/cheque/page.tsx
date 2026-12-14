import { redirect } from "next/navigation";

// La pantalla pasó a /cuit (Consultar CUIT); esto mantiene los enlaces viejos.
export default function Cheque() {
  redirect("/cuit");
}
