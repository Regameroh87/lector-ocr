import { accesoDe, exigirAcceso } from "@/lib/auth/acceso";
import { controlarCupo, registrarLectura } from "@/lib/cupo";
import type { Imagen } from "@/lib/extract";
import { MODELOS } from "@/lib/models";
import { textoDePdf, tieneTexto } from "@/lib/pdf-texto";
import { leerRemitoDeImagenes, leerRemitoDeTexto, modeloRemito } from "@/lib/remito";
import { lecturasDeRemito, MAX_PAGINAS_REMITO, PAGINAS_POR_LECTURA, type RespuestaRemito } from "@lector/core/remito";

export const maxDuration = 120;

/** Por debajo del límite de Vercel (4,5 MB por pedido). Un PDF de sistema de 50 páginas pesa mucho menos. */
const MAX_BYTES_PDF = 4.4 * 1024 * 1024;
const MAX_BYTES_IMAGEN = 4 * 1024 * 1024;
const MAX_TEXTO_PAGINA = 20_000;

const demasiadas = (n: number) =>
  Response.json({ error: `El documento tiene ${n} páginas y se leen hasta ${MAX_PAGINAS_REMITO}. Separalo en partes y leé cada una.` }, { status: 400 });

// Remitos (y facturas usadas como remito) para controlar stock: solo código, descripción y cantidad, de TODAS las páginas.
// Descuenta una lectura cada 5 páginas. POST multipart/form-data, una de tres formas:
// - pdf: el PDF original (la app). Si no trae texto (escaneado) responde { escaneado: true } sin descontar nada,
//   y hay que mandar las páginas como imágenes.
// - textos: JSON con el texto de cada página (la web, que ya lo saca en el navegador).
// - imagenes: 1..5 páginas escaneadas (image/*), en orden; descuenta una lectura. En la primera tanda, `paginasTotal`
//   (las páginas de todo el documento) hace que se controle de entrada que alcance el cupo para el documento entero.
// modeloAdmin (opcional, solo admin): otro modelo para probar.
// Devuelve RespuestaRemito: los ítems ya sumados por código.
export async function POST(req: Request) {
  const sinAcceso = await exigirAcceso();
  if (sinAcceso) return sinAcceso;
  try {
    const form = await req.formData();

    let textos: string[] | null = null;
    let imagenes: Imagen[] | null = null;
    let paginas: number;
    let aControlar: number;

    const pdf = form.get("pdf");
    const textosForm = form.get("textos");
    if (pdf instanceof File) {
      if (pdf.size > MAX_BYTES_PDF) return Response.json({ error: "El PDF pesa demasiado para leerlo por texto" }, { status: 413 });
      let leido: Awaited<ReturnType<typeof textoDePdf>>;
      try {
        leido = await textoDePdf(new Uint8Array(await pdf.arrayBuffer()), MAX_PAGINAS_REMITO);
      } catch (e) {
        console.warn("[remito] no se pudo abrir el PDF", e);
        // Con contraseña o dañado: que se lea por imágenes, que la app ya tiene.
        return Response.json({ escaneado: true, paginas: 0 } satisfies RespuestaRemito);
      }
      if (leido.paginas > MAX_PAGINAS_REMITO) return demasiadas(leido.paginas);
      if (!tieneTexto(leido.textos)) return Response.json({ escaneado: true, paginas: leido.paginas } satisfies RespuestaRemito);
      textos = leido.textos;
      paginas = aControlar = leido.paginas;
    } else if (typeof textosForm === "string" && textosForm) {
      let lista: unknown;
      try {
        lista = JSON.parse(textosForm);
      } catch {
        lista = null;
      }
      if (!Array.isArray(lista) || !lista.length || !lista.every((t) => typeof t === "string"))
        return Response.json({ error: "Texto de las páginas inválido" }, { status: 400 });
      if (lista.length > MAX_PAGINAS_REMITO) return demasiadas(lista.length);
      textos = (lista as string[]).map((t) => t.slice(0, MAX_TEXTO_PAGINA));
      paginas = aControlar = textos.length;
    } else {
      const archivos = form.getAll("imagenes").filter((x): x is File => x instanceof File);
      if (!archivos.length) return Response.json({ error: "No se recibió el remito" }, { status: 400 });
      if (archivos.length > PAGINAS_POR_LECTURA) return Response.json({ error: `Máximo ${PAGINAS_POR_LECTURA} páginas por pedido` }, { status: 400 });
      imagenes = [];
      for (const f of archivos) {
        if (!f.type.startsWith("image/")) return Response.json({ error: `Tipo no soportado: ${f.type}` }, { status: 400 });
        if (f.size > MAX_BYTES_IMAGEN) return Response.json({ error: "Imagen demasiado grande" }, { status: 413 });
        imagenes.push({ data: new Uint8Array(await f.arrayBuffer()), mediaType: f.type });
      }
      paginas = imagenes.length;
      const total = Number(form.get("paginasTotal"));
      if (Number.isInteger(total) && total > MAX_PAGINAS_REMITO) return demasiadas(total);
      aControlar = Number.isInteger(total) && total > paginas ? total : paginas;
    }

    // Recién acá, con las páginas contadas: un PDF escaneado no descuenta nada.
    const cupo = await controlarCupo(lecturasDeRemito(aControlar));
    if (cupo instanceof Response) return cupo;
    const admin = (await accesoDe(cupo.userId)).admin;
    const pedido = form.get("modeloAdmin");
    const modelo = admin && typeof pedido === "string" && MODELOS.some((m) => m.id === pedido) ? pedido : modeloRemito();

    const r = textos ? await leerRemitoDeTexto(textos, modelo) : await leerRemitoDeImagenes(imagenes!, modelo);
    const lecturas = lecturasDeRemito(paginas);
    await registrarLectura(cupo.userId, cupo.plan, "extract", r.uso.costoUsd, lecturas);

    const body: RespuestaRemito = {
      items: r.items,
      paginas,
      lecturas,
      // Modelo, tokens y costo solo para un admin.
      uso: admin ? r.uso : { modelo: "", ms: r.uso.ms, inputTokens: null, outputTokens: null, costoUsd: null, intentos: r.uso.intentos },
    };
    return Response.json(body);
  } catch (err) {
    console.error("[remito]", err);
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
