import { useAuth } from "@clerk/expo";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { actualizarDocumento, borrarDocumento, cambiarPaginas, uriPagina, useCarpetas, useDocumento } from "@/lib/almacen";
import { esRemito, resumir, textoEstado, tipoSugerido } from "@/lib/control";
import { compartirExport, type Formato } from "@/lib/exportar";
import { fechaCorta, importe, numeroComprobante, titulo } from "@/lib/formato";
import { compartirPdf, imprimir } from "@/lib/pdf";
import { elegirPeso } from "@/ui/compartir";
import { dudaDeDocumento, leer, separarGuardado } from "@/lib/procesar";
import { esFactura, seLee, TIPO_FACTURA, TIPO_REMITO } from "@/lib/tipos-documento";
import { useTipos } from "@/lib/usar-tipos";
import type { EstadoArca } from "@/lib/tipos";
import { avisar } from "@/ui/avisos";
import { AccionRotulo, Miniatura, PieEleccion } from "@/ui/Miniatura";
import { moverACarpeta } from "@/ui/carpetas";
import { confirmar, elegir, pedirTexto } from "@/ui/dialogos";
import { libreta as L } from "@/ui/estilos";
import { AccionHoja, BotonEncabezado, colorControl, BotonTapa, Dato, EstadoTapa, Icono, Pie, Renglon, Rotulo, useColchonPie } from "@/ui/libreta";
import { preguntarDuda, useEntrada } from "@/ui/usar-entrada";
import { Esquina, volarAvion } from "@/ui/origami";

/** Lo que dijo ARCA, como palabra en su color (no como pastilla). */
const ARCA: Record<EstadoArca["estado"], { txt: string; color: string } | null> = {
  valido: { txt: "Verificada", color: L.ok },
  rechazado: { txt: "La rechazó", color: L.error },
  error: { txt: "No respondió", color: L.aviso },
  pendiente: { txt: "Pendiente", color: L.lapiz },
  no_verificable: { txt: "No verificable", color: L.lapiz },
  desactivado: null,
};

/** Un renglón que se toca para cambiar un dato del documento (tipo, carpeta). */
function Campo({ etiqueta, valor, onPress }: { etiqueta: string; valor: string; onPress: () => void }) {
  return (
    <Renglon
      onPress={onPress}
      etiqueta={`${etiqueta}: ${valor}. Cambiar`}
      derecha={
        <View style={{ flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ flexShrink: 1, fontSize: 16, fontWeight: "500", color: L.tinta }} numberOfLines={2}>{valor}</Text>
          <Icono nombre="derecha" color={L.lapiz} tam={20} />
        </View>
      }
    >
      <Text style={{ fontSize: 13, color: L.lapiz }}>{etiqueta}</Text>
    </Renglon>
  );
}

export default function DocumentoPantalla() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDocumento(id);
  const { getToken, isSignedIn } = useAuth();
  const { width } = useWindowDimensions();
  const [ocupado, setOcupado] = useState<"pdf" | "imprimir" | "separar" | null>(null);
  // Modo elegir hojas (sacar varias o mover una): null cuando no se está eligiendo.
  const [elegidas, setElegidas] = useState<Set<string> | null>(null);
  const tipos = useTipos();
  const carpetas = useCarpetas();
  const entrada = useEntrada();
  const colchon = useColchonPie(elegidas ? 3 : 1);
  const anchoHoja = width * 0.42;

  if (!doc) return null;
  const carpeta = carpetas.find((x) => x.id === doc.carpeta);

  function leerDatos() {
    if (!isSignedIn) return router.push("/ingresar");
    leer([doc!.id], () => getToken());
  }

  async function menu() {
    const que = await elegir(titulo(doc!), [
      { texto: "Renombrar", valor: "renombrar" as const },
      { texto: "Mover a carpeta", valor: "mover" as const },
      { texto: "Cambiar tipo", valor: "tipo" as const },
      ...(doc!.paginas.length > 1 ? [{ texto: "Separar hojas", valor: "separar" as const }] : []),
      { texto: "Borrar documento", valor: "borrar" as const, peligro: true },
    ]);
    if (que === "renombrar") {
      const nombre = await pedirTexto("Nombre del documento", titulo(doc!));
      if (nombre) actualizarDocumento(doc!.id, { nombre });
    } else if (que === "mover") await moverACarpeta([doc!.id]);
    else if (que === "tipo") await cambiarTipo();
    else if (que === "separar") await separar();
    else if (que === "borrar") await borrar();
  }

  async function cambiarTipo() {
    const clave = await elegir(
      "Tipo",
      tipos.map((t) => ({ texto: t.nombre, valor: t.clave })),
    );
    let t = tipos.find((x) => x.clave === clave);
    if (!t || t.clave === doc!.tipo.clave) return;
    // Pasarlo a Factura o Remito: se mira qué dice la hoja (en el teléfono, gratis) antes de aceptarlo.
    const duda = await dudaDeDocumento(doc!, t);
    if (duda) {
      const r = await preguntarDuda(duda, 1, doc!.tipo.nombre);
      if (!r) return;
      if (r === "otra") {
        if (!duda.clase) return; // queda como estaba
        t = duda.clase === "remito" ? TIPO_REMITO : TIPO_FACTURA;
        if (t.clave === doc!.tipo.clave) return;
      }
    }
    // Otro tipo pide otros datos: lo leído antes no sirve.
    actualizarDocumento(doc!.id, { tipo: t, tipoConfirmado: true, estado: "escaneado", resultado: undefined, error: undefined, control: undefined });
  }

  function alternar(nombre: string) {
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(nombre)) n.delete(nombre);
      else n.add(nombre);
      return n;
    });
  }

  /** Un documento de varias hojas en varios documentos: una por hoja, separado solo, o eligiendo las hojas. */
  async function separar() {
    const n = doc!.paginas.length;
    const como = await elegir(
      `Separar ${n} hojas`,
      [
        { texto: "Una por hoja", detalle: `Quedan ${n} documentos`, icono: "fotos", valor: "cada" as const },
        { texto: "Separar sola", detalle: isSignedIn ? "Papelito ve dónde empieza cada comprobante (usa internet)" : "Necesita tu cuenta: ve dónde empieza cada comprobante", icono: "leer", valor: "auto" as const },
        { texto: "Elegir hojas", detalle: "Las que elijas pasan a otro documento", icono: "todos", valor: "elegir" as const },
      ],
      "Los datos leídos se borran: cada parte es otro papel.",
    );
    if (!como) return;
    if (como === "elegir") return setElegidas(new Set());
    if (como === "auto" && !isSignedIn) return router.push("/ingresar");
    await partir(como);
  }

  async function partir(modo: "cada" | "auto" | string[][]) {
    setOcupado("separar");
    try {
      const partes = await separarGuardado(doc!.id, modo, titulo(doc!), () => getToken());
      setElegidas(null);
      if (partes.length > 1) avisar("ok", `Quedaron ${partes.length} documentos`, "Los nuevos están en la lista, al lado de este.");
      else avisar("aviso", "No hubo nada que separar", "Papelito vio un solo comprobante en estas hojas.");
    } catch (err) {
      avisar("error", "No se pudo separar", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  }

  async function sacarUna(i: number) {
    if (!(await confirmar({ titulo: `Sacar la hoja ${i + 1}`, texto: "Se borra de este documento.", boton: "Sacar", peligro: true }))) return;
    cambiarPaginas(doc!.id, doc!.paginas.filter((_, k) => k !== i));
  }

  async function sacarElegidas() {
    if (!elegidas?.size) return;
    const n = elegidas.size;
    const si = await confirmar({ titulo: n === 1 ? "Sacar la hoja" : `Sacar ${n} hojas`, texto: "Se borran de este documento.", boton: "Sacar", peligro: true });
    if (!si) return;
    cambiarPaginas(doc!.id, doc!.paginas.filter((p) => !elegidas.has(p)));
    setElegidas(null);
  }

  function moverElegida(delta: -1 | 1) {
    const i = doc!.paginas.findIndex((p) => elegidas?.has(p));
    const j = i + delta;
    if (i < 0 || j < 0 || j >= doc!.paginas.length) return;
    const p = [...doc!.paginas];
    [p[i], p[j]] = [p[j], p[i]];
    cambiarPaginas(doc!.id, p);
  }

  async function agregarHoja() {
    const destino = { tipo: "agregar" as const, documento: doc!.id };
    const de = await elegir("Agregar hojas", [
      { texto: "Escanear", detalle: "Con la cámara: sacás la foto cuando quieras", icono: "escanear", valor: "escanear" as const },
      { texto: "Fotos de la galería", detalle: "Se recortan solas y quedan como fotocopia", icono: "fotos", valor: "fotos" as const },
      { texto: "Archivo", detalle: "PDF, Word, Excel o texto: se suman todas sus hojas", icono: "archivo", valor: "archivo" as const },
    ]);
    if (de === "escanear") await entrada.escanear(destino);
    else if (de) await entrada.importarDe(de, destino);
  }
  const r = doc.resultado;
  const f = r?.factura;
  const arca = r ? ARCA[r.arca.estado] : null;
  const control = f && esRemito(doc) && f.items.length > 0 ? resumir(doc) : null;
  const sugerido = tipoSugerido(doc);

  async function reiniciarControl() {
    if (await confirmar({ titulo: "Empezar de nuevo", texto: "Se borra lo contado en este remito.", boton: "Borrar conteo", peligro: true })) actualizarDocumento(doc!.id, { control: undefined });
  }

  async function accion(que: "pdf" | "imprimir") {
    const peso = que === "pdf" ? await elegirPeso([doc!]) : null;
    if (que === "pdf" && !peso) return;
    setOcupado(que);
    try {
      await (que === "pdf" ? compartirPdf(doc!, peso!) : imprimir(doc!));
    } catch (err) {
      avisar("error", que === "pdf" ? "No se pudo armar el PDF" : "No se pudo imprimir", err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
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

  async function borrar() {
    if (!(await confirmar({ titulo: "Borrar documento", texto: "Se borran las fotos y los datos de este teléfono.", boton: "Borrar", peligro: true }))) return;
    router.back();
    borrarDocumento(doc!.id);
  }

  const estadoTexto =
    doc.estado === "listo" && r?.advertencias.some((a) => a.nivel === "error") ? { txt: "Revisar", color: L.aviso } : doc.estado === "listo" ? { txt: r?.arca.estado === "valido" ? "Verificada" : "Lista", color: L.ok } : null;

  return (
    <View style={{ flex: 1, backgroundColor: L.hoja }}>
      <Stack.Screen options={{ title: titulo(doc), headerRight: () => <BotonEncabezado icono="menu" etiqueta="Más opciones" onPress={menu} /> }} />
      <ScrollView contentContainerStyle={{ paddingBottom: colchon }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12, gap: 14 }}>
          {doc.paginas.map((nombre, i) => (
            <Miniatura
              key={nombre}
              uri={uriPagina(nombre)}
              numero={i + 1}
              ancho={anchoHoja}
              eligiendo={!!elegidas}
              elegida={elegidas?.has(nombre)}
              onPress={() => (elegidas ? alternar(nombre) : router.push({ pathname: "/hoja", params: { doc: doc.id, pagina: String(i) } }))}
              onLongPress={() => (elegidas ? undefined : setElegidas(new Set([nombre])))}
              onSacar={doc.paginas.length > 1 ? () => sacarUna(i) : undefined}
            />
          ))}
          <Pressable
            onPress={agregarHoja}
            disabled={!!entrada.ocupado}
            accessibilityRole="button"
            accessibilityLabel="Agregar hojas"
            style={({ pressed }) => ({ width: anchoHoja * 0.5, aspectRatio: 0.36, borderWidth: 1.5, borderStyle: "dashed", borderColor: L.tapa, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: pressed ? L.seleccionado : "transparent" })}
          >
            {entrada.ocupado ? <ActivityIndicator color={L.tapa} /> : <Icono nombre="mas" color={L.tapa} tam={28} />}
            <Text style={{ fontSize: 14, fontWeight: "600", color: L.tapa, textAlign: "center", paddingHorizontal: 6 }}>{entrada.ocupado ?? "Agregar hoja"}</Text>
          </Pressable>
        </ScrollView>

        <Rotulo
          texto={`${doc.paginas.length} ${doc.paginas.length === 1 ? "hoja" : "hojas"}`}
          derecha={
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
              {estadoTexto && <Text style={{ fontSize: 13, fontWeight: "600", color: estadoTexto.color }}>{estadoTexto.txt}</Text>}
              {doc.paginas.length > 1 && <AccionRotulo texto={elegidas ? "Listo" : "Elegir hojas"} onPress={() => setElegidas(elegidas ? null : new Set())} />}
            </View>
          }
        />
        <Campo etiqueta="Tipo" valor={doc.tipo.nombre} onPress={cambiarTipo} />
        <Campo etiqueta="Carpeta" valor={carpeta?.nombre ?? "Ninguna"} onPress={() => moverACarpeta([doc.id])} />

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
              onPress={() => actualizarDocumento(doc.id, { tipo: sugerido === "remito" ? TIPO_REMITO : TIPO_FACTURA, tipoConfirmado: true })}
            />
            <AccionHoja icono="cerrar" texto={sugerido === "remito" ? "Es una factura, dejarla así" : "Es un remito, dejarlo así"} onPress={() => actualizarDocumento(doc.id, { tipoConfirmado: true })} />
          </>
        )}

        {doc.estado === "escaneado" && seLee(doc.tipo) && (
          <AccionHoja
            icono="leer"
            texto={isSignedIn ? "Leer datos" : "Ingresar para leer datos"}
            detalle={esRemito(doc) ? "Para controlar la mercadería o pasarlo a Excel" : "CUIT, importes y CAE, para el Excel o para verlos acá"}
            onPress={leerDatos}
          />
        )}

        {(doc.estado === "pendiente" || doc.estado === "procesando") && (
          <Renglon afuera={<Esquina color={L.lapiz} />}>
            <Text style={{ fontSize: 16, color: L.lapiz }}>Leyendo el documento…</Text>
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
            {r.advertencias.length > 0 && (
              <>
                <Rotulo texto="Para revisar" />
                {r.advertencias.map((a, i) => (
                  <Renglon key={i} afuera={<Icono nombre="aviso" color={a.nivel === "error" ? L.error : L.aviso} tam={20} />}>
                    <Text style={{ fontSize: 15, color: a.nivel === "error" ? L.error : L.aviso }}>{a.mensaje}</Text>
                  </Renglon>
                ))}
              </>
            )}

            {control && (
              <>
                <Rotulo
                  texto="Control de recepción"
                  derecha={<Text style={{ fontSize: 13, fontWeight: "600", color: colorControl(control) }}>{textoEstado(control)}</Text>}
                />
                {control.empezado && <Dato etiqueta="Escaneado" valor={`${control.contado} de ${control.esperado} unidades`} />}
                {control.empezado &&
                  control.lineas
                    .filter((l) => l.estado === "falta" || l.estado === "sobra")
                    .slice(0, 6)
                    .map((l) => (
                      <Renglon key={l.indice} afuera={<Text style={{ fontSize: 13, fontWeight: "600", color: l.estado === "falta" ? L.lapiz : L.error }}>{l.estado === "falta" ? "Falta" : "Sobra"}</Text>}>
                        <Text style={{ fontSize: 15, color: L.tinta }} numberOfLines={1}>
                          {Math.abs((l.esperado ?? 0) - l.contado)} · {l.descripcion}
                        </Text>
                      </Renglon>
                    ))}
                {control.sinCodigo > 0 && (
                  <Renglon>
                    <Text style={{ fontSize: 13, color: L.lapiz }}>
                      {control.sinCodigo === control.lineas.length
                        ? "El remito no muestra códigos: se cuenta a mano con + y −."
                        : `${control.sinCodigo} ${control.sinCodigo === 1 ? "producto no tiene" : "productos no tienen"} código en el remito: se cuentan a mano.`}
                    </Text>
                  </Renglon>
                )}
                <AccionHoja icono="escanear" texto={control.empezado ? "Seguir controlando" : "Controlar mercadería"} onPress={() => router.push({ pathname: "/controlar/[id]", params: { id: doc.id } })} />
                {control.empezado && <AccionHoja icono="borrar" texto="Empezar de nuevo" peligro onPress={reiniciarControl} />}
              </>
            )}

            <Rotulo texto="Comprobante" derecha={arca && <Text style={{ fontSize: 13, fontWeight: "600", color: arca.color }}>ARCA: {arca.txt}</Text>} />
            <Dato etiqueta="Número" valor={numeroComprobante(f)} />
            <Dato etiqueta="Fecha" valor={fechaCorta(f.fechaEmision)} />
            <Dato etiqueta="Emisor" valor={f.emisor.razonSocial} />
            <Dato etiqueta="CUIT emisor" valor={f.emisor.idFiscal} />
            <Dato etiqueta="Receptor" valor={f.receptor.razonSocial} />
            <Dato etiqueta="CUIT receptor" valor={f.receptor.idFiscal} />
            <Dato etiqueta="CAE" valor={f.cae} />
            {doc.qr && <Dato etiqueta="QR fiscal" valor="Leído" />}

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

            {(f.total !== null || f.iva.length > 0) && (
              <>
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
              </>
            )}

            {f.items.length > 0 && (
              <>
                <Rotulo texto={`Ítems · ${f.items.length}`} />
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

            {f.notas ? (
              <Renglon>
                <Text style={{ fontSize: 13, color: L.lapiz }}>{f.notas}</Text>
              </Renglon>
            ) : null}

            {esFactura(doc.tipo) && (
              <>
                <Rotulo texto="Para el contador" />
                <AccionHoja icono="tabla" texto="Excel" detalle="Esta factura en una planilla" onPress={(e) => exportar("xlsx", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })} />
                <AccionHoja icono="tabla" texto="CSV" detalle="Para importar en el sistema contable" onPress={(e) => exportar("csv", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })} />
              </>
            )}
            <Text style={{ fontSize: 12, color: L.lapiz, textAlign: "center", marginTop: 16 }}>
              Leída con {r.uso.modelo} · {(r.uso.ms / 1000).toFixed(1).replace(".", ",")} s
            </Text>
          </>
        )}
      </ScrollView>

      <Pie>
        {ocupado === "separar" ? (
          <EstadoTapa texto="Separando…" />
        ) : elegidas ? (
          <PieEleccion
            cantidad={elegidas.size}
            total={doc.paginas.length}
            onTodas={() => setElegidas(elegidas.size === doc.paginas.length ? new Set() : new Set(doc.paginas))}
            onCancelar={() => setElegidas(null)}
            onSacar={sacarElegidas}
            onMover={moverElegida}
            onSeparar={() => partir([doc.paginas.filter((p) => !elegidas.has(p)), doc.paginas.filter((p) => elegidas.has(p))])}
            puedeAntes={doc.paginas.findIndex((p) => elegidas.has(p)) > 0}
            puedeDespues={(() => {
              const i = doc.paginas.findIndex((p) => elegidas.has(p));
              return i >= 0 && i < doc.paginas.length - 1;
            })()}
            nota={elegidas.size === doc.paginas.length ? "Para sacar todas, borrá el documento (menú ⋯)" : null}
          />
        ) : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BotonTapa texto="Imprimir" icono="imprimir" cargando={ocupado === "imprimir"} deshabilitado={!!ocupado} onPress={() => accion("imprimir")} />
          <BotonTapa texto="Compartir PDF" icono="compartir" principal ancho={1.6} cargando={ocupado === "pdf"} deshabilitado={!!ocupado} onPress={() => accion("pdf")} />
        </View>
        )}
      </Pie>
    </View>
  );
}
