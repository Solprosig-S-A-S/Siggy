import React, { useId, useLayoutEffect, useRef } from "react";

export const SheetError = React.createContext("");

export function SheetDialog({
  title,
  children,
  busy,
  onDismiss,
  allowDismiss,
  trigger,
  distribute,
  wide,
  showError,
  headerDetail,
}: {
  title: string;
  children: React.ReactNode;
  busy?: boolean;
  onDismiss?: () => void;
  allowDismiss?: () => boolean;
  trigger?: string;
  distribute?:boolean;
  wide?: boolean;
  showError?: boolean;
  headerDetail?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const error = React.useContext(SheetError);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!trigger) dialog.showModal();
    return () => dialog.close();
  }, [Boolean(trigger)]);
  return (
    <>
      {trigger && (
        <button type="button" data-distribute={distribute||undefined} aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
          {trigger}
        </button>
      )}
      <dialog
        ref={ref}
        aria-labelledby={id}
        className={wide ? "sheet-dialog sheet-dialog-wide" : "sheet-dialog"}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
        onCancel={(event) => {
          event.stopPropagation();
          if (busy || allowDismiss?.()===false) event.preventDefault();
          else onDismiss?.();
        }}
      >
        <header>
          <h3 id={id}>{title}</h3>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (allowDismiss?.()===false) return;
              ref.current?.close();
              onDismiss?.();
            }}
          >
            Cerrar ventana
          </button>
          {headerDetail}
        </header>
        {showError && error && <p role="alert">{error}</p>}
        {children}
      </dialog>
    </>
  );
}
