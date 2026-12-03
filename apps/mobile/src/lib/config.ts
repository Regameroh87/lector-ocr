// URL de la app web (apps/web). En el simulador de iOS, localhost apunta a la Mac.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

// Modelo de visión (tiene que estar en apps/web/lib/models.ts).
export const MODELO = process.env.EXPO_PUBLIC_MODELO ?? "openai/gpt-6-luna";

// /api/extract acepta hasta 5 páginas por documento y /api/segmentar hasta 20 por pedido.
export const MAX_PAGINAS_EXTRAER = 5;
export const MAX_PAGINAS_SEGMENTAR = 20;
