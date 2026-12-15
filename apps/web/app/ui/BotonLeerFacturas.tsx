"use client";

// El botón de la sección de facturas de la portada: con sesión sube al renglón «Leer documento con IA» (las
// facturas se cargan solo ahí); sin sesión, a crear la cuenta.
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { claseBotonTapa } from "./libreta";

export function BotonLeerFacturas() {
  const { isSignedIn } = useAuth();
  return (
    <Link href={isSignedIn ? "/#leer-factura" : "/sign-up"} className={claseBotonTapa("principal", "h-12 rounded-2xl px-6 text-base")}>
      {isSignedIn ? "Leer facturas" : "Crear cuenta gratis"}
    </Link>
  );
}
