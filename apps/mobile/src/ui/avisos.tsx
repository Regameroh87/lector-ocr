import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast, { type ToastConfig, type ToastConfigParams } from "react-native-toast-message";
import { libreta as L } from "@/ui/estilos";
import { Icono, type NombreIcono } from "@/ui/libreta";

// Avisos cortos (toasts) con react-native-toast-message, la misma librería que Gymtrack.
// Son para informar; las decisiones (borrar, unir, salir) van en la hoja de dialogos.tsx.
// En la libreta son una etiqueta blanca con contorno azul, sin sombra: se lee igual sobre la hoja
// que sobre el pie azul (en Acomodar hoja o Revisar, el pie es más alto y el aviso le pasa por encima).

type Tipo = "ok" | "aviso" | "error";

const TONOS: Record<Tipo, { color: string; icono: NombreIcono }> = {
  ok: { color: L.ok, icono: "listo" },
  aviso: { color: L.aviso, icono: "aviso" },
  error: { color: L.error, icono: "cerrar" },
};

function Aviso({ tipo, text1, text2, onPress }: ToastConfigParams<unknown> & { tipo: Tipo }) {
  const t = TONOS[tipo];
  return (
    <View style={{ width: "100%", paddingHorizontal: 16 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="alert"
        accessibilityLabel={[text1, text2].filter(Boolean).join(". ")}
        style={{
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          backgroundColor: L.papel,
          borderRadius: 16,
          borderWidth: 1.5,
          borderColor: L.tapa,
          paddingVertical: 10,
          paddingHorizontal: 14,
        }}
      >
        <Icono nombre={t.icono} color={t.color} />
        <View style={{ flex: 1, gap: 2 }}>
          {!!text1 && <Text style={{ fontSize: 15, fontWeight: "600", color: L.tinta }}>{text1}</Text>}
          {!!text2 && <Text style={{ fontSize: 13, color: L.lapiz }}>{text2}</Text>}
        </View>
      </Pressable>
    </View>
  );
}

export const configAvisos: ToastConfig = {
  ok: (p) => <Aviso {...p} tipo="ok" />,
  aviso: (p) => <Aviso {...p} tipo="aviso" />,
  error: (p) => <Aviso {...p} tipo="error" />,
};

export function avisar(tipo: Tipo, titulo: string, texto?: string) {
  // Que quede en el registro: un aviso de error dura 5 segundos en pantalla.
  if (tipo !== "ok") console.warn(`[aviso ${tipo}] ${titulo}${texto ? ` — ${texto}` : ""}`);
  Toast.show({ type: tipo, text1: titulo, text2: texto, position: "bottom", onPress: () => Toast.hide(), visibilityTime: tipo === "error" ? 5000 : 3500 });
}

/** El lugar donde aparecen los avisos. Va en el layout raíz y también dentro de cada pantalla `modal`: el modal nativo tapa lo que está debajo. */
export function Avisos() {
  // Arriba del pie azul (12 + 56 + 12 dp más el área segura), para no tapar los botones.
  const { bottom } = useSafeAreaInsets();
  return <Toast config={configAvisos} bottomOffset={bottom + 92} />;
}
