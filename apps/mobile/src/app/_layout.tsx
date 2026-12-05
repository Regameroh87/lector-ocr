import { ClerkProvider } from "@clerk/expo";
import { useAuthViewState } from "@clerk/expo/native-components";
import { tokenCache } from "@clerk/expo/token-cache";
import { Caveat_600SemiBold } from "@expo-google-fonts/caveat";
import { RobotoCondensed_700Bold, useFonts } from "@expo-google-fonts/roboto-condensed";
import { Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { Actualizador } from "@/ui/Actualizador";
import { Avisos } from "@/ui/avisos";
import { c } from "@/ui/estilos";

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!;
if (!publishableKey) throw new Error("Falta EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY en .env.local");

function Rutas() {
  const { isLoaded, isAuthFlowComplete } = useAuthViewState();
  if (!isLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: c.fondo }}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: c.fondo }, headerTintColor: c.texto, headerBackButtonDisplayMode: "minimal" }}>
      <Stack.Protected guard={isAuthFlowComplete}>
        <Stack.Screen name="index" options={{ title: "Papelito", headerShown: false, gestureEnabled: false, statusBarStyle: "light" }} />
        <Stack.Screen name="documento/[id]" options={{ title: "Documento" }} />
        <Stack.Screen name="controlar/[id]" options={{ title: "Controlar mercadería" }} />
      </Stack.Protected>
      <Stack.Protected guard={!isAuthFlowComplete}>
        <Stack.Screen name="ingresar" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  // Fuentes de la libreta. No se espera a que carguen: mientras tanto se ve la del sistema.
  useFonts({ RobotoCondensed_700Bold, Caveat_600SemiBold });
  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <Rutas />
      <Avisos />
      <Actualizador />
    </ClerkProvider>
  );
}
