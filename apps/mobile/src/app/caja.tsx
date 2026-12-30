// Caja: gastos e ingresos del mes. Por día, lo que se dijo entre comillas y abajo lo que Papelito anotó
// (tocar un renglón lo corrige); o por categoría, con la raya pintada según cuánto pesa.
import { useAuth } from "@clerk/expo";
import { router, Stack } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, SectionList, Text, TextInput, View } from "react-native";
import { porCategoria, totalesDe } from "@lector/core/movimientos";
import { descartarPendiente, hoyLocal, leerCola, noOfrecerWidget, useMovimientos, usePendientes, useSinWidget, type Movimiento, type Pendiente } from "@/lib/caja";
import { abrirPlanes, useCupo } from "@/lib/cobros";
import { compartirCaja, type Formato } from "@/lib/exportar";
import { plata } from "@/lib/formato";
import { NO_SE_GUARDO } from "@/lib/indice";
import { escribir, leerYAvisar, puedeAnotar } from "@/ui/anotar";
import { avisar } from "@/ui/avisos";
import { elegir, type Opcion } from "@/ui/dialogos";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, BotonEncabezado, BotonTapa, ChipTapa, derechaEncabezado, Icono, Pie, Renglon, Rotulo, useColchonPie } from "@/ui/libreta";
import { Esquina } from "@/ui/origami";
import { ofrecerWidget, sePuedeOfrecerWidget } from "../../modules/widget-caja";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DIAS = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];

/** "2026-12" → "Diciembre" (con el año si no es el actual). */
function nombreMes(mes: string): string {
  const [a, m] = mes.split("-");
  return a === hoyLocal().slice(0, 4) ? MESES[+m - 1] : `${MESES[+m - 1]} ${a}`;
}

function sumarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  return hoyLocal(new Date(a, m - 1 + n, 1)).slice(0, 7);
}

function tituloDia(fecha: string, conMes: boolean): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const dia = DIAS[new Date(a, m - 1, d).getDay()];
  if (fecha === hoyLocal()) return `HOY · ${dia} ${d}`;
  return conMes ? `${dia} ${d}/${m}/${a}` : `${dia} ${d}`;
}

/** La hora si se anotó el mismo día; si no ("ayer pagué…"), el día en que se anotó. */
function cuando(m: Movimiento): string {
  const f = new Date(m.creadoEn);
  if (hoyLocal(f) !== m.fecha) return `${f.getDate()}/${f.getMonth() + 1}`;
  return `${String(f.getHours()).padStart(2, "0")}:${String(f.getMinutes()).padStart(2, "0")}`;
}

const simple = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type Fila = { clase: "nota"; clave: string; texto: string; cuando: string } | { clase: "mov"; clave: string; m: Movimiento; primero: boolean };
interface Seccion {
  titulo: string;
  data: Fila[];
}

/** Un encabezado por día; adentro, cada frase con sus movimientos. */
function agrupar(movs: Movimiento[], conMes: boolean): Seccion[] {
  const dias = new Map<string, Movimiento[]>();
  for (const m of movs) dias.set(m.fecha, [...(dias.get(m.fecha) ?? []), m]);
  return [...dias].map(([fecha, delDia]) => {
    const notas = new Map<string, Movimiento[]>();
    for (const m of delDia) {
      const k = m.nota ?? m.id;
      notas.set(k, [...(notas.get(k) ?? []), m]);
    }
    const data = [...notas].flatMap(([k, ms]): Fila[] => [
      ...(ms[0].texto ? [{ clase: "nota" as const, clave: `n-${fecha}-${k}`, texto: ms[0].texto, cuando: cuando(ms[0]) }] : []),
      ...ms.map((m, i) => ({ clase: "mov" as const, clave: m.id, m, primero: i === 0 })),
    ]);
    return { titulo: tituloDia(fecha, conMes), data };
  });
}

export default function Caja() {
  const { isSignedIn, getToken } = useAuth();
  const cupo = useCupo();
  const todos = useMovimientos();
  const pendientes = usePendientes();
  const sinWidget = useSinWidget();
  const colchon = useColchonPie();
  const [mes, setMes] = useState(() => hoyLocal().slice(0, 7));
  const [vista, setVista] = useState<"dia" | "categoria">("dia");
  const [categoria, setCategoria] = useState<{ tipo: Movimiento["tipo"]; nombre: string } | null>(null);
  const [buscar, setBuscar] = useState<string | null>(null);
  const [ofrecer, setOfrecer] = useState(() => sePuedeOfrecerWidget());

  const buscando = !!buscar?.trim();
  const delMes = useMemo(() => todos.filter((m) => m.fecha.startsWith(mes)), [todos, mes]);
  // La búsqueda mira todos los meses.
  const visibles = useMemo(() => {
    const q = simple(buscar?.trim() ?? "");
    if (q) return todos.filter((m) => simple(`${m.detalle} ${m.categoria} ${m.texto ?? ""} ${m.monto ?? ""}`).includes(q));
    return categoria ? delMes.filter((m) => m.categoria === categoria.nombre && m.tipo === categoria.tipo) : delMes;
  }, [todos, delMes, buscar, categoria]);
  const secciones = useMemo(() => agrupar(visibles, buscando), [visibles, buscando]);

  const actual = hoyLocal().slice(0, 7);
  // Se puede ir más allá del mes actual solo si hay algo anotado ahí.
  const ultimo = todos[0]?.fecha.slice(0, 7) ?? actual;
  const haySiguiente = mes < (ultimo > actual ? ultimo : actual);
  const pesos = totalesDe(visibles, "ARS");
  const dolares = visibles.some((m) => m.moneda === "USD") ? totalesDe(visibles, "USD") : null;

  function cambiarMes(n: number) {
    setMes(sumarMes(mes, n));
    setCategoria(null);
  }

  /** Con cuenta y con Pro (o lecturas de regalo); si no, se ofrece lo que falta. */
  function alAnotar(hacer: () => void) {
    if (!isSignedIn) return router.push("/ingresar");
    if (!puedeAnotar(cupo)) return abrirPlanes();
    hacer();
  }

  async function exportar() {
    if (!visibles.length) return avisar("aviso", "No hay nada para exportar", "Elegí un mes con movimientos.");
    const formato = await elegir<Formato>(`Exportar ${buscando ? "lo encontrado" : nombreMes(mes).toLowerCase()}`, [
      { texto: "Excel", detalle: "Los gastos van en negativo, para sumar la columna", icono: "tabla", valor: "xlsx" },
      { texto: "CSV", detalle: "Para importar en otro sistema", icono: "texto", valor: "csv" },
    ]);
    if (!formato) return;
    try {
      await compartirCaja(visibles, formato, buscando ? "búsqueda" : mes);
    } catch (e) {
      avisar("error", "No se pudo armar el archivo", e instanceof Error ? e.message : String(e));
    }
  }

  function ponerWidget() {
    if (!ofrecerWidget()) avisar("aviso", "Tu teléfono no deja ponerlo desde acá", "Mantené apretada la pantalla de inicio, tocá Widgets y buscá Papelito.");
    setOfrecer(false);
  }

  async function menu() {
    const opciones: Opcion<"exportar" | "widget" | "papelera">[] = [
      { texto: "Exportar", detalle: "Excel o CSV de lo que estás viendo", icono: "tabla", valor: "exportar" },
      ...(sePuedeOfrecerWidget() ? [{ texto: "Poner el widget", detalle: "Un micrófono en la pantalla de inicio", icono: "widget" as const, valor: "widget" as const }] : []),
      { texto: "Papelera", detalle: "Lo que borraste en los últimos 30 días", icono: "borrar", valor: "papelera" },
    ];
    const que = await elegir("Caja", opciones);
    if (que === "exportar") await exportar();
    else if (que === "widget") ponerWidget();
    else if (que === "papelera") router.push("/caja-papelera");
  }

  async function tocarPendiente(p: Pendiente) {
    const que = await elegir(p.texto ? `«${p.texto}»` : "Audio sin leer", [
      { texto: "Leer ahora", icono: "leer", valor: "leer" as const },
      { texto: "Descartar", detalle: "No se anota y se borra", icono: "borrar", peligro: true, valor: "descartar" as const },
    ], p.error);
    if (que === "descartar") {
      if (!descartarPendiente(p.id)) avisar("error", "No se pudo descartar", NO_SE_GUARDO);
    } else if (que === "leer")
      alAnotar(() => {
        void leerYAvisar(p.id, () => getToken()).then(() => leerCola(() => getToken()));
      });
  }

  const cabecera = (
    <>
      {ofrecer && !sinWidget && !buscando && (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Renglon onPress={ponerWidget} etiqueta="Poner el micrófono en la pantalla de inicio" afuera={<Icono nombre="widget" color={L.tapa} />} estilo={{ paddingRight: 64 }}>
              <Text style={{ fontSize: 16, fontWeight: "600", color: L.tapa }}>Anotar desde el inicio</Text>
              <Text style={{ fontSize: 13, color: L.lapiz }}>Poné el micrófono en la pantalla del teléfono</Text>
            </Renglon>
          </View>
          <Pressable onPress={noOfrecerWidget} accessibilityRole="button" accessibilityLabel="No, gracias" style={({ pressed }) => ({ position: "absolute", right: 8, width: 48, height: 48, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
            <Icono nombre="cerrar" color={L.lapiz} tam={20} />
          </Pressable>
        </View>
      )}
      {!buscando && pendientes.length > 0 && (
        <>
          <Rotulo texto="Por anotar" />
          {[...pendientes].reverse().map((p) => (
            <Renglon
              key={p.id}
              onPress={p.estado === "leyendo" ? undefined : () => tocarPendiente(p)}
              afuera={p.estado === "leyendo" ? <Esquina color={L.lapiz} /> : <Icono nombre={p.audio ? "microfono" : "renombrar"} color={L.lapiz} />}
            >
              <Text style={{ fontSize: 16, fontWeight: "500", color: L.lapiz }} numberOfLines={2}>
                {p.texto ? `«${p.texto}»` : "Audio"}
              </Text>
              <Text style={{ fontSize: 13, color: p.estado === "error" ? L.error : L.lapiz }}>
                {p.estado === "leyendo" ? "Anotando…" : p.estado === "error" ? (p.error ?? "No se pudo leer") : !isSignedIn ? "Ingresá con tu cuenta para anotarlo" : p.sinCupo ? "Se anota con Papelito Pro" : p.intentos ? "No se pudo leer: se intenta de nuevo solo" : "Se anota cuando vuelva la conexión"}
              </Text>
            </Renglon>
          ))}
        </>
      )}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen
        options={{
          title: "Caja",
          ...derechaEncabezado(
            <View style={{ flexDirection: "row" }}>
              <BotonEncabezado icono={buscar === null ? "buscar" : "cerrar"} etiqueta={buscar === null ? "Buscar" : "Dejar de buscar"} onPress={() => setBuscar(buscar === null ? "" : null)} />
              <BotonEncabezado icono="menu" etiqueta="Más opciones" onPress={menu} />
            </View>,
          ),
        }}
      />
      <View style={{ backgroundColor: L.tapa, paddingBottom: 12, gap: 8 }}>
        {buscar !== null ? (
          <View style={{ marginHorizontal: 16, height: 48, backgroundColor: L.sobreTapa, borderRadius: 8, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }}>
            <Icono nombre="buscar" color={L.lapiz} tam={20} />
            <TextInput autoFocus value={buscar} onChangeText={setBuscar} placeholder="Buscar en todos los meses" placeholderTextColor={L.lapiz} accessibilityLabel="Buscar en Caja" returnKeyType="search" cursorColor={L.tapa} style={{ flex: 1, fontSize: 15, color: L.tinta, paddingVertical: 0 }} />
          </View>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 4 }}>
            <BotonEncabezado icono="izquierda" etiqueta="Mes anterior" onPress={() => cambiarMes(-1)} />
            <Text style={{ flex: 1, textAlign: "center", fontFamily: L.condensada, fontSize: 18, color: L.sobreTapa }} accessibilityRole="header" accessibilityLiveRegion="polite">
              {nombreMes(mes)}
            </Text>
            {haySiguiente ? <BotonEncabezado icono="derecha" etiqueta="Mes siguiente" onPress={() => cambiarMes(1)} /> : <View style={{ width: 48, height: 48 }} />}
          </View>
        )}
        <View style={{ flexDirection: "row", paddingHorizontal: 16, gap: 8 }}>
          <Total nombre="Entró" pesos={pesos.entro} dolares={dolares?.entro} />
          <Total nombre="Salió" pesos={pesos.salio} dolares={dolares?.salio} />
          <Total nombre={pesos.saldo < 0 ? "Faltan" : "Quedan"} pesos={Math.abs(pesos.saldo)} dolares={dolares?.saldo} />
        </View>
        {!buscando && delMes.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 8 }}>
            <ChipTapa texto="Por día" activo={vista === "dia" && !categoria} onPress={() => (setVista("dia"), setCategoria(null))} />
            <ChipTapa texto="Por categoría" activo={vista === "categoria"} onPress={() => (setVista("categoria"), setCategoria(null))} />
            {categoria && <ChipTapa texto={categoria.nombre} etiqueta={`Viendo ${categoria.nombre}. Tocá para ver todo`} activo onPress={() => setCategoria(null)} />}
          </ScrollView>
        )}
      </View>

      {vista === "categoria" && !buscando && delMes.length > 0 ? (
        <ScrollView contentContainerStyle={{ paddingBottom: colchon }}>
          <Categorias
            movs={delMes}
            onElegir={(tipo, nombre) => {
              setCategoria({ tipo, nombre });
              setVista("dia");
            }}
          />
        </ScrollView>
      ) : (
        <SectionList
          sections={secciones}
          keyExtractor={(f) => f.clave}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: colchon }}
          ListHeaderComponent={cabecera}
          ListEmptyComponent={
            pendientes.length > 0 && !buscando ? undefined : (
              <View style={{ paddingTop: 72, paddingLeft: L.margenX + 16, paddingRight: 24, gap: 8 }}>
                <Text style={{ fontFamily: L.condensada, fontSize: 18, color: L.tapa }}>{buscando ? "NO ENCONTRÉ NADA" : todos.length ? "NADA ANOTADO ESTE MES" : "CONTAME EN QUÉ GASTASTE"}</Text>
                <Text style={{ fontSize: 15, lineHeight: 22, color: L.lapiz }}>
                  {buscando ? "Probá con otra palabra o con el importe." : "Tocá Grabar y decilo como te salga: «gasté quince lucas en nafta y cobré ochenta mil de Pérez». También podés compartir un audio de WhatsApp con Papelito."}
                </Text>
              </View>
            )
          }
          renderSectionHeader={({ section }) => <Rotulo texto={section.titulo} />}
          renderItem={({ item }) => (item.clase === "nota" ? <Nota texto={item.texto} cuando={item.cuando} /> : <RenglonMovimiento m={item.m} primero={item.primero} />)}
        />
      )}

      <Pie>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BotonTapa texto="Escribir" icono="renombrar" onPress={() => alAnotar(() => void escribir(() => getToken()))} />
          <BotonTapa texto="Grabar" icono="microfono" principal ancho={1.8} onPress={() => alAnotar(() => router.push("/grabar"))} />
        </View>
      </Pie>
    </View>
  );
}

function Total({ nombre, pesos, dolares }: { nombre: string; pesos: number; dolares?: number }) {
  return (
    <View style={{ flex: 1 }} accessible>
      <Text style={{ fontSize: 13, color: L.sobreTapaSuave }}>{nombre}</Text>
      <Text style={{ fontSize: 16, fontWeight: "500", color: L.sobreTapa, fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {/* Sin centavos: es para mirar de un vistazo y en tres columnas no entran. */}
        {plata(Math.round(pesos))}
      </Text>
      {!!dolares && (
        <Text style={{ fontSize: 13, color: L.sobreTapaSuave, fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {plata(dolares, "USD")}
        </Text>
      )}
    </View>
  );
}

/** Lo que se dijo, entre comillas, sobre el renglón marcado. */
function Nota({ texto, cuando }: { texto: string; cuando: string }) {
  return (
    <Renglon elegido estilo={{ minHeight: 52 }} afuera={<Text style={{ fontSize: 12, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{cuando}</Text>}>
      <Text style={{ fontSize: 14, lineHeight: 19, color: L.tinta }}>«{texto}»</Text>
    </Renglon>
  );
}

function RenglonMovimiento({ m, primero }: { m: Movimiento; primero: boolean }) {
  const entro = m.tipo === "ingreso";
  return (
    <Renglon
      onPress={() => router.push({ pathname: "/movimiento/[id]", params: { id: m.id } })}
      etiqueta={`${entro ? "Ingreso" : "Gasto"}: ${m.detalle || m.categoria}, ${plata(m.monto, m.moneda)}, ${m.categoria}. Corregir`}
      afuera={primero ? <Icono nombre={m.origen === "audio" ? "microfono" : m.origen === "texto" ? "renombrar" : "archivo"} color={L.tapa} /> : undefined}
      derecha={
        m.monto === null ? (
          <View style={{ alignItems: "flex-end", gap: 2 }}>
            <Text style={{ fontSize: 13, fontWeight: "500", color: L.aviso }}>Sin importe</Text>
            <View style={{ width: 64, height: 5, borderTopWidth: 1.5, borderBottomWidth: 1.5, borderColor: L.aviso }} />
          </View>
        ) : (
          <Text style={{ fontSize: 17, fontWeight: "500", color: entro ? L.ok : L.tinta, fontVariant: ["tabular-nums"] }}>{`${entro ? "+ " : ""}${plata(m.monto, m.moneda)}`}</Text>
        )
      }
    >
      <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }} numberOfLines={2}>
        {m.detalle || m.categoria}
      </Text>
      <Text style={{ fontSize: 13, color: L.lapiz }} numberOfLines={1}>
        {m.categoria}
      </Text>
    </Renglon>
  );
}

function Categorias({ movs, onElegir }: { movs: Movimiento[]; onElegir: (tipo: Movimiento["tipo"], nombre: string) => void }) {
  const grupos = (["ARS", "USD"] as const).flatMap((moneda) =>
    (["gasto", "ingreso"] as const).map((tipo) => ({ moneda, tipo, filas: porCategoria(movs, tipo, moneda) })),
  );
  const hay = grupos.filter((g) => g.filas.length);
  if (!hay.length) return <AccionHoja icono="aviso" texto="Faltan los importes" detalle="Tocá Por día y completalos" onPress={() => {}} />;
  return hay.map(({ moneda, tipo, filas }) => {
    const total = filas.reduce((s, f) => s + f.total, 0);
    return (
      <View key={moneda + tipo}>
        <Rotulo texto={`${tipo === "gasto" ? "En qué se fue" : "De dónde entró"}${moneda === "USD" ? " · dólares" : ""}`} />
        {filas.map((f) => {
          const parte = f.total / total;
          const n = movs.filter((m) => m.tipo === tipo && m.moneda === moneda && m.categoria === f.categoria && m.monto !== null).length;
          return (
            <View key={f.categoria}>
              <Renglon
                onPress={() => onElegir(tipo, f.categoria)}
                etiqueta={`${f.categoria}, ${plata(f.total, moneda)}, ${Math.round(parte * 100)} por ciento. Ver los movimientos`}
                afuera={<Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{parte < 0.01 ? "<1 %" : `${Math.round(parte * 100)} %`}</Text>}
                derecha={<Text style={{ fontSize: 17, fontWeight: "500", color: tipo === "ingreso" ? L.ok : L.tinta, fontVariant: ["tabular-nums"] }}>{plata(f.total, moneda)}</Text>}
              >
                <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>{f.categoria}</Text>
                <Text style={{ fontSize: 13, color: L.lapiz }}>{n === 1 ? "1 anotado" : `${n} anotados`}</Text>
              </Renglon>
              {/* La raya del renglón, pintada en tinta según la parte del total. */}
              <View pointerEvents="none" style={{ position: "absolute", left: L.margenX + 2, right: 20, bottom: 0, height: 3 }}>
                <View style={{ width: `${Math.max(1, parte * 100)}%`, height: 3, backgroundColor: L.tinta }} />
              </View>
            </View>
          );
        })}
      </View>
    );
  });
}
