"use client";

// El botón de la sección de facturas de la portada: con sesión va directo a leer; sin sesión, a crear la cuenta
// (después del registro, Clerk la lleva a /leer-facturas).
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { claseBotonTapa } from "./libreta";

export function BotonLeerFacturas() {
  const { isSignedIn } = useAuth();
  return (
    <Link href={isSignedIn ? "/leer-facturas" : "/sign-up"} className={claseBotonTapa("principal", "h-12 rounded-2xl px-6 text-base")}>
      {isSignedIn ? "Leer facturas" : "Crear cuenta gratis"}
    </Link>
  );
}
