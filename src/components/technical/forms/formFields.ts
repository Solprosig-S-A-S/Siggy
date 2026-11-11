import type {
  TechnicalDirectoryPerson,
  TechnicalWorkspace,
} from "../../../services/technicalWorkflowService";
import type { Field, TechnicalFormKind } from "./formModel";
import { projectFields } from "./projectFields";
import { financialFields } from "./financialFields";
import { planningFields } from "./planningFields";
import { deliveryFields } from "./deliveryFields";
import { followupFields } from "./followupFields";
export function fieldsFor(
  kind: TechnicalFormKind,
  data: TechnicalWorkspace | null,
  people: TechnicalDirectoryPerson[],
): Field[] {
  const activities = (data?.activities || []).map((item) => ({
      value: item.id,
      label: item.title,
    })),
    assignments = (data?.assignments || []).map((item) => ({
      value: item.id,
      label: `${item.personName} · ${data?.activities.find((activity) => activity.id === item.activityId)?.title || "Actividad"}`,
    }));
  const context = { data, people, activities, assignments };
  if (kind === "create" || kind === "details")
    return projectFields(kind, context);
  return {
    ...financialFields(context),
    ...planningFields(context),
    ...deliveryFields(context),
    ...followupFields(context),
  }[kind];
}
