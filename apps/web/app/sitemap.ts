import type { MetadataRoute } from "next";
import { HERRAMIENTAS } from "@/lib/herramientas/catalogo";
import { SITIO } from "@/lib/sitio";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITIO}/`, changeFrequency: "monthly", priority: 1 },
    ...HERRAMIENTAS.map((h) => ({ url: `${SITIO}/${h.slug}`, changeFrequency: "monthly" as const, priority: 0.9 })),
    { url: `${SITIO}/sign-up`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITIO}/legal/privacidad`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
