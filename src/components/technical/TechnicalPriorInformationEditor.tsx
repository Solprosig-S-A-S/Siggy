import React, { useEffect, useState } from "react";
import type {
  TechnicalDiagnosticRow,
  TechnicalPriorInformation,
} from "../../../supabase/functions/_shared/technicalProjectData";
import type { TechnicalCommand, TechnicalWorkspace } from "../../services/technicalWorkflowService";
import { projectPriorInformation } from "../../services/technicalOfficialFormats";

const groups = [
  {
    title: "Auditoría interna",
    fields: [
      ["audInternaRev", "Revisión o norma"],
      ["audInternaCom", "No conformidades"],
      ["audInternaAcc", "Acciones"],
      ["internalNotes", "Observaciones"],
    ],
  },
  {
    title: "Auditoría externa",
    fields: [
      ["audExternaRev", "Revisión o norma"],
      ["audExternaCom", "No conformidades"],
      ["audExternaAcc", "Acciones"],
      ["externalNotes", "Observaciones"],
    ],
  },
  {
    title: "Accidentalidad",
    fields: [
      ["accidCentros", "Centros de trabajo"],
      ["accidEventos", "Eventos o accidentes"],
      ["accidDetalle", "Días perdidos, causas y medidas"],
      ["accidentNotes", "Observaciones"],
    ],
  },
  {
    title: "Información general",
    fields: [
      ["preparedBy", "Diligenciado por"],
      ["preparedDate", "Fecha de diligenciamiento"],
      ["expectedResult", "Resultado esperado"],
    ],
  },
] as const;

const columns = [
  ["criterion", "Criterio"],
  ["review", "Revisión"],
  ["finding", "Hallazgo"],
  ["action", "Acción"],
  ["notes", "Observaciones"],
] as const;
const emptyFinding = (): TechnicalDiagnosticRow => ({
  criterion: "",
  review: "",
  finding: "",
  action: "",
  notes: "",
});

export function TechnicalPriorInformationEditor({
  data,
  editable,
  busy,
  onCommand,
}: {
  data: TechnicalWorkspace;
  editable: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
}) {
  const saved = projectPriorInformation(data);
  const snapshot = JSON.stringify(saved.state);
  const [draft, setDraft] = useState<TechnicalPriorInformation>(() => JSON.parse(snapshot));
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const rows = draft.additionalRows || [];
  const disabled = busy || !editable || data.state === "closed";
  useEffect(() => {
    setDraft(JSON.parse(snapshot));
  }, [data.core.id, snapshot]);

  function change(patch: Partial<TechnicalPriorInformation>) {
    setNotice("");
    setError("");
    setDraft((previous) => ({ ...previous, ...patch }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    setError("");
    try {
      await onCommand({
        type: "project_data",
        field: "priorInformation",
        value: {
          ...draft,
          additionalRows: rows.filter((row) => Object.values(row).some((value) => value.trim())),
        },
      });
      setNotice("Información previa guardada en el proyecto y disponible en el formato GPS-FOR-003.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar la información previa.");
    }
  }

  return (
    <form className="technical-prior-editor" onSubmit={save}>
      <fieldset disabled={disabled}>
        <div className="technical-inline-grid sheet-fields">
          {groups.map(({ title, fields }) => (
            <fieldset key={title} className="technical-subcard">
              <legend>{title}</legend>
              {fields.map(([key, label]) => (
                <label key={key}>
                  {label}
                  {key === "preparedDate" ? (
                    <input
                      type="date"
                      value={draft[key] || ""}
                      onChange={(e) => change({ [key]: e.target.value })}
                    />
                  ) : (
                    <textarea
                      rows={2}
                      maxLength={3000}
                      value={draft[key] || ""}
                      onChange={(e) => change({ [key]: e.target.value })}
                    />
                  )}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <h4>Hallazgos adicionales del diagnóstico</h4>
        {rows.length > 0 && (
          <div className="technical-table-scroll sheet-scroll" tabIndex={0} role="region" aria-label="Tabla de hallazgos">
            <table className="technical-matrix-table">
              <thead>
                <tr>
                  {columns.map(([key, label]) => (
                    <th scope="col" key={key}>
                      {label}
                    </th>
                  ))}
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index}>
                    {columns.map(([key, label]) => (
                      <td key={key}>
                        <textarea
                          aria-label={label + " " + (index + 1)}
                          rows={2}
                          maxLength={3000}
                          value={row[key]}
                          onChange={(e) =>
                            change({
                              additionalRows: rows.map((entry, i) =>
                                i === index ? { ...entry, [key]: e.target.value } : entry,
                              ),
                            })
                          }
                        />
                      </td>
                    ))}
                    <td>
                      {editable && (
                        <button
                          type="button"
                          aria-label={"Quitar hallazgo " + (index + 1)}
                          onClick={() => change({ additionalRows: rows.filter((_, i) => i !== index) })}
                        >
                          Quitar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {editable && data.state !== "closed" && (
          <div className="technical-actions sheet-tools">
            <button
              type="button"
              disabled={rows.length >= 100}
              onClick={() => change({ additionalRows: [...rows, emptyFinding()] })}
            >
              + Añadir hallazgo
            </button>
            <button className="action-btn-primary sheet-primary" type="submit">
              Guardar información previa del proyecto
            </button>
          </div>
        )}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
