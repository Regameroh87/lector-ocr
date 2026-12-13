import "server-only";
import { generateText, Output, APICallError } from "ai";
import { z } from "zod";
import { Cheque } from "@lector/core/cheque";
import { costoEstimado, getModeloConfig } from "./models";
import { getModel } from "./providers";
import { esRechazoDeEsquema, type Imagen } from "./extract";

const SYSTEM = `Leés cheques argentinos (comunes y de pago diferido) para consultar al librador en el Banco Central.
Reglas:
- Devolvé SOLO datos visibles en el cheque. Si un dato no se lee, usá null. Nunca inventes.
- El CUIT del librador está impreso cerca del nombre del titular de la cuenta (no confundir con el CUIT del banco). Solo los 11 dígitos.
- La banda numérica de abajo (CMC7) empieza con el código del banco (3 dígitos) y la sucursal; el número de cheque (8 dígitos) también figura arriba a la derecha.
- Importes como número decimal con punto (convertí "1.234,56" a 1234.56). Fechas YYYY-MM-DD.
- Si algo se lee con dudas, cargalo igual y agregá el nombre del campo a "camposDudosos".`;

export interface ResultadoCheque {
  cheque: Cheque;
  costoUsd: number | null;
}

/** Lee un cheque con el modelo de visión. Si el proveedor rechaza el JSON Schema, lo pide como JSON y lo valida con Zod. */
export async function extraerCheque(imagen: Imagen, modeloId: string): Promise<ResultadoCheque> {
  const cfg = getModeloConfig(modeloId);
  const model = getModel(cfg);
  const mensajes = (extra = "") => [
    {
      role: "user" as const,
      content: [
        { type: "text" as const, text: `Leé este cheque.${extra}` },
        { type: "file" as const, mediaType: imagen.mediaType, data: imagen.data },
      ],
    },
  ];
  const costo = (u?: { inputTokens?: number; outputTokens?: number }) => (u ? costoEstimado(cfg, u.inputTokens ?? 0, u.outputTokens ?? 0) : null);

  if (cfg.structuredOutputs) {
    try {
      const res = await generateText({ model, system: SYSTEM, messages: mensajes(), output: Output.object({ schema: Cheque }) });
      return { cheque: res.output as Cheque, costoUsd: costo(res.usage) };
    } catch (err) {
      if (!(APICallError.isInstance(err) && esRechazoDeEsquema(err))) throw err;
    }
  }
  const pedido = `\n\nRespondé únicamente con un objeto JSON válido (sin texto extra) que cumpla este JSON Schema:\n${JSON.stringify(z.toJSONSchema(Cheque))}`;
  const res = await generateText({ model, system: SYSTEM, messages: mensajes(pedido), output: Output.json() });
  const parsed = Cheque.safeParse(res.output);
  if (!parsed.success) throw new Error("No se pudo leer el cheque: el modelo no devolvió los datos en el formato esperado");
  return { cheque: parsed.data, costoUsd: costo(res.usage) };
}
