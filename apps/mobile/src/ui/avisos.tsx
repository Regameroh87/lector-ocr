import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast, { type ToastConfig, type ToastConfigParams } from "react-native-toast-message";
import { libreta as L } from "@/ui/estilos";
import { Icono, type NombreIcono } from "@/ui/libreta";

// Avisos cortos (toasts) con react-native-toast-message, la misma librería que Gymtrack.
// Son para informar; las decisiones (borrar, unir, salir) van en la hoja de dialogos.tsx.
// En la libreta son una etiqueta blanca con contorno azul, sin sombra: se lee igual sobre la hoja
// que sobre el pie azul (en Acomodar hoja o eligiendo hojas, el pie es más alto y el aviso le pasa por encima).

type Tipo = "ok" | "aviso" | "error";

const TONOS: Record<Tipo, { color: string; icono: NombreIcono }> = {
  ok: { color: L.ok, icono: "listo" },
  aviso: { color: L.aviso, icono: "aviso" },
  error: { color: L.error, icono: "cerrar" },
};

/** Un botón dentro del aviso, para volver atrás algo que recién se hizo ("Deshacer"). */
export interface AccionAviso {
  texto: string;
  onPress: () => void;
}

function Aviso({ tipo, text1, text2, onPress, props }: ToastConfigParams<{ accion?: AccionAviso }> & { tipo: Tipo }) {
  const t = TONOS[tipo];
  const accion = props?.accion;
  const etiqueta = [text1, text2].filter(Boolean).join(". ");
  return (
    <View style={{ width: "100%", paddingHorizontal: 16 }}>
      <Pressable
        onPress={onPress}
        // Con un botón adentro, el lector de pantalla del iPhone tomaba todo el aviso como una sola cosa
        // y no dejaba llegar al botón: ahí se leen por separado el texto y el botón.
        accessible={!accion}
        accessibilityRole="alert"
        accessibilityLabel={etiqueta}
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
        <View style={{ flex: 1, gap: 2 }} accessible={!!accion} accessibilityRole={accion ? "alert" : undefined} accessibilityLabel={accion ? etiqueta : undefined}>
          {!!text1 && <Text style={{ fontSize: 15, fontWeight: "600", color: L.tinta }}>{text1}</Text>}
          {!!text2 && <Text style={{ fontSize: 13, color: L.lapiz }}>{text2}</Text>}
        </View>
        {accion && (
          <Pressable
            onPress={() => {
              Toast.hide();
              accion.onPress();
            }}
            accessibilityRole="button"
            hitSlop={4}
            style={({ pressed }) => ({ minHeight: 48, minWidth: 48, justifyContent: "center", paddingHorizontal: 8, marginRight: -6, opacity: pressed ? 0.7 : 1 })}
          >
            <Text style={{ fontSize: 15, fontWeight: "600", color: L.tapa }}>{accion.texto}</Text>
          </Pressable>
        )}
      </Pressable>
    </View>
  );
}

export const configAvisos: ToastConfig = {
  ok: (p) => <Aviso {...p} tipo="ok" />,
  aviso: (p) => <Aviso {...p} tipo="aviso" />,
  error: (p) => <Aviso {...p} tipo="error" />,
};

export function avisar(tipo: Tipo, titulo: string, texto?: string, accion?: AccionAviso) {
  // Que quede en el registro: un aviso de error dura 5 segundos en pantalla; uno con botón, también.
  if (tipo !== "ok") console.warn(`[aviso ${tipo}] ${titulo}${texto ? ` — ${texto}` : ""}`);
  Toast.show({ type: tipo, text1: titulo, text2: texto, position: "bottom", onPress: () => Toast.hide(), visibilityTime: tipo === "error" || accion ? 5000 : 3500, props: { accion } });
}

/** El lugar donde aparecen los avisos. Va en el layout raíz y también dentro de cada pantalla `modal`: el modal nativo tapa lo que está debajo. */
export function Avisos() {
  // Arriba del pie azul (12 + 56 + 12 dp más el área segura), para no tapar los botones.
  const { bottom } = useSafeAreaInsets();
  return <Toast config={configAvisos} bottomOffset={bottom + 92} />;
}
