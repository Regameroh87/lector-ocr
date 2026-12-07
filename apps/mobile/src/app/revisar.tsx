// Revisar fotos importadas: la app ya las recortó, las enderezó y les puso el filtro.
// Acá se ven todas juntas, se corrigen las dudosas (⚠), se ordenan y se guardan.
import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { cambiarFiltroGeneral, cerrarRevision, MAX_HOJAS, moverHoja, obtenerRevision, useRevision } from "@/lib/entrada";
import { SelectorFiltro } from "@/ui/SelectorFiltro";
import { sacarDeRevision, useEntrada } from "@/ui/usar-entrada";
import { libreta as L } from "@/ui/estilos";
import { AccionRotulo, Miniatura, PieEleccion } from "@/ui/Miniatura";
import { AccionHoja, BotonTapa, EstadoTapa, Icono, Pie, Renglon, Rotulo, useColchonPie } from "@/ui/libreta";

const HUECO = 14;

/** Las hojas con confianza menor a esto se marcan para revisar. */
const DUDOSA = 0.6;

export default function Revisar() {
  const revision = useRevision();
  const { width } = useWindowDimensions();
  const colchon = useColchonPie(3);
  const { guardar, ocupado, sumarFotos } = useEntrada();
  const [guardando, setGuardando] = useState(false);
  // Modo elegir varias (para sacarlas o mover una): null cuando no se está eligiendo.
  const [elegidas, setElegidas] = useState<Set<string> | null>(null);

  // Si se sale sin guardar (atrás), la revisión se descarta.
  useEffect(() => () => {
    if (obtenerRevision()) cerrarRevision();
  }, []);

  // Se sacaron todas las hojas (ya se confirmó el descarte): no queda nada que revisar, se vuelve.
  const vacia = revision?.hojas.length === 0;
  useEffect(() => {
    if (vacia) router.back();
  }, [vacia]);

  // Sin revisión abierta (ya se guardó o se descartó) no hay nada que mostrar: se vuelve.
  if (!revision) return <SinRevision />;
  if (vacia) return null;
  const { hojas, filtro, destino } = revision;
  const procesando = hojas.some((h) => h.estado === "procesando");
  const dudosas = hojas.filter((h) => h.estado === "lista" && h.confianza < DUDOSA).length;
  // Se guardan solo las que quedaron bien: las que fallaron no entran en la cuenta del botón.
  const cuantas = hojas.filter((h) => h.estado === "lista" && h.resultado).length;
  const ancho = (width - 20 * 2 - HUECO * 2) / 3;

  function alternar(id: string) {
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function sacarElegidas() {
    if (elegidas && (await sacarDeRevision(elegidas))) setElegidas(null);
  }

  const unaElegida = elegidas?.size === 1 ? hojas.findIndex((h) => elegidas.has(h.id)) : -1;

  async function listo() {
    const listas = hojas.filter((h) => h.estado === "lista" && h.resultado).map((h) => h.resultado!);
    if (!listas.length) return;
    setGuardando(true);
    await guardar(
      listas,
      destino,
      undefined,
      () => {
        cerrarRevision();
        // Hojas sumadas a un documento: se vuelve a él. Documento nuevo: guardar lo abre en lugar de Revisar.
        if (destino.tipo === "agregar") router.back();
      },
      true,
    );
    setGuardando(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ title: `Revisar ${hojas.length} ${hojas.length === 1 ? "hoja" : "hojas"}` }} />
      <ScrollView contentContainerStyle={{ paddingBottom: colchon }}>
        <Rotulo texto="Cómo quedaron" derecha={<AccionRotulo texto={elegidas ? "Listo" : "Elegir"} onPress={() => setElegidas(elegidas ? null : new Set())} />} />
        {dudosas > 0 ? (
          <Renglon afuera={<Icono nombre="aviso" color={L.aviso} />}>
            <Text style={{ fontSize: 15, color: L.aviso }}>
              {dudosas === 1 ? "En 1 hoja" : `En ${dudosas} hojas`} no encontré bien los bordes. Tocala para acomodar las esquinas.
            </Text>
          </Renglon>
        ) : (
          <Renglon>
            <Text style={{ fontSize: 13, color: L.lapiz }}>Tocá una hoja para acomodarla. Mantenela apretada para moverla o sacarla.</Text>
          </Renglon>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: HUECO, padding: 20 }}>
          {hojas.map((h, i) => {
            const dudosa = h.estado === "lista" && h.confianza < DUDOSA;
            return (
              <Miniatura
                key={h.id}
                uri={h.resultado}
                numero={i + 1}
                ancho={ancho}
                aviso={dudosa}
                eligiendo={!!elegidas}
                elegida={elegidas?.has(h.id)}
                onPress={() => (elegidas ? alternar(h.id) : h.estado !== "procesando" && router.push({ pathname: "/hoja", params: { revision: h.id } }))}
                onLongPress={() => (elegidas ? undefined : setElegidas(new Set([h.id])))}
                onSacar={() => void sacarDeRevision(new Set([h.id]))}
              >
                {h.estado === "procesando" && (
                  <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(246,248,251,0.6)" }}>
                    <ActivityIndicator color={L.tapa} />
                  </View>
                )}
                {h.estado === "error" && (
                  <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", padding: 8, gap: 4 }}>
                    <Icono nombre="aviso" color={L.error} />
                    <Text style={{ color: L.error, fontSize: 12, textAlign: "center" }}>No se pudo preparar. Tocá para reintentar.</Text>
                  </View>
                )}
              </Miniatura>
            );
          })}
          {/* Como "Agregar hoja" en un documento: el lugar de la próxima hoja, al final. */}
          {!elegidas && hojas.length < MAX_HOJAS && (
            <Pressable
              onPress={sumarFotos}
              disabled={guardando || !!ocupado}
              accessibilityRole="button"
              accessibilityLabel="Agregar hojas"
              style={({ pressed }) => ({ width: ancho, aspectRatio: 0.72, borderWidth: 1.5, borderStyle: "dashed", borderColor: L.tapa, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: pressed ? L.seleccionado : "transparent" })}
            >
              <Icono nombre="mas" color={L.tapa} tam={28} />
              <Text style={{ fontSize: 14, fontWeight: "600", color: L.tapa, textAlign: "center", paddingHorizontal: 6 }}>Agregar hojas</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <Pie>
        {elegidas ? (
          <PieEleccion
            cantidad={elegidas.size}
            total={hojas.length}
            onTodas={() => setElegidas(elegidas.size === hojas.length ? new Set() : new Set(hojas.map((h) => h.id)))}
            onCancelar={() => setElegidas(null)}
            onSacar={sacarElegidas}
            onMover={(d) => unaElegida >= 0 && moverHoja(hojas[unaElegida].id, d)}
            puedeAntes={unaElegida > 0}
            puedeDespues={unaElegida >= 0 && unaElegida < hojas.length - 1}
          />
        ) : (
          <>
        <SelectorFiltro valor={filtro} onCambio={cambiarFiltroGeneral} />
        {procesando || guardando || ocupado ? (
          <EstadoTapa texto={ocupado ?? (procesando ? "Preparando hojas…" : "Guardando…")} />
        ) : (
          <BotonTapa texto={cuantas === 1 ? "Guardar la hoja" : `Guardar ${cuantas} hojas`} icono="listo" principal onPress={listo} deshabilitado={!cuantas} />
        )}
          </>
        )}
      </Pie>
    </View>
  );
}

function SinRevision() {
  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Rotulo texto="Revisar hojas" />
      <Renglon>
        <Text style={{ fontSize: 15, color: L.lapiz }}>No hay hojas para revisar.</Text>
      </Renglon>
      <AccionHoja icono="cerrar" texto="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
    </View>
  );
}
