import { ActivityIndicator, Text, View } from "react-native";
import type { Documento } from "@/lib/almacen";
import { c } from "./estilos";

const ESTILOS = {
  escaneado: { txt: "Sin leer", fondo: "#f4f4f5", color: c.suave },
  pendiente: { txt: "En cola", fondo: "#f4f4f5", color: c.suave },
  procesando: { txt: "Leyendo", fondo: "#f4f4f5", color: c.suave },
  listo: { txt: "Listo", fondo: c.okFondo, color: c.ok },
  error: { txt: "Error", fondo: c.errorFondo, color: c.error },
} as const;

export function EstadoChip({ doc }: { doc: Documento }) {
  let est: { txt: string; fondo: string; color: string } = ESTILOS[doc.estado];
  if (doc.estado === "listo" && doc.resultado?.advertencias.some((a) => a.nivel === "error")) {
    est = { txt: "Revisar", fondo: c.avisoFondo, color: c.aviso };
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: est.fondo, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      {doc.estado === "procesando" && <ActivityIndicator size="small" color={est.color} style={{ transform: [{ scale: 0.7 }] }} />}
      <Text style={{ fontSize: 12, fontWeight: "600", color: est.color }}>{est.txt}</Text>
    </View>
  );
}
