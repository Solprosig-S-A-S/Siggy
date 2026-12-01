import type { TechnicalActor, TechnicalDocument, TechnicalExecution, TechnicalWorkspace } from "./technicalWorkflow.ts";

export interface TechnicalReviewSettings {
  training: string | null;
  consulting: string | null;
  billing: string | null;
}

export function canReviewTechnicalItem(
  actor: TechnicalActor,
  workspace: TechnicalWorkspace,
  item: TechnicalExecution | TechnicalDocument,
): boolean {
  if (actor.role === "facilitador_externo") return false;
  if (actor.role === "gerencia_general") return true;
  const document = "type" in item ? item : undefined;
  const execution = document?.executionId && workspace.executions.find(row => row.id === document.executionId);
  const assignmentId = item.assignmentId || (execution ? execution.assignmentId : null);
  const assignment = workspace.assignments.find(row => row.id === assignmentId);
  const activityId = assignment?.activityId || document?.activityId;
  const activity = workspace.activities.find(row => row.id === activityId);
  const reviewer = activity?.category === "capacitacion" ? actor.reviewSettings?.training
    : activity?.reviewTrack === "consulting" ? actor.reviewSettings?.consulting : null;
  return actor.id === (reviewer || workspace.core.directorId);
}
