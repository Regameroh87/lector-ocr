"use client";

import { useEffect, useState } from "react";
import type { EstadoServidorArca } from "@lector/core/types";
import { usePreferenciaBooleana } from "@/lib/client/preferencias";
import { pasarConfigAPlantilla } from "@/lib/client/pasar-a-plantilla";
import { Opcion, Seccion } from "../ui/Formulario";
import SelectorModelo from "../ui/SelectorModelo";
import { useYo } from "../ui/useEsAdmin";
import { elegirModeloGlobal } from "./acciones";
import type { ModeloConfig } from "@/lib/models";

const SECCIONES = [
  { id: "extraccion", titulo: "Extracción" },
  { id: "arca", titulo: "Verificación en ARCA" },
  { id: "plantillas", titulo: "Plantillas" },
] as const;

/** `plantillas`: la lista de plantillas de la cuenta, que se arma en el servidor. */
export default function Configuracion({ modelos, modeloPorDefecto, plantillas }: { modelos: ModeloConfig[]; modeloPorDefecto: string; plantillas: React.ReactNode }) {
  const [yo, actualizarYo] = useYo();
  const admin = yo.admin;
  // El modelo global se guarda en el servidor (Neon), no en el navegador.
  const modelo = yo.modelo && modelos.some((m) => m.id === yo.modelo) ? yo.modelo : modeloPorDefecto;
  const [estadoModelo, setEstadoModelo] = useState<{ txt: string; cls: string } | null>(null);
  const cambiarModelo = async (id: string) => {
    const anterior = yo.modelo;
    actualizarYo({ modelo: id });
    setEstadoModelo({ txt: "Guardando…", cls: "text-lapiz" });
    const r = await elegirModeloGlobal(id);
    if (r.ok) setEstadoModelo({ txt: "Guardado. Ya se usa en la web y en el teléfono.", cls: "text-ok" });
    else {
      actualizarYo({ modelo: anterior });
      setEstadoModelo({ txt: r.error, cls: "text-error" });
    }
  };
  // Mismas claves que usa la pantalla principal: los cambios se ven al volver.
  const [verificarArca, setVerificarArca] = usePreferenciaBooleana("verificarArca", true);
  const [extraerAuto, setExtraerAuto] = usePreferenciaBooleana("extraerAuto", false);
  const [servidor, setServidor] = useState<EstadoServidorArca | null>(null);
  const [activa, setActiva] = useState<string>(SECCIONES[0].id);

  // Los campos y columnas para todo de antes pasan a la plantilla "Mis campos" (aparece sola en la lista).
  useEffect(() => {
    pasarConfigAPlantilla();
  }, []);

  useEffect(() => {
    fetch("/api/arca")
      .then((r) => r.json())
      .then(setServidor)
      .catch(() => setServidor(null));
  }, []);

  // Resalta en el índice la sección que se está leyendo.
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entradas) => {
        // Al final de la página la última sección no llega arriba: marcarla igual.
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
          setActiva(SECCIONES[SECCIONES.length - 1].id);
          return;
        }
        const visible = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiva(visible.target.id);
      },
      { rootMargin: "-72px 0px -60% 0px" },
    );
    SECCIONES.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, []);

  const bloqueada = servidor?.habilitada === false;
  let estadoArca: { txt: string; cls: string };
  if (!servidor) estadoArca = { txt: "Consultando estado…", cls: "text-lapiz" };
  else if (bloqueada) estadoArca = { txt: "Desactivada en el servidor (ARCA_ENABLED=false).", cls: "text-lapiz" };
  else if (servidor.error) estadoArca = { txt: servidor.error, cls: "text-error" };
  else if (servidor.configurada)
    estadoArca = { txt: `Certificado cargado · entorno de ${servidor.entorno === "produccion" ? "producción" : "homologación (prueba)"}.`, cls: "text-ok" };
  else estadoArca = { txt: "Sin certificado: las facturas quedan como “Pendiente”. Ver docs/arca-certificado.md.", cls: "text-aviso" };

  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[180px_minmax(0,1fr)] lg:py-10">
      <nav aria-label="Secciones" className="hidden lg:block">
        <ul className="sticky top-20 space-y-0.5 text-[13px]">
          {SECCIONES.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                onClick={() => setActiva(s.id)}
                aria-current={activa === s.id ? "true" : undefined}
                className={`block rounded-lg px-2.5 py-1.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-tapa ${
                  activa === s.id ? "bg-renglon font-medium text-tinta" : "text-lapiz hover:bg-elegido hover:text-tapa"
                }`}
              >
                {s.titulo}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="min-w-0 space-y-10">
        <Seccion id="extraccion" titulo="Extracción" descripcion="Qué pasa cuando subís un archivo.">
          <Opcion
            id="extraer-auto"
            titulo="Extraer automáticamente al subir"
            descripcion="Apagado: primero ves la vista previa y después leés los datos. Encendido: se extrae apenas subís cada archivo."
            activo={extraerAuto}
            onCambiar={setExtraerAuto}
          />
          {admin && (
            <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-renglon pt-4">
              <div className="text-sm">
                <label htmlFor="modelo" className="font-medium text-tinta">
                  Modelo de lectura
                </label>
                <p className="mt-0.5 max-w-[60ch] text-lapiz">
                  Con este modelo leen todas las cuentas, en la web y en el teléfono. Solo lo ves como administrador. En cada comprobante podés probar otro al volver a leer.
                </p>
                {estadoModelo && (
                  <p className={`mt-2 text-xs ${estadoModelo.cls}`} aria-live="polite">
                    {estadoModelo.txt}
                  </p>
                )}
              </div>
              <SelectorModelo id="modelo" modelos={modelos} valor={modelo} onChange={cambiarModelo} className="w-full sm:w-72" />
            </div>
          )}
        </Seccion>

        <Seccion id="arca" titulo="Verificación en ARCA" descripcion="Consulta cada factura electrónica argentina en el servicio de Constatación de Comprobantes.">
          <Opcion
            id="arca-auto"
            titulo="Verificar automáticamente"
            descripcion="Si está apagado, podés verificar una factura puntual desde su detalle."
            activo={verificarArca && !bloqueada}
            onCambiar={setVerificarArca}
            bloqueado={bloqueada}
            nota={estadoArca}
          />
        </Seccion>

        <Seccion
          id="plantillas"
          titulo="Plantillas"
          descripcion="Qué datos extra sacar de un tipo de documento y qué columnas exportar, por ejemplo «Facturas de Proveedor X» con su número de pedido. Se eligen en «Leer como»; si le cargás el CUIT del proveedor, se aplica sola a sus facturas. Sin plantilla se leen los datos fijos (CUIT, importes, IVA, CAE…) y el Excel sale con las columnas de siempre."
        >
          {plantillas}
        </Seccion>

        <p className="text-xs text-lapiz">Extracción y verificación se guardan solas en este navegador; las plantillas quedan en tu cuenta.</p>
      </div>
    </div>
  );
}
