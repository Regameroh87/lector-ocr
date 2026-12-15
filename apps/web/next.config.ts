import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // /api/remito saca el texto de los PDF con pdf.js en el servidor: Node lo carga tal cual, sin empaquetarlo.
  serverExternalPackages: ["pdfjs-dist"],
  // La portada estuvo unos días en /herramientas: ahora es "/".
  async redirects() {
    return [{ source: "/herramientas", destination: "/", permanent: true }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
