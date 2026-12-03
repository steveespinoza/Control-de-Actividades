export const MAX_TAREAS_EN_CURSO = 10;

export type EstadoTarea = "pendiente" | "en_curso" | "completada";

export type Subtarea = { id: string; titulo: string; completada: boolean };

export type Tarea = {
  id: string;
  titulo: string;
  subtareas?: Subtarea[];
  estado: EstadoTarea;
  fecha_finalizacion: string | null;
};

type SubtareaGuardada = Omit<Subtarea, "id"> & { id?: string };
type TareaGuardada = Omit<Tarea, "subtareas"> & { subtareas?: (string | SubtareaGuardada)[] };

function esSubtarea(valor: unknown): valor is SubtareaGuardada {
  return typeof valor === "object" && valor !== null &&
    (!("id" in valor) || (typeof valor.id === "string" && valor.id.length > 0)) &&
    "titulo" in valor && typeof valor.titulo === "string" && valor.titulo.trim().length > 0 &&
    "completada" in valor && typeof valor.completada === "boolean";
}

function esFechaUtc(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(valor)) {
    return false;
  }

  const fecha = new Date(valor);
  const normalizada = valor.includes(".") ? valor : valor.replace("Z", ".000Z");
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString() === normalizada;
}

export function esTarea(valor: unknown): valor is TareaGuardada {
  if (typeof valor !== "object" || valor === null) return false;

  return (
    "id" in valor &&
    typeof valor.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor.id) &&
    "titulo" in valor &&
    typeof valor.titulo === "string" &&
    valor.titulo.trim().length > 0 &&
    "estado" in valor &&
    (valor.estado === "pendiente" || valor.estado === "en_curso" || valor.estado === "completada") &&
    (!("subtareas" in valor) ||
      (Array.isArray(valor.subtareas) && valor.subtareas.every(
        (subtarea: unknown) => typeof subtarea === "string"
          ? subtarea.trim().length > 0
          : esSubtarea(subtarea) && (valor.estado !== "completada" || subtarea.completada),
      ))) &&
    "fecha_finalizacion" in valor &&
    (valor.estado === "completada"
      ? esFechaUtc(valor.fecha_finalizacion)
      : valor.fecha_finalizacion === null)
  );
}

export function normalizarTarea({ subtareas, ...tarea }: TareaGuardada): Tarea {
  if (!subtareas) return tarea;

  return {
    ...tarea,
    // Los registros antiguos conservan una identidad estable hasta el siguiente guardado.
    subtareas: subtareas.map((subtarea, indice) => {
      const idAnterior = `anterior-${indice}`;
      return typeof subtarea === "string"
        ? { id: idAnterior, titulo: subtarea, completada: tarea.estado === "completada" }
        : { ...subtarea, id: subtarea.id ?? idAnterior };
    }),
  };
}
