import { ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { Caveat_600SemiBold } from "@expo-google-fonts/caveat";
import { MaterialSymbols_400Regular } from "@expo-google-fonts/material-symbols/400Regular";
import { RobotoCondensed_700Bold, useFonts } from "@expo-google-fonts/roboto-condensed";
import { Stack } from "expo-router";
import { ShareIntentProvider } from "expo-share-intent";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { limpiarPapelera } from "@/lib/almacen";
import { alFallarGuardado } from "@/lib/indice";
import { SesionCobros } from "@/lib/cobros";
import { Actualizador } from "@/ui/Actualizador";
import { avisar, Avisos } from "@/ui/avisos";
import { ColaCaja } from "@/ui/ColaCaja";
import { Dialogos } from "@/ui/dialogos";
import { PantallaPrendida } from "@/ui/PantallaPrendida";
import { libreta as L } from "@/ui/estilos";
import { encabezadoTapa } from "@/ui/libreta";
import { Avion, Barquito } from "@/ui/origami";

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!;
if (!publishableKey) throw new Error("Falta EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY en .env.local");

// El widget de Caja abre lectorocr://grabar: el inicio queda abajo, así "atrás" vuelve ahí en vez de salir.
export const unstable_settings = { anchor: "index" };

// La pila de papeles del splash queda hasta que la app está lista y se pasa directo al inicio.
// Va afuera del componente: adentro llegaría tarde y el splash ya se habría ido.
SplashScreen.preventAutoHideAsync();

/** Si la cuenta o las fuentes tardan más que esto (p. ej. sin señal), se saca el splash y se ve el barquito. */
const ESPERA_SPLASH_MS = 1000;

// Se usa sin cuenta: escanear, importar, compartir e imprimir andan solos.
// La cuenta se pide (pantalla "ingresar") al leer datos, exportar o separar con el servidor.
function Rutas({ fuentesListas }: { fuentesListas: boolean }) {
  const { isLoaded } = useAuth();
  // Sin la fuente de íconos, los botones que son solo un ícono (✓, menú, −/+, linterna) se verían como cuadraditos.
  const listo = isLoaded && fuentesListas;
  const [tarde, setTarde] = useState(false);
  useEffect(() => {
    if (listo) return;
    const id = setTimeout(() => setTarde(true), ESPERA_SPLASH_MS);
    return () => clearTimeout(id);
  }, [listo]);
  useEffect(() => {
    if (listo || tarde) SplashScreen.hideAsync();
  }, [listo, tarde]);

  if (!listo) {
    // Normalmente no se ve: el splash la tapa. Si tarda, la tapa azul con el barquito como "cargando".
    return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: L.tapa }}>{tarde && <Barquito />}</View>;
  }
  return (
    <Stack screenOptions={encabezadoTapa}>
      <Stack.Screen name="index" options={{ title: "Papelito", headerShown: false, gestureEnabled: false, statusBarStyle: "light" }} />
      <Stack.Screen name="documento/[id]" options={{ title: "Documento" }} />
      <Stack.Screen name="datos/[id]" options={{ title: "Datos" }} />
      <Stack.Screen name="controlar/[id]" options={{ title: "Controlar mercadería" }} />
      <Stack.Screen name="escanear" options={{ title: "Escanear", headerShown: false, statusBarStyle: "light" }} />
      <Stack.Screen name="hoja" options={{ title: "Acomodar hoja" }} />
      <Stack.Screen name="enviar" options={{ title: "Enviar a la compu", statusBarStyle: "light" }} />
      <Stack.Screen name="papelera" options={{ title: "Papelera", statusBarStyle: "light" }} />
      <Stack.Screen name="caja" options={{ title: "Caja" }} />
      <Stack.Screen name="grabar" options={{ title: "Anotar en Caja" }} />
      <Stack.Screen name="movimiento/[id]" options={{ title: "Corregir" }} />
      <Stack.Screen name="caja-papelera" options={{ title: "Papelera de Caja" }} />
      <Stack.Screen name="ingresar" options={{ headerShown: false, presentation: "modal" }} />
      <Stack.Screen name="cuit" options={{ headerShown: false, statusBarStyle: "light" }} />
      <Stack.Screen name="planes" options={{ headerShown: false, statusBarStyle: "light" }} />
    </Stack>
  );
}

export default function RootLayout() {
  // Lo que cumplió sus días en la papelera se borra al abrir la app.
  useEffect(() => limpiarPapelera(), []);
  // Un cambio chico (un nombre, un dato leído) que no se pudo escribir: se ve, pero se perdería al cerrar.
  useEffect(() => alFallarGuardado(() => avisar("error", "El último cambio no se guardó", "Fijate si queda espacio libre en el teléfono.")), []);
  // Fuentes de la libreta: vienen en el paquete y cargan enseguida. Si alguna falla, se sigue con la del sistema.
  const [cargadas, error] = useFonts({ RobotoCondensed_700Bold, Caveat_600SemiBold, MaterialSymbols_400Regular });
  return (
    // Los gestos del visor de hojas (pellizcar, dos toques) necesitan esta raíz.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ShareIntentProvider>
        <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
          <Rutas fuentesListas={cargadas || !!error} />
          <SesionCobros />
          <ColaCaja />
          <Dialogos />
          <Avisos />
          <Avion />
          <Actualizador />
          <PantallaPrendida />
        </ClerkProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}
