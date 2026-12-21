import type { Brief, Company, CompanyInput } from "../../components/ServiceClients";
import { roundServiceAmount, servicePercentage } from "../../services/serviceAmounts";
import type {
  TechnicalEnvelope,
  TechnicalQuotationEntry,
  TechnicalWorkspace,
} from "../../services/technicalWorkflowService";
import { technicalAllocationHours } from "../../../supabase/functions/_shared/technicalWorkflow";
import {
  readLocalRecord,
  readLocalRecords,
  writeLocalRecord,
  writeLocalRecordIfRevision,
} from "../../services/localPersistence";
import { testNit } from "./fixtures";

export const quotePrefix = "simulation-entries:";
type SimulationEntry = TechnicalQuotationEntry & { simulatedBrief?: Brief };
const registryKey = "simulation-service-registry";
type Registry = { revision: number; companies: Company[]; briefs: Record<string, Brief> };
type Input = {
  p_fields?: CompanyInput;
  p_id?: string;
  p_name?: string;
  p_nit?: string;
  p_kind?: string;
  p_email?: string;
  p_code?: string;
  p_workspace?: string;
  p_input?: Brief & { vatPct: number };
};

const payer: Company = {
  id: "37346b2a-d872-4d87-91a7-91b535005cde",
  name: "Caja de compensación de prueba",
  nit: "0000000000001",
  email: "caja@example.test",
  kind: "Caja de compensación",
  approved: false,
  sent: false,
};
const readRegistry = async (): Promise<Registry> =>
  (await readLocalRecord<Registry>(registryKey)) ?? { revision: 0, companies: [], briefs: {} };

export async function simulationEntries() {
  const entries = await readLocalRecords<SimulationEntry>(quotePrefix);
  // Existing, unreceived examples from earlier packages had no NIT.
  return entries.map((entry) => (entry.empresa_nit ? entry : { ...entry, empresa_nit: testNit(entry.id) }));
}

function directory(registry: Registry, quotes: SimulationEntry[]) {
  const rows = new Map<string, Company>();
  for (const q of quotes) {
    if (q.simulatedBrief) continue;
    rows.set(q.id, {
      id: q.id,
      name: q.empresa_nombre,
      nit: q.empresa_nit,
      email: q.contacto_email,
      kind: "Empresa",
      approved: false,
      sent: false,
    });
    if (q.codigo_consecutivo.startsWith("SIM-CAJA-")) rows.set(payer.id, payer);
  }
  for (const company of registry.companies) rows.set(company.id, company);
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export async function prepareEntry(brief: Brief, user: Company, duration: number) {
  const rows = directory(await readRegistry(), await simulationEntries());
  if (
    !rows.some((c) => c.id === brief.payer) ||
    !rows.some((c) => c.id === brief.beneficiary && c.nit === user.nit)
  )
    throw new Error("Vuelve a seleccionar el pagador y la empresa usuaria.");
  const id = crypto.randomUUID();
  const entry: SimulationEntry = {
    id,
    creado_en: new Date().toISOString(),
    codigo_consecutivo: "SIM-A-" + id.slice(0, 8).toUpperCase(),
    empresa_nombre: user.name,
    empresa_nit: user.nit,
    contacto_email: user.email,
    estado: "DESPACHADO",
    aceptacion_confirmada: true,
    requires_financial_review: false,
    linea_operativa: "LUDICA_VIVENCIAL",
    tematica: brief.service_type,
    duracion_horas: duration,
    propuesta_tecnica_payload: {
      flujo_presupuesto: true,
      titulo: brief.service_type,
      objetivo: brief.description,
      modalidad_simulada: brief.kind,
    },
    subtotal_operativo: brief.resource,
    simulatedBrief: brief,
  };
  await writeLocalRecord(quotePrefix + id, entry);
  return entry;
}

function quoteBrief(q?: SimulationEntry): Brief | null {
  if (q?.simulatedBrief) return q.simulatedBrief;
  if (!q?.subtotal_operativo) return null;
  const hours = (q.matriz_operativa?.rows ?? []).reduce(
    (total, row) =>
      total + (row.kind === "personal" && row.staff ? (row.quantity * row.staff.minutes) / 60 : 0),
    0,
  );
  if (!hours) return null;
  const indirect = q.codigo_consecutivo.startsWith("SIM-CAJA-");
  // These are illustrative commercial inputs only. Never derive tax rates for live quotations.
  return {
    payer: indirect ? payer.id : q.id,
    beneficiary: q.id,
    kind: "project",
    description: q.tematica,
    service_type: indirect ? "Formación" : q.tematica,
    resource: q.subtotal_operativo,
    hours,
    base: indirect ? 1250000 : q.subtotal_operativo,
    vat: indirect ? 237500 : 0,
    withholding_pct: indirect ? 4 : 0,
  };
}

function checkLimits(data: TechnicalWorkspace, brief: Brief, nit?: string) {
  if (data.core.kind !== brief.kind)
    throw new Error("Ajusta la modalidad del proyecto a la ficha comercial.");
  if (!nit || nit !== data.core.companyNit)
    throw new Error("El NIT de la usuaria debe coincidir con el pase comercial.");
  let planned = 0,
    cost = 0,
    hours = 0,
    balance = brief.resource;
  for (const period of data.periods) {
    if (!period.approved) continue;
    planned += period.authorizedAmount ?? 0;
    cost += period.reserveAmount + period.fixedCosts;
  }
  for (const assignment of data.assignments) {
    const allocated = technicalAllocationHours(data, assignment);
    hours += allocated;
    cost += allocated * (assignment.hourlyPay ?? 0);
  }
  if (hours > brief.hours + 0.0001) throw new Error("Las asignaciones superan las horas del pase comercial.");
  if (planned > brief.resource + 0.000001 || cost > brief.resource + 0.01)
    throw new Error("Se superó el recurso operativo del pase comercial.");
  for (const item of data.finance) {
    if (item.status !== "paid") continue;
    if (item.type === "additional_resource") balance += item.amount;
    if (item.type === "expense" || item.type === "consultant_payment") balance -= item.amount;
  }
  if (balance < -0.01) throw new Error("Los pagos superan el recurso disponible del proyecto.");
}

export async function validateSimulatedService(data: TechnicalWorkspace) {
  for (const period of data.periods) {
    const { expenseLines } = period;
    if (!expenseLines) continue;
    const total = expenseLines.reduce((sum, row) => sum + row.amount * row.quantity, 0);
    if (
      expenseLines.some((row) => !row.label.trim() || !(row.quantity > 0) || !(row.amount >= 0)) ||
      Math.abs(total - period.fixedCosts) > 0.01
    )
      throw new Error("Actualiza el desglose de gastos en Planeación por cliente.");
  }
  if (data.core.quoteId) {
    const q = await readLocalRecord<SimulationEntry>(quotePrefix + data.core.quoteId);
    const brief = quoteBrief(q);
    if (brief && q && (q.empresa_nit || data.core.companyNit))
      checkLimits(data, brief, q.empresa_nit || testNit(q.id));
    return;
  }
  const registry = await readRegistry();
  const brief = registry.briefs[data.core.id];
  if (brief)
    checkLimits(
      data,
      brief,
      directory(registry, await simulationEntries()).find((c) => c.id === brief.beneficiary)?.nit,
    );
}

export async function serviceOperation(name: string, args: Input) {
  const [registry, quotes] = await Promise.all([readRegistry(), simulationEntries()]);
  const rows = directory(registry, quotes);
  const save = () => writeLocalRecordIfRevision(registryKey, registry, registry.revision);
  if (name === "service_companies") return rows;
  if (name === "technical_company_details") {
    const company = rows.find((row) => row.id === args.p_id);
    if (!company) throw new Error("Empresa no disponible.");
    return company.details || {};
  }
  if (name === "save_technical_company" && args.p_fields) {
    const { name, nit, email, kind, ...details } = args.p_fields;
    const existing = rows.find((row) => row.id === args.p_id);
    if (args.p_id && !existing) throw new Error("Empresa no disponible.");
    if (!existing && rows.some((row) => row.nit.replace(/\D/g, "") === nit.replace(/\D/g, ""))) {
      throw new Error("El NIT ya está registrado. Selecciona la empresa existente.");
    }
    const company: Company = existing
      ? { ...existing, details }
      : { id: crypto.randomUUID(), name, nit, email, kind, approved: false, sent: false, details };
    registry.companies = registry.companies.filter((row) => row.id !== company.id).concat(company);
    await save();
    return company;
  }
  if (name === "service_type_options")
    return [
      ...new Set([
        ...Object.values(registry.briefs).map((b) => b.service_type),
        ...quotes.flatMap((q) => (q.simulatedBrief ? [q.simulatedBrief.service_type] : [])),
      ]),
    ];
  if (
    name === "register_service_company" ||
    name === "approve_service_company" ||
    name === "simulate_company_request"
  ) {
    let row = rows.find((c) => c.id === args.p_id);
    if (name === "register_service_company") {
      const kind = args.p_kind?.trim();
      if (!kind) throw new Error("Indica el tipo de empresa.");
      if (args.p_id) {
        if (!row) throw new Error("Empresa no disponible.");
        row = { ...row, kind };
      } else {
        const nit = args.p_nit ?? "",
          email = args.p_email ?? "",
          company = args.p_name?.trim();
        if (!company || !/^[0-9][0-9.-]{2,19}$/.test(nit) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          throw new Error("Revisa razón social, NIT y correo.");
        if (rows.some((c) => c.nit.replace(/\D/g, "") === nit.replace(/\D/g, "")))
          throw new Error("Ya existe una empresa con ese NIT. Selecciónala del directorio.");
        row = { id: crypto.randomUUID(), name: company, nit, email, kind, approved: false, sent: false };
      }
    } else {
      if (!row || row.email !== args.p_email) throw new Error("Revisa el correo de la empresa.");
      if (name === "approve_service_company") row = { ...row, approved: true };
      else {
        if (!row.approved) throw new Error("Primero debes aprobar la empresa.");
        row = { ...row, sent: true };
      }
    }
    registry.companies = registry.companies.filter((c) => c.id !== row.id).concat(row);
    await save();
    return row.id;
  }
  const id = args.p_workspace;
  const data = id ? (await readLocalRecord<TechnicalEnvelope>("technical-workspace:" + id))?.data : undefined;
  if (name === "get_service_brief") {
    if (data && !data.core.quoteId) return registry.briefs[data.core.id] ?? null;
    if (data && !data.core.companyNit) return null;
    return quoteBrief(
      quotes.find((q) => (data ? q.id === data.core.quoteId : q.codigo_consecutivo === args.p_code)),
    );
  }
  if (name === "authorize_service_brief" && id && data && !data.core.quoteId && args.p_input) {
    if (registry.briefs[id]) throw new Error("El pase ya fue confirmado. Vuelve a abrir la ficha.");
    if (data.state === "closed") throw new Error("El proyecto está cerrado.");
    const { vatPct, ...brief } = args.p_input;
    const base = brief.base ?? 0,
      pct = brief.withholding_pct ?? NaN;
    if (
      !(
        base > 0 &&
        vatPct >= 0 &&
        vatPct <= 100 &&
        pct >= 0 &&
        pct <= 100 &&
        brief.resource > 0 &&
        brief.hours > 0
      ) ||
      brief.resource > roundServiceAmount(base - servicePercentage(base, pct)) ||
      !rows.some((c) => c.id === brief.payer)
    )
      throw new Error("Verifica el pagador, las horas y los recursos del pase comercial.");
    brief.vat = servicePercentage(base, vatPct);
    checkLimits(data, brief, rows.find((c) => c.id === brief.beneficiary)?.nit);
    registry.briefs[id] = brief;
    await save();
    return brief;
  }
  throw new Error("La operación no está disponible para este caso de prueba.");
}

const fileKey = (id: string) => "simulation-company-files:" + id + ":";
export async function listCompanyFiles(id: string) {
  return (await readLocalRecords<{ name: string }>(fileKey(id))).map((row) => row.name);
}
export async function saveCompanyFile(id: string, name: string, file: File) {
  if (file.size > 25 * 1024 * 1024 || !/\.(pdf|docx|xlsx|png|jpe?g)$/i.test(name))
    throw new Error("Comprueba el tipo y el tamaño del archivo.");
  await writeLocalRecord(fileKey(id) + name, { name, file });
}
export async function companyFile(id: string, name: string) {
  const row = await readLocalRecord<{ file: File }>(fileKey(id) + name);
  if (!row) throw new Error("Documento no disponible.");
  return row.file;
}
