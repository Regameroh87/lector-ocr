import type { Metadata } from "next";
import { SignOutButton } from "@clerk/nextjs";
import { ShieldAlert } from "lucide-react";
import { MarcaBarquito, claseBoton } from "../ui/libreta";

export const metadata: Metadata = { title: "Sin acceso · Papelito" };

export default function SinAcceso() {
  return (
    <main className="flex flex-1 flex-col bg-tapa">
      <div className="flex h-16 items-center gap-2.5 px-6 text-white">
        <MarcaBarquito />
        <span className="font-cond text-2xl font-bold">Papelito</span>
      </div>
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl bg-papel p-6 text-sm sm:p-8">
          <ShieldAlert className="size-6 text-aviso" aria-hidden />
          <h1 className="mt-3 font-cond text-xl font-bold uppercase tracking-[0.03em] text-tapa">Tu cuenta no tiene acceso</h1>
          <p className="mt-1.5 text-lapiz">Un administrador le quitó el acceso a esta cuenta. Podés salir y entrar con otra.</p>
          <SignOutButton>
            <button className={claseBoton("principal", "mt-6 w-full")}>Salir y entrar con otra cuenta</button>
          </SignOutButton>
        </div>
      </div>
    </main>
  );
}
