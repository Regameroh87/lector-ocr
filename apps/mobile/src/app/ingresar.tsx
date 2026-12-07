import { useAuth } from "@clerk/expo";
import { AuthView } from "@clerk/expo/native-components";
import { router } from "expo-router";
import { useEffect } from "react";

// Ingreso con la UI nativa de Clerk (mismo usuario que en la web). Se abre cuando algo necesita
// el servidor (leer datos, Excel); al entrar o al cerrarla, vuelve a donde estaba.
export default function Ingresar() {
  const { isSignedIn } = useAuth();

  useEffect(() => {
    if (isSignedIn && router.canGoBack()) router.back();
  }, [isSignedIn]);

  const volver = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return <AuthView isDismissible onDismiss={volver} onHostBack={volver} />;
}
