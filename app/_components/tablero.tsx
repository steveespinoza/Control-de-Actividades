"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import FormularioTarea from "./formulario-tarea";
import DetalleTarea from "./detalle-tarea";
import ConfirmarEliminacionTarea from "./confirmar-eliminacion-tarea";
import { completarTarea, leerTareas, moverTarea, type LecturaTareas } from "../lib/client/tareas";
import { MAX_TAREAS_EN_CURSO, type EstadoTarea, type Tarea } from "../lib/tareas";

const consultaEscritorio = "(min-width: 48rem) and (any-pointer: fine)";
const MIN_LETRAS_BUSQUEDA = 3;
const alturaColumnaConHastaUnaTarea = "h-36 max-[23rem]:h-44";

function normalizarBusqueda(texto: string) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function observarVistaEscritorio(actualizar: () => void) {
  const medio = window.matchMedia(consultaEscritorio);
  medio.addEventListener("change", actualizar);
  return () => medio.removeEventListener("change", actualizar);
}

const columnas: {
  estado: EstadoTarea;
  titulo: string;
  vacio: string;
  headingClassName: string;
  countClassName: string;
  titleClassName: string;
  iconPath: string;
}[] = [
  {
    estado: "pendiente",
    titulo: "Pendiente",
    vacio: "No hay tareas pendientes.",
    headingClassName: "border-slate-300 text-slate-700",
    countClassName: "bg-slate-200 text-slate-800",
    titleClassName: "text-red-700",
    iconPath: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2",
  },
  {
    estado: "en_curso",
    titulo: "En curso",
    vacio: "No hay tareas en curso.",
    headingClassName: "border-neutral-950 text-neutral-950",
    countClassName: "bg-neutral-950 text-white",
    titleClassName: "text-yellow-700",
    iconPath: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M10 8l6 4-6 4V8Z",
  },
  {
    estado: "completada",
    titulo: "Completadas",
    vacio: "Aún no hay tareas completadas.",
    headingClassName: "border-emerald-600 text-emerald-800",
    countClassName: "bg-emerald-100 text-emerald-800",
    titleClassName: "text-emerald-800",
    iconPath: "m5 12 4 4L19 6",
  },
];

type ArrastreTarea = {
  tarea: Tarea;
  puntero: number;
  x: number;
  y: number;
  vista?: HTMLLIElement;
};

function crearVistaArrastre(tarjeta: HTMLLIElement) {
  const rect = tarjeta.getBoundingClientRect();
  const estilo = getComputedStyle(tarjeta);
  const vista = tarjeta.cloneNode(true) as HTMLLIElement;
  vista.removeAttribute("id");
  vista.removeAttribute("tabindex");
  vista.classList.add("vista-arrastre-tarea");
  vista.style.left = `${rect.left}px`;
  vista.style.top = `${rect.top}px`;
  vista.style.width = `${rect.width}px`;
  vista.style.height = `${rect.height}px`;
  vista.style.borderColor = estilo.borderColor;
  vista.style.boxShadow = estilo.boxShadow;
  vista.style.setProperty("--card-accent", estilo.getPropertyValue("--card-accent"));
  vista.style.setProperty("--card-accent-width", getComputedStyle(tarjeta, "::before").width);

  const capa = document.createElement("ul");
  capa.className = "capa-arrastre-tarea";
  capa.setAttribute("aria-hidden", "true");
  capa.inert = true;
  capa.append(vista);
  document.body.append(capa);
  return vista;
}

function destinoEnPunto(x: number, y: number) {
  const zona = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-zona-arrastre]");
  return columnas.find((columna) => columna.estado === zona?.dataset.zonaArrastre)?.estado ?? null;
}

const erroresMovimiento = {
  acceso: "No se pudieron leer las tareas. Comprueba que el navegador permita el almacenamiento local y vuelve a intentarlo.",
  datos: "Los datos guardados no tienen un formato válido. No se ha guardado el cambio.",
  guardado: "No se pudo guardar el cambio. La tarea conserva su estado anterior. Vuelve a intentarlo.",
  espera: "Otra pestaña está usando tus tareas y se agotó el tiempo de espera. No se guardó el cambio. Vuelve a intentarlo.",
  navegador: "Este navegador no permite guardar cambios de forma segura. Prueba con una versión actualizada.",
  destino: "El destino solicitado no está disponible para este movimiento.",
  no_encontrada: "La tarea ya no está en los datos guardados. Se ha actualizado el tablero.",
  completada: "La tarea ya está completada y no puede volver a Pendiente ni a En curso.",
  capacidad: `En curso ya tiene ${MAX_TAREAS_EN_CURSO} tareas. Devuelve una a Pendiente o complétala antes de ingresar otra.`,
};

export default function Tablero() {
  const [consulta, setConsulta] = useState<LecturaTareas | { estado: "cargando" }>({ estado: "cargando" });
  const [busqueda, setBusqueda] = useState("");
  const [modal, setModal] = useState<{ tipo: "registro" } | { tipo: "detalle" | "editar" | "eliminar"; tarea: Tarea } | null>(null);
  const tareaVisible = modal?.tipo === "detalle" ? modal.tarea : null;
  const [registroConfirmado, setRegistroConfirmado] = useState(false);
  const [columnaMovil, setColumnaMovil] = useState<EstadoTarea>("pendiente");
  const vistaEscritorio = useSyncExternalStore(
    observarVistaEscritorio,
    () => window.matchMedia(consultaEscritorio).matches,
    () => false,
  );
  const arrastreTarea = useRef<ArrastreTarea | null>(null);
  const [idArrastrando, setIdArrastrando] = useState<string | null>(null);
  const [destinoArrastre, setDestinoArrastre] = useState<EstadoTarea | null>(null);
  const botonNuevaTarea = useRef<HTMLButtonElement>(null);
  const botonColumnaMovil = useRef<HTMLButtonElement>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const enfocarTrasReintento = useRef(false);
  const botonModal = useRef<HTMLButtonElement>(null);
  const [movimientoActual, setMovimientoActual] = useState<{ id: string; destino: EstadoTarea } | null>(null);
  const idMoviendo = movimientoActual?.id ?? null;
  const movimientoEnCurso = useRef(false);
  const focoTarea = useRef<{ idTarjeta: string; idVecina?: string } | null>(null);
  const [mensajeTablero, setMensajeTablero] = useState<{ tipo: "exito" | "error"; texto: string } | null>(null);
  const movimientoDisponible = idMoviendo === null && modal === null;

  function terminarArrastre(puntero: number) {
    const arrastre = arrastreTarea.current;
    if (arrastre?.puntero !== puntero) return;

    arrastreTarea.current = null;
    arrastre.vista?.parentElement?.remove();
    setIdArrastrando(null);
    setDestinoArrastre(null);
  }

  function prepararArrastre(evento: PointerEvent<HTMLLIElement>, tarea: Tarea) {
    if (!movimientoDisponible || arrastreTarea.current || !evento.isPrimary || evento.button !== 0) return;
    if (evento.pointerType === "touch") return;
    if (evento.target instanceof Element && evento.target.closest("button")) return;

    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastreTarea.current = { tarea, puntero: evento.pointerId, x: evento.clientX, y: evento.clientY };
  }

  function arrastrar(evento: PointerEvent<HTMLLIElement>) {
    const arrastre = arrastreTarea.current;
    if (arrastre?.puntero !== evento.pointerId) return;

    const dx = evento.clientX - arrastre.x;
    const dy = evento.clientY - arrastre.y;
    if (!arrastre.vista) {
      if (Math.hypot(dx, dy) < 6) return;
      arrastre.vista = crearVistaArrastre(evento.currentTarget);
      setIdArrastrando(arrastre.tarea.id);
    }
    arrastre.vista.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;

    const destino = destinoEnPunto(evento.clientX, evento.clientY);
    setDestinoArrastre(destino === arrastre.tarea.estado ? null : destino);
  }

  function soltarTarjeta(evento: PointerEvent<HTMLLIElement>) {
    const arrastre = arrastreTarea.current;
    if (arrastre?.puntero !== evento.pointerId) return;

    const destino = arrastre.vista && destinoEnPunto(evento.clientX, evento.clientY);
    terminarArrastre(evento.pointerId);
    if (destino && destino !== arrastre.tarea.estado) void mover(arrastre.tarea.id, destino);
  }

  function moverConTeclado(evento: KeyboardEvent<HTMLLIElement>, tarea: Tarea) {
    const arrastre = arrastreTarea.current;
    if (arrastre) {
      if (evento.key === "Escape") terminarArrastre(arrastre.puntero);
      return;
    }
    if (evento.target !== evento.currentTarget || evento.altKey || evento.ctrlKey || evento.metaKey || evento.repeat) return;

    const destino = columnas[Number(evento.key) - 1];
    if (destino && destino.estado !== tarea.estado) {
      evento.preventDefault();
      void mover(tarea.id, destino.estado);
    }
  }

  async function mover(id: string, destino: EstadoTarea) {
    if (movimientoEnCurso.current || modal !== null) return;
    const idTarjeta = `tarea-${id}`;
    const origen = vistaEscritorio ? null : document.getElementById(idTarjeta);
    const vecina = origen?.nextElementSibling ?? origen?.previousElementSibling;

    movimientoEnCurso.current = true;
    setMovimientoActual({ id, destino });
    setRegistroConfirmado(false);
    setMensajeTablero(null);

    const resultado = destino === "completada" ? await completarTarea(id) : await moverTarea(id, destino);
    focoTarea.current = { idTarjeta, idVecina: vecina?.id };
    if (resultado.tareas) setConsulta({ estado: "lista", tareas: resultado.tareas });
    setMensajeTablero(
      resultado.estado === "guardada"
        ? {
            tipo: "exito",
            texto:
              destino === "completada"
                ? "Tarea completada. Cierre definitivo guardado."
                : `Tarea en ${destino === "en_curso" ? "En curso" : "Pendiente"}. Cambio confirmado.`,
          }
        : { tipo: "error", texto: erroresMovimiento[resultado.motivo] },
    );
    movimientoEnCurso.current = false;
    setMovimientoActual(null);
  }

  useEffect(() => () => {
    arrastreTarea.current?.vista?.parentElement?.remove();
  }, []);

  useEffect(() => {
    const foco = focoTarea.current;
    if (!foco || idMoviendo) return;

    focoTarea.current = null;
    const tarjeta = [foco.idTarjeta, foco.idVecina]
      .map((id) => id ? document.getElementById(id) : null)
      .find((elemento) => elemento?.getClientRects().length);
    if (tarjeta) {
      (tarjeta.querySelector("select") ?? tarjeta).focus();
    } else {
      (botonColumnaMovil.current ?? botonNuevaTarea.current)?.focus();
    }
  }, [consulta, idMoviendo, columnaMovil]);

  function cerrarModal() {
    setModal(null);
  }

  useEffect(() => {
    if (modal === null && botonModal.current) {
      const boton = botonModal.current.getClientRects().length
        ? botonModal.current
        : botonColumnaMovil.current ?? botonNuevaTarea.current;
      boton?.focus();
      botonModal.current = null;
    }
  }, [modal]);

  useEffect(() => {
    if (consulta.estado === "lista" && enfocarTrasReintento.current) {
      botonNuevaTarea.current?.focus();
      enfocarTrasReintento.current = false;
    }
  }, [consulta]);

  useEffect(() => {
    let activo = true;
    // La lectura comienza después de hidratar: el servidor no accede al navegador.
    void Promise.resolve().then(() => {
      if (activo) setConsulta(leerTareas());
    });
    return () => {
      activo = false;
    };
  }, []);

  const totalEnCurso =
    consulta.estado === "lista"
      ? consulta.tareas.filter((tarea) => tarea.estado === "en_curso").length
      : 0;

  const cabecera = (
    <header className="erp-card erp-card-accent mb-7 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 sm:text-3xl">
            Mi tablero
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Tus tareas, en un solo lugar.
            {consulta.estado === "lista" && (
              <>
                {" En curso: "}
                <span className="erp-mono-number text-neutral-950">
                  {totalEnCurso}/{MAX_TAREAS_EN_CURSO}
                </span>
              </>
            )}
          </p>
        </div>

        <button
          ref={botonNuevaTarea}
          type="button"
          aria-haspopup="dialog"
          disabled={consulta.estado !== "lista" || !movimientoDisponible || idArrastrando !== null}
          onClick={(evento) => {
            setRegistroConfirmado(false);
            setMensajeTablero(null);
            botonModal.current = evento.currentTarget;
            setModal({ tipo: "registro" });
          }}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 bg-neutral-950 px-5 py-2.5 text-sm font-bold text-white enabled:hover:bg-black disabled:cursor-default disabled:bg-neutral-300 disabled:text-neutral-600"
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Nueva tarea
        </button>
      </div>
    </header>
  );

  if (consulta.estado === "cargando") {
    return (
      <div>
        {cabecera}
        <div
          role="status"
          className="erp-card px-6 py-12 text-center text-sm font-medium text-slate-600"
        >
          Cargando tus tareas…
        </div>
      </div>
    );
  }

  if (consulta.estado === "error") {
    return (
      <div>
        {cabecera}
        <section
          role="alert"
          className="rounded border border-red-200 bg-red-50 p-6 shadow-sm"
        >
          <h2 className="text-lg font-bold text-red-800">No pudimos cargar tus tareas</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-red-700">
            {consulta.motivo === "datos"
              ? "Los datos guardados no tienen un formato válido. No se pueden mostrar las tareas."
              : "No se pueden leer los datos de este sitio. Comprueba que tu navegador permita el almacenamiento local y vuelve a intentarlo."}
          </p>
          <button
            type="button"
            onClick={() => {
              enfocarTrasReintento.current = true;
              setConsulta(leerTareas());
            }}
            className="mt-5 min-h-11 bg-neutral-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-black"
          >
            Volver a intentar
          </button>
        </section>
      </div>
    );
  }

  const termino = busqueda.trim().normalize("NFC");
  const filtrando = (termino.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETRAS_BUSQUEDA;
  const terminoComparable = normalizarBusqueda(termino);
  const tareasVisibles = filtrando
    ? consulta.tareas.filter(({ titulo }) => normalizarBusqueda(titulo).includes(terminoComparable))
    : consulta.tareas;
  const columnasVisibles = columnas.map((columna) => ({
    columna,
    tareasColumna: tareasVisibles.filter(({ estado }) => estado === columna.estado),
  }));

  return (
    <div>
      {cabecera}

      {(modal?.tipo === "registro" || modal?.tipo === "editar") && (
        <FormularioTarea
          onCancelar={cerrarModal}
          tarea={modal.tipo === "editar" ? modal.tarea : undefined}
          onResultado={(tareas, motivo) => {
            setConsulta({ estado: "lista", tareas });
            if (modal.tipo === "registro") {
              setColumnaMovil("pendiente");
              setRegistroConfirmado(true);
            } else {
              setMensajeTablero(motivo
                ? {
                    tipo: "error",
                    texto: motivo === "completada"
                      ? "La tarea ya está completada y no se puede editar."
                      : erroresMovimiento.no_encontrada,
                  }
                : { tipo: "exito", texto: "Cambios guardados." });
            }
            cerrarModal();
          }}
        />
      )}

      {tareaVisible && (
        <DetalleTarea
          tarea={tareaVisible}
          onCerrar={cerrarModal}
          onTareas={(tareas) => {
            setConsulta({ estado: "lista", tareas });
            const tareaActual = tareas.find((tarea) => tarea.id === tareaVisible.id);
            setModal(tareaActual ? { tipo: "detalle", tarea: tareaActual } : null);
            if (!tareaActual) setMensajeTablero({ tipo: "error", texto: erroresMovimiento.no_encontrada });
          }}
        />
      )}

      {modal?.tipo === "eliminar" && (
        <ConfirmarEliminacionTarea
          tarea={modal.tarea}
          onCancelar={cerrarModal}
          onResultado={(tareas, estado) => {
            const idTarjeta = `tarea-${modal.tarea.id}`;
            const tarjeta = document.getElementById(idTarjeta);
            const vecina = tarjeta?.nextElementSibling ?? tarjeta?.previousElementSibling;
            focoTarea.current = { idTarjeta, idVecina: vecina?.id };
            botonModal.current = null;
            setConsulta({ estado: "lista", tareas });
            setMensajeTablero({
              tipo: "exito",
              texto: estado === "eliminada" ? "Tarea eliminada." : "La tarea ya se había eliminado.",
            });
            cerrarModal();
          }}
        />
      )}

      <div role="status" aria-atomic="true">
        {registroConfirmado && (
          <p className="mb-4 border border-neutral-300 bg-white px-4 py-3 text-sm font-semibold text-neutral-950 shadow-xs">
            Tarea registrada en Pendiente.
          </p>
        )}
        {idMoviendo && (
          <p className="mb-4 text-sm font-semibold text-slate-600">
            {movimientoActual?.destino === "completada"
              ? "Completando tarea…"
              : "Guardando movimiento…"}
          </p>
        )}
        {mensajeTablero?.tipo === "exito" && (
          <p className="mb-4 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
            {mensajeTablero.texto}
          </p>
        )}
      </div>

      <p
        role="alert"
        aria-atomic="true"
        className={
          mensajeTablero?.tipo === "error"
            ? "mb-4 border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
            : undefined
        }
      >
        {mensajeTablero?.tipo === "error" ? mensajeTablero.texto : ""}
      </p>

      {consulta.tareas.length === 0 && (
        <div role="status" className="erp-card mb-6 px-5 py-4">
          <p className="text-sm font-bold text-neutral-950">Tu tablero está vacío</p>
          <p className="mt-1 text-sm text-slate-600">
            Registra tu primera tarea para empezar.
          </p>
        </div>
      )}

      <section aria-labelledby="titulo-buscar-actividad">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="titulo-buscar-actividad" className="text-xl font-extrabold text-neutral-950">
            <label htmlFor="buscar-tareas">Buscar Actividad</label>
          </h2>
          <div className="text-xs font-medium text-slate-600 sm:text-right">
            {vistaEscritorio && (
              <p>Arrastra una tarjeta a otra columna para cambiar su estado.</p>
            )}
            <p>Máximo {MAX_TAREAS_EN_CURSO} tareas simultáneas en curso · Cierre definitivo al completar</p>
          </div>
        </div>

        <form
          role="search"
          aria-labelledby="titulo-buscar-actividad"
          onSubmit={(evento) => {
            evento.preventDefault();
            setBusqueda(termino);
            campoBusqueda.current?.focus();
          }}
          className="mb-4"
        >
          <div className="flex gap-2">
            <input
              ref={campoBusqueda}
              id="buscar-tareas"
              type="search"
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.currentTarget.value)}
              aria-describedby="ayuda-buscar-tareas"
              className="min-h-11 min-w-0 flex-1 rounded border border-slate-500 bg-white px-3 py-2 text-base text-neutral-950"
            />
            <button
              type="submit"
              aria-label="Buscar"
              title="Buscar"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded bg-neutral-950 text-white hover:bg-black"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-5">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4 4" />
              </svg>
            </button>
          </div>
          <p id="ayuda-buscar-tareas" className={filtrando ? "sr-only" : "mt-1.5 text-xs text-slate-600"}>
            Escribe al menos {MIN_LETRAS_BUSQUEDA} letras.
          </p>
          <p role="status" className={filtrando ? "mt-1.5 text-xs text-slate-600" : "sr-only"}>
            {filtrando && `${tareasVisibles.length} ${tareasVisibles.length === 1 ? "coincidencia" : "coincidencias"} en el tablero.`}
          </p>
        </form>

        <nav
          aria-label="Estados de las tareas"
          className={`mb-4 grid-cols-3 gap-1 rounded border-2 border-slate-200 bg-slate-200/70 p-1 ${vistaEscritorio ? "hidden" : "grid"}`}
        >
          {columnasVisibles.map(({ columna, tareasColumna }) => {
            const activa = columnaMovil === columna.estado;
            return (
              <button
                key={columna.estado}
                ref={!vistaEscritorio && activa ? botonColumnaMovil : undefined}
                type="button"
                aria-pressed={activa}
                aria-controls={`seccion-columna-${columna.estado}`}
                onClick={() => setColumnaMovil(columna.estado)}
                className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded px-2 py-2 text-xs font-extrabold uppercase transition-colors ${
                  activa
                    ? "bg-white text-neutral-950 shadow-xs"
                    : "text-slate-600 hover:bg-white/70 hover:text-neutral-950"
                }`}
              >
                <span className="truncate">{columna.titulo}</span>
                <span
                  className={`erp-mono-number mt-1 rounded px-1.5 py-0.5 text-[11px] ${
                    activa ? columna.countClassName : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {tareasColumna.length}
                  {filtrando && <span className="sr-only">{tareasColumna.length === 1 ? " coincidencia" : " coincidencias"}</span>}
                  {!filtrando && columna.estado === "en_curso" && `/${MAX_TAREAS_EN_CURSO}`}
                </span>
              </button>
            );
          })}
        </nav>

        <div
          className={`grid items-start gap-5 ${vistaEscritorio ? "grid-cols-3" : "grid-cols-1"}`}
          aria-label="Tareas por estado"
        >
          {columnasVisibles.map(({ columna, tareasColumna }) => {
            const visibleEnMovil = columnaMovil === columna.estado;

            return (
              <section
                key={columna.estado}
                id={`seccion-columna-${columna.estado}`}
                data-estado={columna.estado}
                data-zona-arrastre={vistaEscritorio ? columna.estado : undefined}
                data-destino-arrastre={destinoArrastre === columna.estado || undefined}
                aria-labelledby={`columna-${columna.estado}`}
                className={`columna-tareas min-w-0 flex-col gap-3 rounded border-2 border-slate-200/80 bg-slate-100/70 p-3.5 data-[destino-arrastre=true]:border-neutral-950 data-[destino-arrastre=true]:bg-white ${
                  vistaEscritorio || visibleEnMovil ? "flex" : "hidden"
                }`}
              >
                <header
                  className={`flex items-center justify-between gap-3 border-b-2 pb-2.5 ${columna.headingClassName}`}
                >
                  <h2
                    id={`columna-${columna.estado}`}
                    className="text-xs font-extrabold uppercase tracking-wider text-inherit"
                  >
                    {columna.titulo}
                  </h2>
                  <span
                    className={`erp-mono-number shrink-0 rounded px-2 py-0.5 text-xs ${columna.countClassName}`}
                    aria-label={
                      filtrando
                        ? `${tareasColumna.length} ${tareasColumna.length === 1 ? "coincidencia" : "coincidencias"}`
                        : columna.estado === "en_curso"
                        ? `${tareasColumna.length} de ${MAX_TAREAS_EN_CURSO} tareas en curso`
                        : `${tareasColumna.length} tareas`
                    }
                  >
                    {tareasColumna.length}
                    {!filtrando && columna.estado === "en_curso" && ` / ${MAX_TAREAS_EN_CURSO}`}
                  </span>
                </header>

                {tareasColumna.length === 0 ? (
                  <p className={`flex ${alturaColumnaConHastaUnaTarea} items-center justify-center rounded border-2 border-dashed border-slate-300 bg-white/70 px-4 py-6 text-center text-sm text-slate-600`}>
                    {filtrando ? "No hay coincidencias en esta columna." : columna.vacio}
                  </p>
                ) : (
                  <ul
                    tabIndex={0}
                    aria-label={`Tareas en ${columna.titulo}`}
                    className={`space-y-3 overflow-y-auto overscroll-contain p-1 ${
                      tareasColumna.length === 1
                        ? alturaColumnaConHastaUnaTarea
                        : vistaEscritorio ? "max-h-[calc(100dvh-18rem)]" : ""
                    }`}
                  >
                    {tareasColumna.map((tarea) => {
                      const activa = tarea.estado !== "completada";
                      const movibleEnEscritorio = vistaEscritorio && activa;

                      return (
                        <li
                          key={tarea.id}
                          id={`tarea-${tarea.id}`}
                          tabIndex={movibleEnEscritorio ? 0 : -1}
                          aria-busy={idMoviendo === tarea.id}
                          aria-keyshortcuts={movibleEnEscritorio ? "1 2 3" : undefined}
                          onPointerDown={movibleEnEscritorio ? (evento) => prepararArrastre(evento, tarea) : undefined}
                          onPointerMove={activa ? arrastrar : undefined}
                          onPointerUp={activa ? soltarTarjeta : undefined}
                          onLostPointerCapture={activa ? (evento) => terminarArrastre(evento.pointerId) : undefined}
                          onPointerCancel={activa ? (evento) => terminarArrastre(evento.pointerId) : undefined}
                          onKeyDown={movibleEnEscritorio ? (evento) => moverConTeclado(evento, tarea) : undefined}
                          className={`erp-interactive-card p-4 ${movibleEnEscritorio && movimientoDisponible ? "cursor-grab select-none active:cursor-grabbing" : ""} ${idArrastrando === tarea.id ? "opacity-0" : ""}`}
                        >
                          <p className={`flex items-start gap-2 text-sm font-semibold leading-6 ${columna.titleClassName}`}>
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="mt-1 size-4 shrink-0"
                            >
                              <path d={columna.iconPath} />
                            </svg>
                            <span className="sr-only">{columna.titulo}:</span>
                            <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{tarea.titulo}</span>
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {!vistaEscritorio && activa && (
                              <select
                                aria-label={`Mover a otro estado: ${tarea.titulo}`}
                                value=""
                                disabled={!movimientoDisponible}
                                onChange={(evento) => {
                                  const destino = columnas.find((opcion) => opcion.estado === evento.currentTarget.value);
                                  if (destino && destino.estado !== tarea.estado) void mover(tarea.id, destino.estado);
                                }}
                                className="min-h-9 max-w-full cursor-pointer rounded-full border border-slate-500 bg-slate-100 py-1 pr-2 pl-3 text-xs font-bold text-slate-800 disabled:cursor-default disabled:text-slate-600"
                              >
                                <option value="" disabled hidden>Mover a</option>
                                {columnas.filter((opcion) => opcion.estado !== tarea.estado).map((opcion) => (
                                  <option key={opcion.estado} value={opcion.estado}>{opcion.titulo}</option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              aria-label={`Ver tarea: ${tarea.titulo}`}
                              aria-haspopup="dialog"
                              title="Ver tarea"
                              disabled={!movimientoDisponible || idArrastrando !== null}
                              onClick={(evento) => {
                                botonModal.current = evento.currentTarget;
                                setModal({ tipo: "detalle", tarea });
                              }}
                              className="inline-flex size-11 shrink-0 items-center justify-center rounded border border-slate-300 bg-white text-slate-800 enabled:hover:bg-slate-50 disabled:cursor-default disabled:text-slate-600"
                            >
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="size-4"
                              >
                                <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
                                <circle cx="12" cy="12" r="2.5" />
                              </svg>
                            </button>
                            <div className="ml-auto flex shrink-0 gap-2">
                              {activa && (
                                <button
                                  type="button"
                                  aria-label={`Editar tarea: ${tarea.titulo}`}
                                  aria-haspopup="dialog"
                                  title="Editar tarea"
                                  disabled={!movimientoDisponible || idArrastrando !== null}
                                  onClick={(evento) => {
                                    setRegistroConfirmado(false);
                                    setMensajeTablero(null);
                                    botonModal.current = evento.currentTarget;
                                    setModal({ tipo: "editar", tarea });
                                  }}
                                  className="inline-flex size-11 items-center justify-center rounded border border-slate-300 bg-white text-slate-800 enabled:hover:bg-slate-50 disabled:cursor-default disabled:text-slate-600"
                                >
                                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                                    <path d="m14 5 5 5m-2-8 5 5L9 20l-6 1 1-6Z" />
                                  </svg>
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Eliminar tarea: ${tarea.titulo}`}
                                aria-haspopup="dialog"
                                title="Eliminar tarea"
                                disabled={!movimientoDisponible || idArrastrando !== null}
                                onClick={(evento) => {
                                  setRegistroConfirmado(false);
                                  setMensajeTablero(null);
                                  botonModal.current = evento.currentTarget;
                                  setModal({ tipo: "eliminar", tarea });
                                }}
                                className="inline-flex size-11 items-center justify-center rounded border border-slate-300 bg-white text-red-700 enabled:hover:border-red-700 enabled:hover:bg-red-50 disabled:cursor-default disabled:text-slate-600"
                              >
                                <svg
                                  aria-hidden="true"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="size-4"
                                >
                                  <path d="M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v6m4-6v6" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}
