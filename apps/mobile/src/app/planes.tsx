// Planes: las lecturas de regalo son los últimos renglones de una hoja que se corta en la décima;
// Papelito Pro es la hoja nueva que sigue abajo. Se abre desde el renglón del inicio y sola cuando
// el servidor dice que no quedan lecturas. Los precios salen siempre de la tienda (RevenueCat).
import { useAuth } from "@clerk/expo";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown } from "react-native-reanimated";
import { useDocumentos } from "@/lib/almacen";
import Purchases, { PACKAGE_TYPE, PERIOD_UNIT, PURCHASES_ERROR_CODE, type PurchasesError, type PurchasesOffering, type PurchasesPackage } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { configurarCobros, esPro, planesCerrado, PLAN_PRO, refrescarCupo, useCupo, useInfoCliente } from "@/lib/cobros";
import { fechaCorta, titulo } from "@/lib/formato";
import { avisar } from "@/ui/avisos";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, BotonEncabezado, BotonTapa, Dato, Margen, Marca, Pie, Renglon, Rotulo, useColchonPie } from "@/ui/libreta";

/** Mismo tope que el servidor (apps/web/lib/planes.ts). */
const PRO_TOPE_DIARIO = 100;
/** Renglones de regalo que se ven (los últimos de la hoja, hasta el corte); en pantallas bajas, menos. */
const visibles = (alto: number) => (alto < 860 ? 3 : 4);
const TIENDA = Platform.OS === "ios" ? "App Store" : "Google Play";

type Precios = { estado: "cargando" } | { estado: "error" } | { estado: "listo"; oferta: PurchasesOffering };

export default function Planes() {
  const { isSignedIn, getToken } = useAuth();
  const cupo = useCupo();
  const info = useInfoCliente();
  const insets = useSafeAreaInsets();
  const colchon = useColchonPie(2);
  const disponible = useMemo(() => configurarCobros(), []);
  const [precios, setPrecios] = useState<Precios>(() => (disponible ? { estado: "cargando" } : { estado: "error" }));
  const [elegido, setElegido] = useState<"anual" | "mensual">("mensual");
  const [ocupado, setOcupado] = useState<"comprar" | "restaurar" | null>(null);

  useEffect(() => planesCerrado, []);
  useEffect(() => {
    if (isSignedIn) refrescarCupo(() => getToken());
  }, [isSignedIn, getToken]);

  /** La oferta actual de RevenueCat (paquetes anual y mensual con los precios de la tienda). */
  const traerPrecios = () =>
    Purchases.getOfferings().then(
      (r) => {
        const o = r.current;
        return o && (o.annual || o.monthly) ? ({ estado: "listo", oferta: o } as const) : ({ estado: "error" } as const);
      },
      (e) => {
        console.warn("[planes] precios", e);
        return { estado: "error" } as const;
      },
    );
  useEffect(() => {
    if (!disponible) return;
    let vivo = true;
    traerPrecios().then((p) => vivo && setPrecios(p));
    return () => {
      vivo = false;
    };
  }, [disponible]);
  function reintentar() {
    setPrecios({ estado: "cargando" });
    traerPrecios().then(setPrecios);
  }

  const oferta = precios.estado === "listo" ? precios.oferta : null;
  const anual = oferta?.annual ?? null;
  const mensual = oferta?.monthly ?? null;
  const paquete = (elegido === "anual" ? anual : mensual) ?? mensual ?? anual;
  const pro = (info && esPro(info)) || cupo?.plan === "pro";
  const admin = cupo?.plan === "admin";

  const cerrar = () => (router.canGoBack() ? router.back() : router.replace("/"));

  async function comprar() {
    if (!isSignedIn) return router.push("/ingresar");
    if (!paquete) return;
    setOcupado("comprar");
    try {
      const { customerInfo } = await Purchases.purchasePackage(paquete);
      if (esPro(customerInfo)) {
        avisar("ok", "Listo, ya sos Pro", "Leé todos los comprobantes que quieras.");
        refrescarCupo(() => getToken());
        // El aviso de la tienda al servidor puede tardar unos segundos.
        setTimeout(() => refrescarCupo(() => getToken()), 4000);
      }
    } catch (e) {
      const err = e as PurchasesError;
      if (err.userCancelled || err.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return;
      avisar("error", "No se pudo hacer el pago", err.message || `Probá de nuevo en un rato. Si se cobró, tocá Restaurar compra.`);
    } finally {
      setOcupado(null);
    }
  }

  async function restaurar() {
    if (!isSignedIn) return router.push("/ingresar");
    setOcupado("restaurar");
    try {
      const i = await Purchases.restorePurchases();
      if (esPro(i)) {
        avisar("ok", "Recuperamos tu Papelito Pro");
        refrescarCupo(() => getToken());
      } else avisar("aviso", "No encontramos compras", `Esta cuenta de ${TIENDA} no tiene Papelito Pro.`);
    } catch (e) {
      avisar("error", "No se pudo restaurar", (e as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  // showManageSubscriptions de RevenueCat es solo de iPhone: en Android falla siempre. Ahí se abre
  // la página de la suscripción en Google Play (managementURL de RevenueCat, o la de suscripciones).
  async function administrar() {
    try {
      if (Platform.OS === "ios") await Purchases.showManageSubscriptions();
      else await Linking.openURL(info?.managementURL ?? "https://play.google.com/store/account/subscriptions?package=com.lectorocr.mobile");
    } catch {
      avisar("aviso", `Abrí ${TIENDA}`, "En Suscripciones podés cambiar o cancelar Papelito Pro.");
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: L.tapa }}>
      <View style={{ paddingTop: insets.top, height: insets.top + 56, flexDirection: "row", alignItems: "center", paddingLeft: 4, paddingRight: 20 }}>
        <BotonEncabezado icono="cerrar" etiqueta="Cerrar" onPress={cerrar} />
        <Text style={{ flex: 1, marginLeft: 4, fontFamily: L.condensada, fontSize: 20, color: L.sobreTapa }} accessibilityRole="header">
          PAPELITO PRO
        </Text>
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
        {pro || admin ? null : <HojaDeRegalo cupo={cupo} conSesion={!!isSignedIn} />}

        <Animated.View
          entering={FadeInDown.withInitialValues({ opacity: 1, transform: [{ translateY: 28 }] }).duration(480).easing(Easing.out(Easing.exp)).delay(120)}
          style={{ flexGrow: 1, backgroundColor: L.hoja, marginTop: pro || admin ? 0 : 6 }}
        >
          {admin ? (
            <Titulo titulo="Cuenta de administrador" bajada="Leés todos los comprobantes, sin límite." />
          ) : pro ? (
            <>
              <Titulo titulo="Ya sos Pro" bajada={`Leé tus comprobantes y anotá tus gastos hablando, hasta ${PRO_TOPE_DIARIO} de cada uno por día.`} />
              <Suscripcion info={info} venceServidor={cupo?.proVence ?? null} />
              {/* Pro pagado en la web o regalado: no hay nada que administrar en la tienda. */}
              {cupo?.proOrigen === "web" || cupo?.proOrigen === "regalo" ? (
                <Renglon>
                  <Text style={{ fontSize: 14, color: L.lapiz }}>
                    {cupo.proOrigen === "web" ? "Lo pagaste con Mercado Pago: se cambia o se cancela desde Papelito en la compu." : "Te lo regalamos: no se te cobra nada."}
                  </Text>
                </Renglon>
              ) : (
                <AccionHoja icono="info" texto="Administrar suscripción" detalle={`Cambiar de plan o cancelar en ${TIENDA}`} onPress={administrar} />
              )}
            </>
          ) : (
            <>
              <Titulo titulo={"Seguí con una\nhoja sin fin"} bajada="Leé todos los comprobantes que quieras y anotá tus gastos e ingresos hablando." />
              {precios.estado === "cargando" ? (
                <Renglon afuera={<ActivityIndicator color={L.tapa} />}>
                  <Text style={{ fontSize: 15, color: L.lapiz }}>Buscando los precios en {TIENDA}…</Text>
                </Renglon>
              ) : precios.estado === "error" ? (
                disponible ? (
                  <AccionHoja icono="girar" texto="Probar de nuevo" detalle={`No pudimos traer los precios de ${TIENDA}`} onPress={reintentar} />
                ) : (
                  <Renglon>
                    <Text style={{ fontSize: 15, color: L.lapiz }}>Los pagos todavía no están disponibles en esta versión de la app.</Text>
                  </Renglon>
                )
              ) : (
                <View accessibilityRole="radiogroup" accessibilityLabel="Elegí cómo pagar">
                  {anual && <FilaPlan nombre="Anual" paquete={anual} mensual={mensual} elegido={paquete === anual} onPress={() => setElegido("anual")} />}
                  {mensual && <FilaPlan nombre="Mensual" paquete={mensual} mensual={null} elegido={paquete === mensual} onPress={() => setElegido("mensual")} />}
                </View>
              )}
              <LetraChica paquete={paquete} />
            </>
          )}
          <HojaSinFin alto={colchon} />
        </Animated.View>
      </ScrollView>

      <Pie>
        {pro || admin ? (
          <BotonTapa principal texto="Listo" onPress={cerrar} />
        ) : (
          <>
            <BotonTapa
              principal
              texto={!isSignedIn ? "Ingresar para pasarte a Pro" : diasGratis(paquete) ? `Probar ${diasGratis(paquete)} días gratis` : "Pasarme a Pro"}
              cargando={ocupado === "comprar"}
              deshabilitado={!!ocupado || (!!isSignedIn && !paquete)}
              onPress={comprar}
            />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 }}>
              <Pressable onPress={restaurar} disabled={!!ocupado || !disponible} hitSlop={10} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.7 : !disponible ? 0.5 : 1 })}>
                {ocupado === "restaurar" ? <ActivityIndicator color={L.sobreTapa} /> : <Text style={{ color: L.sobreTapa, fontSize: 14, fontWeight: "600", textDecorationLine: "underline" }}>Restaurar compra</Text>}
              </Pressable>
              <Text style={{ color: L.sobreTapaSuave, fontSize: 13 }}>Se renueva solo · {TIENDA}</Text>
            </View>
          </>
        )}
      </Pie>
    </View>
  );
}

/** Qué renglones de regalo se muestran: siempre el próximo libre y el último, con un salto si no entran. */
type Fila = { tipo: "renglon"; n: number } | { tipo: "salto"; cuantos: number };

function filasDeRegalo(total: number, usados: number | null, lugar: number): Fila[] {
  const ultimos = (k: number): Fila[] => Array.from({ length: k }, (_, i) => ({ tipo: "renglon", n: total - k + 1 + i }));
  if (usados === null || usados >= total) return ultimos(lugar);
  const proxima = usados + 1;
  // Del próximo libre al último entran: se ven seguidos (con leídos arriba si sobra lugar).
  if (total - proxima + 1 <= lugar) return ultimos(Math.min(lugar, total));
  // Si no entran: el próximo, un renglón que cuenta los del medio y el último (el leído de antes, si hay lugar).
  const antes: Fila[] = lugar >= 4 && usados > 0 ? [{ tipo: "renglon", n: usados }] : [];
  return [...antes, { tipo: "renglon", n: proxima }, { tipo: "salto", cuantos: total - proxima - 1 }, { tipo: "renglon", n: total }];
}

/** La hoja vieja: los últimos renglones de regalo (leídos tachados, libres en azul) y el corte. */
function HojaDeRegalo({ cupo, conSesion }: { cupo: ReturnType<typeof useCupo>; conSesion: boolean }) {
  const { height } = useWindowDimensions();
  const docs = useDocumentos();
  const total = cupo?.regaloTotal ?? 10;
  const restante = cupo?.regaloRestante ?? null;
  const usados = restante === null ? null : total - restante;
  const pausa = !!cupo?.pausaGratis && (restante ?? 0) > 0;
  const rotulo = !conSesion
    ? "Lecturas de regalo"
    : restante === null
      ? "Lecturas de regalo"
      : pausa
        ? `Regalo en pausa hasta el ${primeroDelMesQueViene()}`
        : restante === 0
          ? `Usaste tus ${total} lecturas de regalo`
          : `Lecturas de regalo · ${restante === 1 ? "te queda 1" : `te quedan ${restante}`}`;
  const filas = filasDeRegalo(total, usados, visibles(height));
  // Los leídos llevan el nombre de lo último que se leyó en este teléfono (el más nuevo en el número más alto).
  const leidos = useMemo(
    () =>
      docs
        .filter((d) => d.estado === "listo")
        .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
        .map((d) => d.resultado?.factura?.emisor?.razonSocial || titulo(d)),
    [docs],
  );
  const nombreLeido = (n: number) => (usados !== null ? leidos[usados - n] : undefined) ?? "Comprobante leído";

  return (
    <View>
      <View style={{ backgroundColor: L.hoja }}>
        <Rotulo texto={rotulo} />
        {!conSesion ? (
          <Renglon>
            <Text style={{ fontSize: 15, color: L.lapiz }}>Ingresá con tu cuenta para ver cuántas te quedan.</Text>
          </Renglon>
        ) : (
          filas.map((f) => {
            if (f.tipo === "salto")
              return (
                <View key="salto" style={{ height: L.renglonAlto, justifyContent: "center", paddingLeft: L.margenX + 14, borderBottomWidth: 1, borderColor: L.renglon }}>
                  <Margen />
                  <Text style={{ fontSize: 13, color: L.lapiz }}>{f.cuantos === 1 ? "y 1 más de regalo" : `y ${f.cuantos} más de regalo`}</Text>
                </View>
              );
            const n = f.n;
            const leida = usados !== null && n <= usados;
            const proxima = usados !== null && n === usados + 1 && !pausa;
            return (
              <Renglon
                key={n}
                afuera={<Text style={{ fontSize: 14, fontWeight: "500", color: L.lapiz, fontVariant: ["tabular-nums"] }}>{n}</Text>}
                derecha={<Text style={{ fontSize: 13, color: leida || pausa || usados === null ? L.lapiz : L.tapa }}>{usados === null ? "" : leida ? "leída" : pausa ? "en pausa" : proxima ? "la próxima" : "de regalo"}</Text>}
              >
                {usados === null ? (
                  <View style={{ height: 10, width: 120, borderRadius: 5, backgroundColor: L.renglon }} />
                ) : leida ? (
                  <Text numberOfLines={1} style={{ fontSize: 16, color: L.lapiz, textDecorationLine: "line-through", textDecorationColor: L.tinta }}>
                    {nombreLeido(n)}
                  </Text>
                ) : (
                  <View style={{ alignSelf: "flex-start" }}>
                    <Text style={{ fontSize: 16, fontWeight: "500", color: pausa ? L.lapiz : L.tapa }}>{n === total ? "Libre · la última" : "Libre"}</Text>
                    {/* El subrayado de la libreta para lo que falta leer: se traza sobre el próximo. */}
                    {proxima ? <Animated.View entering={FadeIn.duration(500).delay(520)} style={{ height: 2, marginTop: 2, borderRadius: 1, backgroundColor: L.tapa }} /> : null}
                  </View>
                )}
              </Renglon>
            );
          })
        )}
      </View>
      <Corte />
    </View>
  );
}

/** El borde arrancado de la hoja de regalo, sobre la tapa. */
function Corte() {
  const { width } = useWindowDimensions();
  const d = useMemo(() => bordeArrancado(width), [width]);
  return (
    <Svg width={width} height={14} style={{ marginTop: -1 }}>
      <Path d={d} fill={L.hoja} />
    </Svg>
  );
}

/** Título de la hoja nueva: dos renglones, condensada grande y la bajada en lápiz. */
function Titulo({ titulo, bajada }: { titulo: string; bajada: string }) {
  return (
    <View style={{ minHeight: L.renglonAlto * 2, justifyContent: "flex-end", paddingLeft: L.margenX + 14, paddingRight: 20, paddingBottom: 14, borderBottomWidth: 1, borderColor: L.renglon }}>
      <Margen />
      <Text style={{ fontFamily: L.condensada, fontSize: 26, lineHeight: 28, color: L.tinta }} accessibilityRole="header">
        {titulo.toUpperCase()}
      </Text>
      <Text style={{ fontSize: 14, color: L.lapiz, marginTop: 6 }}>{bajada}</Text>
    </View>
  );
}

function FilaPlan({ nombre, paquete, mensual, elegido, onPress }: { nombre: string; paquete: PurchasesPackage; mensual: PurchasesPackage | null; elegido: boolean; onPress: () => void }) {
  const p = paquete.product;
  const esAnual = !!mensual;
  const ahorro = esAnual && mensual.product.currencyCode === p.currencyCode && mensual.product.price > 0 ? Math.round((1 - p.price / (mensual.product.price * 12)) * 100) : 0;
  const gratis = diasGratis(paquete);
  const detalle = esAnual ? (p.pricePerMonthString ? `${p.pricePerMonthString} por mes` : "Un pago por año") : "Cancelás cuando quieras";
  return (
    <Renglon
      onPress={onPress}
      elegido={elegido}
      rol="radio"
      marcado={elegido}
      etiqueta={`${nombre}, ${p.priceString} ${esAnual ? "por año" : "por mes"}${ahorro > 0 ? `, ahorrás ${ahorro} por ciento` : ""}`}
      afuera={<Marca activa={elegido} />}
      derecha={
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontSize: 17, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>{p.priceString}</Text>
          <Text style={{ fontSize: 12, color: L.lapiz }}>{esAnual ? "por año" : "por mes"}</Text>
        </View>
      }
    >
      <Text style={{ fontFamily: L.condensada, fontSize: 17, color: L.tinta }}>{nombre.toUpperCase()}</Text>
      <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>
        {gratis ? `${gratis} días gratis · ` : ""}
        {detalle}
        {ahorro > 0 ? <Text style={{ color: L.ok, fontWeight: "600" }}>{` · ahorrás ${ahorro} %`}</Text> : null}
      </Text>
    </Renglon>
  );
}

/** El tope, lo que sigue gratis y cómo se cobra el plan elegido (lo que la tienda pide decir). */
const PRIVACIDAD = "https://papelito.rodrigogamero.com/legal/privacidad";
// Papelito usa el contrato de licencia estándar de Apple (EULA) para la App Store.
const TERMINOS_APPLE = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

function LinkLegal({ texto, url }: { texto: string; url: string }) {
  return (
    <Pressable onPress={() => Linking.openURL(url)} hitSlop={10} accessibilityRole="link" style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontSize: 13, color: L.lapiz, textDecorationLine: "underline" }}>{texto}</Text>
    </Pressable>
  );
}

function LetraChica({ paquete }: { paquete: PurchasesPackage | null }) {
  const p = paquete?.product;
  const periodo = paquete?.packageType === PACKAGE_TYPE.ANNUAL ? "año" : "mes";
  const gratis = diasGratis(paquete);
  const cobro = p
    ? gratis
      ? `Los primeros ${gratis} días son gratis; después se cobra ${p.priceString} por ${periodo}.`
      : `Se cobra ${p.priceString} por ${periodo}.`
    : "";
  return (
    <View style={{ minHeight: L.renglonAlto, paddingLeft: L.margenX + 14, paddingRight: 20, paddingVertical: 12, borderBottomWidth: 1, borderColor: L.renglon }}>
      <Margen />
      <Text style={{ fontSize: 13, lineHeight: 19, color: L.lapiz }}>
        Hasta {PRO_TOPE_DIARIO} comprobantes y {PRO_TOPE_DIARIO} anotaciones de Caja por día. Escanear, armar el PDF y compartir siguen gratis siempre.
        {cobro ? ` ${cobro} Se renueva solo y lo cancelás cuando quieras en ${TIENDA}.` : ""}
      </Text>
      {/* Apple pide (3.1.2) links a los términos y a la privacidad en toda pantalla de suscripción. */}
      <View style={{ flexDirection: "row", gap: 16, marginTop: 4 }}>
        {Platform.OS === "ios" && <LinkLegal texto="Términos de uso" url={TERMINOS_APPLE} />}
        <LinkLegal texto="Privacidad" url={PRIVACIDAD} />
      </View>
    </View>
  );
}

function Suscripcion({ info, venceServidor }: { info: ReturnType<typeof useInfoCliente>; venceServidor: string | null }) {
  const e = info?.entitlements.active[PLAN_PRO];
  const vence = e?.expirationDate ?? venceServidor;
  const plan = e ? (/year|anual|annual/i.test(e.productIdentifier) ? "Anual" : /month|mensual/i.test(e.productIdentifier) ? "Mensual" : "Papelito Pro") : "Papelito Pro";
  return (
    <>
      <Dato etiqueta="Plan" valor={plan} />
      {vence ? <Dato etiqueta={e && !e.willRenew ? "Vence el" : "Se renueva el"} valor={fechaCorta(vence)} /> : null}
    </>
  );
}

/** Días de prueba gratis del plan, si la tienda los ofrece (Google Play: fase gratis de la oferta). */
function diasGratis(paquete: PurchasesPackage | null): number | null {
  const fase = paquete?.product.defaultOption?.freePhase;
  if (!fase) return null;
  const { unit, value } = fase.billingPeriod;
  const dias = unit === PERIOD_UNIT.DAY ? value : unit === PERIOD_UNIT.WEEK ? value * 7 : unit === PERIOD_UNIT.MONTH ? value * 30 : null;
  return dias && dias > 0 ? dias : null;
}

/** "1/1", "1/2"…: cuando vuelven las lecturas de regalo (el tope de gasto es por mes calendario). */
function primeroDelMesQueViene(): string {
  const hoy = new Date();
  return `1/${((hoy.getMonth() + 1) % 12) + 1}`;
}

/** El resto de la hoja nueva, rayada con su margen hasta el pie: la hoja no se termina. */
function HojaSinFin({ alto }: { alto: number }) {
  const { height } = useWindowDimensions();
  const rayas = Math.ceil(Math.max(alto, height) / L.renglonAlto);
  return (
    <View style={{ flexGrow: 1, minHeight: alto, overflow: "hidden" }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Margen />
      {Array.from({ length: rayas }, (_, i) => (
        <View key={i} style={{ position: "absolute", left: 0, right: 0, top: (i + 1) * L.renglonAlto - 1, height: 1, backgroundColor: L.renglon }} />
      ))}
    </View>
  );
}

/** Fibras irregulares y algún mordiscón más hondo, siempre iguales (la misma hoja cada vez que se abre). */
function bordeArrancado(ancho: number): string {
  const n = 64;
  let semilla = 7;
  const azar = () => (semilla = (semilla * 9301 + 49297) % 233280) / 233280;
  const puntos = Array.from({ length: n + 1 }, (_, i) => {
    const x = (i / n) * ancho + (i > 0 && i < n ? (azar() - 0.5) * (ancho / n) * 0.8 : 0);
    const y = 1.5 + azar() * 4.5 + (azar() < 0.12 ? 3 + azar() * 4 : 0);
    return `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
  return `M0 0 ${puntos} L${ancho} 0 Z`;
}
