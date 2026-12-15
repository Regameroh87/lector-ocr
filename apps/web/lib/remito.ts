// Lectura de remitos para controlar stock: solo código, descripción y cantidad de cada línea.
// Del PDF con texto se manda el texto (barato); del escaneado, las páginas como imágenes de a tandas.
import { generateText, NoObjectGeneratedError, Output, type LanguageModel } from "ai";
import { z } from "zod";
import { acumularItems, LecturaRemito, type ItemRemito } from "@lector/core/remito";
import type { Uso } from "@lector/core/types";
import { esRechazoDeEsquema, type Imagen } from "./extract";
import { costoEstimado, getModeloConfig, MODELOS } from "./models";
import { getModel } from "./providers";

/**
 * Modelo de los remitos: uno barato, aparte del que se elige para las facturas (leer solo ítems es una tarea simple
 * y un remito largo son muchas páginas). Se cambia con REMITO_MODEL.
 */
export const MODELO_REMITO_POR_DEFECTO = "openai/gpt-6-luna";

export function modeloRemito(env: Record<string, string | undefined> = process.env): string {
  const id = env.REMITO_MODEL?.trim();
  return id && MODELOS.some((m) => m.id === id) ? id : MODELO_REMITO_POR_DEFECTO;
}

/** Páginas de texto por pedido al modelo: con más, la respuesta (todas las líneas) se hace muy larga. */
const PAGINAS_TEXTO_POR_PEDIDO = 10;

const SYSTEM = `Leés remitos y facturas que se usan para controlar la mercadería que entra. Solo importan los artículos: código, descripción y cantidad.
- Una entrada en "items" por cada línea de artículo, en el orden en que aparecen. No sumes ni juntes líneas vos: eso se hace después.
- "codigo": el código del artículo tal como figura en la línea (part number, código interno, EAN o código de barras). Si la línea no tiene código, null. No uses como código números de despacho, de aduana, de orden de compra ni de lote.
- "descripcion": el nombre del artículo, sin el código. Las líneas de abajo que solo traen datos de despacho, aduana, lote o vencimiento no son artículos aparte: no las cargues.
- "cantidad": la cantidad de la línea como número. Los números vienen en formato argentino: «6,000» es 6, «1.250» es 1250 y «2,5» es 2.5. Si no figura, null.
- No son artículos: el encabezado (que se repite en cada hoja), los renglones de transporte, "van" / "vienen" o subtotales de hoja, los totales, el IVA, las percepciones ni las leyendas.
- Si no hay ningún artículo, devolvé "items" vacío.`;

class FormatoInvalido extends Error {}

export interface ResultadoRemito {
  items: ItemRemito[];
  uso: Uso;
}

interface Pedido {
  texto: string;
  imagenes?: Imagen[];
}

/** Un pedido al modelo con el esquema de ítems. Si el proveedor no acepta el esquema estricto, lo pide como JSON. */
async function pedir(model: LanguageModel, estricto: boolean, p: Pedido) {
  const contenido = (modoJson: boolean) => [
    {
      type: "text" as const,
      text: modoJson ? `${p.texto}\n\nRespondé únicamente con un objeto JSON válido que cumpla este JSON Schema:\n${JSON.stringify(z.toJSONSchema(LecturaRemito))}` : p.texto,
    },
    ...(p.imagenes ?? []).map((img) => ({ type: "file" as const, mediaType: img.mediaType, data: img.data })),
  ];
  let inTok = 0;
  let outTok = 0;
  let conUso = false;
  const anotar = (u?: { inputTokens?: number; outputTokens?: number }) => {
    if (typeof u?.inputTokens === "number") {
      inTok += u.inputTokens;
      conUso = true;
    }
    if (typeof u?.outputTokens === "number") {
      outTok += u.outputTokens;
      conUso = true;
    }
  };
  let json = !estricto;
  let ultimo: unknown;
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const messages = [{ role: "user" as const, content: contenido(json) }];
      if (json) {
        const res = await generateText({ model, system: SYSTEM, messages, output: Output.json() });
        anotar(res.usage);
        const r = LecturaRemito.safeParse(res.output);
        if (!r.success) throw new FormatoInvalido(z.prettifyError(r.error));
        return { items: r.data.items, inTok, outTok, conUso, intentos: intento, modo: "json" as const };
      }
      const res = await generateText({ model, system: SYSTEM, messages, output: Output.object({ schema: LecturaRemito }) });
      anotar(res.usage);
      return { items: res.output.items, inTok, outTok, conUso, intentos: intento, modo: "estricto" as const };
    } catch (err) {
      if (!json && esRechazoDeEsquema(err)) {
        json = true;
        intento--;
        continue;
      }
      if (NoObjectGeneratedError.isInstance(err) && err.usage) anotar(err.usage);
      ultimo = err;
      // Red, clave o límite: reintentar no sirve.
      if (!NoObjectGeneratedError.isInstance(err) && !(err instanceof FormatoInvalido)) throw err;
    }
  }
  throw new Error(`El modelo no devolvió los artículos en el formato pedido: ${ultimo instanceof Error ? ultimo.message.slice(0, 300) : String(ultimo)}`);
}

async function correr(modeloId: string, pedidos: Pedido[], opciones: { model?: LanguageModel } = {}): Promise<ResultadoRemito> {
  const cfg = getModeloConfig(modeloId);
  const model = opciones.model ?? getModel(cfg);
  const t0 = Date.now();
  // En paralelo: un remito de 50 páginas de texto son 5 pedidos.
  const rs = await Promise.all(pedidos.map((p) => pedir(model, cfg.structuredOutputs, p)));
  const inTok = rs.reduce((s, r) => s + r.inTok, 0);
  const outTok = rs.reduce((s, r) => s + r.outTok, 0);
  const conUso = rs.some((r) => r.conUso);
  return {
    items: acumularItems(...rs.map((r) => r.items)),
    uso: {
      modelo: modeloId,
      ms: Date.now() - t0,
      inputTokens: conUso ? inTok : null,
      outputTokens: conUso ? outTok : null,
      costoUsd: conUso ? costoEstimado(cfg, inTok, outTok) : null,
      intentos: rs.reduce((s, r) => s + r.intentos, 0),
      modo: rs.some((r) => r.modo === "json") ? "json" : "estricto",
    },
  };
}

/** Los artículos de un PDF con texto: el texto de cada página (en renglones), de a tandas de 10 páginas. */
export function leerRemitoDeTexto(textos: string[], modeloId: string, opciones: { model?: LanguageModel } = {}) {
  const pedidos: Pedido[] = [];
  for (let i = 0; i < textos.length; i += PAGINAS_TEXTO_POR_PEDIDO) {
    const hojas = textos.slice(i, i + PAGINAS_TEXTO_POR_PEDIDO);
    const cuerpo = hojas.map((t, k) => `<hoja n="${i + k + 1}">\n${t}\n</hoja>`).join("\n");
    pedidos.push({
      texto: `Este es el texto de ${hojas.length === 1 ? "una hoja" : `${hojas.length} hojas`} del documento, sacado del PDF (exacto, renglón por renglón; las columnas van separadas por espacios). Listá los artículos.\n\n${cuerpo}`,
    });
  }
  return correr(modeloId, pedidos, opciones);
}

/** Los artículos de hasta 5 páginas escaneadas, en un solo pedido. */
export function leerRemitoDeImagenes(imagenes: Imagen[], modeloId: string, opciones: { model?: LanguageModel } = {}) {
  return correr(modeloId, [{ texto: `${imagenes.length === 1 ? "Esta es una hoja" : `Estas son ${imagenes.length} hojas seguidas`} del documento. Listá los artículos.`, imagenes }], opciones);
}
