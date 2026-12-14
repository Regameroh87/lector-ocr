// Padrón de ARCA, constancia de inscripción (ws_sr_constancia_inscripcion, método getPersona_v2).
// Dice cómo está inscripta una CUIT: monotributo, autónomos, empleador, IVA, Ganancias y Bienes Personales.
// No dice si pagó. Los ids de impuesto son los de la tabla de ARCA.
import type { InscripcionArca, SituacionArca } from "@lector/core/cheque";
import type { ArcaConfig } from "./config";
import { obtenerTicket, tag, desescapar } from "./wsaa";
import { postXml } from "./http";

const SERVICIO = "ws_sr_constancia_inscripcion";
const NS = "http://a5.soap.ws.server.puc.sr/";
const IMP_MONOTRIBUTO = "20";
const IMP_EMPLEADOR = "301";
const IMP_AUTONOMOS = "308";
const IMP_IVA = "30";
const IMP_GANANCIAS_SOCIEDADES = "10";
const IMP_GANANCIAS_PERSONAS = "11";
const IMP_BIENES_PERSONALES = "180";
const DURACION_CACHE_MS = 6 * 3600_000;

function bloques(xml: string, nombre: string): string[] {
  const re = new RegExp(`<(?:\\w+:)?${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nombre}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

function texto(xml: string | undefined, nombre: string): string | null {
  if (!xml) return null;
  const v = tag(xml, nombre);
  return v ? desescapar(v).replace(/\s+/g, " ").trim() : null;
}

/** Impuesto con ese id dentro de un bloque (régimen general o monotributo), o null. */
function impuesto(bloque: string | undefined, id: string): { desde: string | null } | null {
  if (!bloque) return null;
  const imp = bloques(bloque, "impuesto").find((b) => texto(b, "idImpuesto") === id);
  return imp ? { desde: texto(imp, "periodo") } : null;
}

function categoria(bloque: string | undefined, nombre: string, idImpuesto: string): InscripcionArca["categoria"] {
  if (!bloque) return null;
  const cats = bloques(bloque, nombre).filter((b) => !texto(b, "idImpuesto") || texto(b, "idImpuesto") === idImpuesto);
  return texto(cats[0], "descripcionCategoria");
}

/** Lee la respuesta de getPersona_v2. Exportada para los tests. */
export function parsearPersona(xml: string): SituacionArca {
  const falla = texto(xml, "faultstring");
  if (falla) {
    if (/no existe persona/i.test(falla)) return sinPersona();
    throw new Error(`ARCA (padrón): ${falla}`);
  }
  const generales = bloques(xml, "datosGenerales")[0];
  const errores = bloques(xml, "errorConstancia").flatMap((b) => bloques(b, "error").map((e) => desescapar(e).trim()));
  if (!generales) {
    if (errores.some((e) => /no existe persona/i.test(e))) return sinPersona();
    if (errores.length) throw new Error(`ARCA (padrón): ${errores.join(" · ")}`);
    throw new Error(`Respuesta inesperada del padrón de ARCA: ${xml.slice(0, 300)}`);
  }

  const mono = bloques(xml, "datosMonotributo")[0];
  const general = bloques(xml, "datosRegimenGeneral")[0];
  const tipo = texto(generales, "tipoPersona");
  const razon = texto(generales, "razonSocial");
  const nombre = razon ?? ([texto(generales, "apellido"), texto(generales, "nombre")].filter(Boolean).join(" ") || null);

  const enMono = impuesto(mono, IMP_MONOTRIBUTO) ?? (mono ? { desde: null } : null);
  const autonomo = impuesto(general, IMP_AUTONOMOS);
  const empleador = impuesto(general, IMP_EMPLEADOR) ?? impuesto(mono, IMP_EMPLEADOR);
  const iva = impuesto(general, IMP_IVA);
  const ganancias = impuesto(general, IMP_GANANCIAS_PERSONAS) ?? impuesto(general, IMP_GANANCIAS_SOCIEDADES);
  const bienesPersonales = impuesto(general, IMP_BIENES_PERSONALES) ?? impuesto(mono, IMP_BIENES_PERSONALES);
  const errMono = bloques(xml, "errorMonotributo").flatMap((b) => bloques(b, "error").map((e) => desescapar(e).trim()));
  const errGeneral = bloques(xml, "errorRegimenGeneral").flatMap((b) => bloques(b, "error").map((e) => desescapar(e).trim()));

  return {
    existe: true,
    activa: texto(generales, "estadoClave") ? texto(generales, "estadoClave") === "ACTIVO" : null,
    tipoPersona: tipo === "FISICA" || tipo === "JURIDICA" ? tipo : null,
    nombre,
    monotributo: enMono ? { categoria: categoria(mono, "categoriaMonotributo", IMP_MONOTRIBUTO), desde: enMono.desde } : null,
    autonomo: autonomo ? { categoria: categoria(general, "categoriaAutonomo", IMP_AUTONOMOS), desde: autonomo.desde } : null,
    empleador,
    iva,
    ganancias,
    bienesPersonales,
    avisos: [...new Set([...errores, ...errMono, ...errGeneral])],
  };
}

function sinPersona(): SituacionArca {
  return { existe: false, activa: null, tipoPersona: null, nombre: null, monotributo: null, autonomo: null, empleador: null, iva: null, ganancias: null, bienesPersonales: null, avisos: [] };
}

const cache = new Map<string, { hasta: number; datos: SituacionArca }>();

/** Consulta el padrón. Se cachea unas horas: la inscripción cambia poco y ARCA limita los pedidos. */
export async function situacionEnArca(cfg: ArcaConfig, cuit: string): Promise<SituacionArca> {
  const clave = `${cfg.env}:${cuit}`;
  const guardado = cache.get(clave);
  if (guardado && guardado.hasta > Date.now()) return guardado.datos;

  const ta = await obtenerTicket(cfg, SERVICIO);
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a5="${NS}">
  <soapenv:Header/>
  <soapenv:Body>
    <a5:getPersona_v2>
      <token>${ta.token}</token>
      <sign>${ta.sign}</sign>
      <cuitRepresentada>${cfg.cuit}</cuitRepresentada>
      <idPersona>${cuit}</idPersona>
    </a5:getPersona_v2>
  </soapenv:Body>
</soapenv:Envelope>`;
  const res = await postXml(cfg.padronUrl, envelope, { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' });
  if ((res.status < 200 || res.status >= 300) && !res.text.includes("faultstring")) {
    throw new Error(`El padrón de ARCA respondió ${res.status}`);
  }
  const datos = parsearPersona(res.text);
  cache.set(clave, { hasta: Date.now() + DURACION_CACHE_MS, datos });
  return datos;
}
