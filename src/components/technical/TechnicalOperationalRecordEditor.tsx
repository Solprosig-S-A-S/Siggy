import React from "react";
import { TECHNICAL_RECORD_FIELDS, TECHNICAL_RECORD_TABLES } from "../../../supabase/functions/_shared/technicalRecordData";
import type { TechnicalRecordKind, TechnicalRecordValues, TechnicalRecordRows, TechnicalRecordField } from "../../../supabase/functions/_shared/technicalRecordData";
import type { TechnicalWorkspace } from "../../services/technicalWorkflowService";

const coreRecordFields: Record<TechnicalRecordKind, readonly string[]> = {
  visit_record: ["modality", "place", "date", "duration", "topics"],
  weekly_report: ["monthYear", "plannedHours", "objectives", "concerns"],
  progress_report: ["recommendations", "conclusions"],
};
const primaryTable: Record<TechnicalRecordKind, string> = {
  visit_record: "services",
  weekly_report: "work",
  progress_report: "results",
};

export function TechnicalOperationalRecordEditor({ kind, data, values, rows, onValues, onRows }: {
  kind: TechnicalRecordKind; data: TechnicalWorkspace | null;
  values: TechnicalRecordValues; rows: TechnicalRecordRows;
  onValues: (value: TechnicalRecordValues) => void;
  onRows: (value: TechnicalRecordRows) => void;
}) {
  const suggestedPeople = Array.from(
    new Set([
      ...(data?.assignments || []).map((a) => a.personName).filter(Boolean),
      ...(data?.core.contactName ? [data.core.contactName] : []),
    ]),
  );
  const input = (field: TechnicalRecordField, value: string | number | undefined, onChange: (value: string | number) => void, name: string) => {
    if (field.key === "activityId") return <select aria-label={name} value={String(value || "")} onChange={(e) => onChange(e.target.value)}><option value="">Seleccionar actividad del proyecto</option>{data?.activities.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>;
    if (field.type === "textarea") return <textarea aria-label={name} maxLength={3000} rows={3} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    const isPersonField = /^(owner|responsible|attendedBy|name)$/i.test(field.key);
    return <input aria-label={name} type={field.type || "text"} list={isPersonField && suggestedPeople.length ? "technical-record-people-list" : undefined} min={field.type === "number" ? 0 : undefined} max={field.max} step={field.type === "number" ? "any" : undefined} maxLength={3000} value={value ?? ""} onChange={(e) => onChange(field.type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value)} />;
  };
  const fields = TECHNICAL_RECORD_FIELDS[kind];
  const isCore = (field: TechnicalRecordField) => coreRecordFields[kind].includes(field.key);
  const renderField = (field: TechnicalRecordField) => (
    <label key={field.key} className={field.type === "textarea" ? "technical-field-wide" : ""}>
      <span>{field.label}</span>
      {input(field, values[field.key], value => onValues({ ...values, [field.key]: value }), field.label)}
    </label>
  );
  return <div className="technical-field-wide technical-operational-record">
    {suggestedPeople.length > 0 && (
      <datalist id="technical-record-people-list">
        {suggestedPeople.map((personName) => (
          <option key={personName} value={personName} />
        ))}
      </datalist>
    )}
    <h4>{kind === "visit_record" ? "Datos del servicio y de la reunión" : kind === "weekly_report" ? "Seguimiento semanal del proyecto" : "Seguimiento y análisis del período"}</h4>
    <div className="technical-inline-grid">{fields.filter(isCore).map(renderField)}</div>
    <details className="technical-form-details">
      <summary>Más datos del formato</summary>
      <div className="technical-inline-grid">{fields.filter(field => !isCore(field)).map(renderField)}</div>
    </details>
    {TECHNICAL_RECORD_TABLES[kind].map((table) => {
      const tableRows = rows[table.key] || [];
      const useCardRows = table.columns.length > 3;
      const isWideColumn = (col: TechnicalRecordField) =>
        col.type === "textarea" ||
        /observ|desc|detail|action|commit|deliver|risk|topic|note|finding|result/i.test(col.key);
      return (
        <details key={table.key} className="technical-record-table technical-form-details" open={table.key === primaryTable[kind]}>
          <summary>{table.label}{tableRows.length ? ` (${tableRows.length})` : ""}</summary>
          <div style={{ display: "grid", gap: 12, paddingTop: 6 }}>
            {useCardRows ? (
              tableRows.length === 0 ? (
                <p className="technical-muted" style={{ margin: 0 }}>
                  Sin registros todavía. Agrega uno con el botón inferior.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  {tableRows.map((row, index) => (
                    <div key={index} className="technical-subcard">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          paddingBottom: 6,
                          borderBottom: "1px solid var(--technical-line)",
                        }}
                      >
                        <strong style={{ fontSize: 13, color: "var(--technical-ink)" }}>
                          {table.label} · #{index + 1}
                        </strong>
                        <button
                          type="button"
                          aria-label={`Quitar fila ${index + 1} de ${table.label}`}
                          onClick={() =>
                            onRows({
                              ...rows,
                              [table.key]: tableRows.filter((_, i) => i !== index),
                            })
                          }
                        >
                          Quitar
                        </button>
                      </div>
                      <div className="technical-inline-grid" style={{ margin: 0 }}>
                        {table.columns.map((column) => (
                          <label
                            key={column.key}
                            style={isWideColumn(column) ? { gridColumn: "1 / -1" } : undefined}
                          >
                            <span>{column.label}</span>
                            {input(
                              column,
                              row[column.key],
                              (value) =>
                                onRows({
                                  ...rows,
                                  [table.key]: tableRows.map((current, i) =>
                                    i === index ? { ...current, [column.key]: value } : current,
                                  ),
                                }),
                              `${table.label}, fila ${index + 1}, ${column.label}`,
                            )}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="technical-table-scroll">
                <table className="technical-matrix-table">
                  <thead>
                    <tr>
                      {table.columns.map((c) => <th key={c.key}>{c.label}</th>)}
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map((row, index) => (
                      <tr key={index}>
                        {table.columns.map((column) => (
                          <td key={column.key}>
                            {input(
                              column,
                              row[column.key],
                              (value) =>
                                onRows({
                                  ...rows,
                                  [table.key]: tableRows.map((current, i) =>
                                    i === index ? { ...current, [column.key]: value } : current,
                                  ),
                                }),
                              `${table.label}, fila ${index + 1}, ${column.label}`,
                            )}
                          </td>
                        ))}
                        <td>
                          <button
                            type="button"
                            aria-label={`Quitar fila ${index + 1} de ${table.label}`}
                            onClick={() =>
                              onRows({
                                ...rows,
                                [table.key]: tableRows.filter((_, i) => i !== index),
                              })
                            }
                          >
                            Quitar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div>
              <button
                type="button"
                disabled={tableRows.length >= 100}
                onClick={() => onRows({ ...rows, [table.key]: [...tableRows, {}] })}
              >
                + Añadir registro a {table.label.toLowerCase()}
              </button>
            </div>
            {table.key === "work" && (
              <p className="technical-muted" style={{ margin: 0 }}>
                Horas presenciales: {(rows.work || []).reduce((s, r) => s + Number(r.onSiteHours || 0), 0)} · Horas virtuales: {(rows.work || []).reduce((s, r) => s + Number(r.remoteHours || 0), 0)}
              </p>
            )}
          </div>
        </details>
      );
    })}
  </div>;
}

export function TechnicalOperationalRecordView({ kind, data, values = {}, rows = {} }: {
  kind: TechnicalRecordKind; data: TechnicalWorkspace; values?: TechnicalRecordValues; rows?: TechnicalRecordRows;
}) {
  return <div className="technical-operational-record">
    <dl className="technical-inline-grid">{TECHNICAL_RECORD_FIELDS[kind].filter((f) => values[f.key] !== undefined && values[f.key] !== "").map((field) => <div key={field.key}><dt>{field.label}</dt><dd className="technical-prose">{values[field.key]}</dd></div>)}</dl>
    {TECHNICAL_RECORD_TABLES[kind].filter((table) => rows[table.key]?.length).map((table) => <section key={table.key}><h4>{table.label}</h4><div className="technical-table-scroll"><table className="technical-matrix-table"><thead><tr>{table.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{rows[table.key].map((row, i) => <tr key={i}>{table.columns.map((c) => <td key={c.key}>{c.key === "activityId" ? data.activities.find((a) => a.id === row[c.key])?.title || "—" : row[c.key] ?? "—"}</td>)}</tr>)}</tbody></table></div></section>)}
  </div>;
}
