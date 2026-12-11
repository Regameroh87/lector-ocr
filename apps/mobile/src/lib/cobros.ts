// Suscripción paga con RevenueCat (Google Play / App Store; en desarrollo, su Test Store).
// La app solo usa esto para mostrar si la persona es Pro: el límite de comprobantes lo decide el servidor.
import { useAuth } from "@clerk/expo";
import { router } from "expo-router";
import { Platform } from "react-native";
import { useEffect, useState, useSyncExternalStore } from "react";
import Purchases, { LOG_LEVEL, type CustomerInfo } from "react-native-purchases";
import { leerCupo, type Cupo, type ObtenerToken } from "./api";

/** Identificador del plan en RevenueCat (entitlement): lo activan el producto mensual y el anual. */
export const PLAN_PRO = "papelito_pro";

// Cada tienda tiene su clave: goog_ en Android, appl_ en iPhone. Si no hay clave de iPhone se usa
// la general, pero solo si es la del Test Store (test_, anda en los dos): una goog_ en iPhone no sirve.
const GENERAL = process.env.EXPO_PUBLIC_REVENUECAT_KEY ?? "";
const CLAVE =
  Platform.OS === "ios"
    ? process.env.EXPO_PUBLIC_REVENUECAT_KEY_IOS || (GENERAL.startsWith("test_") ? GENERAL : "")
    : GENERAL;

let configurado = false;

/**
 * Arranca el SDK una sola vez. Devuelve false si no hay clave o no se pudo.
 * La clave de prueba (test_) solo corre en desarrollo: en una versión release el SDK la frena,
 * y así una compilación de tienda nunca sale con compras simuladas.
 */
export function configurarCobros(): boolean {
  if (configurado) return true;
  if (!CLAVE || (CLAVE.startsWith("test_") && !__DEV__)) return false;
  try {
    if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    Purchases.configure({ apiKey: CLAVE });
    configurado = true;
  } catch (e) {
    console.warn("[cobros] RevenueCat no arrancó", e);
  }
  return configurado;
}

export const esPro = (info: CustomerInfo) => PLAN_PRO in info.entitlements.active;

/**
 * Ata las compras al usuario de Clerk: con sesión, el ID de RevenueCat es el de Clerk
 * (el mismo que ve el servidor en el token); al salir, vuelve a un usuario anónimo.
 * Va una sola vez, dentro del ClerkProvider.
 */
export function SesionCobros() {
  const { isLoaded, userId } = useAuth();
  useEffect(() => {
    if (!isLoaded || !configurarCobros()) return;
    (async () => {
      try {
        if (userId) {
          if ((await Purchases.getAppUserID()) !== userId) await Purchases.logIn(userId);
        } else if (!(await Purchases.isAnonymous())) {
          await Purchases.logOut();
        }
      } catch (e) {
        console.warn("[cobros] no se pudo asociar la cuenta", e);
      }
    })();
    // Al cambiar de cuenta, el cupo guardado es de la otra.
    guardarCupo(null);
  }, [isLoaded, userId]);
  return null;
}

/** La info de la suscripción en la tienda (null mientras no se sabe o sin RevenueCat). */
export function useInfoCliente(): CustomerInfo | null {
  const [info, setInfo] = useState<CustomerInfo | null>(null);
  useEffect(() => {
    if (!configurarCobros()) return;
    let vivo = true;
    const oir = (i: CustomerInfo) => vivo && setInfo(i);
    Purchases.getCustomerInfo().then(oir, () => {});
    Purchases.addCustomerInfoUpdateListener(oir);
    return () => {
      vivo = false;
      Purchases.removeCustomerInfoUpdateListener(oir);
    };
  }, []);
  return info;
}

/** true si tiene Papelito Pro, false si no, null mientras no se sabe (o sin RevenueCat). */
export function usePro(): boolean | null {
  const info = useInfoCliente();
  return info ? esPro(info) : null;
}

// ---- Cupo de lecturas (lo decide el servidor) ----
// Un solo valor para toda la app: lo leen el inicio y la pantalla de planes.

let cupo: Cupo | null = null;
const oyentes = new Set<() => void>();

function guardarCupo(nuevo: Cupo | null) {
  cupo = nuevo;
  oyentes.forEach((o) => o());
}

/** Vuelve a pedir el cupo al servidor. Si falla, queda el último que se supo. */
export async function refrescarCupo(getToken: ObtenerToken): Promise<Cupo | null> {
  try {
    guardarCupo(await leerCupo(getToken));
  } catch (e) {
    console.warn("[cobros] no se pudo leer el cupo", e);
  }
  return cupo;
}

/** El cupo de la cuenta con sesión; null sin sesión o mientras no llegó. Lo pide la primera vez. */
export function useCupo(): Cupo | null {
  const { isSignedIn, getToken } = useAuth();
  const valor = useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => cupo,
  );
  useEffect(() => {
    if (isSignedIn && !cupo) refrescarCupo(() => getToken());
  }, [isSignedIn, getToken]);
  return isSignedIn ? valor : null;
}

let planesAbierto = false;

/** Abre la pantalla de planes una sola vez aunque varios pedidos se queden sin cupo a la vez. */
export function abrirPlanes() {
  if (planesAbierto) return;
  planesAbierto = true;
  router.push("/planes");
}

/** La pantalla de planes avisa cuando se cierra, para poder abrirla de nuevo. */
export function planesCerrado() {
  planesAbierto = false;
}
