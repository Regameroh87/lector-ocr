import { StyleSheet } from "react-native";

// Misma paleta que la web (zinc sobre #fbfbfa).
export const c = {
  fondo: "#fbfbfa",
  tarjeta: "#ffffff",
  borde: "#e4e4e7",
  texto: "#18181b",
  suave: "#71717a",
  tenue: "#a1a1aa",
  primario: "#18181b",
  sobrePrimario: "#ffffff",
  ok: "#15803d",
  okFondo: "#dcfce7",
  aviso: "#a16207",
  avisoFondo: "#fef9c3",
  error: "#b91c1c",
  errorFondo: "#fee2e2",
};

export const e = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: c.fondo },
  contenido: { padding: 16, gap: 12 },
  tarjeta: { backgroundColor: c.tarjeta, borderRadius: 12, borderWidth: 1, borderColor: c.borde, padding: 14 },
  titulo: { fontSize: 17, fontWeight: "600", color: c.texto },
  subtitulo: { fontSize: 13, fontWeight: "600", color: c.suave, textTransform: "uppercase", letterSpacing: 0.5 },
  texto: { fontSize: 15, color: c.texto },
  suave: { fontSize: 13, color: c.suave },
  boton: { backgroundColor: c.primario, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  botonTexto: { color: c.sobrePrimario, fontSize: 16, fontWeight: "600" },
  botonSecundario: { backgroundColor: c.tarjeta, borderRadius: 12, paddingVertical: 12, alignItems: "center", borderWidth: 1, borderColor: c.borde },
  botonSecundarioTexto: { color: c.texto, fontSize: 15, fontWeight: "500" },
  fila: { flexDirection: "row", alignItems: "center", gap: 10 },
});

// Libreta del almacén: la pantalla de inicio. Tapa azul de cuaderno, hoja rayada con margen rojo.
export const libreta = {
  tapa: "#1f3a93",
  tapaBorde: "rgba(255,255,255,0.55)",
  sobreTapa: "#ffffff",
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
  renglonAlto: 64,
  margenX: 64,
  // Las fuentes se cargan en el layout raíz; mientras tanto Android usa la del sistema.
  condensada: "RobotoCondensed_700Bold",
  lapizFuente: "Caveat_600SemiBold",
};
