import React, { useEffect, useMemo, useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import {
  previewTechnicalReconciliation,
  prepareTechnicalReconciliation,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalEnvelope,
  TechnicalChangeComparison,
} from "../../services/technicalWorkflowService";
import { TechnicalChangeValues } from "./TechnicalChangeValues";
import { useTechnicalDialog } from "./useTechnicalDialog";
export function TechnicalConflictReview({
  record,
  actor,
  onClose,
  onPrepared,
}: {
  record: TechnicalEnvelope;
  actor: TechnicalActor;
  onClose: () => void;
  onPrepared: (value: TechnicalEnvelope) => void;
}) {
  const guard = useMemo(() => captureAccountGuard(), [actor.id, actor.role]),
    [remote, setRemote] = useState<TechnicalEnvelope | null>(null),
    [changes, setChanges] = useState<TechnicalChangeComparison[]>([]),
    [selected, setSelected] = useState<number[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
  const dialog = useTechnicalDialog(() => {
    if (!busy) onClose();
  });
  useEffect(() => {
    let stopped = false;
    setBusy(true);
    setError("");
    void previewTechnicalReconciliation(record, actor)
      .then((value) => {
        guard();
        if (!stopped) {
          setRemote(value.remote);
          setChanges(value.changes);
          setSelected(
            value.remote.data.core.id === record.data.core.id
              ? value.changes
                  .filter((row) => row.status === "safe")
                  .map((row) => row.index)
              : [],
          );
        }
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error ? error.message : "No se pudo comparar.",
          );
      })
      .finally(() => {
        if (!stopped) setBusy(false);
      });
    return () => {
      stopped = true;
    };
  }, [record.revision, version, guard]);
  const prepare = async () => {
    if (!remote) return;
    setBusy(true);
    setError("");
    try {
      const saved = await prepareTechnicalReconciliation(
        record,
        remote,
        selected,
        actor,
      );
      guard();
      onPrepared(saved);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudieron preparar los cambios. Se conserva el original.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="technical-form-backdrop">
      <section
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="technical-conflict-title"
        className="technical-form technical-conflict-dialog"
      >
        <header>
          <div>
            <small>Recuperación con copia local</small>
            <h3 id="technical-conflict-title">
              Comparar con la versión compartida
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Cerrar comparación"
          >
            ×
          </button>
        </header>
        <div className="technical-conflict-body">
          <p>
            Selecciona los cambios que deseas conservar sobre la versión actual.
            Los no seleccionados permanecen en una copia exportable. Esta acción
            prepara cambios locales; después podrás sincronizarlos.
          </p>
          {remote && remote.data.core.id !== record.data.core.id && (
            <p className="technical-notice">
              La cotización ya fue recibida en otro expediente. Puedes conservar
              tu copia y abrir el expediente compartido.
            </p>
          )}
          {error && (
            <p className="technical-error" role="alert">
              {error}
            </p>
          )}
          {busy && !remote ? (
            <p role="status">Consultando la versión actual…</p>
          ) : (
            changes.map((row) => (
              <article className="technical-conflict-row" key={row.index}>
                <label className="technical-check">
                  <input
                    type="checkbox"
                    disabled={
                      busy ||
                      row.status === "invalid" ||
                      remote?.data.core.id !== record.data.core.id
                    }
                    checked={selected.includes(row.index)}
                    onChange={(event) =>
                      setSelected((values) =>
                        event.target.checked
                          ? [...values, row.index]
                          : values.filter((index) => index !== row.index),
                      )
                    }
                  />
                  <strong>
                    {row.index + 1}. {row.label}
                  </strong>
                  <span>
                    {row.status === "safe"
                      ? "Sin cambio concurrente en este registro"
                      : row.status === "invalid"
                        ? "Requiere corregir"
                        : "Revisar diferencia"}
                  </span>
                </label>
                {row.reason && <p>{row.reason}</p>}
                <details>
                  <summary>Comparar el contenido</summary>
                  <div className="technical-conflict-columns">
                    {[
                      ["Antes de editar", row.before],
                      ["Versión compartida", row.server],
                      ["Tu propuesta", row.proposed],
                    ].map(([label, value]) => (
                      <div key={String(label)}>
                        <strong>{String(label)}</strong>
                        <TechnicalChangeValues value={value} />
                      </div>
                    ))}
                  </div>
                </details>
              </article>
            ))
          )}
        </div>
        <footer>
          <button
            type="button"
            disabled={busy}
            onClick={() => setVersion((value) => value + 1)}
          >
            Actualizar comparación
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            Volver
          </button>
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy || !remote}
            onClick={() => void prepare()}
          >
            {busy
              ? "Preparando…"
              : selected.length
                ? `Conservar ${selected.length} cambio(s)`
                : "Conservar copia y usar servidor"}
          </button>
        </footer>
      </section>
    </div>
  );
}
