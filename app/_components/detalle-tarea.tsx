import { useRef, useState } from "react";
import { cambiarSubtarea } from "../lib/client/tareas";
import type { Tarea } from "../lib/tareas";
import ModalTarea from "./modal-tarea";

const errores = {
  acceso: "No se pudieron leer tus tareas. Comprueba el almacenamiento local y vuelve a intentarlo.",
  datos: "Los datos guardados no tienen un formato válido. El cambio no se guardó.",
  guardado: "No se pudo guardar el cambio. Vuelve a intentarlo.",
  navegador: "Este navegador no permite guardar cambios en las subtareas.",
  espera: "Otra pestaña está usando tus tareas. Vuelve a intentar guardar el cambio.",
  no_encontrada: "La tarea ya no está en los datos guardados.",
  estado: "La tarea ya no está en curso. Las subtareas solo se pueden cambiar mientras está en curso.",
  subtarea: "La subtarea ya no está en los datos guardados.",
};

export default function DetalleTarea({ tarea, onCerrar, onTareas }: {
  tarea: Tarea;
  onCerrar: () => void;
  onTareas: (tareas: Tarea[]) => void;
}) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guardadoEnCurso = useRef(false);
  const editable = tarea.estado === "en_curso";

  async function guardar(idSubtarea: string, completada: boolean) {
    if (!editable || guardadoEnCurso.current) return;

    guardadoEnCurso.current = true;
    setGuardando(true);
    setError(null);
    const resultado = await cambiarSubtarea(tarea.id, idSubtarea, completada);
    guardadoEnCurso.current = false;
    setGuardando(false);
    if (resultado.estado === "error") setError(errores[resultado.motivo]);
    if (resultado.tareas) onTareas(resultado.tareas);
  }

  return (
    <ModalTarea id="detalle-tarea" titulo={tarea.titulo} onCerrar={onCerrar} bloquearCierre={guardando}>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-bold text-neutral-950">Subtareas</legend>
        {tarea.subtareas?.length ? (
          <>
            <p id="ayuda-estado-subtareas" className="mb-2 text-xs text-slate-600">
              {editable ? "Marca o desmarca cada subtarea." : "Puedes cambiar las subtareas mientras la tarea está en curso."}
            </p>
            <ul className="space-y-2" aria-describedby="ayuda-estado-subtareas">
              {tarea.subtareas.map((subtarea) => (
                <li key={subtarea.id}>
                  <label className={`flex min-h-10 items-start gap-3 rounded border border-slate-200 px-3 py-2 text-sm leading-6 text-slate-700 ${editable && !guardando ? "cursor-pointer hover:bg-slate-50" : ""}`}>
                    <input
                      type="checkbox"
                      checked={subtarea.completada}
                      disabled={!editable}
                      aria-disabled={guardando || undefined}
                      onChange={(evento) => void guardar(subtarea.id, evento.currentTarget.checked)}
                      className="mt-1 size-4 shrink-0 accent-neutral-950 disabled:accent-slate-600"
                    />
                    <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{subtarea.titulo}</span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-slate-600">Sin subtareas.</p>
        )}
      </fieldset>

      <p role="status" className={guardando ? "mt-3 text-sm font-semibold text-slate-600" : undefined}>
        {guardando ? "Guardando subtarea…" : ""}
      </p>
      <p role="alert" className={error ? "mt-3 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" : undefined}>
        {error}
      </p>

      <div className="mt-5 flex justify-end border-t-2 border-slate-100 pt-4">
        <button
          type="button"
          onClick={onCerrar}
          disabled={guardando}
          className="min-h-11 border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 enabled:hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-600"
        >
          Cerrar
        </button>
      </div>
    </ModalTarea>
  );
}
