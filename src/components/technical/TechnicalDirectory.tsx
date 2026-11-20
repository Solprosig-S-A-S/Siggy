import React, { useEffect, useMemo, useState } from "react";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import type { AuthenticatedIdentity } from "../../services/authService";
import { captureAccountGuard } from "../../lib/accountStorage";
import { formatCOPCurrency } from "../../lib/supabase";
import {
  saveTechnicalConsultant,
  technicalDirectory,
} from "../../services/technicalWorkflowService";
import type { TechnicalDirectoryPerson } from "../../services/technicalWorkflowService";
import { TechnicalEmpty, TechnicalStatus } from "./TechnicalSections";
export function TechnicalDirectory({
  identity,
}: {
  identity: AuthenticatedIdentity;
}) {
  const [rows, setRows] = useState<TechnicalDirectoryPerson[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [editing, setEditing] = useState<TechnicalDirectoryPerson | null>(null),
    [level, setLevel] = useState(""),
    [rate, setRate] = useState(""),
    [active, setActive] = useState(true),
    [reason, setReason] = useState("");
  const guard = useMemo(
      () => captureAccountGuard(),
      [identity.id, identity.role],
    ),
    canEdit = ["gerencia_general", "admin_operaciones"].includes(identity.role);
  useEffect(() => {
    let stopped = false;
    void technicalDirectory()
      .then((rows) => {
        guard();
        if (!stopped) setRows(rows);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error
              ? error.message
              : "No se pudo cargar el directorio.",
          );
      })
      .finally(() => {
        if (!stopped) setLoading(false);
      });
    return () => {
      stopped = true;
    };
  }, [guard]);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      await saveTechnicalConsultant(
        editing.id,
        active,
        level,
        rate === "" ? null : Number(rate),
        reason,
      );
      guard();
      setRows(await technicalDirectory());
      guard();
      setEditing(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="technical-workspace">
      <div className="technical-workspace-heading">
        <div>
          <span className="technical-eyebrow">Personas y condiciones</span>
          <h2>Consultores técnicos</h2>
          <p>
            Nivel, tarifa de referencia y estado se administran por separado.
            Cambiar la ficha no altera tarifas pactadas en órdenes o
            asignaciones anteriores.
          </p>
        </div>
      </div>
      <label>
        Buscar consultor
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Consultando directorio…</p>
      ) : rows.filter((person) => person.role === "consultant").length ? (
        <div className="technical-card-list" style={{ marginTop: 20 }}>
          {rows
            .filter(
              (person) =>
                person.role === "consultant" &&
                person.name
                  .toLocaleLowerCase()
                  .includes(query.toLocaleLowerCase()),
            )
            .map((person) => (
              <article className="technical-surface" key={person.id}>
                <header>
                  <h3>{person.name}</h3>
                  <TechnicalStatus
                    value={person.active ? "active" : "inactive"}
                  />
                </header>
                <p>Nivel registrado: {person.level || "Pendiente"}</p>
                <p>
                  Tarifa de referencia:{" "}
                  {person.hourlyRate == null
                    ? "Pendiente"
                    : formatCOPCurrency(person.hourlyRate)}
                </p>
                <p className="technical-muted">
                  {person.userId
                    ? "Cuenta vinculada para recibir asignaciones"
                    : "Pendiente de vincular una cuenta desde Usuarios y accesos"}
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(person);
                      setLevel(person.level || "");
                      setRate(
                        person.hourlyRate == null
                          ? ""
                          : String(person.hourlyRate),
                      );
                      setActive(person.active);
                      setReason("");
                    }}
                  >
                    Administrar ficha
                  </button>
                )}
              </article>
            ))}
        </div>
      ) : (
        <TechnicalEmpty>
          No hay fichas técnicas registradas. Dirección crea las fichas reales
          desde Usuarios y accesos.
        </TechnicalEmpty>
      )}
      {editing && (
        <div className="technical-form-backdrop">
          <div
            className="technical-form technical-review-form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="technical-person-title"
          >
            <header>
              <h3 id="technical-person-title">{editing.name}</h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cerrar
              </button>
            </header>
            <form onSubmit={save}>
              <div className="technical-review-body">
                <label>
                  Nivel registrado
                  <input
                    autoFocus
                    maxLength={120}
                    value={level}
                    onChange={(event) => setLevel(event.target.value)}
                  />
                </label>
                <label>
                  Tarifa de referencia por hora (COP)
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={rate}
                    onChange={(event) => setRate(event.target.value)}
                  />
                  <small>
                    Vacío conserva la tarifa existente. El nivel no calcula este
                    precio.
                  </small>
                </label>
                <div className="technical-actions" style={{ flexWrap: "wrap" }}>
                  <small style={{ width: "100%" }}>
                    Bandas reales GPS-FOR-009 (Hoja TARIFA CONSULTOR):
                  </small>
                  {[
                    ["JUNIOR / BASE SST", "20000", "$20.000 SST Base"],
                    ["INTERMEDIO", "25000", "$25.000 Semanal / Capacitaciones"],
                    ["INTERMEDIO", "27000", "$27.000 Especializada"],
                    ["INTERMEDIO AVANZADO", "29000", "$29.000 HSEQ"],
                    ["SENIOR", "30500", "$30.500 Senior"],
                    ["ESPECIALISTA / LÍDER", "35000", "$35.000 Dirección / Revisión"],
                  ].map(([lvl, val, text]) => (
                    <button
                      key={`${lvl}-${val}`}
                      type="button"
                      onClick={() => {
                        setRate(val);
                        if (!level.trim() || level === "Pendiente")
                          setLevel(lvl);
                      }}
                    >
                      {text}
                    </button>
                  ))}
                </div>
                <label className="technical-check">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(event) => setActive(event.target.checked)}
                  />
                  Ficha activa para nuevas asignaciones
                </label>
                <label>
                  <span>Motivo del cambio<TechnicalRequiredMark /></span>
                  <textarea
                    required
                    rows={3}
                    maxLength={10000}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <p className="technical-muted">
                  Desactivar conserva el historial. La habilitación PILA y el
                  acceso a la cuenta se administran por sus propios controles.
                </p>
                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={busy}
                >
                  {busy ? "Guardando…" : "Guardar cambio con historial"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
