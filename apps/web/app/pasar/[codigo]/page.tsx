import type { Metadata } from "next";
import { Suspense } from "react";
import MandarALaCompu from "./MandarALaCompu";

// La página que abre el teléfono al escanear el QR de "Usar el teléfono". Pública y fuera de Google.
export const metadata: Metadata = {
  title: "Mandar archivos a la compu · Papelito",
  robots: { index: false, follow: false },
};

export default function Pagina() {
  return (
    <Suspense>
      <MandarALaCompu />
    </Suspense>
  );
}
