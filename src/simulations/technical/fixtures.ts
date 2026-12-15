import type { TechnicalWorkspaceFocus } from "../../components/technical/TechnicalWorkspace";
import type { AuthenticatedIdentity } from "../../services/authService";
import { bogotaDate } from "../../services/ludicaCalendarService";
import type { TechnicalQuotationEntry } from "../../services/technicalWorkflowService";
import { personnelUnitCost } from "../../../supabase/functions/_shared/quotationBudgetGate.ts";
import type { QuotationOperatingItem } from "../../../supabase/functions/_shared/technicalQuotationSource.ts";

export const simulationIdentity: AuthenticatedIdentity = {
  id: "31e502a2-358a-4301-987c-94df36c52675",
  displayName: "Dirección de prueba",
  email: "direccion@example.test",
  role: "gerencia_general",
  facilitatorId: null,
};

export type QuoteScenario = "technical" | "agenda" | "intermediary";

export const testNit = (reference: string) =>
  "000" + parseInt(reference.slice(0, 8), 16).toString().padStart(10, "0");

export function simulateQuote(scenario: QuoteScenario): TechnicalQuotationEntry {
  const intermediary = scenario === "intermediary";
  const agenda = scenario !== "technical";
  const id = crypto.randomUUID();
  const reference = id.slice(0, 8).toUpperCase();
  const hours = intermediary ? 4 : agenda ? 1.5 : 4;
  const title = intermediary
    ? "Formación en prevención de riesgos"
    : agenda
      ? "Taller de pausas activas"
      : "Inspección de condiciones de trabajo";
  const staff = { minutes: hours * 60, hourlyRate: intermediary ? 100_000 : 40_000 };
  const rows: QuotationOperatingItem[] = [
    {
      kind: "personal",
      description: "Equipo de prueba",
      category: "Honorarios",
      quantity: agenda ? 2 : 1,
      unitCost: personnelUnitCost(staff.minutes, staff.hourlyRate) ?? 0,
      group: "",
      shift: "",
      level: "Profesional",
      staff,
    },
    {
      kind: "transporte",
      description: "Traslado de prueba de ida y vuelta",
      category: "Traslado",
      quantity: 1,
      unitCost: intermediary ? 50_000 : 40_000,
      group: "",
      shift: "",
      level: "",
    },
  ];
  if (intermediary)
    rows.push({
      kind: "material",
      description: "Material de formación de prueba",
      category: "Materiales",
      quantity: 1,
      unitCost: 150_000,
      group: "",
      shift: "",
      level: "",
    });
  return {
    id,
    creado_en: new Date().toISOString(),
    codigo_consecutivo: `SIM-${intermediary ? "CAJA" : agenda ? "A" : "B"}-${reference}`,
    estado: "DESPACHADO",
    linea_operativa: agenda ? "LUDICA_VIVENCIAL" : "TECNICA_HIGIENE",
    tematica: title,
    empresa_nombre: intermediary
      ? `Usuaria de prueba ${reference}`
      : `Empresa ficticia ${agenda ? "A" : "B"} ${reference}`,
    empresa_nit: testNit(id),
    contacto_email: "cliente@example.test",
    duracion_horas: hours,
    activity_location: {
      latitude: 10.391,
      longitude: -75.479,
      municipality: "Cartagena",
      label: "Punto de prueba · Cartagena",
      source: "map",
    },
    propuesta_tecnica_payload: {
      flujo_presupuesto: true,
      titulo: title,
      objetivo: "Ejercitar la recepción y planificación de un servicio SST con datos ficticios.",
      metodologia: agenda
        ? "Actividades guiadas y cierre por equipos."
        : "Recorrido, registro de hallazgos y recomendaciones.",
      requerimientos_empresa: ["Espacio disponible para la actividad"],
      entregables: [agenda ? "Acta de asistencia" : "Informe de inspección"],
    },
    aceptacion_confirmada: true,
    requires_financial_review: false,
    subtotal_operativo: rows.reduce((amount, row) => amount + row.quantity * row.unitCost, 0),
    matriz_operativa: { rows },
  };
}

export function simulateArlOrder(): NonNullable<TechnicalWorkspaceFocus["newProject"]> {
  const reference = crypto.randomUUID().slice(0, 8).toUpperCase();
  const end = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return {
    title: `Inspección SST · orden de prueba ${reference}`,
    company: `Empresa ficticia ARL ${reference}`,
    companyNit: testNit(reference),
    arl: "ARL de prueba",
    endDate: bogotaDate(end),
    scope: `Orden ficticia SIM-ARL-${reference}. Realizar una inspección SST y entregar el informe.`,
  };
}
