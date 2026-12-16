"use client";

import { guardarPlantilla } from "@/app/plantillas/acciones";
import { validarCampos } from "@/app/ui/EditorCampos";
import { validarConfigColumnas } from "@/app/ui/EditorColumnas";

// Configuración tenía "Campos personalizados" y "Columnas del Excel y CSV" para todo (guardados en el navegador).
// Eso ahora es una plantilla: quien los tenía cargados los recibe como la plantilla "Mis campos", elegida para todo
// el lote si no tenía otra, así sigue leyendo y exportando lo mismo. Después se borran del navegador.

const CAMPOS = "camposPersonalizados";
const COLUMNAS = "columnasExport";
const PLANTILLA = "plantilla";

let enCurso: Promise<string | null> | null = null;

function leer(clave: string): unknown {
  try {
    const crudo = window.localStorage.getItem(clave);
    return crudo === null ? null : JSON.parse(crudo);
  } catch {
    return null;
  }
}

function olvidar() {
  try {
    window.localStorage.removeItem(CAMPOS);
    window.localStorage.removeItem(COLUMNAS);
  } catch {
    /* sin almacenamiento: no hay nada que pasar */
  }
}

/** Devuelve el id de la plantilla creada, o null si no había nada que pasar (o no se pudo: se reintenta la próxima vez). */
export function pasarConfigAPlantilla(): Promise<string | null> {
  enCurso ??= (async () => {
    const campos = validarCampos(leer(CAMPOS)).filter((c) => c.nombre.trim());
    const columnas = validarConfigColumnas(leer(COLUMNAS));
    if (!campos.length && !columnas) {
      olvidar();
      return null;
    }
    const r = await guardarPlantilla({
      nombre: "Mis campos",
      tipoDocumento: "factura",
      descripcion: "",
      fiscal: true,
      campos: campos.map(({ nombre, descripcion, tipo }) => ({ nombre: nombre.trim(), descripcion, tipo })),
      columnas,
      cuitsEmisor: [],
    });
    if (!r.ok) {
      console.error("[plantillas] no se pudo pasar la configuración a una plantilla", r.error);
      enCurso = null;
      return null;
    }
    olvidar();
    try {
      if (!window.localStorage.getItem(PLANTILLA)) window.localStorage.setItem(PLANTILLA, JSON.stringify(r.id));
    } catch {
      /* sin almacenamiento */
    }
    window.dispatchEvent(new Event("facturas-ocr:preferencias"));
    return r.id;
  })();
  return enCurso;
}
