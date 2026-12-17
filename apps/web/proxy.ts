import { NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { usuarioPermitido } from "@/lib/auth/acceso";
import { HERRAMIENTAS as HERRAMIENTAS_PDF } from "@/lib/herramientas/catalogo";

// Toda la app requiere sesión de Clerk; quien fue bloqueado desde /admin queda afuera.
// Registro e ingreso son públicos; /sin-acceso es para quien inició sesión pero está bloqueado.
// Los webhooks no traen sesión: RevenueCat se valida con su header (REVENUECAT_WEBHOOK_AUTH) y
// Mercado Pago y Clerk con su firma (MP_WEBHOOK_SECRET, CLERK_WEBHOOK_SIGNING_SECRET).
// /legal (privacidad y eliminar cuenta) la piden las tiendas abierta, sin iniciar sesión.
// La portada ("/") y las herramientas PDF gratis son públicas (y las ve Google): todo pasa en el navegador.
// Leer facturas (/leer-facturas) pide sesión.
const HERRAMIENTAS = HERRAMIENTAS_PDF.map((h) => `/${h.slug}`);
const esPublica = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/revenuecat",
  "/api/mercadopago",
  "/api/clerk",
  "/legal(.*)",
  // "Usar el teléfono": la página que abre el teléfono y su API (sin cuenta, como las herramientas).
  "/pasar(.*)",
  "/api/pasar(.*)",
  "/",
  ...HERRAMIENTAS,
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image(.*)",
]);
const esSinAcceso = createRouteMatcher(["/sin-acceso"]);

export default clerkMiddleware(async (auth, req) => {
  if (esPublica(req)) return;
  const esApi = req.nextUrl.pathname.startsWith("/api/");
  const { userId, redirectToSignIn } = await auth();
  if (!userId) {
    return esApi ? NextResponse.json({ error: "Sesión vencida: volvé a iniciar sesión" }, { status: 401 }) : redirectToSignIn();
  }
  if (esSinAcceso(req)) return;
  if (!(await usuarioPermitido(userId))) {
    return esApi
      ? NextResponse.json({ error: "Tu cuenta no tiene acceso a esta app" }, { status: 403 })
      : NextResponse.redirect(new URL("/sin-acceso", req.url));
  }
}, { signInUrl: "/sign-in", signUpUrl: "/sign-up" });

export const config = {
  matcher: [
    // Todo menos los internos de Next y archivos estáticos
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|mjs|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // La API siempre
    "/(api|trpc)(.*)",
  ],
};
