import React, { useEffect, useState } from "react";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import { canManageTechnical } from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalWorkspace,
} from "../../services/technicalWorkflowService";
import { projectOfferCharacteristics } from "../../services/technicalOfficialFormats";
import type { GpsFor009OfferCharacteristic } from "../../services/technicalOfficialFormats";

export function Gps009OfferEditor({
  data,
  actor,
  busy,
  onCommand,
}: {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
}) {
  const saved = projectOfferCharacteristics(data);
  const [rows, setRows] = useState(saved.rows);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editable = canManageTechnical(actor) && data.state !== "closed";
  useEffect(() => {
    setRows(saved.rows);
  }, [data.core.id, saved.doc?.id, saved.doc?.version, JSON.stringify(data.projectData?.offer)]);
  const update = (index: number, patch: Partial<GpsFor009OfferCharacteristic>) => {
    setRows((previous) => previous.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    setNotice("");
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !editable) return;
    setError("");
    setNotice("");
    try {
      if (
        !rows.length ||
        rows.some(
          (r) =>
            !r.description.trim() ||
            !Number.isFinite(r.monthlyQuantity) ||
            r.monthlyQuantity < 0 ||
            !Number.isFinite(r.totalQuantity) ||
            r.totalQuantity < 0,
        )
      )
        throw new Error("Revisa las descripciones y las cantidades de la oferta.");
      await onCommand({ type: "project_data", field: "offer", value: rows });
      setNotice("Oferta guardada para este proyecto. Se incluye en las exportaciones GPS-FOR-009.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la oferta.");
    }
  };
  return (
    <form onSubmit={(event) => void save(event)}>
      <h4>Característica de la Oferta (Evidencias y Frecuencia)</h4>
      <div className="technical-table-scroll sheet-scroll" tabIndex={0} role="region" aria-label="Tabla de la oferta">
        <table className="technical-matrix-table">
          <thead>
            <tr>
              <th>
                Descripción
                <TechnicalRequiredMark />
              </th>
              <th>
                Cantidad / mes
                <TechnicalRequiredMark />
              </th>
              <th>Evidencia exigida</th>
              <th>
                Total oferta
                <TechnicalRequiredMark />
              </th>
              <th>Observación</th>
              {editable && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, index) => (
              <tr key={index}>
                <td>
                  <textarea
                    aria-label={`Descripción oferta ${index + 1}`}
                    maxLength={300}
                    required
                    value={r.description}
                    disabled={busy || !editable}
                    onChange={(e) => update(index, { description: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`Cantidad mensual oferta ${index + 1}`}
                    type="number"
                    min={0}
                    max={1000000}
                    step="any"
                    required
                    value={r.monthlyQuantity}
                    disabled={busy || !editable}
                    onChange={(e) => update(index, { monthlyQuantity: e.target.valueAsNumber })}
                  />
                </td>
                <td>
                  <textarea
                    aria-label={`Evidencia oferta ${index + 1}`}
                    maxLength={500}
                    value={r.evidence}
                    disabled={busy || !editable}
                    onChange={(e) => update(index, { evidence: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`Cantidad total oferta ${index + 1}`}
                    type="number"
                    min={0}
                    max={1000000}
                    step="any"
                    required
                    value={r.totalQuantity}
                    disabled={busy || !editable}
                    onChange={(e) => update(index, { totalQuantity: e.target.valueAsNumber })}
                  />
                </td>
                <td>
                  <textarea
                    aria-label={`Observación oferta ${index + 1}`}
                    maxLength={500}
                    value={r.observation}
                    disabled={busy || !editable}
                    onChange={(e) => update(index, { observation: e.target.value })}
                  />
                </td>
                {editable && (
                  <td>
                    <button
                      type="button"
                      aria-label={`Quitar partida de oferta ${index + 1}`}
                      disabled={busy || rows.length <= 1}
                      onClick={() => {
                        setRows((previous) => previous.filter((_, rowIndex) => rowIndex !== index));
                        setNotice("");
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="technical-actions sheet-tools">
          <button
            type="button"
            disabled={busy || rows.length >= 20}
            onClick={() => {
              setRows((previous) => [
                ...previous,
                { description: "", monthlyQuantity: 0, evidence: "", totalQuantity: 0, observation: "" },
              ]);
              setNotice("");
            }}
          >
            + Partida de oferta
          </button>
          <button type="submit" className="action-btn-primary sheet-primary" disabled={busy}>
            Guardar característica de la oferta
          </button>
        </div>
      )}
      {notice && (
        <p className="technical-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
