import React from "react";
import { canReviewTechnicalItem } from "../../../supabase/functions/_shared/technicalReviewRouting.ts";
import type { TechnicalActor, TechnicalDocument, TechnicalExecution, TechnicalWorkspace } from "../../services/technicalWorkflowService";

type ReviewRecord = TechnicalDocument | TechnicalExecution;
export type TechnicalReviewFilter = "all" | "awaiting" | "mine" | "returned" | "approved" | "draft";

export function groupTechnicalReviewRecords<T extends ReviewRecord>(rows: T[], project: TechnicalWorkspace, actor: TechnicalActor) {
  const groups: Record<TechnicalReviewFilter, T[]> = { all: rows, awaiting: [], mine: [], returned: [], approved: [], draft: [] };
  for (const row of rows) {
    const status = "review" in row ? row.review : row.status;
    if (status === "pending" || status === "submitted") {
      groups.awaiting.push(row);
      if (project.state !== "closed" && canReviewTechnicalItem(actor, project, row)) groups.mine.push(row);
    } else if (status === "returned" || status === "approved" || status === "draft") {
      groups[status].push(row);
    }
  }
  return groups;
}

export function TechnicalReviewFilters({ documents = false, groups, value, onChange, total }: {
  documents?: boolean;
  groups: Record<TechnicalReviewFilter, ReviewRecord[]>;
  value: TechnicalReviewFilter;
  onChange: (value: TechnicalReviewFilter) => void;
  total: number;
}) {
  if (!total) return null;
  const tabs: [TechnicalReviewFilter, string][] = [
    ["all", "Todos"],
    ["awaiting", "En revisión"],
    ["returned", "Devueltos"],
    ["approved", "Aceptados"],
  ];
  if (groups.mine.length || value === "mine") tabs.splice(1, 0, ["mine", "Me toca revisar"]);
  if (documents) tabs.push(["draft", "Borradores"]);
  const label = documents ? "documentos" : "ejecuciones";
  return (
    <div className="technical-review-filters">
      <div role="group" aria-label={`Filtrar ${label} por estado`}>
        {tabs.map(([id, name]) => (
          <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
            {name} <span>{groups[id].length}</span>
          </button>
        ))}
      </div>
      <p role="status">{groups[value].length} de {total} {label} del expediente</p>
    </div>
  );
}
