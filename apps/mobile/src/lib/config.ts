// URL de la app web (apps/web). Para usar la web local desde el simulador de iOS: EXPO_PUBLIC_API_URL=http://localhost:3000.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://lector-ocr.vercel.app").replace(/\/$/, "");

// Modelo de visión (tiene que estar en apps/web/lib/models.ts).
export const MODELO = process.env.EXPO_PUBLIC_MODELO ?? "openai/gpt-6-luna";

// /api/extract acepta hasta 5 páginas por documento y /api/segmentar hasta 20 por pedido.
export const MAX_PAGINAS_EXTRAER = 5;
export const MAX_PAGINAS_SEGMENTAR = 20;
