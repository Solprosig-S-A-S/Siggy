import type { Field } from "./formModel";
import { enumChoices, choices } from "./formModel";
import type { FieldContext } from "./fieldContext";
export function financialFields({
  data,
  people,
  activities,
  assignments,
}: FieldContext): Record<"order" | "period" | "finance", Field[]> {
  return {
    order: [
      {
        key: "reference",
        label: "Referencia real de la orden",
        required: true,
      },
      { key: "arl", label: "ARL / convenio", required: true },
      { key: "contact", label: "Contacto y medio de comunicación" },
      { key: "startDate", label: "Inicio", type: "date", required: true },
      { key: "endDate", label: "Vencimiento", type: "date", required: true },
      {
        key: "authorizedHours",
        label: "Horas autorizadas",
        type: "number",
        nullable: true,
      },
      {
        key: "authorizedHourlyValue",
        label: "Valor autorizado por hora (COP)",
        type: "number",
        nullable: true,
      },
      {
        key: "paymentCeiling",
        label: "Máximo a pagar por hora (COP)",
        type: "number",
        nullable: true,
      },
      {
        key: "level",
        label: "Nivel de la orden",
        hint: "Separado del nivel y precio del consultor.",
      },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: enumChoices("provisional", "active", "cancelled", "withdrawn"),
      },
      {
        key: "reason",
        label: "Motivo de provisionalidad, cancelación o retiro",
        type: "textarea",
      },
      { key: "notes", label: "Observaciones de la orden", type: "textarea" },
    ],
    period: [
      { key: "month", label: "Mes", type: "month", required: true },
      {
        key: "authorizedAmount",
        label: "Recurso operativo (COP)",
        type: "number",
        nullable: true,
      },
      {
        key: "reserveAmount",
        label: "Reserva explícita de imprevistos (COP)",
        type: "number",
        hint: "No se aplica un porcentaje supuesto.",
      },
      {
        key: "fixedCosts",
        label: "Costos fijos previstos (COP)",
        type: "number",
      },
      {
        key: "approved",
        label: "Autorizar este presupuesto",
        type: "checkbox",
        hint: "Requiere Dirección u Operaciones.",
      },
      {
        key: "notes",
        label: "Origen del recurso, autorización y observaciones",
        type: "textarea",
      },
    ],
    finance: [
      {
        key: "type",
        label: "Tipo de movimiento",
        type: "select",
        options: enumChoices(
          "expense",
          "consultant_payment",
          "client_invoice",
          "additional_resource",
        ),
      },
      {
        key: "reference",
        label: "Número de factura / referencia del soporte",
        required: true,
      },
      { key: "date", label: "Fecha", type: "date", required: true },
      {
        key: "month",
        label: "Mes de imputación",
        type: "month",
        required: true,
      },
      { key: "amount", label: "Importe (COP)", type: "number" },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: enumChoices("pending", "paid", "cancelled"),
      },
      {
        key: "assignmentId",
        label: "Asignación vinculada (si aplica)",
        type: "select",
        nullable: true,
        options: assignments,
      },
      {
        key: "notes",
        label: "Soporte, autorización y observaciones",
        type: "textarea",
        required: true,
      },
    ],
  };
}
