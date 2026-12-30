// Comparativa de modelos para Caja, con audios de verdad.
//
//   npm run bench:caja -w web                          (los modelos de MODELOS_AUDIO)
//   npm run bench:caja -w web -- --models qwen/qwen3.8-omni-flash
//
// Preparación: en bench/caja/ (no se sube a git), pares nombre.m4a (u .ogg de WhatsApp, .mp3…) + nombre.json:
//   { "hoy": "2026-12-28", "movimientos": [{ "tipo": "gasto", "monto": 15000, "fecha": "2026-12-28", "categoria": "Transporte" }] }
// "moneda" es ARS si no se pone. Un audio sin movimientos lleva "movimientos": [].
import { readdir, readFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { MODELOS_AUDIO } from "../lib/models";
import { leerMovimientos, tipoDeAudio } from "../lib/movimientos";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* sin .env.local */
}

const DIR = "bench/caja";
const CAMPOS = ["tipo", "monto", "moneda", "fecha", "categoria"] as const;
type Esperado = { tipo: string; monto: number | null; moneda?: string; fecha: string; categoria: string };

async function main() {
  const i = process.argv.indexOf("--models");
  const ids = i > 0 ? process.argv[i + 1].split(",") : MODELOS_AUDIO.map((m) => m.id);
  const archivos = (await readdir(DIR).catch(() => [] as string[])).filter((f) => extname(f) !== ".json" && !f.startsWith("."));
  const casos: { nombre: string; data: Uint8Array; mediaType: string; hoy: string; esperados: Esperado[] }[] = [];
  for (const f of archivos) {
    const data = new Uint8Array(await readFile(join(DIR, f)));
    const mediaType = tipoDeAudio(data);
    const json = await readFile(join(DIR, `${basename(f, extname(f))}.json`), "utf8").catch(() => null);
    if (!mediaType || !json) {
      console.warn(`(salteo ${f}: ${mediaType ? "falta el .json" : "no es un audio conocido"})`);
      continue;
    }
    const { hoy, movimientos } = JSON.parse(json) as { hoy: string; movimientos: Esperado[] };
    casos.push({ nombre: f, data, mediaType, hoy, esperados: movimientos });
  }
  if (!casos.length) {
    console.error(`No hay audios en ${DIR}/. Mirá el comentario al principio de scripts/bench-caja.ts.`);
    process.exit(1);
  }

  const resumen: Record<string, unknown>[] = [];
  for (const id of ids) {
    let bien = 0, total = 0, perfectos = 0, fallas = 0, ms = 0, costo = 0;
    for (const c of casos) {
      try {
        const r = await leerMovimientos({ audio: { data: c.data, mediaType: c.mediaType } }, c.hoy, id);
        ms += r.uso.ms;
        costo += r.uso.costoUsd ?? 0;
        const errores: string[] = [];
        if (r.movimientos.length !== c.esperados.length) errores.push(`${r.movimientos.length} movimientos en vez de ${c.esperados.length}`);
        c.esperados.forEach((e, k) => {
          for (const campo of CAMPOS) {
            const esp = campo === "moneda" ? (e.moneda ?? "ARS") : e[campo];
            total++;
            if (r.movimientos[k]?.[campo] === esp) bien++;
            else errores.push(`${campo}: ${JSON.stringify(r.movimientos[k]?.[campo])} en vez de ${JSON.stringify(esp)}`);
          }
        });
        if (errores.length) console.log(`  ✗ ${id} · ${c.nombre} «${r.texto}»: ${errores.join("; ")}`);
        else perfectos++;
      } catch (e) {
        fallas++;
        console.log(`  ✗ ${id} · ${c.nombre}: ${(e as Error).message.slice(0, 160)}`);
      }
    }
    const leidos = casos.length - fallas;
    resumen.push({
      modelo: id,
      "audios perfectos": `${perfectos}/${casos.length}`,
      "datos bien": total ? `${Math.round((bien / total) * 100)} %` : "—",
      fallas,
      "seg/audio": leidos ? (ms / leidos / 1000).toFixed(1) : "—",
      "USD cada 1000": leidos ? ((costo / leidos) * 1000).toFixed(2) : "—",
    });
  }
  console.table(resumen);
}

void main();
