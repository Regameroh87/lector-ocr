import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// La imagen al compartir el link (WhatsApp, redes): la tapa azul con la hoja rayada y su margen rojo.
export const alt = "Papelito: herramientas PDF gratis y lectura de facturas";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Imagen() {
  // Roboto Condensed 700 (OFL, de @fontsource): ImageResponse no lee woff2 ni fuentes variables.
  const condensada = await readFile(join(process.cwd(), "assets/roboto-condensed-700.woff"));
  const herramientas = ["Unir PDF", "Separar PDF", "Comprimir PDF", "Word y Excel a PDF"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#1f3a93", padding: 56, fontFamily: "Roboto Condensed" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, color: "#ffffff", fontSize: 46, fontWeight: 700 }}>
          <svg width="56" height="56" viewBox="0 0 32 32">
            <path d="M2.5 17.5h27l-5.5 9H8z" fill="#f6f8fb" />
            <path d="M7 17v10" stroke="#d6453b" strokeWidth={1.4} />
            <path d="M9.5 17.5 16 4.5l6.5 13z" fill="#dbe4ff" />
          </svg>
          Papelito
        </div>
        <div
          style={{
            marginTop: 36,
            flex: 1,
            display: "flex",
            flexDirection: "column",
            position: "relative",
            borderRadius: 20,
            padding: "40px 48px 0 112px",
            backgroundColor: "#f6f8fb",
            backgroundImage: "repeating-linear-gradient(to bottom, transparent 0, transparent 63px, #c9d8ee 63px, #c9d8ee 64px)",
          }}
        >
          <div style={{ position: "absolute", left: 80, top: 0, bottom: 0, width: 3, background: "#d6453b" }} />
          <div style={{ fontSize: 64, fontWeight: 700, color: "#1f3a93", lineHeight: 1.05, letterSpacing: 1 }}>HERRAMIENTAS PDF GRATIS</div>
          <div style={{ marginTop: 20, fontSize: 30, color: "#1c2333" }}>Sin cuenta y sin subir tus archivos.</div>
          <div style={{ marginTop: 28, display: "flex", gap: 14 }}>
            {herramientas.map((h) => (
              <div key={h} style={{ display: "flex", padding: "10px 20px", borderRadius: 999, border: "2px solid #c9d8ee", background: "#ffffff", fontSize: 24, color: "#5f6779" }}>
                {h}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Roboto Condensed", data: condensada, weight: 700, style: "normal" }] },
  );
}
