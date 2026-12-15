import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { Esquina } from "../ui/libreta";
import { Tapa } from "../ui/Tapa";
import { accesoDe } from "@/lib/auth/acceso";
import { resumenCupo } from "@/lib/cupo";
import { mpConfigurado } from "@/lib/mercadopago";
import { origenPro } from "@/lib/planes";
import Planes from "./Planes";

export const metadata: Metadata = { title: "Papelito Pro · Papelito" };

// Papelito Pro en la web: la misma escena que la hoja de Pro del teléfono (apps/mobile/src/app/planes.tsx).
// Arriba la hoja de regalo, cortada; abajo la hoja nueva. Se paga con Mercado Pago (app/planes/acciones.ts).
export default function PaginaPlanes({ searchParams }: { searchParams: Promise<{ volviste?: string }> }) {
  return (
    <div className="flex min-h-dvh flex-col bg-tapa">
      <Suspense fallback={<Tapa activa="/planes" sesion />}>
        <TapaConAdmin />
      </Suspense>
      <main className="mx-auto w-full max-w-2xl flex-1 pb-10 sm:px-6 sm:pt-6">
        <Suspense fallback={<Cargando />}>
          <Contenido searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function TapaConAdmin() {
  await connection();
  const { userId } = await auth();
  return <Tapa activa="/planes" sesion admin={userId ? (await accesoDe(userId)).admin : false} />;
}

function Cargando() {
  return (
    <div className="flex min-h-64 items-center justify-center gap-2 bg-hoja text-sm text-lapiz">
      <Esquina etiqueta="Cargando" />
      Buscando tu plan…
    </div>
  );
}

async function Contenido({ searchParams }: { searchParams: Promise<{ volviste?: string }> }) {
  await connection();
  const { userId } = await auth();
  if (!userId) return null;
  const [acceso, cupo, user, { volviste }] = await Promise.all([
    accesoDe(userId, { fresco: true }),
    resumenCupo(userId),
    (await clerkClient()).users.getUser(userId),
    searchParams,
  ]);
  const email = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ?? "";

  return (
    <Planes
      plan={cupo.plan}
      origen={origenPro(acceso)}
      regalo={{ total: cupo.regaloTotal, restante: cupo.regaloRestante, pausa: cupo.pausaGratis }}
      proVence={cupo.proVence}
      proWeb={acceso.proWeb}
      regaloVence={acceso.regalo?.vence ?? null}
      email={email}
      volviste={volviste === "1"}
      pagosHabilitados={mpConfigurado()}
    />
  );
}
