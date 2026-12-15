// Los datos leídos de un documento, en su propia pantalla: el detalle queda para la hoja escaneada.
// Se llega desde "Extraer" o "Ver datos" en la barra del detalle.
import { useAuth } from "@clerk/expo";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { actualizarDocumento, useDocumento, useDocumentos } from "@/lib/almacen";
import { entregaDe, esRemito, resumir, textoCorto, tipoSugerido } from "@/lib/control";
import { compartirExport, type Formato } from "@/lib/exportar";
import { fechaCorta, importe, numeroComprobante, titulo } from "@/lib/formato";
import { leer } from "@/lib/procesar";
import { esFactura, seLee, TIPO_FACTURA, TIPO_REMITO } from "@/lib/tipos-documento";
import { MAX_PAGINAS_EXTRAER } from "@/lib/config";
import { soloArticulos } from "@lector/core/remito";
import { avisar } from "@/ui/avisos";
import { confirmar } from "@/ui/dialogos";
import { ESTADO_ARCA } from "@/ui/estado-arca";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, colorControl, Dato, Icono, Renglon, Rotulo } from "@/ui/libreta";
import { Esquina, volarAvion } from "@/ui/origami";

type Pestana = "datos" | "importes" | "items";

/** En qué pestaña se ve el dato que señala un aviso (`campo` viene de la validación: "total", "iva", "emisor.idFiscal"…). */
function pestanaDe(campo: string): Pestana {
  if (/^(total|iva|netoGravado|netoNoGravado|exento|percepciones)/.test(campo)) return "importes";
  if (campo.startsWith("items")) return "items";
  return "datos";
}

export default function DatosPantalla() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDocumento(id);
  const todos = useDocumentos();
  const { getToken, isSignedIn } = useAuth();
  const insets = useSafeAreaInsets();
  const [pestana, setPestana] = useState<Pestana>("datos");

  // El documento dejó de existir (se borró desde otro lado): se vuelve.
  const existio = useRef(false);
  useEffect(() => {
    if (doc) existio.current = true;
    else if (existio.current && router.canGoBack()) router.back();
  }, [doc]);

  if (!doc) return null;

  function leerDatos() {
    if (!isSignedIn) return router.push("/ingresar");
    leer([doc!.id], () => getToken());
  }

  const r = doc.resultado;
  const f = r?.factura;
  const arca = r ? ESTADO_ARCA[r.arca.estado] : null;
  // Si se controló junto con otros remitos, lo que se ve y se sigue es la entrega entera.
  const entrega = entregaDe(doc, todos);
  const control = f && esRemito(doc) && f.items.length > 0 ? resumir(entrega) : null;
  const sugerido = tipoSugerido(doc);

  async function reiniciarControl() {
    const texto = entrega.length > 1 ? `Se borra lo contado en los ${entrega.length} remitos de la entrega, y cada uno vuelve a controlarse solo.` : "Se borra lo contado en este remito.";
    if (await confirmar({ titulo: "Empezar de nuevo", texto, boton: "Borrar conteo", peligro: true })) for (const d of entrega) actualizarDocumento(d.id, { control: undefined });
  }

  async function exportar(formato: Formato, desde: { x: number; y: number }) {
    try {
      // El avión sale de donde se tocó y el menú de compartir se abre cuando ya está volando.
      await volarAvion(desde);
      await compartirExport([doc!], formato);
    } catch (err) {
      avisar("error", "No se pudo exportar", err instanceof Error ? err.message : String(err));
    }
  }

  // Cada aviso va a la pestaña del dato que señala; esa pestaña se marca con la doble raya ámbar.
  const avisos = r?.advertencias ?? [];
  const conImportes = !!f && (f.total !== null || f.iva.length > 0);
  const conItems = !!f && f.items.length > 0;
  const pestanas: { clave: Pestana; texto: string }[] = [
    { clave: "datos", texto: "Datos" },
    ...(conImportes ? [{ clave: "importes" as const, texto: "Importes" }] : []),
    ...(conItems ? [{ clave: "items" as const, texto: `Ítems · ${f!.items.length}` }] : []),
  ];
  // Si esa pestaña no está (no hay importes leídos), el aviso queda en Datos.
  const avisosDe = (p: Pestana) => avisos.filter((a) => (pestanas.some((x) => x.clave === pestanaDe(a.campo)) ? pestanaDe(a.campo) : "datos") === p);
  const vista: Pestana = pestanas.some((p) => p.clave === pestana) ? pestana : "datos";

  const paraRevisar = (p: Pestana) => {
    const lista = avisosDe(p);
    if (!lista.length) return null;
    return (
      <>
        <Rotulo texto="Para revisar" />
        {lista.map((a, i) => (
          <Renglon key={i} afuera={<Icono nombre="aviso" color={a.nivel === "error" ? L.error : L.aviso} tam={20} />}>
            <Text style={{ fontSize: 15, color: a.nivel === "error" ? L.error : L.aviso }}>{a.mensaje}</Text>
          </Renglon>
        ))}
      </>
    );
  };

  const paraElContador =
    f && esFactura(doc.tipo) ? (
      <>
        <Rotulo texto="Para el contador" />
        <AccionHoja icono="tabla" texto="Excel" detalle="Esta factura en una planilla" onPress={(e) => exportar("xlsx", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })} />
        <AccionHoja icono="tabla" texto="CSV" detalle="Para importar en el sistema contable" onPress={(e) => exportar("csv", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })} />
      </>
    ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      {pestanas.length > 1 && (
        <View accessibilityRole="tablist" style={{ height: 52, flexDirection: "row", borderBottomWidth: 1, borderColor: L.renglon }}>
          {pestanas.map((p) => {
            const activa = p.clave === vista;
            const revisar = avisosDe(p.clave).length > 0;
            return (
              <Pressable
                key={p.clave}
                onPress={() => setPestana(p.clave)}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                accessibilityLabel={revisar ? `${p.texto}, hay algo para revisar` : p.texto}
                style={({ pressed }) => ({ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? L.seleccionado : "transparent" })}
              >
                <View>
                  <Text style={{ fontFamily: L.condensada, fontSize: 14, letterSpacing: 0.7, color: activa ? L.tapa : L.lapiz }}>{p.texto.toUpperCase()}</Text>
                  {/* Algo para revisar en esta pestaña: la misma doble raya ámbar que bajo un importe en la lista. */}
                  {revisar && (
                    <View style={{ marginTop: 2, gap: 1.5 }}>
                      <View style={{ height: 1.5, backgroundColor: L.aviso }} />
                      <View style={{ height: 1.5, backgroundColor: L.aviso }} />
                    </View>
                  )}
                </View>
                {activa && <View style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 3, backgroundColor: L.tapa }} />}
              </Pressable>
            );
          })}
        </View>
      )}

      <ScrollView key={vista} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        {vista === "datos" && (
          <>
            {sugerido && (
              // Lo leído no cuadra con el tipo elegido: se avisa y decide el usuario. Lo leído se conserva.
              <>
                <Renglon afuera={<Icono nombre="aviso" color={L.aviso} />}>
                  <Text style={{ fontSize: 15, fontWeight: "600", color: L.aviso }}>{sugerido === "remito" ? "Parece un remito, no una factura" : "Parece una factura, no un remito"}</Text>
                  <Text style={{ fontSize: 13, color: L.lapiz }}>
                    {sugerido === "remito" ? "No tiene importes, IVA ni CAE. Mientras sea factura, no entra al Excel." : "Tiene CAE o IVA discriminado, como una factura."}
                  </Text>
                </Renglon>
                <AccionHoja
                  icono="listo"
                  texto={sugerido === "remito" ? "Cambiar a Remito" : "Cambiar a Factura"}
                  onPress={() =>
                    actualizarDocumento(doc.id, {
                      tipo: sugerido === "remito" ? TIPO_REMITO : TIPO_FACTURA,
                      tipoConfirmado: true,
                      // Como factura se leyeron hasta 5 hojas; como remito se leen todas: hay que volver a leerlo.
                      ...(sugerido === "remito" && doc.paginas.length > MAX_PAGINAS_EXTRAER && { estado: "escaneado" as const, resultado: undefined, control: undefined }),
                    })
                  }
                />
                <AccionHoja icono="cerrar" texto={sugerido === "remito" ? "Es una factura, dejarla así" : "Es un remito, dejarlo así"} onPress={() => actualizarDocumento(doc.id, { tipoConfirmado: true })} />
              </>
            )}

            {doc.estado === "escaneado" && seLee(doc.tipo) && (
              <AccionHoja
                icono="leer"
                texto={isSignedIn ? "Extraer datos" : "Ingresar para extraer datos"}
                detalle={esRemito(doc) ? "Para controlar la mercadería o pasarlo a Excel" : "CUIT, importes y CAE, para el Excel o para verlos acá"}
                onPress={leerDatos}
              />
            )}

            {(doc.estado === "pendiente" || doc.estado === "procesando") && (
              <Renglon afuera={<Esquina color={L.lapiz} />}>
                <Text style={{ fontSize: 16, color: L.lapiz }}>{doc.progreso ?? "Leyendo el documento…"}</Text>
              </Renglon>
            )}

            {doc.estado === "error" && (
              <>
                <Renglon afuera={<Icono nombre="aviso" color={L.error} />}>
                  <Text style={{ fontSize: 15, color: L.error }}>{doc.error}</Text>
                </Renglon>
                <AccionHoja icono="leer" texto="Reintentar" onPress={leerDatos} />
              </>
            )}

            {r && f && (
              <>
                {paraRevisar("datos")}

                {control && (
                  <>
                    <Rotulo
                      texto={entrega.length > 1 ? `Control de la entrega · ${entrega.length} remitos` : "Control de recepción"}
                      derecha={<Text style={{ fontSize: 13, fontWeight: "600", color: colorControl(control) }}>{textoCorto(control)}</Text>}
                    />
                    {control.empezado && <Dato etiqueta="Escaneado" valor={`${control.contado} de ${control.esperado} unidades`} />}
                    {control.faltan > 0 && <Dato etiqueta="Faltan" valor={`${control.faltan} ${control.faltan === 1 ? "unidad" : "unidades"}`} />}
                    {control.sobran > 0 && <Dato etiqueta="Sobran" valor={`${control.sobran} ${control.sobran === 1 ? "unidad" : "unidades"}`} />}
                    {/* Primero lo que falta y después lo que sobra, de los productos del remito. */}
                    {control.empezado &&
                      control.lineas
                        .filter((l) => l.estado === "falta" || l.estado === "sobra")
                        .sort((x, y) => (x.estado === y.estado ? 0 : x.estado === "falta" ? -1 : 1))
                        .slice(0, 6)
                        .map((l) => (
                          <Renglon key={`${l.docId}-${l.indice}`} afuera={<Text style={{ fontSize: 13, fontWeight: "600", color: l.estado === "falta" ? L.lapiz : L.error }}>{l.estado === "falta" ? "Falta" : "Sobra"}</Text>}>
                            <Text style={{ fontSize: 15, color: L.tinta }} numberOfLines={1}>
                              {Math.abs((l.esperado ?? 0) - l.contado)} · {l.descripcion}
                            </Text>
                            {/* De otro remito de la entrega: se dice de cuál. */}
                            {l.docId !== doc.id && (
                              <Text style={{ fontSize: 13, color: L.lapiz }} numberOfLines={1}>
                                {titulo(entrega.find((d) => d.id === l.docId) ?? doc)}
                              </Text>
                            )}
                          </Renglon>
                        ))}
                    {/* Lo que llegó y no está en el remito: lista aparte, no se suma a lo contado. */}
                    {control.ajenos.length > 0 && (
                      <Rotulo
                        texto={entrega.length > 1 ? "Fuera de los remitos" : "Fuera del remito"}
                        derecha={<Text style={{ fontSize: 13, fontWeight: "600", color: L.error, fontVariant: ["tabular-nums"] }}>{control.ajenos.length}</Text>}
                      />
                    )}
                    {control.ajenos.slice(0, 5).map((a) => (
                      <Renglon key={`ajeno-${a.codigo}`} afuera={<Icono nombre="aviso" color={L.error} tam={20} />}>
                        <Text style={{ fontSize: 15, color: L.tinta, fontVariant: ["tabular-nums"] }} numberOfLines={1} selectable>
                          {a.codigo}
                        </Text>
                        <Text style={{ fontSize: 13, color: L.lapiz }}>{a.veces === 1 ? "Leído una vez" : `Leído ${a.veces} veces`}</Text>
                      </Renglon>
                    ))}
                    {control.ajenos.length > 5 && (
                      <Renglon>
                        <Text style={{ fontSize: 13, color: L.lapiz }}>Y {control.ajenos.length - 5} más: se ven todos en Seguir controlando.</Text>
                      </Renglon>
                    )}
                    {control.sinCodigo > 0 && (
                      <Renglon>
                        <Text style={{ fontSize: 13, color: L.lapiz }}>
                          {control.sinCodigo === control.lineas.length
                            ? `${entrega.length > 1 ? "Los remitos no muestran" : "El remito no muestra"} códigos: se cuenta a mano con + y −.`
                            : `${control.sinCodigo} ${control.sinCodigo === 1 ? "producto no tiene" : "productos no tienen"} código en ${entrega.length > 1 ? "los remitos" : "el remito"}: se cuentan a mano.`}
                        </Text>
                      </Renglon>
                    )}
                    <AccionHoja icono="escanear" texto={control.empezado ? "Seguir controlando" : "Controlar mercadería"} onPress={() => router.push({ pathname: "/controlar/[id]", params: { id: entrega.map((d) => d.id).join(",") } })} />
                    {control.empezado && <AccionHoja icono="borrar" texto="Empezar de nuevo" peligro onPress={reiniciarControl} />}
                  </>
                )}

                {/* Un remito leído para controlar stock trae solo los artículos: sin datos del comprobante que mostrar. */}
                {!(esRemito(doc) && soloArticulos(f)) && (
                  <>
                    <Rotulo texto="Comprobante" derecha={arca && <Text style={{ fontSize: 13, fontWeight: "600", color: arca.color }}>ARCA: {arca.txt}</Text>} />
                    <Dato etiqueta="Número" valor={numeroComprobante(f)} />
                    <Dato etiqueta="Fecha" valor={fechaCorta(f.fechaEmision)} />
                    <Dato etiqueta="Emisor" valor={f.emisor.razonSocial} />
                    <Dato etiqueta="CUIT emisor" valor={f.emisor.idFiscal} />
                    <Dato etiqueta="Receptor" valor={f.receptor.razonSocial} />
                    <Dato etiqueta="CUIT receptor" valor={f.receptor.idFiscal} />
                    <Dato etiqueta="CAE" valor={f.cae} />
                    {doc.qr && <Dato etiqueta="QR fiscal" valor="Leído" />}
                  </>
                )}

                {r.campos.length > 0 && (
                  <>
                    <Rotulo texto={doc.tipo.nombre} />
                    {r.campos.map((campo) => {
                      const v = f.extras?.[campo.clave] ?? null;
                      const txt = v === null ? "—" : campo.tipo === "fecha" && typeof v === "string" ? fechaCorta(v) : v;
                      return <Dato key={campo.clave} etiqueta={campo.nombre} valor={txt} />;
                    })}
                  </>
                )}

                {f.notas ? (
                  <Renglon>
                    <Text style={{ fontSize: 13, color: L.lapiz }}>{f.notas}</Text>
                  </Renglon>
                ) : null}

                {!conImportes && paraElContador}
                <Text style={{ fontSize: 12, color: L.lapiz, textAlign: "center", marginTop: 16 }}>
                  {/* El servidor solo le manda el modelo a un admin. */}
                  {r.uso.modelo ? `Leída con ${r.uso.modelo} · ` : "Leída en "}
                  {(r.uso.ms / 1000).toFixed(1).replace(".", ",")} s
                </Text>
              </>
            )}
          </>
        )}

        {vista === "importes" && f && (
          <>
            {paraRevisar("importes")}
            <Rotulo texto="Importes" />
            <Dato etiqueta="Neto gravado" valor={f.netoGravado !== null ? importe(f.netoGravado, f.moneda) : null} />
            {f.iva.map((a) => (
              <Dato key={a.alicuota} etiqueta={`IVA ${String(a.alicuota).replace(".", ",")}%`} valor={importe(a.importe, f.moneda)} />
            ))}
            <Dato etiqueta="Percepciones" valor={f.percepciones ? importe(f.percepciones, f.moneda) : null} />
            {f.total !== null && (
              <Renglon derecha={<Text style={{ fontSize: 20, fontWeight: "700", color: L.tinta, fontVariant: ["tabular-nums"] }} selectable>{importe(f.total, f.moneda)}</Text>}>
                <Text style={{ fontSize: 16, fontWeight: "600", color: L.tinta }}>Total</Text>
              </Renglon>
            )}
            {paraElContador}
          </>
        )}

        {vista === "items" && f && (
          <>
            {paraRevisar("items")}
            {f.items.map((it, i) => (
              <Renglon
                key={i}
                afuera={<Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{it.cantidad ?? ""}</Text>}
                derecha={it.subtotal !== null ? <Text style={{ fontSize: 15, color: L.tinta, fontVariant: ["tabular-nums"] }}>{importe(it.subtotal, f.moneda)}</Text> : undefined}
              >
                <Text style={{ fontSize: 15, color: L.tinta }}>{it.descripcion}</Text>
                {it.codigo ? <Text style={{ fontSize: 13, color: L.lapiz, fontVariant: ["tabular-nums"] }}>{it.codigo}</Text> : null}
              </Renglon>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}
