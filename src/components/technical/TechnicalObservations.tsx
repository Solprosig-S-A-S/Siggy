import { useTechnicalCollection } from "./useTechnicalCollection";
import { TechnicalPagination } from "./TechnicalPagination";
import React, { useEffect, useMemo, useState } from "react";
import type { AuthenticatedIdentity } from "../../services/authService";
import { captureAccountGuard } from "../../lib/accountStorage";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import {
  loadStandaloneObservations,
  saveStandaloneObservation,
  getStandaloneObservation,
  technicalDirectory,
} from "../../services/technicalWorkflowService";
import type {
  StandaloneTechnicalObservation,
  TechnicalActor,
  TechnicalDirectoryPerson,
} from "../../services/technicalWorkflowService";
import { TechnicalRecordForm } from "./TechnicalRecordForm";
import { emptyTechnicalItem, TECHNICAL_LABELS } from "./forms/formModel";
import { TechnicalEmpty, TechnicalStatus } from "./TechnicalSections";
export function TechnicalObservations({
  identity,
  focusId,
}: {
  identity: AuthenticatedIdentity;
  focusId?: string;
}) {
  const actor = useMemo<TechnicalActor>(
    () => ({
      id: identity.id,
      name: identity.displayName,
      role: identity.role as TechnicalActor["role"],
      facilitatorId: identity.facilitatorId,
    }),
    [identity.id, identity.role, identity.displayName, identity.facilitatorId],
  );
  const guard = useMemo(
    () => captureAccountGuard(),
    [identity.id, identity.role],
  );
  const [localOnly, setLocalOnly] = useState(Boolean(technicalSimulation)),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [kind, setKind] = useState("");
  const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [directoryPeople, setDirectoryPeople] = useState<TechnicalDirectoryPerson[]>([]);
  useEffect(() => {
    let active = true;
    void technicalDirectory()
      .then((people) => {
        if (active) setDirectoryPeople(people);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [identity.id]);
  const collection = useTechnicalCollection(
    loadStandaloneObservations,
    (row: StandaloneTechnicalObservation) => row.id,
    localOnly,
    { search: query, status, kind },
    guard,
  );
  const { rows, setRows, warning, error, setError, loading } = collection;
  useEffect(() => {
    if (focusId) {
      setQuery("");
      setStatus("");
      setKind("");
    }
  }, [focusId]);
  useEffect(() => {
    if (!focusId || loading || query || status || kind) return;
    let stopped = false;
    if (rows.some((row) => row.id === focusId)) {
      document
        .getElementById(`technical-observation-${focusId}`)
        ?.scrollIntoView({ block: "center" });
      return;
    }
    if (localOnly) return;
    void getStandaloneObservation(focusId)
      .then((row) => {
        guard();
        if (!stopped)
          setRows((previous) => [
            row,
            ...previous.filter((value) => value.id !== row.id),
          ]);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error
              ? error.message
              : "No se pudo abrir el seguimiento.",
          );
      });
    return () => {
      stopped = true;
    };
  }, [focusId, loading, localOnly, guard, query, status, kind]);
  return (
    <section className="technical-workspace">
      <div className="technical-workspace-heading">
        <div>
          <span className="technical-eyebrow">Seguimiento independiente</span>
          <h2>Observaciones y alertas</h2>
          <p>
            Compromisos, riesgos o situaciones importantes, incluso cuando no
            existe un proyecto.
          </p>
        </div>
        <button
          type="button"
          className="action-btn-primary"
          onClick={() =>
            setForm({
              ...emptyTechnicalItem("issue", null, actor),
              type: "observation",
              company: "",
            })
          }
        >
          + Registrar seguimiento
        </button>
      </div>
      <div className="technical-connection">
        <label className="technical-check">
          <input
            type="checkbox"
            checked={localOnly}
            disabled={technicalSimulation}
            onChange={(event) => setLocalOnly(event.target.checked)}
          />
          Trabajar en este navegador
        </label>
        <button
          type="button"
          disabled={loading || Boolean(form)}
          onClick={() => void collection.refresh()}
        >
          Actualizar
        </button>
        <label>
          Estado
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">Todos</option>
            {["open", "in_progress", "closed"].map((value) => (
              <option key={value} value={value}>
                {TECHNICAL_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">Todos</option>
            {["commitment", "risk", "observation"].map((value) => (
              <option key={value} value={value}>
                {TECHNICAL_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Buscar
          <input
            type="search"
            placeholder="Buscar en observaciones y alertas"
            maxLength={160}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {warning && (
        <p className="technical-notice" role="status">
          {warning}
        </p>
      )}
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Consultando…</p>
      ) : rows.length ? (
        <div className="technical-card-list">
          {rows.map((row) => (
            <article
              key={row.id}
              id={`technical-observation-${row.id}`}
              data-focused={row.id === focusId}
              className="technical-surface"
            >
              <header>
                <div>
                  <small>
                    {TECHNICAL_LABELS[row.issue.type]} ·{" "}
                    {row.company || "Sin empresa vinculada"}
                  </small>
                  <h3>{row.issue.title}</h3>
                </div>
                <TechnicalStatus value={row.issue.status} />
              </header>
              <p className="technical-prose">{row.issue.description}</p>
              <p>
                Responsable: {row.issue.owner}
                {row.issue.dueDate ? ` · Plazo: ${row.issue.dueDate}` : ""}
              </p>
              <p className="technical-prose">{row.issue.immediateAction}</p>
              <p className="technical-prose">{row.issue.resolution}</p>
              <div className="technical-actions">
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...row.issue, company: row.company })
                  }
                >
                  Abrir seguimiento
                </button>
                {row.pending && !localOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      void saveStandaloneObservation(
                        row,
                        row.issue,
                        row.company,
                        actor,
                        false,
                      )
                        .then((saved) => {
                          guard();
                          setRows((previous) =>
                            previous.map((item) =>
                              item.id === saved.id ? saved : item,
                            ),
                          );
                        })
                        .catch((error) =>
                          setError(
                            error instanceof Error
                              ? error.message
                              : "No se pudo compartir.",
                          ),
                        );
                    }}
                  >
                    Compartir pendiente
                  </button>
                )}
              </div>
              <small>
                {row.source === "cloud"
                  ? "Sincronizado en línea"
                  : "Conservado en este equipo"}
              </small>
            </article>
          ))}
        </div>
      ) : (
        <TechnicalEmpty>
          No hay observaciones independientes registradas.
        </TechnicalEmpty>
      )}
      {!loading && rows.length > 0 && <TechnicalPagination
        count={rows.length}
        hasMore={Boolean(collection.nextCursor)}
        busy={loading || collection.loadingMore}
        onMore={() => void collection.loadMore()}
      />}
      {form && (
        <TechnicalRecordForm
          key={String(form.id)}
          kind="issue"
          draftScope={
            rows.some((row) => row.id === form.id) ? String(form.id) : "new"
          }
          initial={form}
          data={null}
          actor={actor}
          people={directoryPeople}
          quotes={[]}
          onCancel={() => setForm(null)}
          onSave={async (command) => {
            if (command.type !== "issue") return;
            const existing =
              rows.find((row) => row.id === command.item.id) || null;
            const company = String(
              (command.item as unknown as { company?: string }).company ||
                form.company ||
                "",
            );
            const saved = await saveStandaloneObservation(
              existing,
              command.item,
              company,
              actor,
              localOnly,
            );
            guard();
            setRows((previous) => [
              saved,
              ...previous.filter((row) => row.id !== saved.id),
            ]);
            setForm(null);
          }}
        />
      )}
    </section>
  );
}
