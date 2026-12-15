"use client";

// Soltar archivos en cualquier parte de la ventana: la tapa cubre la hoja con la raya punteada, como en la app.
import { useState } from "react";
import { Upload } from "lucide-react";

export function useArrastre(onSoltar: (archivos: FileList) => void) {
  const [encima, setEncima] = useState(false);
  return {
    encima,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setEncima(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setEncima(false);
      },
      onDrop: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setEncima(false);
        if (e.dataTransfer.files.length) onSoltar(e.dataTransfer.files);
      },
    },
  };
}

export function CapaSoltar({ texto, detalle }: { texto: string; detalle: string }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-tapa/92 p-4">
      <div className="flex size-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-tapa-borde text-white">
        <Upload className="size-8" aria-hidden />
        <p className="font-cond text-3xl font-bold tracking-[0.03em] uppercase">{texto}</p>
        <p className="text-sm text-tapa-clara">{detalle}</p>
      </div>
    </div>
  );
}
