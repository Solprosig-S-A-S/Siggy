import React from "react";
import { TECHNICAL_LABELS } from "./forms/formModel";
const labels: Record<string, string> = {
  title: "Título",
  company: "Empresa",
  companyNit: "NIT",
  contactEmail: "Correo",
  kind: "Tipo",
  origin: "Origen",
  arl: "ARL",
  quoteReference: "Cotización",
  startDate: "Inicio",
  endDate: "Vencimiento",
  scope: "Alcance",
  reference: "Referencia",
  contact: "Contacto",
  notes: "Indicaciones",
  authorizedHours: "Horas autorizadas",
  authorizedHourlyValue: "Valor por hora",
  paymentCeiling: "Tope por hora",
  level: "Nivel",
  status: "Estado",
  month: "Mes",
  authorizedAmount: "Recurso autorizado",
  reserveAmount: "Reserva",
  fixedCosts: "Costos fijos",
  approved: "Autorizado",
  description: "Descripción",
  requirement: "Requisito",
  finding: "Hallazgo",
  action: "Acción",
  deliverables: "Entregables",
  plannedHours: "Horas previstas",
  hourType: "Tipo de horas",
  billable: "Facturable",
  dueDate: "Plazo",
  reason: "Motivo",
  personName: "Consultor",
  hours: "Horas",
  hourlyPay: "Pago por hora",
  start: "Inicio de visita",
  end: "Fin de visita",
  location: "Ubicación",
  label: "Lugar",
  municipality: "Municipio",
  latitude: "Latitud",
  longitude: "Longitud",
  date: "Fecha",
  actualHours: "Horas reales",
  reportedProgress: "Avance reportado",
  result: "Resultado",
  justification: "Justificación",
  outcome: "Resultado de ejecución",
  review: "Revisión",
  recognizedHours: "Horas reconocidas",
  reviewNotes: "Observación del revisor",
  type: "Tipo",
  period: "Período",
  summary: "Resumen",
  results: "Resultados",
  commitments: "Compromisos",
  attachments: "Archivos",
  name: "Nombre",
  templateName: "Formato",
  officialTemplatePending: "Formato pendiente",
  version: "Versión",
  owner: "Responsable",
  responsibleParty: "Responsabilidad",
  severity: "Prioridad",
  immediateAction: "Acción inmediata",
  resolution: "Resolución",
  from: "Desde",
  to: "Hasta",
  cadence: "Frecuencia",
  obstacles: "Obstáculos",
  contributors: "Aportes",
  contribution: "Aporte",
  text: "Contenido",
  submitted: "Presentado",
  amount: "Valor",
  state: "Estado",
  closureNotes: "Observaciones de cierre",
  verifiedProgress: "Avance verificado",
  progressReviewNotes: "Verificación del avance",
  requiredDocumentType: "Documento esperado",
  documentDueDate: "Plazo documental",
};
function values(value: unknown, path = ""): Array<[string, string]> {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value))
    return value.flatMap((item, index) =>
      values(item, `${path}${path ? " · " : ""}${index + 1}`),
    );
  if (typeof value === "object")
    return Object.entries(value)
      .filter(([key]) => labels[key])
      .flatMap(([key, item]) =>
        values(item, `${path}${path ? " · " : ""}${labels[key]}`),
      );
  return [
    [
      path || "Contenido",
      typeof value === "boolean"
        ? value
          ? "Sí"
          : "No"
        : TECHNICAL_LABELS[String(value)] || String(value) || "Sin contenido",
    ],
  ];
}
export function TechnicalChangeValues({ value }: { value: unknown }) {
  const rows = values(value);
  return rows.length ? (
    <dl>
      {rows.map(([label, text], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <p>Sin registro previo o sin valores disponibles para comparar.</p>
  );
}
