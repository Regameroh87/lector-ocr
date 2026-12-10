"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/** Botón de envío que muestra un spinner mientras corre la acción del formulario. */
export function BotonAccion({ children, peligro }: { children: React.ReactNode; peligro?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-zinc-900 disabled:opacity-50 ${
        peligro ? "text-red-700 hover:bg-red-50" : "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50"
      }`}
    >
      {pending && <Loader2 className="size-3 animate-spin" />}
      {children}
    </button>
  );
}
