// Prueba el módulo real de almacenamiento con archivos simulados, sin cargar React Native.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const codigo = ts.transpileModule(readFileSync(new URL("../src/lib/almacen.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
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
  }
  class File {
    constructor(padre, nombre) { this.uri = [typeof padre === "string" ? padre : padre.uri, nombre].filter(Boolean).join("/"); }
    get exists() { return archivos.has(this.uri); }
    create() { archivos.set(this.uri, ""); }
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
  function abrir() {
    const modulo = { exports: {} };
    new Function("require", "module", "exports", "console", codigo)((nombre) => {
      assert.ok(nombre in mocks, `Import inesperado: ${nombre}`);
      return mocks[nombre];
    }, modulo, modulo.exports, { warn() {} });
    return modulo.exports;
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
