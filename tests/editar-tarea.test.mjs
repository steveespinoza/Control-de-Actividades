import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { randomUUID } from "node:crypto";
import { cambiarSubtarea, completarTarea, editarTarea, leerTareas } from "./soporte/modulos-tareas.mjs";
import { prepararAlmacenamiento } from "./soporte/almacenamiento-tareas.mjs";

const descriptorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

afterEach(() => {
  if (descriptorWindow) Object.defineProperty(globalThis, "window", descriptorWindow);
  else delete globalThis.window;
});

function tarea(estado = "pendiente", subtareas = []) {
  return { id: randomUUID(), titulo: "Preparar reunión", estado, fecha_finalizacion: null, subtareas };
}

test("Edita el título en Pendiente y agrega o retira subtareas antiguas con el mismo nombre", async () => {
  const actual = tarea("pendiente", ["Confirmar fecha", { titulo: "Confirmar fecha", completada: true }]);
  const otra = tarea();
  const entorno = prepararAlmacenamiento(JSON.stringify([actual, otra]));
  const primera = leerTareas().tareas[0].subtareas[0];

  const resultado = await editarTarea(actual.id, { titulo: "Preparar llamada", agregar: [" Enviar enlace ", " "], quitar: [primera.id] });
  assert.equal(resultado.estado, "guardada");
  const [editada] = resultado.tareas;
  const [conservada, agregada] = editada.subtareas;
  assert.deepEqual(conservada, { id: "anterior-1", titulo: "Confirmar fecha", completada: true });
  assert.equal(agregada.titulo, "Enviar enlace");
  assert.equal(agregada.completada, false);
  assert.notEqual(agregada.id, conservada.id);
  assert.deepEqual(JSON.parse(entorno.contenido), [
    { ...actual, titulo: "Preparar llamada", subtareas: [conservada, agregada] },
    otra,
  ]);
});

test("Permite quitar la última subtarea de una tarea En curso", async () => {
  const actual = tarea("en_curso", [{ id: "fecha", titulo: "Confirmar fecha", completada: true }]);
  const entorno = prepararAlmacenamiento(JSON.stringify([actual]));
  const { subtareas, ...esperada } = actual;

  assert.deepEqual(await editarTarea(actual.id, { agregar: [], quitar: [subtareas[0].id] }), {
    estado: "guardada",
    tareas: [esperada],
  });
  assert.deepEqual(JSON.parse(entorno.contenido), [esperada]);
});

test("Un checkbox abierto en otra pestaña no marca una subtarea que reemplazó a una retirada", async () => {
  const actual = tarea("en_curso", [
    { id: "primera", titulo: "Confirmar fecha", completada: false },
    { id: "segunda", titulo: "Confirmar fecha", completada: false },
  ]);
  let liberar;
  const entorno = prepararAlmacenamiento(JSON.stringify([actual]), new Promise((resolve) => { liberar = resolve; }));
  const edicion = editarTarea(actual.id, { agregar: ["Confirmar fecha"], quitar: ["primera"] });
  const marca = cambiarSubtarea(actual.id, "primera", true);
  assert.equal(entorno.bloqueos.length, 2);
  assert.deepEqual(entorno.operaciones, []);
  liberar();

  const resultado = await edicion;
  assert.equal(resultado.estado, "guardada");
  assert.deepEqual(await marca, { estado: "error", motivo: "subtarea", tareas: resultado.tareas });
  assert.ok(JSON.parse(entorno.contenido)[0].subtareas.every((subtarea) => !subtarea.completada));
});

test("Una tarea completada en otra pestaña rechaza una edición que quedó abierta", async () => {
  const actual = tarea("en_curso", [{ id: "fecha", titulo: "Confirmar fecha", completada: false }]);
  let liberar;
  const entorno = prepararAlmacenamiento(JSON.stringify([actual]), new Promise((resolve) => { liberar = resolve; }));
  const cierre = completarTarea(actual.id);
  const edicion = editarTarea(actual.id, { titulo: "Otro título", agregar: [], quitar: ["fecha"] });
  assert.equal(entorno.bloqueos.length, 2);
  liberar();

  const cerrada = await cierre;
  assert.deepEqual(await edicion, { estado: "error", motivo: "completada", tareas: cerrada.tareas });
  assert.deepEqual(JSON.parse(entorno.contenido), cerrada.tareas);
  assert.equal(entorno.operaciones.filter(({ tipo }) => tipo === "escritura").length, 1);
});

test("Una escritura fallida conserva el contenido anterior para reintentar", async () => {
  const actual = tarea();
  const contenido = JSON.stringify([actual]);
  const entorno = prepararAlmacenamiento(contenido);
  entorno.falloEscritura = true;

  assert.deepEqual(await editarTarea(actual.id, { titulo: "Nuevo título", agregar: ["Preparar agenda"], quitar: [] }),
    { estado: "error", motivo: "guardado" });
  assert.equal(entorno.contenido, contenido);
});

test("El título vacío y la tarea ausente no provocan escrituras", async () => {
  const actual = tarea();
  const entorno = prepararAlmacenamiento(JSON.stringify([actual]));

  assert.deepEqual(await editarTarea(actual.id, { titulo: "  ", agregar: [], quitar: [] }), { estado: "error", motivo: "titulo" });
  assert.deepEqual(entorno.operaciones, []);
  assert.deepEqual(await editarTarea(randomUUID(), { titulo: "Nuevo título", agregar: [], quitar: [] }),
    { estado: "error", motivo: "no_encontrada", tareas: [actual] });
  assert.deepEqual(entorno.operaciones, [{ tipo: "lectura", bajoBloqueo: true }]);
});

test("Una edición conserva las marcas y los cambios de otra pestaña sobre campos intactos", async () => {
  const actual = tarea("en_curso", [{ id: "fecha", titulo: "Confirmar fecha", completada: false }]);
  const entorno = prepararAlmacenamiento(JSON.stringify([actual]));
  assert.equal((await cambiarSubtarea(actual.id, "fecha", true)).estado, "guardada");
  assert.equal((await editarTarea(actual.id, { titulo: "Nuevo título", agregar: ["Revisar sala"], quitar: [] })).estado, "guardada");

  const resultado = await editarTarea(actual.id, { agregar: ["Enviar enlace"], quitar: [] });
  assert.equal(resultado.estado, "guardada");
  const [editada] = JSON.parse(entorno.contenido);
  assert.equal(editada.titulo, "Nuevo título");
  assert.deepEqual(editada.subtareas.map(({ titulo, completada }) => ({ titulo, completada })), [
    { titulo: "Confirmar fecha", completada: true },
    { titulo: "Revisar sala", completada: false },
    { titulo: "Enviar enlace", completada: false },
  ]);
});
