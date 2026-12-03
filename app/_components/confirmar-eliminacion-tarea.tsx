import { useRef, useState } from "react";
import { eliminarTarea } from "../lib/client/tareas";
import type { Tarea } from "../lib/tareas";
import ModalTarea from "./modal-tarea";

const errores = {
  acceso: "No se pudieron leer tus tareas. Comprueba el almacenamiento local y vuelve a intentarlo.",
  datos: "Los datos guardados no tienen un formato válido. No se eliminó la tarea.",
  guardado: "No se pudo eliminar la tarea. Vuelve a intentarlo.",
  navegador: "Este navegador no permite guardar cambios en tus tareas.",
  espera: "Otra pestaña está usando tus tareas. Vuelve a intentar eliminar la tarea.",
};

export default function ConfirmarEliminacionTarea({ tarea, onCancelar, onResultado }: {
  tarea: Tarea;
  onCancelar: () => void;
  onResultado: (tareas: Tarea[], estado: "eliminada" | "ausente") => void;
}) {
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eliminacionEnCurso = useRef(false);
  const botonCancelar = useRef<HTMLButtonElement>(null);

  async function confirmar() {
    if (eliminacionEnCurso.current) return;

    eliminacionEnCurso.current = true;
    setEliminando(true);
    setError(null);
    const resultado = await eliminarTarea(tarea.id);
    eliminacionEnCurso.current = false;

    if (resultado.estado === "error") {
      setError(errores[resultado.motivo]);
      setEliminando(false);
    } else {
      onResultado(resultado.tareas, resultado.estado);
    }
  }

  return (
    <ModalTarea
      id="confirmar-eliminacion-tarea"
      titulo="¿Eliminar esta tarea?"
      descripcionId="aviso-eliminacion-tarea"
      onCerrar={onCancelar}
      bloquearCierre={eliminando}
      focoInicial={botonCancelar}
    >
      <div id="aviso-eliminacion-tarea">
        <p className="whitespace-pre-wrap text-sm font-bold text-neutral-950 [overflow-wrap:anywhere]">
          {tarea.titulo}
        </p>
        <p className="mt-2 text-sm text-slate-700">
          Se eliminarán definitivamente la tarea y sus subtareas.
          {tarea.estado === "completada" && " La tarea dejará de contar en el avance semanal."}
        </p>
      </div>
      <p role="alert" className={error ? "mt-3 border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700" : undefined}>
        {error}
      </p>
      <p role="status" className={eliminando ? "mt-3 text-sm font-semibold text-slate-600" : undefined}>
        {eliminando ? "Eliminando tarea…" : ""}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-3 border-t-2 border-slate-100 pt-4">
        <button
          ref={botonCancelar}
          type="button"
          onClick={onCancelar}
          disabled={eliminando}
          className="min-h-11 border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 enabled:hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-600"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void confirmar()}
          aria-disabled={eliminando || undefined}
          className="min-h-11 bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800 aria-disabled:cursor-wait aria-disabled:bg-red-800"
        >
          Eliminar tarea
        </button>
      </div>
    </ModalTarea>
  );
}
