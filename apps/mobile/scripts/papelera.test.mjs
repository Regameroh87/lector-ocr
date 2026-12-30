// Prueba los módulos reales de guardado (documentos, papelera y Caja) con archivos simulados, sin cargar React Native.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import * as zod from "zod";

const compilar = (ruta) => ts.transpileModule(readFileSync(new URL(ruta, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
// Estos se cargan de verdad; el resto de los imports son simulados.
const REALES = {
  "./almacen": compilar("../src/lib/almacen.ts"),
  "./indice": compilar("../src/lib/indice.ts"),
  "./caja": compilar("../src/lib/caja.ts"),
  "@lector/core/movimientos": compilar("../../../packages/core/src/movimientos.ts"),
};
const documento = {
  id: "prueba", creadoEn: "2026-12-01T00:00:00.000Z", paginas: ["prueba.jpg"],
  original: "prueba.pdf", qr: null, tipo: { clave: "documento" }, estado: "escaneado",
};
const borrado = { ...documento, borradoEn: "2020-12-02T00:00:00.000Z" };

function preparar(enPapelera = false) {
  const archivos = new Map([
    ["documentos.json", JSON.stringify(enPapelera ? [] : [documento])],
    ["papelera.json", JSON.stringify(enPapelera ? [borrado] : [])],
    ["paginas/prueba.jpg", "foto"],
    ["originales/prueba.pdf", "pdf"],
    ["fuentes.json", JSON.stringify({ "prueba.jpg": { foto: "prueba-foto.jpg" } })],
    ["fotos/prueba-foto.jpg", "foto original"],
  ]);
  let fallos = [];
  let escrituras = [];
  class Directory {
    constructor(padre, nombre) { this.uri = [typeof padre === "string" ? padre : padre.uri, nombre].filter(Boolean).join("/"); }
    get exists() { return true; }
  }
  class File {
    constructor(padre, nombre) { this.uri = [typeof padre === "string" ? padre : padre.uri, nombre].filter(Boolean).join("/"); }
    get exists() { return archivos.has(this.uri); }
    create() { archivos.set(this.uri, ""); }
    async copy(destino) { archivos.set(destino.uri, archivos.get(this.uri)); }
    textSync() { return archivos.get(this.uri); }
    writeSync(contenido) {
      const nombre = this.uri.replace(/\.nuevo$/, "");
      escrituras.push(nombre);
      if (fallos[0] === nombre) {
        fallos.shift();
        // Una escritura que falla también puede dejar una parte del contenido.
        archivos.set(this.uri, contenido.slice(0, 10));
        throw new Error("Falla de escritura simulada");
      }
      archivos.set(this.uri, contenido);
    }
    moveSync(destino, { overwrite = false } = {}) {
      if (fallos[0] === "mover:" + destino.uri) {
        fallos.shift();
        throw new Error("Falla de movimiento simulada");
      }
      if (archivos.has(destino.uri) && !overwrite) throw new Error("El destino existe");
      archivos.set(destino.uri, archivos.get(this.uri));
      archivos.delete(this.uri);
      this.uri = destino.uri;
    }
    delete() { archivos.delete(this.uri); }
  }
  const mocks = {
    react: { useSyncExternalStore: (_suscribir, snapshot) => snapshot() },
    "expo-file-system": { Directory, File, Paths: { document: { uri: "" } } },
    "./tipos-documento": { TIPO_DOCUMENTO: documento.tipo },
  };
  // Cada llamada es la app recién abierta: los módulos se cargan de nuevo desde los archivos.
  function abrir(entrada = "./almacen", leerMovimientos) {
    const cargados = {
      ...mocks,
      zod,
      "./api": { ErrorServidor: class extends Error {}, esSinCupo: () => false, leerMovimientos },
      "./formato": { titulo: () => "Documento" },
    };
    const pedir = (nombre) => {
      if (nombre in cargados) return cargados[nombre];
      assert.ok(nombre in REALES, `Import inesperado: ${nombre}`);
      const modulo = { exports: {} };
      new Function("require", "module", "exports", "console", REALES[nombre])(pedir, modulo, modulo.exports, { warn() {} });
      return (cargados[nombre] = modulo.exports);
    };
    return Object.assign(pedir(entrada), { indice: pedir("./indice") });
  }
  return {
    abrir, archivos,
    fallar: (...nombres) => { fallos = nombres; escrituras = []; },
    escrituras: () => escrituras,
  };
}

function listas(app, documentos, papelera) {
  assert.deepEqual(app.obtenerDocumentos().map((d) => d.id), documentos);
  assert.deepEqual(app.usePapelera().map((d) => d.id), papelera);
}

function conservarArchivos(archivos) {
  for (const nombre of ["paginas/prueba.jpg", "originales/prueba.pdf", "fotos/prueba-foto.jpg"]) {
    assert.ok(archivos.has(nombre), `Se perdió ${nombre}`);
  }
}

test("si falla el destino al borrar, conserva el documento activo al reiniciar", () => {
  const fs = preparar();
  const app = fs.abrir();
  fs.fallar("papelera.json");
  assert.equal(app.mandarAPapelera(["prueba"]), false);
  assert.deepEqual(fs.escrituras(), ["papelera.json"]);
  listas(app, ["prueba"], []);
  listas(fs.abrir(), ["prueba"], []);
  conservarArchivos(fs.archivos);
});

test("si falla el destino al recuperar, conserva el documento en la papelera al reiniciar", () => {
  const fs = preparar(true);
  const app = fs.abrir();
  fs.fallar("documentos.json");
  assert.equal(app.recuperarDocumentos(["prueba"]), false);
  assert.deepEqual(fs.escrituras(), ["documentos.json"]);
  listas(app, [], ["prueba"]);
  listas(fs.abrir(), [], ["prueba"]);
  conservarArchivos(fs.archivos);
});

test("si falla el segundo guardado al borrar, deshace el destino", () => {
  const fs = preparar();
  const app = fs.abrir();
  fs.fallar("documentos.json");
  assert.equal(app.mandarAPapelera(["prueba"]), false);
  listas(app, ["prueba"], []);
  listas(fs.abrir(), ["prueba"], []);
  assert.equal(fs.archivos.get("papelera.json"), "[]");
});

test("si falla el segundo guardado al recuperar, deshace el destino", () => {
  const fs = preparar(true);
  const app = fs.abrir();
  fs.fallar("papelera.json");
  assert.equal(app.recuperarDocumentos(["prueba"]), false);
  listas(app, [], ["prueba"]);
  listas(fs.abrir(), [], ["prueba"]);
  assert.equal(fs.archivos.get("documentos.json"), "[]");
});

test("si también falla la vuelta al recuperar, conserva el documento en la lista activa", () => {
  const fs = preparar(true);
  const app = fs.abrir();
  fs.fallar("papelera.json", "documentos.json");
  assert.equal(app.recuperarDocumentos(["prueba"]), false);
  listas(app, ["prueba"], []);
  listas(fs.abrir(), ["prueba"], []);
  conservarArchivos(fs.archivos);
});

test("si falla el guardado al borrar para siempre (también por vencimiento), conserva todos los archivos", () => {
  for (const automatico of [false, true]) {
    const fs = preparar(true);
    const app = fs.abrir();
    fs.fallar("papelera.json");
    if (automatico) app.limpiarPapelera();
    else assert.equal(app.borrarParaSiempre(["prueba"]), false);
    listas(app, [], ["prueba"]);
    listas(fs.abrir(), [], ["prueba"]);
    conservarArchivos(fs.archivos);
  }
});

test("si falla el reemplazo del índice, al reiniciar recupera el respaldo y permite reintentar", () => {
  const fs = preparar(true);
  let app = fs.abrir();
  fs.fallar("mover:papelera.json");
  assert.equal(app.borrarParaSiempre(["prueba"]), false);
  listas(app, [], ["prueba"]);
  app = fs.abrir();
  listas(app, [], ["prueba"]);
  conservarArchivos(fs.archivos);
  assert.equal(app.recuperarDocumentos(["prueba"]), true);
  listas(fs.abrir(), ["prueba"], []);
});

test("borrar, recuperar y borrar definitivamente sin fallos", () => {
  const fs = preparar();
  let app = fs.abrir();
  assert.equal(app.mandarAPapelera(["prueba"]), true);
  app = fs.abrir();
  listas(app, [], ["prueba"]);
  conservarArchivos(fs.archivos);
  assert.equal(app.recuperarDocumentos(["prueba"]), true);
  app = fs.abrir();
  listas(app, ["prueba"], []);
  conservarArchivos(fs.archivos);
  assert.equal(app.mandarAPapelera(["prueba"]), true);
  assert.equal(app.borrarParaSiempre(["prueba"]), true);
  listas(fs.abrir(), [], []);
  for (const nombre of ["paginas/prueba.jpg", "originales/prueba.pdf", "fotos/prueba-foto.jpg"]) {
    assert.equal(fs.archivos.has(nombre), false);
  }
});

// ---- Índice dañado y sin respaldo ----

for (const [caso, contenido] of [["vacío", ""], ["cortado", '[{"id":"pru'], ["que no es una lista", "{}"]]) {
  test(`índice ${caso} y sin respaldo: se aparta y lo nuevo se guarda`, () => {
    const fs = preparar();
    fs.archivos.set("documentos.json", contenido);
    const app = fs.abrir();
    assert.equal(app.agregarDocumentos([{ ...documento, id: "nuevo" }]), true);
    app.actualizarDocumento("nuevo", { nombre: "Otro" });
    assert.equal(fs.abrir().obtenerDocumentos()[0].nombre, "Otro");
    const apartados = [...fs.archivos.keys()].filter((n) => n.startsWith("documentos.json.danado-"));
    assert.equal(apartados.length, 1);
    assert.equal(fs.archivos.get(apartados[0]), contenido);
  });
}

test("índice y respaldo dañados: igual se puede guardar", () => {
  const fs = preparar();
  fs.archivos.set("papelera.json", "");
  fs.archivos.set("papelera.json.anterior", "[{");
  assert.equal(fs.abrir().mandarAPapelera(["prueba"]), true);
  listas(fs.abrir(), [], ["prueba"]);
});

// ---- Guardar documentos ----

test("si falla al agregar, no aparece en la lista y se borran solo sus archivos", () => {
  const fs = preparar();
  const app = fs.abrir();
  fs.archivos.set("paginas/nuevo.jpg", "foto");
  fs.archivos.set("originales/nuevo.pdf", "pdf");
  fs.fallar("documentos.json");
  assert.equal(app.agregarDocumentos([{ ...documento, id: "nuevo", paginas: ["nuevo.jpg"], original: "nuevo.pdf" }]), false);
  listas(app, ["prueba"], []);
  listas(fs.abrir(), ["prueba"], []);
  assert.equal(fs.archivos.has("paginas/nuevo.jpg"), false);
  assert.equal(fs.archivos.has("originales/nuevo.pdf"), false);
  conservarArchivos(fs.archivos);
});

test("si falla al cambiar las hojas, el documento queda como estaba con sus archivos", () => {
  const fs = preparar();
  const app = fs.abrir();
  fs.archivos.set("paginas/otra.jpg", "foto");
  fs.fallar("documentos.json");
  assert.equal(app.cambiarPaginas("prueba", ["otra.jpg"]), false);
  for (const a of [app, fs.abrir()]) {
    assert.deepEqual(a.obtenerDocumentos()[0].paginas, ["prueba.jpg"]);
    assert.equal(a.obtenerDocumentos()[0].original, "prueba.pdf");
  }
  conservarArchivos(fs.archivos);
  assert.equal(fs.archivos.has("paginas/otra.jpg"), false);
});

test("al cambiar las hojas sin fallos, se borran las que se sacaron", () => {
  const fs = preparar();
  fs.archivos.set("paginas/otra.jpg", "foto");
  assert.equal(fs.abrir().cambiarPaginas("prueba", ["otra.jpg"]), true);
  assert.deepEqual(fs.abrir().obtenerDocumentos()[0].paginas, ["otra.jpg"]);
  assert.ok(fs.archivos.has("paginas/otra.jpg"));
  for (const n of ["paginas/prueba.jpg", "originales/prueba.pdf", "fotos/prueba-foto.jpg"]) assert.equal(fs.archivos.has(n), false);
});

test("si falla al separar o al unir, quedan los documentos y sus PDF", () => {
  const fs = preparar();
  const dos = { ...documento, id: "dos", paginas: ["a.jpg", "b.jpg"], original: "dos.pdf" };
  fs.archivos.set("documentos.json", JSON.stringify([documento, dos]));
  fs.archivos.set("originales/dos.pdf", "pdf");
  const app = fs.abrir();
  fs.fallar("documentos.json");
  assert.equal(app.separarDocumento("dos", [{ paginas: ["a.jpg"], qr: null }, { paginas: ["b.jpg"], qr: null }], "Dos"), null);
  fs.fallar("documentos.json");
  assert.equal(app.unirDocumentos(["prueba", "dos"]), null);
  listas(app, ["prueba", "dos"], []);
  listas(fs.abrir(), ["prueba", "dos"], []);
  assert.ok(fs.archivos.has("originales/dos.pdf"));
  conservarArchivos(fs.archivos);
});

test("si falla un cambio chico, se avisa una vez, sigue en pantalla y se guarda con el próximo", () => {
  const fs = preparar();
  const app = fs.abrir();
  let avisos = 0;
  app.indice.alFallarGuardado(() => avisos++);
  fs.fallar("documentos.json", "documentos.json");
  app.actualizarDocumento("prueba", { nombre: "Uno" });
  app.actualizarDocumento("prueba", { nombre: "Dos" });
  assert.equal(avisos, 1);
  assert.equal(app.obtenerDocumentos()[0].nombre, "Dos");
  app.crearCarpeta("Otra"); // otro archivo: no arrastra el nombre
  app.actualizarDocumento("prueba", { qr: "x" });
  assert.equal(fs.abrir().obtenerDocumentos()[0].nombre, "Dos");
});

// ---- Caja ----

const mov = { id: "m1", creadoEn: "2026-12-29T10:00:00.000Z", origen: "texto", tipo: "gasto", monto: 100, moneda: "ARS", fecha: "2026-12-29", categoria: "Otros", detalle: "Nafta" };
const leido = async () => ({ texto: "gasté cien", movimientos: [{ tipo: "gasto", monto: 100, moneda: "ARS", fecha: "2026-12-29", categoria: "Otros", detalle: "Nafta" }] });

test("Caja: si falla al corregir, borrar o recuperar, no cambia nada", () => {
  const fs = preparar();
  fs.archivos.set("caja.json", JSON.stringify({ movimientos: [mov], pendientes: [], papelera: [{ ...mov, id: "m2" }] }));
  const caja = fs.abrir("./caja");
  for (const f of [
    () => caja.corregirMovimiento("m1", { monto: 5 }),
    () => caja.borrarMovimientos(["m1"]),
    () => caja.recuperarMovimientos(["m2"]),
    () => caja.borrarCajaParaSiempre(["m2"]),
  ]) {
    fs.fallar("caja.json");
    assert.equal(f(), false);
    for (const c of [caja, fs.abrir("./caja")]) {
      assert.deepEqual(c.useMovimientos().map((m) => [m.id, m.monto]), [["m1", 100]]);
      assert.deepEqual(c.usePapeleraCaja().map((m) => m.id), ["m2"]);
    }
  }
  assert.equal(caja.borrarMovimientos(["m1"]), true);
  assert.deepEqual(fs.abrir("./caja").useMovimientos(), []);
});

test("Caja: caja.json dañado se aparta y lo nuevo se guarda", () => {
  const fs = preparar();
  fs.archivos.set("caja.json", '{"movimientos":[');
  fs.abrir("./caja").encolarTexto("cien de nafta");
  assert.equal(fs.abrir("./caja").usePendientes()[0].texto, "cien de nafta");
  assert.ok([...fs.archivos.keys()].some((n) => n.startsWith("caja.json.danado-")));
});

test("Caja: el audio leído se conserva hasta que quede guardado lo que decía", async () => {
  const fs = preparar();
  fs.archivos.set("tmp/voz.m4a", "voz");
  const caja = fs.abrir("./caja", leido);
  const id = await caja.encolarAudio("tmp/voz.m4a");
  const audio = `caja-audios/${id}.m4a`;
  // La primera escritura ("leyendo") sale bien; falla la de los movimientos.
  const leer = caja.leerPendiente(id, async () => null);
  fs.fallar("caja.json");
  assert.equal((await leer).estado, "anotado");
  assert.equal(caja.cajaGuardada(), false);
  assert.equal(caja.useMovimientos().length, 1);
  assert.ok(fs.archivos.has(audio));
  // Si se cierra acá, al reabrir sigue en la cola con su audio.
  assert.deepEqual(fs.abrir("./caja").usePendientes().map((p) => [p.id, p.estado]), [[id, "espera"]]);
  // El próximo cambio guarda todo y recién ahí se borra el audio.
  assert.equal(caja.corregirMovimiento(caja.useMovimientos()[0].id, { monto: 200 }), true);
  assert.equal(caja.cajaGuardada(), true);
  assert.equal(fs.archivos.has(audio), false);
  const otra = fs.abrir("./caja");
  assert.equal(otra.useMovimientos()[0].monto, 200);
  assert.deepEqual(otra.usePendientes(), []);
});

test("Caja: leer un audio sin fallos lo borra", async () => {
  const fs = preparar();
  fs.archivos.set("tmp/voz.m4a", "voz");
  const caja = fs.abrir("./caja", leido);
  const id = await caja.encolarAudio("tmp/voz.m4a");
  await caja.leerPendiente(id, async () => null);
  assert.equal(fs.archivos.has(`caja-audios/${id}.m4a`), false);
  assert.equal(fs.abrir("./caja").useMovimientos().length, 1);
});
