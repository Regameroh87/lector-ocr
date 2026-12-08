// Tokens de "La libreta del almacén" (DESIGN.md). Todas las pantallas sacan sus colores de acá.
// La paleta zinc anterior (`c` / `e`) se sacó cuando la última pantalla pasó a la libreta.

// Tapa azul de cuaderno, hoja rayada con margen rojo.
export const libreta = {
  tapa: "#1f3a93",
  tapaBorde: "rgba(255,255,255,0.55)",
  sobreTapa: "#ffffff",
  // Una hoja suelta (miniaturas, menús) apoyada sobre la libreta.
  papel: "#ffffff",
  sobreTapaSuave: "#dbe4ff",
  seleccionado: "#e8eefa",
  hoja: "#f6f8fb",
  renglon: "#c9d8ee",
  margen: "#d6453b",
  tinta: "#1c2333",
  // Lápiz y ámbar llegan a 4,5:1 también sobre un renglón seleccionado (texto de 12-13 dp).
  lapiz: "#5f6779",
  ok: "#1f7a4a",
  aviso: "#8a5f00",
  error: "#b91c1c",
  // Las esquinas del visor de Controlar sobre la imagen oscurecida de la cámara: el verde y el rojo de
  // la hoja no se ven sobre oscuro, estos sí.
  okSobreCamara: "#4ade80",
  errorSobreCamara: "#f87171",
  renglonAlto: 64,
  margenX: 64,
  // Las fuentes se cargan en el layout raíz; mientras tanto Android usa la del sistema.
  condensada: "RobotoCondensed_700Bold",
  lapizFuente: "Caveat_600SemiBold",
};
