// Consultar CUIT: el CUIT de una persona o empresa (tipeado, gratis) o la foto de un cheque (una lectura)
// y el informe del Banco Central ordenado como una hoja de la libreta, con el semáforo arriba.
// No se guarda nada en el teléfono.
import { useAuth } from "@clerk/expo";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  formatoCuit,
  nombrePeriodo,
  renglonesArca,
  resumenArca,
  totalDeuda,
  type Cheque,
  type InformeLibrador,
  type Motivo,
  type NivelRiesgo,
  type RespuestaConsulta,
  type Tono,
} from "@lector/core/cheque";
import { cuitValido } from "@lector/core/validate";
import { consultarLibrador, esSinCupo, leerCheque } from "@/lib/api";
import { abrirPlanes, refrescarCupo } from "@/lib/cobros";
import { fechaCorta, importe } from "@/lib/formato";
import { paraSubir } from "@/lib/procesar";
import { avisar } from "@/ui/avisos";
import { libreta as L } from "@/ui/estilos";
import { BotonEncabezado, BotonTapa, EstadoTapa, Icono, Pie, Renglon, Rotulo, type NombreIcono } from "@/ui/libreta";

type Etapa = { tipo: "entrada" } | { tipo: "ocupado"; texto: string } | { tipo: "resultado"; consulta: RespuestaConsulta; cheque: Cheque | null };

const COLOR_TONO: Record<Tono, string> = { bien: L.ok, ojo: L.aviso, mal: L.error, info: L.lapiz };
const PALABRA_TONO: Record<Tono, string> = { bien: "Bien", ojo: "Ojo", mal: "Mal", info: "Dato" };
const NIVEL: Record<NivelRiesgo, { texto: string; color: string; luz: number | null }> = {
  bajo: { texto: "Riesgo bajo", color: L.ok, luz: 2 },
  medio: { texto: "Riesgo medio", color: L.aviso, luz: 1 },
  alto: { texto: "Riesgo alto", color: L.error, luz: 0 },
  sin_historial: { texto: "Sin historial", color: L.lapiz, luz: null },
};
const COLOR_SITUACION = (s: number) => (s <= 1 ? L.ok : s === 2 ? L.aviso : L.error);

/** "30712345671" mientras se tipea → "30-71234567-1". */
function conGuiones(digitos: string): string {
  const d = digitos.slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 10) return `${d.slice(0, 2)}-${d.slice(2)}`;
  return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
}

export default function CuitPantalla() {
  const insets = useSafeAreaInsets();
  const { getToken, isSignedIn } = useAuth();
  const [cuit, setCuit] = useState("");
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "entrada" });
  // Lo leído de un cheque cuyo CUIT no salió: se corrige a mano y se consulta igual (con banco y número).
  const [chequeLeido, setChequeLeido] = useState<Cheque | null>(null);
  const token = () => getToken();
  const valido = cuit.length === 11 && cuitValido(cuit);

  async function consultar() {
    if (!isSignedIn) return router.push("/ingresar");
    if (!valido) return avisar("error", "Revisá el CUIT", "Tiene que tener 11 números y el último tiene que cerrar.");
    const datos = chequeLeido?.codigoBanco && chequeLeido.numero ? { codigoBanco: chequeLeido.codigoBanco, numero: chequeLeido.numero } : null;
    setEtapa({ tipo: "ocupado", texto: "Consultando al Banco Central…" });
    try {
      const consulta = await consultarLibrador(cuit, datos, token);
      setEtapa({ tipo: "resultado", consulta, cheque: chequeLeido ? { ...chequeLeido, cuitLibrador: cuit } : null });
    } catch (e) {
      setEtapa({ tipo: "entrada" });
      avisar("error", "No se pudo consultar", e instanceof Error ? e.message : String(e));
    }
  }

  async function escanear() {
    if (!isSignedIn) return router.push("/ingresar");
    const permiso = await ImagePicker.requestCameraPermissionsAsync();
    if (!permiso.granted) return avisar("error", "Sin permiso para la cámara", "Podés tipear el CUIT, que además es gratis.");
    const foto = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
    if (foto.canceled || !foto.assets[0]) return;
    setEtapa({ tipo: "ocupado", texto: "Leyendo el cheque…" });
    try {
      const r = await leerCheque(await paraSubir(foto.assets[0].uri), token);
      refrescarCupo(token);
      if (r.consulta) {
        setChequeLeido(null);
        setEtapa({ tipo: "resultado", consulta: r.consulta, cheque: r.cheque });
        return;
      }
      // No salió el CUIT o no respondió el BCRA: queda lo leído en el campo para corregir y consultar gratis.
      setChequeLeido(r.cheque);
      setCuit((r.cheque.cuitLibrador ?? "").replace(/\D/g, "").slice(0, 11));
      setEtapa({ tipo: "entrada" });
      avisar("aviso", "Falta un paso", r.error ?? "Revisá el CUIT y tocá Consultar.");
    } catch (e) {
      setEtapa({ tipo: "entrada" });
      if (esSinCupo(e)) {
        abrirPlanes();
        return avisar("aviso", "No te quedan lecturas", "Tipeá el CUIT: consultar así es gratis.");
      }
      avisar("error", "No se pudo leer el cheque", e instanceof Error ? e.message : String(e));
    }
  }

  function otra() {
    setCuit("");
    setChequeLeido(null);
    setEtapa({ tipo: "entrada" });
  }

  const resultado = etapa.tipo === "resultado" ? etapa : null;

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <View style={{ backgroundColor: L.tapa, paddingTop: insets.top, paddingBottom: 16 }}>
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingLeft: 4, paddingRight: 8 }}>
          <BotonEncabezado icono="atras" etiqueta="Volver" onPress={() => (resultado ? otra() : router.back())} />
          <Text style={{ flex: 1, paddingLeft: 8, color: L.sobreTapa, fontSize: 20, fontFamily: L.condensada }} accessibilityRole="header">
            {resultado ? (resultado.cheque ? "Cheque" : "Informe") : "Consultar CUIT"}
          </Text>
        </View>
        {resultado ? (
          <EtiquetaCheque informe={resultado.consulta.informe} cheque={resultado.cheque} />
        ) : (
          <View style={{ marginHorizontal: 20 }}>
            <View style={{ height: 56, backgroundColor: L.papel, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 }}>
              <Icono nombre="credencial" color={L.lapiz} />
              <TextInput
                value={conGuiones(cuit)}
                onChangeText={(t) => setCuit(t.replace(/\D/g, "").slice(0, 11))}
                placeholder="CUIT a consultar"
                placeholderTextColor={L.lapiz}
                keyboardType="number-pad"
                returnKeyType="search"
                onSubmitEditing={consultar}
                editable={etapa.tipo === "entrada"}
                accessibilityLabel="CUIT de la persona o empresa"
                style={{ flex: 1, fontSize: 20, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"], paddingVertical: 0 }}
              />
              {valido && <Icono nombre="tildado" color={L.ok} />}
            </View>
            <Text style={{ color: L.sobreTapaSuave, fontSize: 13, paddingTop: 10 }}>
              {chequeLeido ? `Leímos el cheque N.º ${chequeLeido.numero ?? "—"}. Revisá el CUIT y consultá.` : cuit.length === 11 && !valido ? "Ese CUIT no cierra: revisá los números." : "Tipear el CUIT es gratis."}
            </Text>
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {resultado ? <Informe consulta={resultado.consulta} cheque={resultado.cheque} /> : <QueTeDecimos />}
      </ScrollView>

      <Pie flotante={false}>
        {etapa.tipo === "ocupado" ? (
          <EstadoTapa texto={etapa.texto} />
        ) : resultado ? (
          <View style={{ flexDirection: "row" }}>
            <BotonTapa principal texto="Consultar otro" onPress={otra} />
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <BotonTapa texto="Consultar" etiqueta="Consultar el CUIT tipeado, gratis" deshabilitado={!valido} onPress={consultar} />
              <BotonTapa principal ancho={2} icono="camara" texto="Escanear cheque" etiqueta="Sacarle una foto al cheque. Usa una lectura" onPress={escanear} />
            </View>
            <Text style={{ color: L.sobreTapaSuave, fontSize: 12, textAlign: "center", marginTop: -4 }}>Escanear usa 1 lectura</Text>
          </>
        )}
      </Pie>
    </View>
  );
}

/** El papel apoyado en la tapa: lo que se leyó del cheque, o solo el librador si se tipeó el CUIT. */
function EtiquetaCheque({ informe, cheque }: { informe: InformeLibrador; cheque: Cheque | null }) {
  const nombre = informe.denominacion ?? cheque?.librador ?? "Sin nombre";
  const den = informe.denuncia;
  return (
    <View style={{ marginHorizontal: 20, backgroundColor: L.papel, borderRadius: 8, paddingVertical: 12, paddingHorizontal: 14, gap: 4 }}>
      {cheque && (
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, color: L.lapiz, flexShrink: 1 }} numberOfLines={1}>
            {[cheque.banco ?? den?.banco, cheque.numero ? `N.º ${cheque.numero}` : null].filter(Boolean).join(" · ")}
          </Text>
          {cheque.fechaPago && <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>Pago {fechaCorta(cheque.fechaPago)}</Text>}
        </View>
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta, flexShrink: 1 }} selectable>
          {nombre}
        </Text>
        {cheque?.monto != null && <Text style={{ fontSize: 17, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>{importe(cheque.monto)}</Text>}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }} selectable>
          CUIT {formatoCuit(informe.cuit)}
        </Text>
        {den && <Text style={{ fontSize: 13, fontWeight: "500", color: den.denunciado ? L.error : L.ok }}>{den.denunciado ? "Denunciado" : "No denunciado"}</Text>}
      </View>
    </View>
  );
}

/** El semáforo dibujado: tres luces, prendida la del nivel. */
function Semaforo({ luz, color }: { luz: number | null; color: string }) {
  return (
    <View style={{ padding: 4, gap: 3, borderRadius: 9, borderWidth: 1.5, borderColor: L.lapiz }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: i === luz ? color : L.renglon, backgroundColor: i === luz ? color : "transparent" }} />
      ))}
    </View>
  );
}

function Informe({ consulta, cheque }: { consulta: RespuestaConsulta; cheque: Cheque | null }) {
  const { informe, veredicto } = consulta;
  const n = NIVEL[veredicto.nivel];
  const paraMirar = veredicto.motivos.filter((m) => m.tono === "ojo" || m.tono === "mal").length;
  const bajada =
    veredicto.nivel === "sin_historial" ? "No sabemos cómo paga" : paraMirar ? `${paraMirar} ${paraMirar === 1 ? "cosa" : "cosas"} para mirar` : "Nada para marcar";
  const total = totalDeuda(informe.deudas);
  const sinPagar = informe.rechazados.filter((r) => !r.fechaPago).length;
  return (
    <View>
      <Renglon afuera={<Semaforo luz={n.luz} color={n.color} />} estilo={{ minHeight: 80 }}>
        <Text style={{ fontFamily: L.condensada, fontSize: 22, color: n.color, textTransform: "uppercase" }} accessibilityRole="header">
          {n.texto}
        </Text>
        <Text style={{ fontSize: 13, color: L.lapiz, marginTop: 2 }}>{bajada}</Text>
      </Renglon>
      {veredicto.motivos.map((m, i) => (
        <RenglonMotivo key={i} motivo={m} />
      ))}

      {consulta.arca && (
        <Desplegable titulo="Inscripción en ARCA" resumen={resumenArca(consulta.arca)}>
          {renglonesArca(consulta.arca, { montoCheque: cheque?.monto }).map((m, i) => (
            <RenglonMotivo key={i} motivo={m} />
          ))}
          <Renglon>
            <Text style={{ fontSize: 12, lineHeight: 17, color: L.lapiz }}>Dice si tiene que aportar, no si pagó: los pagos solo los ve el titular con su clave fiscal.</Text>
          </Renglon>
        </Desplegable>
      )}

      {informe.deudas.length > 0 && (
        <Desplegable titulo="Deuda por entidad" resumen={`${importe(total.monto).replace(/,00$/, "")} · ${total.bancos} ${total.bancos === 1 ? "entidad" : "entidades"}`}>
          {informe.deudas.map((d) => (
            <Renglon
              key={d.entidad}
              afuera={<Text style={{ fontSize: 12, fontWeight: "500", color: d.situacion ? COLOR_SITUACION(d.situacion) : L.lapiz }}>{d.situacion ? `Sit. ${d.situacion}` : "Sin deuda"}</Text>}
              derecha={<Text style={{ fontSize: 17, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>{importe(d.monto).replace(/,00$/, "")}</Text>}
            >
              <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>{d.entidad}</Text>
              {d.diasAtraso > 0 && <Text style={{ fontSize: 13, color: L.lapiz }}>{d.diasAtraso} días de atraso</Text>}
            </Renglon>
          ))}
        </Desplegable>
      )}

      <Desplegable titulo="Cheques rechazados" resumen={informe.rechazados.length ? (sinPagar ? `${sinPagar} sin pagar` : `${informe.rechazados.length}, pagados`) : "Ninguno"}>
        {informe.rechazados.length ? (
          informe.rechazados.map((r, i) => (
            <Renglon
              key={i}
              afuera={<Text style={{ fontSize: 12, fontWeight: "500", color: r.fechaPago ? L.ok : L.error }}>{r.fechaPago ? "Pagado" : "Debe"}</Text>}
              derecha={<Text style={{ fontSize: 17, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>{importe(r.monto)}</Text>}
            >
              <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta, fontVariant: ["tabular-nums"] }}>N.º {r.numero}</Text>
              <Text style={{ fontSize: 13, color: L.lapiz }}>
                {r.causal.toLowerCase()} · {fechaCorta(r.fechaRechazo)}
              </Text>
            </Renglon>
          ))
        ) : (
          <Renglon>
            <Text style={{ fontSize: 13, color: L.lapiz }}>El Banco Central no tiene cheques rechazados de este CUIT.</Text>
          </Renglon>
        )}
      </Desplegable>

      {informe.historia.length > 0 && (
        <Desplegable titulo="Últimos 24 meses" resumen="peor situación de cada mes">
          <Historia informe={informe} />
        </Desplegable>
      )}

      {informe.faltan.length > 0 && (
        <Text style={{ fontSize: 13, color: L.aviso, paddingTop: 12, paddingLeft: L.margenX + 14, paddingRight: 20 }}>
          No pudimos traer {informe.faltan.map((f) => ({ deudas: "las deudas", historia: "la historia", rechazados: "los cheques rechazados", denuncia: "si está denunciado" })[f]).join(", ")}. Probá de nuevo en un rato.
        </Text>
      )}
      {consulta.arcaError && (
        <Text style={{ fontSize: 13, color: L.aviso, paddingTop: 12, paddingLeft: L.margenX + 14, paddingRight: 20 }}>No pudimos traer la inscripción en ARCA. Probá de nuevo en un rato.</Text>
      )}
      <Text style={{ fontSize: 12, lineHeight: 17, color: L.lapiz, paddingTop: 12, paddingLeft: L.margenX + 14, paddingRight: 20 }}>
        BCRA, Central de Deudores{informe.periodo ? ` · datos a ${nombrePeriodo(informe.periodo)}` : ""}. Las entidades informan una vez por mes.{consulta.arca ? " Inscripción: padrón de ARCA." : ""} Es una ayuda para decidir, no una garantía de cobro.
      </Text>
    </View>
  );
}

function RenglonMotivo({ motivo }: { motivo: Motivo }) {
  return (
    <Renglon afuera={<Text style={{ fontSize: 12, fontWeight: "500", color: COLOR_TONO[motivo.tono] }}>{PALABRA_TONO[motivo.tono]}</Text>}>
      <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>{motivo.titulo}</Text>
      {motivo.detalle && <Text style={{ fontSize: 13, color: L.lapiz, marginTop: 2 }}>{motivo.detalle}</Text>}
    </Renglon>
  );
}

/** Rótulo de la hoja que se abre y se cierra. */
function Desplegable({ titulo, resumen, children }: { titulo: string; resumen: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <View>
      <Renglon onPress={() => setAbierto(!abierto)} etiqueta={`${titulo}: ${resumen}. ${abierto ? "Cerrar" : "Abrir"}`} estilo={{ alignItems: "flex-end", paddingBottom: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", marginLeft: -2 }}>
          <Text style={{ flex: 1, fontFamily: L.condensada, fontSize: 14, letterSpacing: 0.7, color: L.tapa, textTransform: "uppercase" }}>{titulo}</Text>
          <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{resumen}</Text>
          <Icono nombre={(abierto ? "cerrarLista" : "abrir") as NombreIcono} color={L.lapiz} tam={20} />
        </View>
      </Renglon>
      {abierto && children}
    </View>
  );
}

/** La tira de 24 meses: un casillero por mes, del color de la peor situación. */
function Historia({ informe }: { informe: InformeLibrador }) {
  const meses = informe.historia.slice(-24);
  const primero = meses[0];
  const ultimo = meses[meses.length - 1];
  return (
    <Renglon estilo={{ minHeight: 96 }}>
      <View style={{ flexDirection: "row", gap: 2, height: 28 }} accessibilityLabel={`Situación de los últimos ${meses.length} meses`}>
        {meses.map((m) => (
          <View key={m.periodo} style={{ flex: 1, borderRadius: 2, backgroundColor: m.situacion ? COLOR_SITUACION(m.situacion) : L.renglon }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
        <Text style={{ fontSize: 12, color: L.lapiz }}>{primero && nombrePeriodo(primero.periodo)}</Text>
        <Text style={{ fontSize: 12, color: L.lapiz }}>{ultimo && nombrePeriodo(ultimo.periodo)}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 14, marginTop: 6 }}>
        <Leyenda color={L.ok} texto="Situación 1" />
        <Leyenda color={L.aviso} texto="2" />
        <Leyenda color={L.error} texto="3 a 5" />
        <Leyenda color={L.renglon} texto="Sin deuda" />
      </View>
    </Renglon>
  );
}

function Leyenda({ color, texto }: { color: string; texto: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
      <Text style={{ fontSize: 12, color: L.lapiz }}>{texto}</Text>
    </View>
  );
}

/** Antes de consultar: qué va a contestar la consulta. */
function QueTeDecimos() {
  const filas: [NombreIcono, string, string][] = [
    ["banco", "Cómo paga sus deudas", "Bancos, tarjetas y otras entidades: situación del 1 al 5"],
    ["bloqueado", "Cheques rechazados", "Sin fondos, y si después los pagó"],
    ["tendencia", "Si viene mejorando o empeorando", "Los últimos 24 meses"],
    ["credencial", "Si aporta a la seguridad social", "Monotributo, autónomos, empleador, IVA, Ganancias o Bienes Personales, según ARCA"],
    ["denuncia", "Si un cheque está denunciado", "Solo escaneando el cheque"],
  ];
  return (
    <View>
      <Rotulo texto="Qué te vamos a decir" />
      {filas.map(([icono, titulo, detalle]) => (
        <Renglon key={titulo} afuera={<Icono nombre={icono} color={L.lapiz} />}>
          <Text style={{ fontSize: 16, fontWeight: "500", color: L.tinta }}>{titulo}</Text>
          <Text style={{ fontSize: 13, color: L.lapiz, marginTop: 2 }}>{detalle}</Text>
        </Renglon>
      ))}
      <Text style={{ fontSize: 12, lineHeight: 17, color: L.lapiz, paddingTop: 12, paddingLeft: L.margenX + 14, paddingRight: 20 }}>
        Los datos son del Banco Central (Central de Deudores). Las entidades los informan una vez por mes.
      </Text>
    </View>
  );
}
