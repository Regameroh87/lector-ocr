import type { MetadataRoute } from "next";
import { SITIO } from "@/lib/sitio";

// Google puede leer la portada, las herramientas PDF y las páginas legales; lo que pide sesión y la API no.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/leer-facturas", "/admin", "/configuracion", "/plantillas", "/cuit", "/planes", "/sin-acceso"] },
    sitemap: `${SITIO}/sitemap.xml`,
    host: SITIO,
  };
}
