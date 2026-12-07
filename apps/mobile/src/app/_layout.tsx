import { ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { Caveat_600SemiBold } from "@expo-google-fonts/caveat";
import { MaterialSymbols_400Regular } from "@expo-google-fonts/material-symbols/400Regular";
import { RobotoCondensed_700Bold, useFonts } from "@expo-google-fonts/roboto-condensed";
import { Stack } from "expo-router";
import { ShareIntentProvider } from "expo-share-intent";
import { View } from "react-native";
import { Actualizador } from "@/ui/Actualizador";
import { Avisos } from "@/ui/avisos";
import { Dialogos } from "@/ui/dialogos";
import { PantallaPrendida } from "@/ui/PantallaPrendida";
import { libreta as L } from "@/ui/estilos";
import { encabezadoTapa } from "@/ui/libreta";
import { Avion, Barquito } from "@/ui/origami";

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!;
if (!publishableKey) throw new Error("Falta EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY en .env.local");

// Se usa sin cuenta: escanear, importar, compartir e imprimir andan solos.
// La cuenta se pide (pantalla "ingresar") al leer datos, exportar o separar con el servidor.
function Rutas({ fuentesListas }: { fuentesListas: boolean }) {
  const { isLoaded } = useAuth();
  // Sin la fuente de íconos, los botones que son solo un ícono (✓, menú, −/+, linterna) se verían como cuadraditos.
  if (!isLoaded || !fuentesListas) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: L.tapa }}>
        <Barquito />
      </View>
    );
  }
  return (
    <Stack screenOptions={encabezadoTapa}>
      <Stack.Screen name="index" options={{ title: "Papelito", headerShown: false, gestureEnabled: false, statusBarStyle: "light" }} />
      <Stack.Screen name="documento/[id]" options={{ title: "Documento" }} />
      <Stack.Screen name="controlar/[id]" options={{ title: "Controlar mercadería" }} />
      <Stack.Screen name="revisar" options={{ title: "Revisar hojas" }} />
      <Stack.Screen name="hoja" options={{ title: "Acomodar hoja" }} />
      <Stack.Screen name="ingresar" options={{ headerShown: false, presentation: "modal" }} />
    </Stack>
  );
}

export default function RootLayout() {
  // Fuentes de la libreta: vienen en el paquete y cargan enseguida. Si alguna falla, se sigue con la del sistema.
  const [cargadas, error] = useFonts({ RobotoCondensed_700Bold, Caveat_600SemiBold, MaterialSymbols_400Regular });
  return (
    <ShareIntentProvider>
      <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
        <Rutas fuentesListas={cargadas || !!error} />
        <Dialogos />
        <Avisos />
        <Avion />
        <Actualizador />
        <PantallaPrendida />
      </ClerkProvider>
    </ShareIntentProvider>
  );
}
