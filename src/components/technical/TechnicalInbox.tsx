import { WorkspaceIcon } from "../WorkspaceIcon";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AuthenticatedIdentity } from "../../services/authService";
import { captureAccountGuard } from "../../lib/accountStorage";
import {
  loadTechnicalNotifications,
  readTechnicalNotification,
} from "../../services/technicalWorkflowService";
import type { TechnicalNotification } from "../../services/technicalWorkflowService";
import "../../styles/technical-workflow.css";
export function TechnicalInbox({
  identity,
  onOpen,
}: {
  identity: AuthenticatedIdentity;
  onOpen: (notification: TechnicalNotification) => void;
}) {
  const [rows, setRows] = useState<TechnicalNotification[]>([]),
    [count, setCount] = useState<number | null>(null),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const guard = useMemo(
      () => captureAccountGuard(),
      [identity.id, identity.role],
    ),
    alive = useRef(true),
    sequence = useRef(0),
    container = useRef<HTMLDivElement>(null);
  const refresh = async () => {
    const revision = ++sequence.current;
    try {
      const result = await loadTechnicalNotifications();
      guard();
      if (alive.current && sequence.current === revision) {
        setRows(result.notifications);
        setCount(result.unread);
        setError("");
      }
    } catch (error) {
      if (alive.current && sequence.current === revision)
        setError(
          error instanceof Error
            ? error.message
            : "No se pudieron consultar los avisos.",
        );
    }
  };
  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = window.setInterval(() => {
        if (!document.hidden) void refresh();
      }, 60000),
      update = () => {
        void refresh();
      };
    window.addEventListener("siggy_technical_updated", update);
    window.addEventListener("focus", update);
    return () => {
      alive.current = false;
      clearInterval(timer);
      window.removeEventListener("siggy_technical_updated", update);
      window.removeEventListener("focus", update);
    };
  }, [guard]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
        if (!container.current?.contains(event.target as Node)) setOpen(false);
      },
      escape = (event: KeyboardEvent) => {
        if (event.key === "Escape") setOpen(false);
      };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const mark = async (
    id: string | null,
    notification?: TechnicalNotification,
  ) => {
    setBusy(true);
    try {
      await readTechnicalNotification(id);
      guard();
      await refresh();
      if (notification) {
        setOpen(false);
        onOpen(notification);
      }
    } catch (error) {
      if (alive.current)
        setError(
          error instanceof Error ? error.message : "No se pudo actualizar.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <div className="technical-inbox" ref={container}>
      <button
        type="button"
        className="action-btn-outline"
        aria-expanded={open}
        title="Avisos técnicos"
        onClick={() => {
          setOpen((value) => !value);
          void refresh();
        }}
      >
        <WorkspaceIcon name="inbox" /><span className="command-label">Avisos técnicos</span>
        {count !== null && count > 0 && (
          <span className="technical-unread-count">{count}</span>
        )}
      </button>
      {open && (
        <section
          className="technical-inbox-panel"
          aria-label="Avisos técnicos de tu cuenta"
        >
          <header>
            <strong>Tu seguimiento técnico</strong>
            <button
              type="button"
              disabled={busy || !count}
              onClick={() => void mark(null)}
            >
              Marcar leídos
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar avisos"
            >
              ×
            </button>
          </header>
          {error ? (
            <p role="status">{error}</p>
          ) : rows.length ? (
            rows.map((row) => (
              <button
                key={row.id}
                type="button"
                className={`technical-inbox-item ${row.read_at ? "" : "is-unread"}`}
                disabled={busy}
                onClick={() => void mark(row.id, row)}
              >
                <strong>{row.title}</strong>
                <span>{row.body}</span>
                <small>
                  {new Date(row.created_at).toLocaleString("es-CO", {
                    timeZone: "America/Bogota",
                  })}{" "}
                  ·{" "}
                  {row.workspace_id
                    ? "Abrir proyecto"
                    : row.quote_id
                      ? "Abrir entrada"
                      : "Abrir observación"}{" "}
                  →
                </small>
              </button>
            ))
          ) : (
            <p>No hay avisos técnicos registrados para tu cuenta.</p>
          )}
          <footer>
            Los 50 avisos más recientes de tu cuenta. Se actualizan al volver a
            la aplicación.
          </footer>
        </section>
      )}
    </div>
  );
}
