import type { Field } from "./formModel";
import { enumChoices, choices, TECHNICAL_LABELS } from "./formModel";
import type { FieldContext } from "./fieldContext";
export function planningFields({
  data,
  people,
  activities,
}: FieldContext): Record<"activity" | "assignment", Field[]> {
  return {
    activity: [
      {
        key: "parentId",
        label: "Actividad general (para desglosar el PDT)",
        type: "select",
        nullable: true,
        options: (data?.activities || [])
          .filter((item) => !item.parentId)
          .map((item) => ({ value: item.id, label: item.title })),
      },
      {
        key: "category",
        label: "Tipo de actividad en agenda",
        type: "select",
        options: choices({
          capacitacion: "Capacitación",
          inspeccion: "Inspección",
          auditoria: "Auditoría",
          reunion_coordinacion: "Coordinación y seguimiento",
        }),
      },
      {
        key: "reviewTrack",
        label: "Ruta de revisión",
        type: "select",
        nullable: true,
        options: choices({ consulting: "Asesoría" }),
      },
      { key: "title", label: "Actividad general", required: true },
      { key: "description", label: "Descripción", type: "textarea" },
      { key: "processes", label: "Procesos participantes (gestión de actividades)", type: "textarea" },
      { key: "scheduledDate", label: "Fecha programada de la actividad", type: "date" },
      { key: "recommendations", label: "Comentarios y recomendaciones de la actividad", type: "textarea" },
      {
        key: "month",
        label: "Mes de planeación",
        type: "month",
        required: true,
      },
      {
        key: "orderId",
        label: "Orden que respalda la actividad",
        type: "select",
        nullable: true,
        options: (data?.orders || []).map((item) => ({
          value: item.id,
          label: `${item.reference} · ${TECHNICAL_LABELS[item.status]}`,
        })),
      },
      { key: "plannedHours", label: "Horas planificadas", type: "number" },
      {
        key: "hourType",
        label: "Tipo de horas",
        type: "select",
        options: enumChoices("operational", "administrative", "documentary"),
      },
      { key: "billable", label: "Facturable al cliente", type: "checkbox" },
      {
        key: "requirement",
        label: "Requisito / Capítulo o Proceso participante (GPS-FOR-003 / GPS-FOR-011)",
      },
      {
        key: "finding",
        label: "Comentario, hallazgo o información previa (auditoría / accidentalidad)",
        type: "textarea",
      },
      {
        key: "action",
        label: "Acción acordada en el PDT / Plan de trabajo",
        type: "textarea",
      },
      {
        key: "requiredFiles",label:"Archivos que debe subir cada facilitador · Uno por línea",type:"textarea",
      },
      {
        key: "deliverables",
        label: "Entregable tarea y criterio de cumplimiento",
        type: "textarea",
      },
      { key: "requireApprovedDeliverable", label: "Reconocer horas únicamente con el entregable aprobado", type: "checkbox" },
      { key: "dueDate", label: "Fecha de entrega", type: "date" },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: enumChoices("planned", "cancelled"),
      },
      {
        key: "reason",
        label: "Justificación de cancelación",
        type: "textarea",
      },
    ],
    assignment: [
      {
        key: "activityId",
        label: "Actividad / PDT",
        type: "select",
        options: activities,
        required: true,
      },
      {
        key: "facilitatorId",
        label: "Facilitador",
        type: "select",
        options: people
          .filter((person) => person.role === "consultant" && person.active)
          .map((person) => ({ value: person.id, label: person.name })),
        required: true,
      },
      {
        key: "hours",
        label: "Horas de esta persona",
        type: "number",
      },
      {
        key: "hourlyPay",
        label: "Pago por hora (COP)",
        type: "number",
        nullable: true,
      },
      {
        key: "start",
        label: "Inicio · Cartagena",
        type: "datetime-local",
      },
      { key: "end", label: "Fin · Cartagena", type: "datetime-local" },
      {
        key: "requiredDocumentType",
        label: "Documento acordado para esta visita (si aplica)",
        type: "select",
        nullable: true,
        options: enumChoices(
          "visit_record",
          "weekly_report",
          "deliverable",
          "arl_attachment",
        ),
      },
      {
        key: "documentDueDate",
        label: "Plazo acordado para presentar ese documento",
        type: "date",
      },
      { key: "notes", label: "Indicaciones al consultor", type: "textarea" },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: enumChoices("planned", "cancelled"),
      },
      {
        key: "reason",
        label: "Motivo de desasignación/cancelación",
        type: "textarea",
      },
    ],
  };
}
