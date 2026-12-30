import React, { useEffect, useState } from "react";

const Inbox = React.lazy(() => import("./ArlInbox").then(m => ({ default: m.ArlInbox })));

export function openOrderReception() {
  window.dispatchEvent(new Event("siggy-open-reception"));
}

export function OrderReception({ guard }: { guard: React.MutableRefObject<(() => boolean) | null> }) {
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!writing && !busy) return;
    guard.current = () => !busy && window.confirm(
      "¿Salir sin enviar? Las órdenes nuevas conservan su borrador en esta pestaña. Las correcciones de supervisión se descartarán."
    );
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      guard.current = null;
      window.removeEventListener("beforeunload", warn);
    };
  }, [guard, writing, busy]);

  return (
    <main className="module-container" aria-label="Recepción de órdenes">
      <React.Suspense fallback={<p role="status">Consultando órdenes…</p>}>
        <Inbox central onEditing={setWriting} onSaving={setBusy} />
      </React.Suspense>
    </main>
  );
}
