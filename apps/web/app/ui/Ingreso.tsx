import { MarcaBarquito } from "./libreta";

/** Ingreso y registro: la tapa azul de punta a punta, como el arranque de la app, con el formulario de Clerk encima. */
export default function Ingreso({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 bg-tapa px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center text-white">
        <MarcaBarquito tam={56} />
        <p className="font-cond text-4xl font-bold">Papelito</p>
        <p className="max-w-xs text-[15px] text-tapa-clara">Los comprobantes de tus proveedores, leídos y listos para el contador.</p>
      </div>
      {children}
    </main>
  );
}

export function IngresoCargando() {
  return <div className="h-[420px] w-full max-w-[400px] animate-pulse rounded-2xl bg-white/10" />;
}
