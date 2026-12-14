"use client";

import { useFormStatus } from "react-dom";
import { Esquina } from "../ui/libreta";

/** Botón de envío que muestra un spinner mientras corre la acción del formulario. */
export function BotonAccion({ children, peligro }: { children: React.ReactNode; peligro?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-tapa disabled:opacity-50 ${
        peligro ? "text-error hover:bg-error/10" : "border border-renglon bg-papel text-tinta hover:bg-elegido"
      }`}
    >
      {pending && <Esquina tam={12} />}
      {children}
    </button>
  );
}
