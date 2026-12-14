"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Plus, Trash2, X } from "lucide-react";
import { claveDe, type CampoPersonalizado } from "@lector/core/campos";
import type { ConfigColumnas } from "@/lib/export";
import { TIPOS_DOCUMENTO, type PlantillaCliente } from "@/lib/plantillas";
import { cuitValido } from "@lector/core/validate";
import EditorCampos from "../ui/EditorCampos";
import EditorColumnas from "../ui/EditorColumnas";
import EncabezadoPagina from "../ui/EncabezadoPagina";
import { Esquina, claseBoton } from "../ui/libreta";
import { Opcion, Seccion } from "../ui/Formulario";
import { borrarPlantilla, guardarPlantilla } from "./acciones";

const input =
  "h-9 w-full rounded-lg border border-renglon bg-papel px-2.5 text-sm text-tinta placeholder:text-lapiz focus-visible:border-tapa focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapa/20 disabled:bg-elegido disabled:text-lapiz";
const etiqueta = "mb-1 block text-[13px] font-medium text-tinta";

const VACIA: Omit<PlantillaCliente, "id" | "actualizadaEn"> = {
  nombre: "",
  tipoDocumento: "factura",
  descripcion: "",
  fiscal: true,
  campos: [],
  columnas: null,
  cuitsEmisor: [],
  compartida: true,
  editable: true,
};

const formatoCuit = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);

export default function EditorPlantilla({ inicial }: { inicial: PlantillaCliente | null }) {
  const router = useRouter();
  const base = inicial ?? VACIA;
  const [nombre, setNombre] = useState(base.nombre);
  const [tipo, setTipo] = useState(base.tipoDocumento);
  const [descripcion, setDescripcion] = useState(base.descripcion);
  const [fiscal, setFiscal] = useState(base.fiscal);
  const [campos, setCampos] = useState<CampoPersonalizado[]>(base.campos);
  const [columnas, setColumnas] = useState<ConfigColumnas | null>(base.columnas);
  const [cuits, setCuits] = useState<string[]>(base.cuitsEmisor);
  const [cuitNuevo, setCuitNuevo] = useState("");
  const [compartida, setCompartida] = useState(base.compartida);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciarGuardado] = useTransition();
  const [borrando, iniciarBorrado] = useTransition();
  const soloLectura = !base.editable;

  const digitos = cuitNuevo.replace(/\D/g, "");
  const errorCuit = digitos.length === 11 && !cuitValido(digitos) ? "Ese CUIT no es válido (revisá el dígito verificador)." : null;
  const agregarCuit = () => {
    if (digitos.length !== 11 || errorCuit) return;
    if (!cuits.includes(digitos)) setCuits([...cuits, digitos]);
    setCuitNuevo("");
  };

  const guardar = () => {
    setError(null);
    if (!nombre.trim()) {
      setError("Poné un nombre a la plantilla.");
      document.getElementById("plantilla-nombre")?.focus();
      return;
    }
    iniciarGuardado(async () => {
      const r = await guardarPlantilla({
        id: inicial?.id,
        nombre,
        tipoDocumento: tipo,
        descripcion,
        fiscal,
        campos: campos.filter((c) => c.nombre.trim()).map(({ nombre, descripcion, tipo }) => ({ nombre, descripcion, tipo })),
        columnas,
        cuitsEmisor: cuits,
        compartida,
      });
      if (r.ok) router.push("/plantillas");
      else setError(r.error);
    });
  };

  const borrar = () => {
    if (!inicial || !window.confirm(`¿Borrar la plantilla «${inicial.nombre}»? No se puede deshacer.`)) return;
    iniciarBorrado(async () => {
      const r = await borrarPlantilla(inicial.id);
      if (r.ok) router.push("/plantillas");
      else setError(r.error ?? "No se pudo borrar");
    });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <EncabezadoPagina seccion="/plantillas"
        titulo={inicial ? inicial.nombre : "Nueva plantilla"}
        volverA="/plantillas"
        ancho="max-w-3xl"
        acciones={
          !soloLectura && (
            <button
              type="button"
              onClick={guardar}
              disabled={guardando || borrando}
              className={claseBoton("principal")}
            >
              {guardando && <Esquina clara />}
              Guardar
            </button>
          )
        }
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 lg:py-10">
        {soloLectura && (
          <p className="mb-6 flex items-start gap-2 rounded-lg bg-elegido p-3 text-sm text-lapiz">
            <Lock className="mt-0.5 size-4 shrink-0" />
            La armó otra persona: podés usarla, pero solo quien la creó (o un admin) puede cambiarla.
          </p>
        )}
        {error && (
          <p role="alert" className="mb-6 border-y border-error/40 py-3 text-sm text-error">
            {error}
          </p>
        )}

        <fieldset disabled={soloLectura} className="min-w-0 space-y-10">
          <Seccion id="datos" titulo="Qué documento es" descripcion="El nombre es el que vas a ver al elegirla. La descripción se le pasa al modelo: contale qué tiene de particular este documento.">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <div>
                <label htmlFor="plantilla-nombre" className={etiqueta}>Nombre</label>
                <input
                  id="plantilla-nombre"
                  value={nombre}
                  maxLength={80}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej.: Facturas de Distribuidora Norte"
                  className={input}
                  autoFocus={!inicial}
                />
              </div>
              <div>
                <label htmlFor="plantilla-tipo" className={etiqueta}>Tipo de documento</label>
                <select id="plantilla-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={input}>
                  {TIPOS_DOCUMENTO.map((t) => (
                    <option key={t.v} value={t.v}>{t.txt}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="plantilla-descripcion" className={etiqueta}>
                  Indicaciones para el modelo <span className="font-normal text-lapiz">(opcional)</span>
                </label>
                <textarea
                  id="plantilla-descripcion"
                  value={descripcion}
                  maxLength={500}
                  rows={3}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Ej.: El número de pedido está arriba a la derecha como «N/Ref.». Los importes vienen sin IVA."
                  className={`${input} h-auto py-2 leading-relaxed`}
                />
              </div>
            </div>
            <div className="mt-5 border-t border-renglon pt-4">
              <Opcion
                id="plantilla-fiscal"
                titulo="Es un comprobante fiscal argentino"
                descripcion="Encendido: se lee el QR, se validan CUIT y CAE y se verifica en ARCA. Apagalo para remitos, presupuestos u otros documentos que no son facturas."
                activo={fiscal}
                onCambiar={setFiscal}
                bloqueado={soloLectura}
              />
            </div>
          </Seccion>

          <Seccion
            id="cuits"
            titulo="Usarla sola para estos proveedores"
            descripcion="Si el QR o el texto del PDF trae alguno de estos CUIT, la plantilla se aplica sin elegirla. Si no cargás ninguno, se usa solo cuando la elegís a mano."
          >
            {cuits.length > 0 && (
              <ul className="mb-3 flex flex-wrap gap-1.5">
                {cuits.map((c) => (
                  <li key={c} className="inline-flex h-7 items-center gap-1 rounded-full bg-elegido pl-2.5 pr-1 font-mono text-xs text-tinta">
                    {formatoCuit(c)}
                    <button
                      type="button"
                      onClick={() => setCuits(cuits.filter((x) => x !== c))}
                      aria-label={`Quitar CUIT ${formatoCuit(c)}`}
                      className="inline-flex size-5 items-center justify-center rounded-full text-lapiz hover:bg-elegido hover:text-tapa focus-visible:outline-2 focus-visible:outline-tapa"
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <label htmlFor="plantilla-cuit" className="sr-only">CUIT del proveedor</label>
              <input
                id="plantilla-cuit"
                value={cuitNuevo}
                inputMode="numeric"
                maxLength={13}
                onChange={(e) => setCuitNuevo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    agregarCuit();
                  }
                }}
                placeholder="CUIT, ej. 30-71234567-8"
                aria-invalid={!!errorCuit}
                aria-describedby={errorCuit ? "plantilla-cuit-error" : undefined}
                className={`${input} max-w-xs font-mono placeholder:font-sans`}
              />
              <button
                type="button"
                onClick={agregarCuit}
                disabled={digitos.length !== 11 || !!errorCuit}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-renglon bg-papel px-3 text-sm font-medium text-tinta hover:bg-elegido focus-visible:outline-2 focus-visible:outline-tapa disabled:opacity-40"
              >
                <Plus className="size-4" />
                Agregar
              </button>
            </div>
            {errorCuit && <p id="plantilla-cuit-error" className="mt-1.5 text-xs text-error">{errorCuit}</p>}
          </Seccion>

          <Seccion
            id="campos"
            titulo="Datos a extraer"
            descripcion="Además de los fijos (CUIT, fecha, importes, CAE…). Escribí el nombre como lo dirías vos; en la descripción podés aclarar dónde está o qué formato tiene."
          >
            <EditorCampos campos={campos} onCambiar={setCampos} />
          </Seccion>

          <Seccion id="columnas" titulo="Columnas del Excel y CSV" descripcion="Qué columnas salen al exportar con esta plantilla y en qué orden.">
            <EditorColumnas
              config={columnas}
              onCambiar={setColumnas}
              extras={campos.filter((c) => c.nombre.trim()).map((c) => ({ clave: claveDe(c.nombre), nombre: c.nombre.trim() }))}
            />
          </Seccion>

          <Seccion id="visibilidad" titulo="Quién la usa" descripcion="Las plantillas compartidas las ven y usan todos los que tienen acceso a la app.">
            <Opcion
              id="plantilla-compartida"
              titulo="Compartida con todos"
              descripcion="Apagado: solo la ves vos."
              activo={compartida}
              onCambiar={setCompartida}
              bloqueado={soloLectura}
            />
          </Seccion>
        </fieldset>

        {!soloLectura && (
          <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-renglon pt-6">
            <button
              type="button"
              onClick={guardar}
              disabled={guardando || borrando}
              className={claseBoton("principal")}
            >
              {guardando && <Esquina clara />}
              {inicial ? "Guardar cambios" : "Crear plantilla"}
            </button>
            <button
              type="button"
              onClick={() => router.push("/plantillas")}
              className="inline-flex h-9 items-center rounded-lg px-3 text-sm text-lapiz hover:bg-elegido focus-visible:outline-2 focus-visible:outline-tapa"
            >
              Cancelar
            </button>
            {inicial && (
              <button
                type="button"
                onClick={borrar}
                disabled={guardando || borrando}
                className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-error disabled:opacity-60"
              >
                {borrando ? <Esquina /> : <Trash2 className="size-4" />}
                Borrar plantilla
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
