import type { Field } from "./formModel";
import { enumChoices, choices } from "./formModel";
import type { FieldContext } from "./fieldContext";
export function deliveryFields({
  data,
  people,
  activities,
  assignments,
}: FieldContext): Record<"execution" | "document", Field[]> {
  return {
    execution: [
      {
        key: "assignmentId",
        label: "Asignación ejecutada",
        type: "select",
        options: assignments,
        required: true,
      },
      { key: "date", label: "Fecha real", type: "date", required: true },
      {
        key: "outcome",
        label: "Resultado de la ejecución",
        type: "select",
        options: enumChoices("completed", "partial", "cancelled"),
      },
      { key: "actualHours", label: "Horas reales de trabajo", type: "number" },
      {
        key: "reportedProgress",
        label: "Avance técnico reportado (%)",
        type: "number",
        nullable: true,
      },
      {
        key: "result",
        label: "Qué se hizo y resultados alcanzados",
        type: "textarea",
      },
      {
        key: "justification",
        label: "Diferencias frente a lo planificado / obstáculos",
        type: "textarea",
      },
    ],
    document: [
      {
        key: "assignmentId",
        label: "Asignación / visita relacionada",
        type: "select",
        nullable: true,
        options: assignments,
      },
      { key: "title", label: "Nombre del documento", required: true },
      {
        key: "type",
        label: "Tipo de registro",
        type: "select",
        options: enumChoices(
          "visit_record",
          "weekly_report",
          "deliverable",
          "final_report",
          "arl_attachment",
        ),
      },
      {
        key: "activityId",
        label: "Actividad relacionada",
        type: "select",
        nullable: true,
        options: activities,
      },
      {
        key: "executionId",
        label: "Ejecución relacionada",
        type: "select",
        nullable: true,
        options: (data?.executions || []).map((item) => ({
          value: item.id,
          label: `${item.date} · ${data?.assignments.find((assignment) => assignment.id === item.assignmentId)?.personName || "Ejecución"}`,
        })),
      },
      { key: "period", label: "Período / visita" },
      {
        key: "summary",
        label: "Trabajo realizado / puntos del PDT",
        type: "textarea",
      },
      { key: "results", label: "Resultados y evidencias", type: "textarea" },
      {
        key: "commitments",
        label: "Compromisos y observaciones",
        type: "textarea",
      },
      { key: "dueDate", label: "Plazo de presentación acordado", type: "date" },
      {
        key: "officialTemplatePending",
        label: "Formato oficial pendiente de recibir",
        type: "checkbox",
      },
      { key: "templateName", label: "Nombre y versión del formato utilizado" },
      {
        key: "status",
        label: "Guardar como",
        type: "select",
        options: enumChoices("draft", "submitted"),
      },
    ],
  };
}
