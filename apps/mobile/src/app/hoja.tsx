// Una hoja de un documento (`?doc=<id>&pagina=<n>`) grande: acomodar las esquinas, girarla, cambiarle
// el filtro o sacarla. Si la hoja salió de una foto, se trabaja sobre la foto entera (se recorta de nuevo
// sin perder nada); si no (un PDF, el escáner del iPhone), sobre la hoja como está guardada.
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { detectarBordes, ESQUINAS_TODA, procesarHoja, type Esquinas, type Filtro } from "../../modules/hojas";
import { cambiarPaginas, fuenteDe, obtenerDocumentos, uriFoto, uriPagina } from "@/lib/almacen";
import { NO_SE_GUARDO } from "@/lib/indice";
import { girar, guardarHojas } from "@/lib/procesar";
import { avisar } from "@/ui/avisos";
import { confirmar } from "@/ui/dialogos";
import { EditorEsquinas } from "@/ui/EditorEsquinas";
import { SelectorFiltro } from "@/ui/SelectorFiltro";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, derechaEncabezado, BotonTapa, Pie } from "@/ui/libreta";

/** Gira las esquinas junto con la imagen (90° a la derecha): (x, y) → (1 − y, x), y la de abajo-izq pasa a ser arriba-izq. */
function girarEsquinas(q: Esquinas): Esquinas {
  const p = (i: number) => [1 - q[i * 2 + 1], q[i * 2]];
  return [...p(3), ...p(0), ...p(1), ...p(2)];
}

export default function HojaPantalla() {
  const params = useLocalSearchParams<{ doc?: string; pagina?: string }>();

  const doc = params.doc ? obtenerDocumentos().find((d) => d.id === params.doc) : undefined;
  const indice = Number(params.pagina ?? 0);
  const nombrePagina = doc?.paginas[indice];
  // La foto de la que salió la hoja, con sus puntas y su filtro (si salió de una foto).
  const [fuente] = useState(() => (nombrePagina ? fuenteDe(nombrePagina) : undefined));

  const [base, setBase] = useState<string | null>(fuente ? uriFoto(fuente.foto) : nombrePagina ? uriPagina(nombrePagina) : null);
  const [esquinas, setEsquinas] = useState<Esquinas>(fuente?.esquinas ?? ESQUINAS_TODA);
  // Una hoja guardada sin su foto ya tiene el filtro puesto: por defecto no se le aplica otro.
  const [filtro, setFiltro] = useState<Filtro>(fuente?.filtro ?? "original");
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
    if (!doc || !nombrePagina) return;
    if (doc.paginas.length === 1) return avisar("aviso", "Es la única hoja", "Para sacarla, borrá el documento.");
    if (!(await confirmar({ titulo: "Sacar esta hoja", texto: "Se borra del documento.", boton: "Sacar", peligro: true }))) return;
    if (!cambiarPaginas(doc.id, doc.paginas.filter((_, i) => i !== indice))) return avisar("error", "No se pudo sacar la hoja", NO_SE_GUARDO);
    router.back();
  }

  async function listo() {
    const toda = esquinas.every((v, i) => v === ESQUINAS_TODA[i]);
    const puntas = toda ? null : esquinas;
    if (!doc || !nombrePagina) return router.back();
    // Sin cambios no se rehace nada. Una hoja marcada por los bordes sí: con Listo queda como mirada.
    const igual = fuente
      ? giro === 0 && filtro === fuente.filtro && JSON.stringify(puntas) === JSON.stringify(fuente.esquinas) && fuente.confianza >= 0.6
      : toda && filtro === "original" && giro === 0;
    if (igual) return router.back();
    setOcupado(true);
    try {
      const resultado = await procesarHoja(base!, puntas, filtro);
      // La foto (girada si se giró) queda como fuente de la hoja nueva: se puede volver a acomodar.
      const [nueva] = await guardarHojas([resultado], [{ resultado, base: base!, esquinas: puntas, filtro, confianza: 1 }]);
      if (!cambiarPaginas(doc.id, doc.paginas.map((p, i) => (i === indice ? nueva : p)))) throw new Error(NO_SE_GUARDO);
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
          ...derechaEncabezado(
            <View style={{ flexDirection: "row" }}>
              <BotonEncabezado icono="girar" etiqueta="Girar la hoja" onPress={() => !ocupado && rotar()} />
              <BotonEncabezado icono="borrar" etiqueta="Sacar esta hoja" onPress={() => !ocupado && sacar()} />
            </View>,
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
        {!fuente && filtro !== "original" && (
          <Text style={{ color: L.sobreTapaSuave, fontSize: 13, textAlign: "center" }}>El filtro se aplica sobre la hoja como está guardada.</Text>
        )}
        <BotonTapa texto="Listo" icono="listo" principal cargando={ocupado} onPress={listo} />
      </Pie>
    </View>
  );
}
