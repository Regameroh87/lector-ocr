"use client";

import { useEffect, useRef } from "react";

/** En el teléfono las secciones de la tapa scrollean de costado: trae a la vista la de esta pantalla. */
export default function MostrarSeccionActiva() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    ref.current?.parentElement?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);
  return <span ref={ref} hidden />;
}
