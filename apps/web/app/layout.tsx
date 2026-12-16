import { ViewTransition } from "react";
import type { Metadata } from "next";
import { Roboto, Roboto_Condensed } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { localizacionClerk } from "@/lib/clerk-es";
import { SITIO } from "@/lib/sitio";
import "./globals.css";

// Las mismas fuentes que la app: Roboto para lo que se lee y se copia, Roboto Condensed para rótulos.
const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const robotoCondensed = Roboto_Condensed({
  variable: "--font-roboto-condensed",
  subsets: ["latin"],
  weight: ["700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITIO),
  title: "Papelito",
  description: "Herramientas PDF gratis y lectura de facturas, tickets y remitos argentinos, con verificación en ARCA.",
  applicationName: "Papelito",
  openGraph: { siteName: "Papelito", locale: "es_AR", type: "website" },
  twitter: { card: "summary_large_image" },
};

const apariencia = {
  // Sin el brillo de Clerk en los botones: la libreta es plana.
  layout: { shimmer: false },
  variables: {
    colorPrimary: "#1f3a93",
    colorForeground: "#1c2333",
    colorMutedForeground: "#5f6779",
    colorBackground: "#ffffff",
    colorInput: "#ffffff",
    colorDanger: "#b91c1c",
    colorSuccess: "#1f7a4a",
    colorWarning: "#8a5f00",
    fontFamily: "var(--font-roboto), Roboto, sans-serif",
    borderRadius: "8px",
  },
  // Plano como la libreta: sin sombras ni brillos; el título en condensada, como los rótulos.
  elements: {
    cardBox: { boxShadow: "none", borderRadius: "16px" },
    card: { boxShadow: "none" },
    formButtonPrimary: {
      backgroundImage: "none",
      backgroundColor: "#1f3a93",
      boxShadow: "none",
      borderRadius: "12px",
      fontWeight: 600,
      textTransform: "none" as const,
      "&::before, &::after": { display: "none" },
      "&:hover": { backgroundColor: "#172d78", boxShadow: "none" },
    },
    headerTitle: { fontFamily: "var(--font-roboto-condensed), sans-serif", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: "0.03em", color: "#1f3a93", fontSize: "20px" },
    socialButtonsBlockButton: { boxShadow: "none", borderColor: "#c9d8ee", "&:hover, &:focus": { boxShadow: "none" } },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${roboto.variable} ${robotoCondensed.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <ClerkProvider localization={localizacionClerk} appearance={apariencia} signInUrl="/sign-in" signUpUrl="/sign-up" signInFallbackRedirectUrl="/leer-facturas" signUpFallbackRedirectUrl="/leer-facturas" afterSignOutUrl="/">
          {/* Al pasar de página, la hoja cambia con un fundido corto bajo la tapa quieta (globals.css, "Transiciones"). */}
          <ViewTransition update="hoja" default="none">
            {children}
          </ViewTransition>
        </ClerkProvider>
      </body>
    </html>
  );
}
