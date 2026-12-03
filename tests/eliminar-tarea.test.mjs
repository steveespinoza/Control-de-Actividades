import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { randomUUID } from "node:crypto";
import { calcularAvanceSemanal, eliminarTarea, leerTareas, moverTarea, CLAVE_TAREAS } from "./soporte/modulos-tareas.mjs";
import { prepararAlmacenamiento } from "./soporte/almacenamiento-tareas.mjs";

const descriptorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const instante = "2026-11-25T15:00:00.000Z";

afterEach(() => {
  if (descriptorWindow) Object.defineProperty(globalThis, "window", descriptorWindow);
  else delete globalThis.window;
});

function tarea(estado) {
  return {
    id: randomUUID(),
    titulo: "Preparar reunión",
    estado,
    fecha_finalizacion: estado === "completada" ? instante : null,
    subtareas: [{ id: "fecha", titulo: "Confirmar fecha", completada: estado === "completada" }],
  };
}

for (const estado of ["pendiente", "en_curso", "completada"]) {
  test(`Eliminar en estado ${estado} quita el registro y conserva una tarea del mismo título`, async () => {
    const objetivo = tarea(estado);
    const restante = tarea(estado);
    const entorno = prepararAlmacenamiento(JSON.stringify([objetivo, restante]));

    assert.deepEqual(await eliminarTarea(objetivo.id.toUpperCase()), { estado: "eliminada", tareas: [restante] });
    assert.deepEqual(JSON.parse(entorno.contenido), [restante]);
    assert.deepEqual(entorno.operaciones, [
      { tipo: "lectura", bajoBloqueo: true },
      { tipo: "escritura", bajoBloqueo: true },
    ]);
    assert.equal(entorno.bloqueos[0].nombre, CLAVE_TAREAS);
    assert.equal(entorno.bloqueos[0].opciones.mode, "exclusive");
  });
}

test("Al eliminar la última completada se guarda un tablero vacío y baja el conteo semanal", async () => {
  const completada = tarea("completada");
  const entorno = prepararAlmacenamiento(JSON.stringify([completada]));
  const semana = new Date(instante);
  assert.equal(calcularAvanceSemanal(leerTareas().tareas, semana).total, 1);

  assert.deepEqual(await eliminarTarea(completada.id), { estado: "eliminada", tareas: [] });
  assert.equal(entorno.contenido, "[]");
  assert.equal(calcularAvanceSemanal(leerTareas().tareas, semana).total, 0);
  assert.deepEqual(await eliminarTarea(completada.id), { estado: "ausente", tareas: [] });
  assert.equal(entorno.operaciones.filter((operacion) => operacion.tipo === "escritura").length, 1);
});

test("Un fallo de escritura conserva la tarea y sus subtareas para reintentar", async () => {
  const objetivo = tarea("en_curso");
  const contenido = JSON.stringify([objetivo]);
  const entorno = prepararAlmacenamiento(contenido);
  entorno.falloEscritura = true;

  assert.deepEqual(await eliminarTarea(objetivo.id), { estado: "error", motivo: "guardado" });
  assert.equal(entorno.contenido, contenido);
  entorno.falloEscritura = false;
  assert.deepEqual(await eliminarTarea(objetivo.id), { estado: "eliminada", tareas: [] });
});

test("Una colección inválida se conserva sin intentar escribir", async () => {
  const contenido = "{}";
  const entorno = prepararAlmacenamiento(contenido);

  assert.deepEqual(await eliminarTarea(randomUUID()), { estado: "error", motivo: "datos" });
  assert.equal(entorno.contenido, contenido);
  assert.deepEqual(entorno.operaciones, [{ tipo: "lectura", bajoBloqueo: true }]);
});

test("Un movimiento concurrente desde otra pestaña no recupera la tarea eliminada", async () => {
  const objetivo = tarea("pendiente");
  let liberar;
  const entorno = prepararAlmacenamiento(JSON.stringify([objetivo]), new Promise((resolve) => { liberar = resolve; }));
  const eliminacion = eliminarTarea(objetivo.id);
  const movimiento = moverTarea(objetivo.id, "en_curso");
  assert.equal(entorno.bloqueos.length, 2);
  assert.deepEqual(entorno.operaciones, []);
  liberar();

  assert.deepEqual(await eliminacion, { estado: "eliminada", tareas: [] });
  assert.deepEqual(await movimiento, { estado: "error", motivo: "no_encontrada", tareas: [] });
  assert.equal(entorno.contenido, "[]");
});
