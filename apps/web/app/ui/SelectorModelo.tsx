"use client";

import type { ModeloConfig } from "@/lib/models";
import { claseCampo } from "./libreta";

const precio = (n?: number) => (n === undefined ? "?" : n.toLocaleString("es-AR", { maximumFractionDigits: 3 }));

export default function SelectorModelo({ modelos, valor, onChange, className = "", id, ...rest }: {
  modelos: ModeloConfig[];
  valor: string;
  onChange: (id: string) => void;
  className?: string;
  id?: string;
  "aria-label"?: string;
}) {
  return (
    <select
      id={id}
      value={valor}
      onChange={(e) => onChange(e.target.value)}
      title="Precio en US$ por millón de tokens (entrada / salida)"
      aria-label={rest["aria-label"]}
      className={`${claseCampo} ${className}`}
    >
      <optgroup label="Pagos">
        {modelos.filter((m) => !m.gratis).map((m) => (
          <option key={m.id} value={m.id}>
            {m.label} · US$ {precio(m.precio?.input)} / {precio(m.precio?.output)}
          </option>
        ))}
      </optgroup>
      <optgroup label="Gratis">
        {modelos.filter((m) => m.gratis).map((m) => (
          <option key={m.id} value={m.id}>{m.label}</option>
        ))}
      </optgroup>
    </select>
  );
}
