// Corregir un movimiento de Caja: lo que se dijo arriba y, abajo, cada dato en su renglón.
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { categoriasDe, esFecha, leerImporte, type Moneda, type TipoMovimiento } from "@lector/core/movimientos";
import { obtenerDocumentos } from "@/lib/almacen";
import { borrarMovimientos, corregirMovimiento, hoyLocal, recuperarMovimientos, useMovimientos, type Movimiento } from "@/lib/caja";
import { titulo } from "@/lib/formato";
import { NO_SE_GUARDO } from "@/lib/indice";
import { avisar } from "@/ui/avisos";
import { confirmar, elegir, pedirTexto } from "@/ui/dialogos";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, BotonEncabezado, BotonTapa, Icono, Marca, Pie, Renglon, Rotulo, useColchonPie } from "@/ui/libreta";

export default function CorregirMovimiento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const m = useMovimientos().find((x) => x.id === id);
  // Se borró (o el enlace es viejo): se vuelve a donde estaba.
  useEffect(() => {
    if (m) return;
    if (router.canGoBack()) router.back();
    else router.replace("/caja");
  }, [m]);
  return m ? <Formulario key={m.id} m={m} /> : <View style={{ flex: 1, backgroundColor: L.hoja }} />;
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function sumarDias(fecha: string, n: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  return hoyLocal(new Date(a, m - 1, d + n));
}

function textoFecha(fecha: string): string {
  if (fecha === hoyLocal()) return "Hoy";
  if (fecha === sumarDias(hoyLocal(), -1)) return "Ayer";
  const [a, m, d] = fecha.split("-").map(Number);
  return `${DIAS[new Date(a, m - 1, d).getDay()]} ${d}/${m}${a === new Date().getFullYear() ? "" : `/${a}`}`;
}

/** "5", "5/12" o "5/12/26" → YYYY-MM-DD, completando con el mes y el año de hoy. */
function leerFecha(t: string): string | null {
  const p = t.trim().split(/[/\-. ]+/).map(Number);
  if (!p.length || p.length > 3 || p.some((n) => !Number.isInteger(n) || n <= 0)) return null;
  const hoy = new Date();
  const [d, m = hoy.getMonth() + 1, a = hoy.getFullYear()] = p;
  const f = `${a < 100 ? 2000 + a : a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return esFecha(f) ? f : null;
}

const escrito = (n: number | null) => (n === null ? "" : n.toLocaleString("es-AR", { maximumFractionDigits: 2 }));

function Formulario({ m }: { m: Movimiento }) {
  const navegacion = useNavigation();
  const colchon = useColchonPie();
  const [tipo, setTipo] = useState<TipoMovimiento>(m.tipo);
  const [monto, setMonto] = useState(escrito(m.monto));
  const [moneda, setMoneda] = useState<Moneda>(m.moneda);
  const [detalle, setDetalle] = useState(m.detalle);
  const [categoria, setCategoria] = useState(m.categoria);
  const [fecha, setFecha] = useState(m.fecha);
  const [saliendo, setSaliendo] = useState(false);

  const cambio = tipo !== m.tipo || monto !== escrito(m.monto) || moneda !== m.moneda || detalle !== m.detalle || categoria !== m.categoria || fecha !== m.fecha;
  const documento = m.documento ? obtenerDocumentos().find((d) => d.id === m.documento) : undefined;

  usePreventRemove(cambio && !saliendo, ({ data }) => {
    void confirmar({ titulo: "¿Salir sin guardar?", texto: "Se pierde lo que corregiste.", boton: "Salir", peligro: true }).then((si) => {
      if (si) navegacion.dispatch(data.action);
    });
  });
  // Primero se suelta la protección de arriba y recién después se vuelve.
  useEffect(() => {
    if (saliendo) router.back();
  }, [saliendo]);

  function cambiarTipo(t: TipoMovimiento) {
    setTipo(t);
    if (!categoriasDe(t).includes(categoria)) setCategoria("Otros");
  }

  function guardar() {
    const n = leerImporte(monto);
    if (n === null) return avisar("aviso", "Falta el importe", "Escribilo en números, por ejemplo 15.000.");
    if (!corregirMovimiento(m.id, { tipo, monto: n, moneda, detalle: detalle.trim(), categoria, fecha })) return avisar("error", "No se pudo guardar", NO_SE_GUARDO);
    setSaliendo(true);
  }

  function borrar() {
    if (!borrarMovimientos([m.id])) return avisar("error", "No se pudo borrar", NO_SE_GUARDO);
    avisar("ok", m.tipo === "gasto" ? "Gasto borrado" : "Ingreso borrado", "Queda 30 días en la papelera.", { texto: "Deshacer", onPress: () => {
      if (!recuperarMovimientos([m.id])) avisar("error", "No se pudo deshacer", NO_SE_GUARDO);
    } });
  }

  async function elegirCategoria() {
    const c = await elegir("Categoría", categoriasDe(tipo).map((x) => ({ texto: x, valor: x, icono: x === categoria ? ("listo" as const) : undefined })));
    if (c) setCategoria(c);
  }

  async function elegirFecha() {
    const [a, me, d] = fecha.split("-");
    const t = await pedirTexto("¿Qué día fue?", `${+d}/${+me}/${a}`, "Listo", "Día, mes y año. Si es de este mes, alcanza con el día.");
    if (!t) return;
    const f = leerFecha(t);
    if (f) setFecha(f);
    else avisar("aviso", "Esa fecha no existe", "Escribila como 28/12/2026.");
  }

  const campo = { fontSize: 16, fontWeight: "500" as const, color: L.tinta, minHeight: 48, paddingVertical: 0 };

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ title: tipo === "gasto" ? "Gasto" : "Ingreso" }} />
      <ScrollView contentContainerStyle={{ paddingBottom: colchon }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {m.texto ? (
          <Renglon elegido afuera={<Icono nombre={m.origen === "audio" ? "microfono" : "renombrar"} color={L.tapa} />}>
            <Text style={{ fontSize: 14, lineHeight: 19, color: L.tinta }}>«{m.texto}»</Text>
          </Renglon>
        ) : null}
        <Rotulo texto="Qué fue" />
        <View accessibilityRole="radiogroup" accessibilityLabel="Gasto o ingreso">
          <Renglon rol="radio" marcado={tipo === "gasto"} elegido={tipo === "gasto"} onPress={() => cambiarTipo("gasto")} etiqueta="Gasto: salió plata" afuera={<Marca activa={tipo === "gasto"} />}>
            <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>Salió plata</Text>
          </Renglon>
          <Renglon rol="radio" marcado={tipo === "ingreso"} elegido={tipo === "ingreso"} onPress={() => cambiarTipo("ingreso")} etiqueta="Ingreso: entró plata" afuera={<Marca activa={tipo === "ingreso"} />}>
            <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>Entró plata</Text>
          </Renglon>
        </View>
        <Rotulo texto="Datos" />
        <Renglon afuera={<Text style={{ fontSize: 13, color: L.lapiz }}>Importe</Text>}>
          <TextInput value={monto} onChangeText={setMonto} keyboardType="decimal-pad" autoFocus={m.monto === null} selectTextOnFocus placeholder="0" placeholderTextColor={L.lapiz} accessibilityLabel="Importe" cursorColor={L.tapa} selectionColor={L.renglon} style={[campo, { fontSize: 22, fontVariant: ["tabular-nums"] }]} />
        </Renglon>
        <Renglon onPress={() => setMoneda(moneda === "ARS" ? "USD" : "ARS")} etiqueta={`Moneda: ${moneda === "ARS" ? "pesos" : "dólares"}. Tocá para cambiar`} afuera={<Text style={{ fontSize: 13, color: L.lapiz }}>Moneda</Text>} derecha={<Text style={{ fontSize: 14, fontWeight: "600", color: L.tapa }}>Cambiar</Text>}>
          <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>{moneda === "ARS" ? "Pesos" : "Dólares"}</Text>
        </Renglon>
        <Renglon afuera={<Text style={{ fontSize: 13, color: L.lapiz }}>Detalle</Text>}>
          <TextInput value={detalle} onChangeText={setDetalle} maxLength={120} placeholder={tipo === "gasto" ? "En qué" : "De quién"} placeholderTextColor={L.lapiz} accessibilityLabel="Detalle" returnKeyType="done" cursorColor={L.tapa} selectionColor={L.renglon} style={campo} />
        </Renglon>
        <Renglon onPress={elegirCategoria} etiqueta={`Categoría: ${categoria}. Cambiar`} afuera={<Text style={{ fontSize: 13, color: L.lapiz }}>Va en</Text>} derecha={<Icono nombre="derecha" color={L.lapiz} tam={20} />}>
          <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>{categoria}</Text>
        </Renglon>
        <View style={{ justifyContent: "center" }}>
          <Renglon onPress={elegirFecha} etiqueta={`Día: ${textoFecha(fecha)}. Cambiar`} afuera={<Text style={{ fontSize: 13, color: L.lapiz }}>Día</Text>} estilo={{ paddingRight: 120 }}>
            <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>{textoFecha(fecha)}</Text>
          </Renglon>
          <View style={{ position: "absolute", right: 8, flexDirection: "row" }}>
            <BotonDia icono="izquierda" etiqueta="Un día antes" onPress={() => setFecha(sumarDias(fecha, -1))} />
            <BotonDia icono="derecha" etiqueta="Un día después" onPress={() => setFecha(sumarDias(fecha, 1))} />
          </View>
        </View>
        {documento && <AccionHoja icono="archivo" texto="Ver la factura" detalle={titulo(documento)} onPress={() => router.push({ pathname: "/documento/[id]", params: { id: documento.id } })} />}
      </ScrollView>
      <Pie>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BotonTapa texto="Borrar" icono="borrar" onPress={borrar} />
          <BotonTapa texto="Guardar" icono="listo" principal ancho={1.8} deshabilitado={!cambio} onPress={guardar} />
        </View>
      </Pie>
    </View>
  );
}

function BotonDia({ icono, etiqueta, onPress }: { icono: "izquierda" | "derecha"; etiqueta: string; onPress: () => void }) {
  // El mismo botón del encabezado, pero en azul: acá va sobre la hoja.
  return <BotonEncabezado icono={icono} etiqueta={etiqueta} onPress={onPress} color={L.tapa} />;
}
