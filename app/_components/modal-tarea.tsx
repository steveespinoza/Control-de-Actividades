import { useEffect, useRef, type ReactNode, type RefObject } from "react";

export default function ModalTarea({
  id,
  titulo,
  descripcionId,
  onCerrar,
  bloquearCierre = false,
  focoInicial,
  children,
}: {
  id: string;
  titulo: string;
  descripcionId?: string;
  onCerrar: () => void;
  bloquearCierre?: boolean;
  focoInicial?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const encabezado = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;

    modal.showModal();
    (focoInicial?.current ?? encabezado.current)?.focus();
    return () => modal.close();
  }, [focoInicial]);

  return (
    <dialog
      id={id}
      ref={dialogo}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={descripcionId}
      onCancel={(evento) => {
        evento.preventDefault();
        if (!bloquearCierre) onCerrar();
      }}
      className="erp-card fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain p-5 backdrop:bg-black/50 sm:p-6"
    >
      <h2
        ref={encabezado}
        id={`${id}-titulo`}
        tabIndex={-1}
        className="mb-5 border-b-2 border-slate-100 pb-4 text-lg font-extrabold whitespace-pre-wrap text-neutral-950 [overflow-wrap:anywhere]"
      >
        {titulo}
      </h2>
      {children}
    </dialog>
  );
}
