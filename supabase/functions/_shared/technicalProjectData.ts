import { validateModules, type ModuleChange, type TechnicalModule } from "./technicalModules.ts";
import { namedInputs,validateRules, type RuleSet } from "./technicalRules.ts";

/** Operational project data. Official files are projections of these records. */
export interface TechnicalProjectControl {
  valorAntesIva: number; aplicaIva19: boolean; retencionPct?: number;
  utilidadPct?: number; gastoAdminPct?: number; imprevistoPct?: number;
  numeroMeses: number; horasMesOperativa: number;
  horasAdministrativasMes?: number; suveniresComisiones?: number;
}
export interface TechnicalDiagnosticRow {
  criterion: string; review: string; finding: string; action: string; notes: string;
}
export interface TechnicalPriorInformation {
  additionalRows?: TechnicalDiagnosticRow[];
  internalNotes?: string; externalNotes?: string; accidentNotes?: string;
  preparedBy?: string; preparedDate?: string; expectedResult?: string;
  audInternaRev: string; audInternaCom: string; audInternaAcc: string;
  audExternaRev: string; audExternaCom: string; audExternaAcc: string;
  accidCentros: string; accidEventos: string; accidDetalle: string;
}
export interface TechnicalOfferRow {
  description: string; monthlyQuantity: number; evidence: string;
  totalQuantity: number; observation: string;
}
export interface TechnicalProjectData {
  automations?: RuleSet;
  modules?: TechnicalModule[];
  quotationPricing?: { base: number; ivaPct: number };
  control?: TechnicalProjectControl;
  priorInformation?: TechnicalPriorInformation;
  offer?: TechnicalOfferRow[];
}
export type TechnicalProjectDataCommand = {
  type: "project_data";
} & (
  | ModuleChange
  | { field:"automations"; value:RuleSet }
  | { field: "control"; value: TechnicalProjectControl }
  | { field: "priorInformation"; value: TechnicalPriorInformation }
  | { field: "offer"; value: TechnicalOfferRow[] }
);
export function validateTechnicalProjectData(data: TechnicalProjectData | undefined) {
  if (!data) return;
  if (data.modules !== undefined) validateModules(data.modules);
  if (data.automations !== undefined) {
    validateRules(data.automations);
    const named=namedInputs(data.modules??[]);
    for(const rule of data.automations.items)if(rule.enabled&&rule.metric==="celda"&&
      named.filter(n=>n.name===rule.variable?.toUpperCase()).length!==1)
      throw new Error("La regla «"+rule.name+"» necesita una celda numérica compartida con nombre único. Revisa la regla antes de cambiar la celda.");
  }
  const check = (ok: boolean, label: string) => { if (!ok) throw new Error(`Revisa ${label} del proyecto.`); };
  if (data.control) {
    const c = data.control;
    check(typeof c.aplicaIva19 === "boolean", "el IVA");
    for (const key of ["valorAntesIva", "numeroMeses", "horasMesOperativa"] as const)
      check(Number.isFinite(c[key]) && c[key] >= 0, key);
    check(Number.isInteger(c.numeroMeses) && c.numeroMeses >= 1 && c.numeroMeses <= 36, "el número de meses");
    check(c.horasMesOperativa > 0, "las horas operativas");
    for (const key of ["retencionPct", "utilidadPct", "gastoAdminPct", "imprevistoPct", "horasAdministrativasMes", "suveniresComisiones"] as const)
      if (c[key] !== undefined) check(Number.isFinite(c[key]) && c[key]! >= 0, key);
    for (const key of ["retencionPct", "utilidadPct", "gastoAdminPct", "imprevistoPct"] as const)
      if (c[key] !== undefined) check(c[key]! <= 100, key);
  }
  if (data.priorInformation) {
    if (data.priorInformation.additionalRows !== undefined) {
      const rows = data.priorInformation.additionalRows;
      check(Array.isArray(rows) && rows.length <= 100, "las filas del diagnóstico");
      for (const row of rows) {
        for (const key of ["criterion","review","finding","action","notes"] as const) check(typeof row[key] === "string" && row[key].length <= 3000, "los datos del diagnóstico");
      }
    }
    for (const key of ["internalNotes","externalNotes","accidentNotes","preparedBy","preparedDate","expectedResult"] as const) {
      const value = data.priorInformation[key];
      check(value === undefined || (typeof value === "string" && value.length <= 3000), "las observaciones del diagnóstico");
    }
    for (const key of ["audInternaRev", "audInternaCom", "audInternaAcc", "audExternaRev", "audExternaCom", "audExternaAcc", "accidCentros", "accidEventos", "accidDetalle"] as const)
      check(typeof data.priorInformation[key] === "string" && data.priorInformation[key].length <= 3000, "la información previa");
  }
  if (data.offer) {
    check(Array.isArray(data.offer) && data.offer.length > 0 && data.offer.length <= 20, "la oferta");
    for (const r of data.offer) {
      check(typeof r.description === "string" && r.description.trim().length > 0 && r.description.length <= 300, "la descripción de la oferta");
      check(typeof r.evidence === "string" && r.evidence.length <= 500 && typeof r.observation === "string" && r.observation.length <= 500, "las evidencias de la oferta");
      check(Number.isFinite(r.monthlyQuantity) && r.monthlyQuantity >= 0 && Number.isFinite(r.totalQuantity) && r.totalQuantity >= 0, "las cantidades de la oferta");
    }
  }
}
