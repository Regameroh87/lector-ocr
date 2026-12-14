import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import Ingreso, { IngresoCargando } from "../../ui/Ingreso";

export const metadata: Metadata = { title: "Crear cuenta · Papelito" };

export default function Page() {
  return (
    <Ingreso>
      {/* El componente lee la URL: se renderiza en el request, no en el build. */}
      <Suspense fallback={<IngresoCargando />}>
        <SignUp />
      </Suspense>
    </Ingreso>
  );
}
