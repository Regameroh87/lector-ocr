// Una hoja grande: acomodar las esquinas, girarla, cambiarle el filtro o sacarla.
// Sirve para una foto en revisión (`?revision=<id>`) y para una hoja de un documento guardado
// (`?doc=<id>&pagina=<n>`); en ese caso se trabaja sobre la hoja ya guardada.
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { detectarBordes, ESQUINAS_TODA, procesarHoja, type Esquinas, type Filtro } from "../../modules/hojas";
import { cambiarPaginas, obtenerDocumentos, uriPagina } from "@/lib/almacen";
import { editarHoja, filtroDe, obtenerRevision } from "@/lib/entrada";
import { girar, guardarHojas } from "@/lib/procesar";
import { avisar } from "@/ui/avisos";
import { confirmar } from "@/ui/dialogos";
import { EditorEsquinas } from "@/ui/EditorEsquinas";
import { SelectorFiltro } from "@/ui/SelectorFiltro";
import { sacarDeRevision } from "@/ui/usar-entrada";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, BotonTapa, Pie } from "@/ui/libreta";

/** Gira las esquinas junto con la imagen (90° a la derecha): (x, y) → (1 − y, x), y la de abajo-izq pasa a ser arriba-izq. */
function girarEsquinas(q: Esquinas): Esquinas {
  const p = (i: number) => [1 - q[i * 2 + 1], q[i * 2]];
  return [...p(3), ...p(0), ...p(1), ...p(2)];
}

export default function HojaPantalla() {
  const params = useLocalSearchParams<{ revision?: string; doc?: string; pagina?: string }>();

  const enRevision = params.revision ? obtenerRevision()?.hojas.find((h) => h.id === params.revision) : undefined;
  const doc = params.doc ? obtenerDocumentos().find((d) => d.id === params.doc) : undefined;
  const indice = Number(params.pagina ?? 0);
  const nombrePagina = doc?.paginas[indice];

  const [base, setBase] = useState<string | null>(enRevision?.base ?? (nombrePagina ? uriPagina(nombrePagina) : null));
  const [esquinas, setEsquinas] = useState<Esquinas>(enRevision?.esquinas ?? ESQUINAS_TODA);
  // Una hoja guardada ya tiene su filtro: por defecto no se le aplica otro.
  const [filtro, setFiltro] = useState<Filtro>(enRevision ? filtroDe(enRevision) : "original");
  // La foto como llegó y cuánto se giró: cada giro sale de esta, así se comprime una sola vez
  // por más vueltas que le den (girar la ya girada iba perdiendo calidad en cada toque).
  const [original] = useState(base);
  const [giro, setGiro] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  // Cómo queda la foto con cada filtro, para verlo antes de tocar Listo (clave: filtro y foto).
  const [vistas, setVistas] = useState<Record<string, string>>({});
  const claveVista = `${filtro}|${base}`;

  useEffect(() => {
    if (!base || filtro === "original" || vistas[claveVista]) return;
    let vigente = true;
    // Entera y sin recortar: las puntas se siguen acomodando sobre la misma imagen.
    procesarHoja(base, null, filtro)
      .then((uri) => vigente && setVistas((v) => ({ ...v, [claveVista]: uri })))
      .catch(() => {});
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveVista]);

  if (!base) return null;
  const vista = filtro === "original" ? base : vistas[claveVista];

  async function rotar() {
    setOcupado(true);
    try {
      const nuevo = (giro + 90) % 360;
      setBase(nuevo === 0 ? original : await girar(original!, nuevo));
      setEsquinas(girarEsquinas(esquinas));
      setGiro(nuevo);
    } catch (err) {
      avisar("error", "No se pudo girar la hoja", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(false);
    }
  }

  async function detectar() {
    setOcupado(true);
    try {
      const { puntos, confianza } = await detectarBordes(base!);
      // Con poca confianza las puntas caen en cualquier lado (una captura de pantalla, un papel sobre
      // fondo claro): mejor no moverlas y avisar.
      if (confianza < 0.5) avisar("aviso", "No encontré bien los bordes", "Arrastrá los puntos a mano a las puntas del papel.");
      else setEsquinas(puntos);
    } catch {
      avisar("aviso", "No encontré los bordes", "Arrastrá los puntos a mano.");
    } finally {
      setOcupado(false);
    }
  }

  async function sacar() {
    if (enRevision) {
      // Si es la última pregunta antes; al quedar vacía, Revisar también se cierra.
      if (await sacarDeRevision(new Set([enRevision.id]))) router.back();
      return;
    }
    if (!doc || !nombrePagina) return;
    if (doc.paginas.length === 1) return avisar("aviso", "Es la única hoja", "Para sacarla, borrá el documento.");
    if (!(await confirmar({ titulo: "Sacar esta hoja", texto: "Se borra del documento.", boton: "Sacar", peligro: true }))) return;
    cambiarPaginas(doc.id, doc.paginas.filter((_, i) => i !== indice));
    router.back();
  }

  async function listo() {
    const toda = esquinas.every((v, i) => v === ESQUINAS_TODA[i]);
    if (enRevision) {
      // La revisión rehace la hoja sola; se puede volver ya.
      void editarHoja(enRevision.id, { base: base!, esquinas: toda ? null : esquinas, filtro, confianza: 1 });
      return router.back();
    }
    if (!doc || !nombrePagina) return router.back();
    if (toda && filtro === "original" && giro === 0) return router.back();
    setOcupado(true);
    try {
      const resultado = await procesarHoja(base!, toda ? null : esquinas, filtro);
      const [nueva] = await guardarHojas([resultado]);
      cambiarPaginas(doc.id, doc.paginas.map((p, i) => (i === indice ? nueva : p)));
      router.back();
    } catch (err) {
      avisar("error", "No se pudo guardar la hoja", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: L.tapa }}>
      <Stack.Screen
        options={{
          title: "Acomodar hoja",
          headerRight: () => (
            <View style={{ flexDirection: "row" }}>
              <BotonEncabezado icono="girar" etiqueta="Girar la hoja" onPress={() => !ocupado && rotar()} />
              <BotonEncabezado icono="borrar" etiqueta="Sacar esta hoja" onPress={() => !ocupado && sacar()} />
            </View>
          ),
        }}
      />
      <View style={{ flex: 1, margin: 24 }}>
        <EditorEsquinas uri={vista ?? base} esquinas={esquinas} onCambio={setEsquinas} />
      </View>
      <Text style={{ color: L.sobreTapaSuave, fontSize: 13, textAlign: "center", paddingHorizontal: 20, paddingBottom: 8 }}>
        {vista ? "Arrastrá los puntos a las puntas del papel." : "Aplicando el filtro…"}
      </Text>
      <Pie flotante={false}>
        {/* Girar y Sacar van arriba, en el encabezado: con cuatro botones acá, "Listo" no entraba. */}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <BotonTapa texto="Buscar bordes" icono="bordes" etiqueta="Buscar los bordes del papel" onPress={detectar} deshabilitado={ocupado} />
          <BotonTapa texto="Hoja entera" icono="entera" etiqueta="Usar la hoja entera, sin recortar" onPress={() => setEsquinas(ESQUINAS_TODA)} deshabilitado={ocupado} />
        </View>
        <SelectorFiltro valor={filtro} onCambio={setFiltro} />
        {!enRevision && filtro !== "original" && (
          <Text style={{ color: L.sobreTapaSuave, fontSize: 13, textAlign: "center" }}>El filtro se aplica sobre la hoja como está guardada.</Text>
        )}
        <BotonTapa texto="Listo" icono="listo" principal cargando={ocupado} onPress={listo} />
      </Pie>
    </View>
  );
}
