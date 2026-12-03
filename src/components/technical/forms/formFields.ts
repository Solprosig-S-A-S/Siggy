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

const supportingFields: Partial<Record<TechnicalFormKind, readonly string[]>> = {
  create: ["companyNit", "contactName", "contactPosition", "contactPhone", "contactEmail", "directorId", "scope"],
  details: ["companyNit", "contactName", "contactPosition", "contactPhone", "contactEmail", "directorId", "scope"],
  order: ["serviceType", "externalStatus", "contact", "level", "notes"],
  period: ["notes"],
  activity: ["parentId", "description", "processes", "scheduledDate", "recommendations", "reviewTrack",
    "hourType", "billable", "requirement", "finding", "action", "deliverables", "requireApprovedDeliverable", "dueDate"],
  assignment: ["requiredDocumentType", "documentDueDate", "notes"],
  execution: ["reportedProgress"],
  document: ["executionId", "period", "dueDate", "officialTemplatePending", "templateName"],
  issue: ["responsibleParty", "immediateAction"],
  report: ["obstacles"],
  finance: ["orderId"],
};

export function isSupportingField(kind: TechnicalFormKind, field: Field, item: Record<string, unknown>): boolean {
  if (field.key === "reason" && (kind === "activity" || kind === "assignment"))
    return item.status !== "cancelled";
  if (field.key === "reason" && kind === "order")
    return item.status === "active";
  if (field.key === "arl" && (kind === "create" || kind === "details"))
    return item.origin !== "arl";
  if (field.key === "resolution" && kind === "issue")
    return item.status !== "closed";
  if (field.key === "templateName" && kind === "document" && item.type === "arl_attachment")
    return false;
  return supportingFields[kind]?.includes(field.key) ?? false;
}
