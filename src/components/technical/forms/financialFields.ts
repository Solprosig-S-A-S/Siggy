import type { Field } from "./formModel";
import { enumChoices } from "./formModel";
import type { FieldContext } from "./fieldContext";
export function financialFields({
  data,
  assignments,
}: FieldContext): Record<"order" | "period" | "finance", Field[]> {
  const inactiveOrders = new Map((data?.orders || []).flatMap((order) =>
    order.status === "cancelled" || order.status === "withdrawn"
      ? [[order.id, order.status === "cancelled" ? "Cancelada" : "Retirada"] as const] : [],
  ));
  const inactiveActivities = new Set((data?.activities || [])
    .filter((activity) => activity.orderId && inactiveOrders.has(activity.orderId))
    .map((activity) => activity.id));
  const inactiveAssignments = new Set((data?.assignments || [])
    .filter((assignment) => inactiveActivities.has(assignment.activityId))
    .map((assignment) => assignment.id));
  return {
    order: [
      { key:"serviceType", label:"Tipo de servicio / programa ARL" },
      { key:"externalStatus", label:"Estado registrado en la plataforma ARL" },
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
        label: "Recurso operativo del mes (COP · GPS-FOR-009)",
        type: "number",
        nullable: true,
        hint: "Puedes calcularlo abajo con el modelo oficial GPS-FOR-009 o ingresarlo directo.",
      },
      {
        key: "reserveAmount",
        label: "Reserva de imprevistos del mes (COP)",
        type: "number",
        hint: "Usa la reserva prevista para este mes dentro del recurso autorizado.",
      },
      {
        key: "fixedCosts",
        label: "Costos fijos / souvenirs / comisiones del mes (COP)",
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
        key: "orderId",
        label: "Orden de servicio relacionada",
        type: "select",
        nullable: true,
        options: (data?.orders || []).map((order) => ({
          value: order.id,
          label: inactiveOrders.has(order.id) ? order.reference + " · " + inactiveOrders.get(order.id) : order.reference,
          disabled: inactiveOrders.has(order.id),
        })),
      },
      { key:"netAmount", label:"Valor sin impuestos para liquidación (COP)", type:"number", nullable:true, hint:"Base neta de la factura o del gasto. Si el movimiento no incluye impuestos, indica el mismo importe total." },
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
        options: assignments.map((assignment) => ({
          ...assignment,
          disabled: inactiveAssignments.has(assignment.value),
        })),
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
