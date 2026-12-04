import { Pressable, Text, View } from "react-native";
import Toast, { type ToastConfig, type ToastConfigParams } from "react-native-toast-message";
import { c } from "@/ui/estilos";

// Avisos cortos (toasts) con react-native-toast-message, la misma librería que Gymtrack.
// Son para informar; las decisiones (borrar, cerrar sesión) siguen siendo Alert.alert.

type Tipo = "ok" | "aviso" | "error";

const TONOS: Record<Tipo, { color: string; fondo: string; signo: string }> = {
  ok: { color: c.ok, fondo: c.okFondo, signo: "✓" },
  aviso: { color: c.aviso, fondo: c.avisoFondo, signo: "!" },
  error: { color: c.error, fondo: c.errorFondo, signo: "×" },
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
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          backgroundColor: c.tarjeta,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: c.borde,
          paddingVertical: 12,
          paddingHorizontal: 14,
          boxShadow: "0 6px 16px rgba(24, 24, 27, 0.12)",
        }}
      >
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.fondo, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.color, fontSize: 16, fontWeight: "700" }}>{t.signo}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {!!text1 && <Text style={{ fontSize: 15, fontWeight: "600", color: c.texto }}>{text1}</Text>}
          {!!text2 && <Text style={{ fontSize: 13, color: c.suave }}>{text2}</Text>}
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
  Toast.show({ type: tipo, text1: titulo, text2: texto, position: "bottom", visibilityTime: tipo === "error" ? 5000 : 3500 });
}

/** El lugar donde aparecen los avisos. Va en el layout raíz y también dentro de cada pantalla `modal`: el modal nativo tapa lo que está debajo. */
export function Avisos() {
  return <Toast config={configAvisos} />;
}
