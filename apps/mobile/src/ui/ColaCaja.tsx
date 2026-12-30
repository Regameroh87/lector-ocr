// Lee lo que quedó esperando en Caja (sin internet, sin sesión) al abrir la app, al ingresar y al volver a ella.
import { useAuth } from "@clerk/expo";
import { useEffect } from "react";
import { AppState } from "react-native";
import { leerCola } from "@/lib/caja";

export function ColaCaja() {
  const { isSignedIn, getToken } = useAuth();
  useEffect(() => {
    if (!isSignedIn) return;
    const leer = () => void leerCola(() => getToken());
    leer();
    const s = AppState.addEventListener("change", (e) => e === "active" && leer());
    return () => s.remove();
  }, [isSignedIn, getToken]);
  return null;
}
