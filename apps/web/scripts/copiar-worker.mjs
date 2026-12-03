// postinstall: copia el worker de pdf.js a public/ (se sirve como /pdf.worker.min.mjs).
// Crea public/ si no existe: en un clon limpio puede no estar, porque git no guarda carpetas vacías.
// En el monorepo pdfjs-dist puede quedar en el node_modules de la raíz: se busca con require.resolve.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
mkdirSync("public", { recursive: true });
copyFileSync(require.resolve("pdfjs-dist/build/pdf.worker.min.mjs"), "public/pdf.worker.min.mjs");
