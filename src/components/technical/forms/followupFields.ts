import type { Field } from "./formModel";
import { enumChoices, choices } from "./formModel";
import type { FieldContext } from "./fieldContext";
export function followupFields({
  data,
  people,
  activities,
  assignments,
}: FieldContext): Record<"issue" | "report", Field[]> {
  return {
    issue: [
      { key: "title", label: "Asunto", required: true },
      {
        key: "type",
        label: "Tipo",
        type: "select",
        options: enumChoices("commitment", "risk", "observation"),
      },
      {
        key: "activityId",
        label: "Actividad relacionada (opcional)",
        type: "select",
        nullable: true,
        options: activities,
      },
      { key: "description", label: "Descripción", type: "textarea" },
      { key: "owner", label: "Persona responsable", required: true },
      {
        key: "responsibleParty",
        label: "Responsabilidad de",
        type: "select",
        options: choices({
          solprosig: "SOLPROSIG",
          client: "Cliente",
          other: "Otro",
        }),
      },
      {
        key: "severity",
        label: "Criticidad",
        type: "select",
        options: choices({ low: "Baja", medium: "Media", high: "Alta" }),
      },
      { key: "dueDate", label: "Fecha de compromiso", type: "date" },
      {
        key: "immediateAction",
        label: "Acción preventiva o inmediata",
        type: "textarea",
      },
      {
        key: "status",
        label: "Seguimiento",
        type: "select",
        options: enumChoices("open", "in_progress", "closed"),
      },
      {
        key: "resolution",
        label: "Resultado y justificación de cierre",
        type: "textarea",
      },
    ],
    report: [
      { key: "title", label: "Nombre del informe", required: true },
      { key: "from", label: "Inicio del corte", type: "date", required: true },
      { key: "to", label: "Fin del corte", type: "date", required: true },
      {
        key: "cadence",
        label: "Periodicidad del caso",
        type: "select",
        options: enumChoices("weekly", "monthly", "bimonthly", "final"),
      },
      {
        key: "scope",
        label: "Alcance del período y seguimiento PDT (GPS-FOR-005)",
        type: "textarea",
      },
      {
        key: "results",
        label: "Temas desarrollados y resultados alcanzados (GPS-FOR-005)",
        type: "textarea",
      },
      {
        key: "obstacles",
        label: "Obstáculos generales del período",
        type: "textarea",
      },
    ],
  };
}
