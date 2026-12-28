import type { TechnicalDocument, TechnicalWorkspace } from "./technicalWorkflowService";
import { roundServiceAmount as cents, servicePercentage } from "./serviceAmounts";

export interface OfficialFormatSpec {
  code: string;
  version: string;
  validity: string;
  name: string;
  fullLabel: string;
  documentType?: TechnicalDocument["type"];
  description: string;
}

export const OFFICIAL_TECHNICAL_FORMATS: Record<string, OfficialFormatSpec> = {
  "GPS-FOR-001": {
    code: "GPS-FOR-001",
    version: "004",
    validity: "16/02/2026",
    name: "Acta de Servicios",
    fullLabel: "GPS-FOR-001 · Acta de Servicios (V004 · Vig. 16/02/2026)",
    documentType: "visit_record",
    description:
      "Registro oficial por visita o reunión: objetivos, asistentes, acciones del PDT abordadas, compromisos cliente/SOLPROSIG, horas documentales acordadas, entregables, riesgos y firmas.",
  },
  "GPS-FOR-003": {
    code: "GPS-FOR-003",
    version: "003",
    validity: "14/02/2026",
    name: "Cronograma de Proyecto",
    fullLabel: "GPS-FOR-003 · Cronograma de Proyecto (V003 · Vig. 14/02/2026)",
    documentType: "arl_attachment",
    description:
      "Información previa (auditoría interna/externa y accidentalidad) y planificación detallada del PDT por capítulos (4. Contexto a 10. Mejora) con horas programadas, ejecutadas, pendientes y % cumplimiento.",
  },
  "GPS-FOR-004": {
    code: "GPS-FOR-004",
    version: "003",
    validity: "14/06/2025",
    name: "Reporte de Actividades Semanales Proyectos In Situ",
    fullLabel:
      "GPS-FOR-004 · Reporte de Actividades Semanales In Situ (V003 · Vig. 14/06/2025)",
    documentType: "weekly_report",
    description:
      "Seguimiento semanal in situ: horas presenciales y virtuales, actividades según PDT, resultados, compromisos consultor/cliente, actividades atrasadas con criticidad y puntos de preocupación.",
  },
  "GPS-FOR-005": {
    code: "GPS-FOR-005",
    version: "003",
    validity: "14/06/2025",
    name: "Informe de Avance Proyecto",
    fullLabel:
      "GPS-FOR-005 · Informe de Avance Proyecto (V003 · Vig. 14/06/2025)",
    documentType: "final_report",
    description:
      "Consolidación periódica vinculada al PDT: número de seguimiento, avance esperado vs real, temas desarrollados, actividades pendientes, problemas reales, riesgos potenciales, recomendaciones y conclusiones.",
  },
  "GPS-FOR-009": {
    code: "GPS-FOR-009",
    version: "002",
    validity: "01/02/2025",
    name: "Control de Proyectos y Distribución Financiera",
    fullLabel:
      "GPS-FOR-009 · Control de Proyectos (V002 · Vig. 01/02/2025)",
    description:
      "Modelo financiero oficial del contrato (IVA, retención 11,8%, utilidad, gasto administrativo, recurso de intervención, imprevisto 10%, disponible y tope por hora) y control mensual de horas/pagos por consultor.",
  },
  "GPS-FOR-011": {
    code: "GPS-FOR-011",
    version: "002",
    validity: "03/02/2026",
    name: "Gestión de Actividades",
    fullLabel:
      "GPS-FOR-011 · Gestión de Actividades (V002 · Vig. 03/02/2026)",
    documentType: "deliverable",
    description:
      "Ficha de servicios y actividades por proceso: diagnóstico, elaboración de informe y socialización, con horas programadas, ejecutadas, pendientes, % cumplimiento y aprobación del cliente.",
  },
};

export function defaultTemplateForDocumentType(
  type: TechnicalDocument["type"] | string | null | undefined,
): string {
  switch (type) {
    case "visit_record":
      return OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-001"].fullLabel;
    case "weekly_report":
      return OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-004"].fullLabel;
    case "deliverable":
      return OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-011"].fullLabel;
    case "final_report":
      return OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-005"].fullLabel;
    case "arl_attachment":
      return "";
    default:
      return OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-001"].fullLabel;
  }
}

export function buildOfficialDocumentTemplateContent(
  type: TechnicalDocument["type"] | string | null | undefined,
): {
  templateName: string;
  summary: string;
  results: string;
  commitments: string;
} {
  if (type === "weekly_report") {
    return {
      templateName: OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-004"].fullLabel,
      summary: [
        "FORMATO OFICIAL: GPS-FOR-004 (V003 · Vigencia 14/06/2025)",
        "• # de Semana / Mes y Año: ",
        "• Horas Semanales Programadas: ",
        "• Horas Presenciales:  | Horas Virtuales: ",
        "• % Cumplimiento del Plan: ",
        "• Objetivo del acompañamiento: ",
        "• Actividades asignadas de acuerdo al Plan de Trabajo (PDT): ",
      ].join("\n"),
      results: [
        "ACTIVIDADES REALIZADAS Y TEMAS TRATADOS (Resumen de resultados obtenidos):",
        "• ",
        "",
        "EVIDENCIA (Documento entregado en la semana):",
        "• ",
        "",
        "ACTIVIDADES ATRASADAS (si aplica):",
        "• Actividad asociada al PDT | Causa del atraso | Criticidad (Baja/Media/Alta) | Acción | Plazo",
      ].join("\n"),
      commitments: [
        "COMPROMISOS CONSULTOR:",
        "• ",
        "",
        "COMPROMISOS CLIENTE (Responsable empresa y correo):",
        "• ",
        "",
        "OBSERVACIONES / PUNTOS DE PREOCUPACIÓN:",
        "• ",
      ].join("\n"),
    };
  }
  if (type === "deliverable") {
    return {
      templateName: OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-011"].fullLabel,
      summary: [
        "FORMATO OFICIAL: GPS-FOR-011 · GESTIÓN DE ACTIVIDADES (V002 · Vigencia 03/02/2026)",
        "• Actividad principal: ",
        "• Alcance: ",
        "• Procesos participantes: ",
        "• Acción del plan: ",
      ].join("\n"),
      results: [
        "DESCRIPCIÓN Y HALLAZGOS / ENTREGABLE:",
        "• Aspectos positivos identificados: ",
        "• Hallazgos de preocupación: ",
        "• Oportunidades de mejora y recomendaciones priorizadas: ",
        "• Horas programadas (PROG):  | Horas ejecutadas (EJE):  | Pendientes: ",
      ].join("\n"),
      commitments: [
        "COMENTARIOS / RECOMENDACIONES Y APROBACIÓN:",
        "• Aprobado por (Cliente o Proyectos): ",
        "• Cargo: ",
      ].join("\n"),
    };
  }
  if (type === "final_report") {
    return {
      templateName: OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-005"].fullLabel,
      summary: [
        "FORMATO OFICIAL: GPS-FOR-005 · INFORME DE AVANCE PROYECTO (V003 · Vigencia 14/06/2025)",
        "• # Seguimiento:  de ",
        "• Avance Esperado (%):  | Avance Real (%): ",
        "•Horas Presenciales del corte:  | Horas Virtuales del corte: ",
      ].join("\n"),
      results: [
        "TEMAS DESARROLLADOS Y RESULTADOS ALCANZADOS:",
        "• ",
        "",
        "GESTIÓN PARA OPTIMIZAR LOS RESULTADOS:",
        "• ",
        "",
        "RECOMENDACIONES Y OPORTUNIDADES DE MEJORA:",
        "• ",
        "",
        "CONCLUSIONES A LA FECHA:",
        "• ",
      ].join("\n"),
      commitments: [
        "ACTIVIDADES PENDIENTES SEGÚN PDT / CRONOGRAMA (Causa, Criticidad, Acción, Plazo):",
        "• ",
        "",
        "4. PROBLEMAS ACTUALES (REALES) — Problema/Obstáculo | Solución | Quién | Cuándo:",
        "• ",
        "",
        "5. PROBLEMAS POTENCIALES (RIESGOS) — Riesgo | Solución | Quién | Cuándo:",
        "• ",
      ].join("\n"),
    };
  }
  if (type === "arl_attachment") {
    return {
      templateName: OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-003"].fullLabel,
      summary: [
        "FORMATO OFICIAL: GPS-FOR-003 · CRONOGRAMA DE PROYECTO (V003 · Vigencia 14/02/2026)",
        "• ÍTEM A — INFORMACIÓN PREVIA:",
        "  - Última auditoría interna (Decreto 1072 / RUC / hallazgos): ",
        "  - Última auditoría externa (ISO 45001 / RUC / no conformidades): ",
        "  - Accidentalidad (centros de trabajo, eventos, días perdidos): ",
      ].join("\n"),
      results: [
        "PLANIFICACIÓN DEL PROYECTO (Capítulos 4 a 10 + Actividades iniciales):",
        "• Horas Programadas (PROG): ",
        "• Horas Ejecutadas (EJE): ",
        "• Horas Pendientes: ",
        "• % Cumplimiento General: ",
      ].join("\n"),
      commitments: [
        "ACCIONES DE CUIDADO Y OBSERVACIONES:",
        "• ",
      ].join("\n"),
    };
  }
  return {
    templateName: OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-001"].fullLabel,
    summary: [
      "FORMATO OFICIAL: GPS-FOR-001 · ACTA DE SERVICIOS (V004 · Vigencia 16/02/2026)",
      "• Modalidad y Lugar: ",
      "• Responsable Empresa / Cargo / Correo / Teléfono: ",
      "• Objetivos de la reunión: ",
      "• Asistentes (Nombre y Cargo): ",
      "• Descripción del servicio prestado (Acción del PDT | Actividad | Estado | Observación): ",
    ].join("\n"),
    results: [
      "PRINCIPALES TEMAS ABORDADOS:",
      "• ",
      "",
      "HORAS DOCUMENTALES ACORDADAS CON EL CLIENTE:",
      "• ",
      "",
      "DOCUMENTACIÓN A ENTREGAR (Documento | Medio de envío | Fecha de entrega):",
      "• ",
    ].join("\n"),
    commitments: [
      "COMPROMISOS CLIENTE (Compromiso | Responsable | Fecha):",
      "• ",
      "",
      "COMPROMISOS EMPRESA / SOLPROSIG (Compromiso | Responsable | Fecha):",
      "• ",
      "",
      "¿PRÓXIMA REUNIÓN? (Sí/No · Tema · Fecha):",
      "• ",
      "",
      "ACCIONES PREVENTIVAS VS. PROBLEMAS POTENCIALES (Riesgo | Solución | Quién | Cuándo):",
      "• ",
    ].join("\n"),
  };
}

export interface AuthorizedBudget {
  base: number;
  vat: number;
  withholding_pct: number;
  full_net_handoff?: boolean;
  withholding_unspecified?: boolean;
  resource: number;
  hours: number;
}

export function authorizedBudget(brief: Partial<AuthorizedBudget> | null): AuthorizedBudget | null {
  if (!brief) return null;
  const { base, vat, resource, hours } = brief;
  const full = brief.full_net_handoff === true;
  const withholding_pct = full ? brief.withholding_pct ?? 0 : brief.withholding_pct;
  if (base == null || vat == null || withholding_pct == null || resource == null || hours == null ||
      ![base, vat, withholding_pct, resource, hours].every(Number.isFinite) ||
      base <= 0 || vat < 0 || withholding_pct < 0 || withholding_pct > 100 || hours <= 0 ||
      resource < 0 || (full ? resource !== base : resource > cents(base - servicePercentage(base, withholding_pct)))) {
    throw new Error("No se pudo validar la ficha financiera del proyecto. Revisa los permisos y el pase comercial.");
  }
  return { base, vat, withholding_pct, resource, hours,
    ...(full ? { full_net_handoff: true, withholding_unspecified: brief.withholding_pct == null } : {}) };
}

export function gps009Months(core: TechnicalWorkspace["core"]) {
  const months: string[] = [];
  const [year, start] = core.startDate.split("-").map(Number);
  const end = core.endDate.slice(0, 7);
  for (let i = 0; i < 36; i++) {
    const month = new Date(Date.UTC(year, start - 1 + i)).toISOString().slice(0, 7);
    if (month > end) break;
    months.push(month);
  }
  return months;
}

export interface GpsFor009Input {
  valorAntesIva: number;
  aplicaIva19: boolean;
  retencionPct?: number;
  utilidadPct?: number;
  gastoAdminPct?: number;
  imprevistoPct?: number;
  numeroMeses: number;
  horasMesOperativa: number;
  horasAdministrativasMes?: number;
  suveniresComisiones?: number;
}

/** Both export paths and the editor resolve the same contract before applying operational choices. */
export function gps009Inputs(
  data: TechnicalWorkspace,
  summary: { authorizedOrderValue: number; authorizedHours: number; plannedHours: number },
  pass: AuthorizedBudget | null,
  edits?: Partial<GpsFor009Input>,
): Required<GpsFor009Input> {
  const saved = { ...data.projectData?.control, ...edits };
  const pricing = data.projectData?.quotationPricing;
  const months = saved.numeroMeses ?? Math.max(1, gps009Months(data.core).length);
  return {
    valorAntesIva: pass?.base ?? saved.valorAntesIva ?? pricing?.base ?? summary.authorizedOrderValue,
    aplicaIva19: pass ? cents(pass.base * 0.19) === pass.vat : saved.aplicaIva19 ??
      (pricing ? pricing.ivaPct === 19 : !data.core.arl || data.core.arl.toLowerCase().includes("particular")),
    retencionPct: pass?.withholding_pct ?? saved.retencionPct ?? 11.8,
    utilidadPct: pass ? 0 : saved.utilidadPct ?? 20,
    gastoAdminPct: pass ? 0 : saved.gastoAdminPct ?? 20,
    imprevistoPct: saved.imprevistoPct ?? (pass ? 0 : 10),
    numeroMeses: months,
    horasMesOperativa: pass ? pass.hours / months :
      saved.horasMesOperativa ?? (summary.authorizedHours || summary.plannedHours) / months,
    horasAdministrativasMes: saved.horasAdministrativasMes ?? 0,
    suveniresComisiones: saved.suveniresComisiones ?? 0,
  };
}

/** Split cumulative cents, keeping the final month equal to the approved remainder. */
export function gps009Share(total: number, index: number, months: number) {
  const units = Math.round(total * 100);
  return (Math.round(units * (index + 1) / months) - Math.round(units * index / months)) / 100;
}

/** Use one distribution for the preview and the atomic write. Release old allocations before increasing others. */
export function gps009Distribution(
  data: TechnicalWorkspace,
  model: GpsFor009Breakdown,
  allocationHours: (data: TechnicalWorkspace, assignment: TechnicalWorkspace["assignments"][number]) => number,
) {
  const months = gps009Months(data.core).slice(0, model.numeroMeses);
  const byActivity = new Map(data.activities.map((a) => [a.id, a.month]));
  const commitments = new Map<string, { amount: number; topRate: number }>();
  for (const assignment of data.assignments) {
    const month = byActivity.get(assignment.activityId);
    if (!month) continue;
    const row = commitments.get(month) ?? { amount: 0, topRate: 0 };
    const rate = assignment.hourlyPay ?? 0;
    row.amount += allocationHours(data, assignment) * rate;
    if (assignment.status !== "cancelled") row.topRate = Math.max(row.topRate, rate);
    commitments.set(month, row);
  }
  return months.map((month, index) => {
    const existing = data.periods.find((p) => p.month === month);
    const operating = gps009Share(model.disponible, index, model.numeroMeses);
    const reserve = gps009Share(model.valorImprevisto, index, model.numeroMeses);
    const fixed = existing?.fixedCosts ?? 0;
    const committed = commitments.get(month)?.amount ?? 0;
    const amount = cents(operating + reserve);
    const available = cents(operating - fixed - committed);
    const ceiling = model.totalHorasOperativas > 0
      ? Math.max(0, Math.floor(Math.round((operating - fixed) * 100) * model.numeroMeses / (100 * model.totalHorasOperativas))) : 0;
    const issue = available < 0 ? "El recurso calculado para " + month + " no cubre los gastos y las asignaciones existentes."
      : (commitments.get(month)?.topRate ?? 0) > ceiling ? "El nuevo tope de " + month + " es inferior a una tarifa ya asignada." : "";
    const previous = existing?.approved ? existing.authorizedAmount ?? 0 : 0;
    return { month, existing, amount, previous, delta: cents(amount - previous), reserve, fixed, committed, available, ceiling, issue };
  });
}

export function travelBudget(lines: { quantity: number; rate: number | null; fractional?: boolean }[]) {
  let total = 0;
  for (const { quantity, rate, fractional } of lines) {
    if (!Number.isFinite(quantity) || quantity < 0 || (!fractional && !Number.isSafeInteger(quantity))) return null;
    if (!quantity) continue;
    if (rate == null || !Number.isFinite(rate) || rate < 0) return null;
    total += quantity * rate;
  }
  return Number.isSafeInteger(Math.round(total * 100)) ? cents(total) : null;
}

export interface GpsFor009Breakdown {
  valorAntesIva: number;
  ivaPct: number;
  valorIva: number;
  valorTotalContrato: number;
  retencionPct: number;
  valorRetencion: number;
  totalIvaRetencion: number;
  utilidadPct: number;
  valorUtilidad: number;
  gastoAdminPct: number;
  valorGastoAdmin: number;
  recursoIntervencion: number;
  imprevistoPct: number;
  valorImprevisto: number;
  suveniresComisiones: number;
  disponible: number;
  numeroMeses: number;
  mesOperativo: number;
  imprevistoMes: number;
  recursoTotalMesConImprevisto: number;
  horasMesOperativa: number;
  horasAdministrativasMes: number;
  totalHorasOperativas: number;
  valorMaximoHora: number;
  valorHoraPromedioConImprevisto: number;
}

/** Legacy contracts use the original 009 model. A signed resource already excludes commercial deductions. */
export function calculateGpsFor009FinancialControl(
  input: GpsFor009Input,
  pass: AuthorizedBudget | null = null,
  quotedVatPct?: number,
): GpsFor009Breakdown {
  const valorAntesIva = pass?.base ?? Math.max(0, Number(input.valorAntesIva) || 0);
  const ivaPct = pass ? Math.round(pass.vat / pass.base * 1e8) / 1e6 : quotedVatPct ?? (input.aplicaIva19 ? 19 : 0);
  const valorIva = pass?.vat ?? (quotedVatPct != null
    ? servicePercentage(valorAntesIva, ivaPct) : Math.round(valorAntesIva * ivaPct / 100));
  const valorTotalContrato = cents(valorAntesIva + valorIva);
  const retencionPct = pass?.withholding_pct ?? Math.max(0, input.retencionPct ?? 11.8);
  const valorRetencion = pass ? servicePercentage(valorAntesIva, retencionPct) : Math.round(valorAntesIva * retencionPct / 100);
  const totalIvaRetencion = Math.max(0, cents(valorAntesIva - valorRetencion));
  const utilidadPct = pass ? 0 : Math.max(0, input.utilidadPct ?? 20);
  const gastoAdminPct = pass ? 0 : Math.max(0, input.gastoAdminPct ?? 20);
  const valorUtilidad = Math.round(totalIvaRetencion * utilidadPct / 100);
  const valorGastoAdmin = Math.round(totalIvaRetencion * gastoAdminPct / 100);
  const recursoIntervencion = pass?.resource ?? Math.max(0, cents(totalIvaRetencion - valorUtilidad - valorGastoAdmin));
  const imprevistoPct = Math.max(0, input.imprevistoPct ?? (pass ? 0 : 10));
  const valorImprevisto = pass ? servicePercentage(recursoIntervencion, imprevistoPct) : Math.round(recursoIntervencion * imprevistoPct / 100);
  const suveniresComisiones = Math.max(0, (pass ? cents : Math.round)(Number(input.suveniresComisiones) || 0));
  const disponible = Math.max(0, cents(recursoIntervencion - valorImprevisto - suveniresComisiones));

  const numeroMeses = Math.max(1, Math.round(Number(input.numeroMeses) || 1));
  const mesOperativo = cents(disponible / numeroMeses);
  const imprevistoMes = cents(valorImprevisto / numeroMeses);
  const recursoTotalMesConImprevisto = cents((disponible + valorImprevisto) / numeroMeses);

  const horasMesOperativa = pass ? pass.hours / numeroMeses : Math.max(
    0,
    Number(input.horasMesOperativa) || 0,
  );
  const horasAdministrativasMes = Math.max(
    0,
    Number(input.horasAdministrativasMes) || 0,
  );
  const totalHorasOperativas = pass?.hours ?? Math.round(numeroMeses * horasMesOperativa * 10000) / 10000;

  const valorMaximoHora = totalHorasOperativas > 0 ? Math.floor(disponible / totalHorasOperativas) : 0;
  const valorHoraPromedioConImprevisto = totalHorasOperativas > 0 ? Math.round(
    (disponible + valorImprevisto) / totalHorasOperativas,
  ) : 0;

  return {
    valorAntesIva,
    ivaPct,
    valorIva,
    valorTotalContrato,
    retencionPct,
    valorRetencion,
    totalIvaRetencion,
    utilidadPct,
    valorUtilidad,
    gastoAdminPct,
    valorGastoAdmin,
    recursoIntervencion,
    imprevistoPct,
    valorImprevisto,
    suveniresComisiones,
    disponible,
    numeroMeses,
    mesOperativo,
    imprevistoMes,
    recursoTotalMesConImprevisto,
    horasMesOperativa,
    horasAdministrativasMes,
    totalHorasOperativas,
    valorMaximoHora,
    valorHoraPromedioConImprevisto,
  };
}

/**
 * Official PDT templates from `GPS-FOR-003 CRONOGRAMA DE PROYECTO V003.xls`
 * and `GPS-FOR-011 GESTIÓN DE ACTIVIDADES.xlsx`.
 */
export const GPS_FOR_003_PDT_TEMPLATES = [
  {
    chapter: "ACTIVIDADES INICIALES (GPS-FOR-003)",
    requirement: "Diagnóstico y revisión inicial",
    title: "Diagnóstico inicial y planeación con el cliente",
    action: "Realización de planeación con el cliente y levantamiento de información previa (auditorías y accidentalidad).",
    deliverables: "PDT - Diagnóstico Inicial (GPS-FOR-003)",
    suggestedHours: 4,
    process: "SOLPROSIG / Todos los procesos",
  },
  {
    chapter: "4. CONTEXTO DE LA ORGANIZACIÓN (GPS-FOR-003)",
    requirement: "4.1 Conocimiento de la organización y de su contexto / 4.2 Partes interesadas",
    title: "Actualización de contexto organizacional y matriz de partes interesadas",
    action: "Actualizar contexto de la organización alineado a riesgos y oportunidades, y validar necesidades y expectativas de partes interesadas.",
    deliverables: "Contexto actualizado y Matriz de partes interesadas SST",
    suggestedHours: 8,
    process: "Todos los procesos",
  },
  {
    chapter: "4. CONTEXTO DE LA ORGANIZACIÓN (GPS-FOR-003)",
    requirement: "4.3 Alcance del SGSST / 4.4 Mapa de procesos y caracterizaciones",
    title: "Revisión de Manual SGI, Mapa de Procesos y Caracterizaciones",
    action: "Actualizar Mapa de procesos (incluyendo control documental transversal) y caracterizaciones por proceso conforme a ISO 45001 / Decreto 1072.",
    deliverables: "Manual SGI, Mapa de procesos y Caracterizaciones actualizadas",
    suggestedHours: 8,
    process: "Gerencial / Gestión Integral",
  },
  {
    chapter: "5. LIDERAZGO (GPS-FOR-003)",
    requirement: "5.1 Liderazgo y compromiso / 5.2 Política SST / 5.3 Roles RUC / 5.4 Participación",
    title: "Rendición de cuentas, Política SST, Presupuesto y Comités (COPASST / CCL / PESV)",
    action: "Alinear política, objetivos e indicadores de proceso; revisar presupuesto SST, perfiles de cargo y actas de comités legales.",
    deliverables: "Política actualizada, Matriz estratégica, Presupuesto SST y Actas de comités",
    suggestedHours: 12,
    process: "Gerencial / Gestión Humana / Todos los procesos",
  },
  {
    chapter: "6. PLANIFICACIÓN (GPS-FOR-003)",
    requirement: "6.1.1 Riesgos y oportunidades / 6.1.2 Matriz IPER / 6.2 Objetivos SST",
    title: "Actualización de Matriz IPER por centro de trabajo, Gestión del Cambio y Objetivos",
    action: "Revisar procedimiento e identificación de peligros (IPER) por sedes, riesgos viales y alinear objetivos con matriz de indicadores.",
    deliverables: "Matrices de peligro actualizadas por centro de trabajo y Matriz de indicadores",
    suggestedHours: 20,
    process: "Gestión Integral / Todos los procesos",
  },
  {
    chapter: "7. APOYO (GPS-FOR-003)",
    requirement: "7.2 Competencia / 7.4 Comunicación / 7.5 Información documentada",
    title: "Gestión documental en Talento Humano, Matriz de Comunicaciones y Listado Maestro",
    action: "Revisar perfiles de cargo, inducción/reinducción, exámenes ocupacionales, plan de capacitación, matriz de comunicaciones y control documental.",
    deliverables: "Registros de Gestión Humana, Matriz de comunicaciones y Listado maestro Decreto 1072",
    suggestedHours: 12,
    process: "Gestión Humana / Gestión Integral",
  },
  {
    chapter: "8. CONTROL OPERACIONAL (GPS-FOR-003)",
    requirement: "8.1 Control operacional / 8.1.4 Compras y contratistas / 8.2 Emergencias",
    title: "Controles operacionales, Requisitos HSE de proveedores/contratistas y Plan de Emergencias",
    action: "Verificar procedimientos operativos, inspecciones, entrega de EPP, evaluación SST de proveedores/contratistas, plan de emergencias y simulacros.",
    deliverables: "Evidencia de controles operacionales, evaluación de contratistas y Plan de emergencia",
    suggestedHours: 16,
    process: "Gestión Integral / Gestión de Compras / Servicio",
  },
  {
    chapter: "9. EVALUACIÓN DEL DESEMPEÑO (GPS-FOR-003)",
    requirement: "9.1 Indicadores de gestión / 9.2 Auditoría interna / 9.3 Revisión por la dirección",
    title: "Medición de indicadores, Auditoría interna y Revisión por la Alta Dirección",
    action: "Analizar indicadores de procesos, acompañar auditoría interna, levantar planes de mejora y elaborar informe de revisión por la dirección.",
    deliverables: "Indicadores medidos, Planes de mejoramiento de auditoría e Informe de revisión gerencial",
    suggestedHours: 13,
    process: "Gerencial / Todos los procesos",
  },
  {
    chapter: "10. MEJORA (GPS-FOR-003)",
    requirement: "10.1 Acciones correctivas / 10.2 Investigación de incidentes AT / 10.3 Mejora continua",
    title: "Seguimiento a investigaciones de AT, cierre de acciones correctivas (SAM) y mejora continua",
    action: "Asegurar documentación y estadísticas de accidentalidad, verificar planes de acción de AT y cerrar solicitudes de acción de mejora (SAM).",
    deliverables: "Procedimientos actualizados, estadísticas al día y registros SAM cerrados",
    suggestedHours: 12,
    process: "Gestión Integral / Todos los procesos",
  },
  {
    chapter: "GESTIÓN DE ACTIVIDADES (GPS-FOR-011)",
    requirement: "Fase 1 · Diagnóstico Integral (ISO 9001 / ISO 14001 / ISO 45001 / Decreto 1072)",
    title: "Diagnóstico Integral — Revisión documental y validación en campo",
    action: "Validación de la conformidad de los procesos de la empresa frente a requisitos normativos, sistema de gestión y marco legal aplicable.",
    deliverables: "Diagnóstico integral validado por proceso (GPS-FOR-011)",
    suggestedHours: 14,
    process: "Todos los procesos participantes",
  },
  {
    chapter: "GESTIÓN DE ACTIVIDADES (GPS-FOR-011)",
    requirement: "Fase 2 · Elaboración de Informe Técnico",
    title: "Elaboración de informe de hallazgos y propuesta de plan de trabajo",
    action: "Consolidación de hallazgos estructurados por norma y proceso: aspectos positivos, hallazgos de preocupación, conclusiones y recomendaciones priorizadas.",
    deliverables: "Informe técnico de diagnóstico y propuesta de PDT (GPS-FOR-011)",
    suggestedHours: 4,
    process: "Consultoría Técnica SOLPROSIG",
  },
  {
    chapter: "GESTIÓN DE ACTIVIDADES (GPS-FOR-011)",
    requirement: "Fase 3 · Socialización de Informes",
    title: "Reunión de socialización de hallazgos con Alta Dirección y líderes",
    action: "Presentación formal de resultados del diagnóstico para toma de decisiones y aprobación del plan de acción.",
    deliverables: "Acta de socialización y firma de aprobación del cliente (GPS-FOR-001 / GPS-FOR-011)",
    suggestedHours: 2,
    process: "Alta Dirección y Líderes de Proceso",
  },
] as const;

/**
 * 14 delay/obstacle categories from `GPS-FOR-005 INFORME DE AVANCE PROYECTO V003.xlsx` (`S41:S54`).
 */
export const GPS_FOR_005_DELAY_CAUSES = [
  "Disponibilidad del personal",
  "Competencia",
  "Gestión inoportuna",
  "Asignación de recursos",
  "Tiempo restringido",
  "Resultados de auditoría",
  "Control documental",
  "Desorganización",
  "Requisitos legales",
  "Requisitos técnicos",
  "Certificados vencidos",
  "Alta accidentalidad",
  "Criticidad de las tareas",
  "Otros",
] as const;

/**
 * Exact `TARIFAS` sheet from `GPS-FOR-009 CONTROL DE PROYECTOS 002.xlsb` (Rows 3-8):
 * Converts a client hourly billing rate (`valorAntesIva`) into net consultant intervention ceiling (`recursoIntervencion`)
 * using Retención 11,8%, Utilidad 20%, Gasto Administrativo 25%.
 */
export interface GpsFor009ProfileTariffRow {
  perfil: string;
  valorAntesIva: number;
  retencionPct: number;
  retencion: number;
  totalIvaRetencion: number;
  utilidadPct: number;
  utilidad: number;
  gastoAdminPct: number;
  gastoAdministrativo: number;
  recursoIntervencion: number;
}

export function calculateGpsFor009ProfileTariff(
  perfil: string,
  valorAntesIva: number,
  retencionPct = 11.8,
  utilidadPct = 20,
  gastoAdminPct = 25,
): GpsFor009ProfileTariffRow {
  const base = Math.max(0, Math.round(Number(valorAntesIva) || 0));
  const retencion = Math.round(base * (retencionPct / 100));
  const totalIvaRetencion = Math.max(0, base - retencion);
  const utilidad = Math.round(totalIvaRetencion * (utilidadPct / 100));
  const gastoAdministrativo = Math.round(totalIvaRetencion * (gastoAdminPct / 100));
  const recursoIntervencion = Math.max(
    0,
    totalIvaRetencion - utilidad - gastoAdministrativo,
  );
  return {
    perfil,
    valorAntesIva: base,
    retencionPct,
    retencion,
    totalIvaRetencion,
    utilidadPct,
    utilidad,
    gastoAdminPct,
    gastoAdministrativo,
    recursoIntervencion,
  };
}

export const GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS: GpsFor009ProfileTariffRow[] = [
  calculateGpsFor009ProfileTariff("BÁSICO", 46000, 11.8, 20, 25),       // Recurso Intervención: $22.315
  calculateGpsFor009ProfileTariff("INTERMEDIO", 58100, 11.8, 20, 25),   // Recurso Intervención: $28.184
  calculateGpsFor009ProfileTariff("AVANZADO", 66000, 11.8, 20, 25),     // Recurso Intervención: $32.017
  calculateGpsFor009ProfileTariff("ESPECIALISTA / LÍDER", 79184, 11.8, 20, 25), // Recurso Intervención: $38.412
];

/**
 * `CARACTERÍSTICA DE LA OFERTA` structure from `GPS-FOR-009` (Rows 10-15).
 */
export interface GpsFor009OfferCharacteristic {
  description: string;
  monthlyQuantity: number;
  evidence: string;
  totalQuantity: number;
  observation: string;
}

export const GPS_FOR_009_OFFER_CHARACTERISTICS_DEFAULT: GpsFor009OfferCharacteristic[] = [
  {
    description: "Visitas mensuales Consultor / Acompañamiento técnico",
    monthlyQuantity: 1,
    evidence: "Acta de visita (GPS-FOR-001) · PDT Actualizado (GPS-FOR-003) · Informe de avance (GPS-FOR-005)",
    totalQuantity: 1,
    observation: "Ejecución continua según cronograma acordado",
  },
  {
    description: "Visitas mensuales de seguimiento / Mesa técnica",
    monthlyQuantity: 1,
    evidence: "Acta de visita (GPS-FOR-001) / Correo de seguimiento",
    totalQuantity: 1,
    observation: "Verificación de cumplimiento del PDT por Coordinación",
  },
  {
    description: "Seguimiento Dirección de Proyectos (DP)",
    monthlyQuantity: 1,
    evidence: "Acta de visita (GPS-FOR-001) e Informe de Avance (GPS-FOR-005)",
    totalQuantity: 1,
    observation: "Revisión gerencial con el cliente",
  },
  {
    description: "Capacitaciones ofertadas en el período",
    monthlyQuantity: 1,
    evidence: "Soporte de asistencia del cliente y evaluación",
    totalQuantity: 1,
    observation: "A solicitud del cliente según necesidades del PDT",
  },
];

/**
 * `ÍTEM A: INFORMACIÓN PREVIA` structure from `GPS-FOR-003 CRONOGRAMA DE PROYECTO V003.xls`
 * Sheet `INFORMACIÓN PREVIA` (Rows 4-19) — clean neutral structure ready for any client.
 */
export interface GpsFor003PreviaItem {
  criterio: "ULTIMA AUDITORIA INTERNA" | "ULTIMA AUDITORIA EXTERNA" | "ACCIDENTALIDAD";
  revision: string;
  comentario: string;
  accionesCuidado: string[];
  observaciones: string[];
}

export const GPS_FOR_003_INFORMACION_PREVIA_DEFAULT: GpsFor003PreviaItem[] = [
  {
    criterio: "ULTIMA AUDITORIA INTERNA",
    revision: "DECRETO 1072, RUC",
    comentario: "Registrar fecha y hallazgos / no conformidades de la última auditoría interna del cliente.",
    accionesCuidado: [
      "Verificar cobertura de matriz de identificación de peligros y valoración de riesgos en todos los centros de trabajo.",
      "Verificar estado de controles operacionales, mantenimiento e inducción/reinducción SST.",
    ],
    observaciones: [
      "Actualizar matriz IPER y planes de acción derivados de auditoría interna.",
    ],
  },
  {
    criterio: "ULTIMA AUDITORIA EXTERNA",
    revision: "ISO 45001, DECRETO 1072, RUC",
    comentario: "Registrar no conformidades mayores/menores y observaciones de la última auditoría externa o ente certificador.",
    accionesCuidado: [
      "Verificar cierre de hallazgos previos, matriz de requisitos legales y controles SST para contratistas/proveedores.",
    ],
    observaciones: [
      "Actualizar matriz legal SST, matrices IPER y responsabilidades SST en perfiles.",
    ],
  },
  {
    criterio: "ACCIDENTALIDAD",
    revision: "Centros de trabajo o sedes incluidos en el alcance",
    comentario: "Registrar eventos de accidentalidad del período, causas principales y días perdidos.",
    accionesCuidado: [
      "Identificar mecanismos recurrentes de accidente y cargos o áreas críticas.",
    ],
    observaciones: [
      "Realizar revisión de investigaciones de AT y validar eficacia de las medidas de intervención.",
    ],
  },
];

/**
 * All 28 exact rows from `GPS-FOR-003 CRONOGRAMA DE PROYECTO V003.xls` Sheet `CRONOGRAMA` (Rows 12-46),
 * totaling exactly 187 programmed hours (`PROG = 187`).
 */
export interface GpsFor003ExactRowTemplate {
  chapter: string;
  requirement: string;
  comment: string;
  action: string;
  suggestedHours: number;
  process: string;
  deliverables: string;
}

export const GPS_FOR_003_FULL_28_PDT_ITEMS: GpsFor003ExactRowTemplate[] = [
  {
    chapter: "4. CONTEXTO DE LA ORGANIZACIÓN",
    requirement: "4.1 Conocimiento de la organización y de su contexto",
    comment: "Actualizar contexto para la vigencia actual con participación de líderes de proceso y alineación a riesgos y oportunidades.",
    action: "1. Actualizar contexto de la organización, incluir participación de los líderes de procesos y alinear a los riesgos principales.",
    suggestedHours: 8,
    process: "TODOS LOS PROCESOS",
    deliverables: "Contexto actualizado con requisitos SST",
  },
  {
    chapter: "4. CONTEXTO DE LA ORGANIZACIÓN",
    requirement: "4.2 Comprensión de las necesidades y expectativas de las partes interesadas",
    comment: "Validar seguimiento a necesidades y expectativas de partes interesadas y revisar instructivo de identificación.",
    action: "2. Actualizar matriz de partes interesadas y realizar seguimiento a las acciones para gestionar requisitos y expectativas.",
    suggestedHours: 4,
    process: "TODOS LOS PROCESOS",
    deliverables: "Matriz de partes interesadas SST",
  },
  {
    chapter: "4. CONTEXTO DE LA ORGANIZACIÓN",
    requirement: "4.3 Determinación del alcance del sistema de gestión de la SST",
    comment: "Revisar manual integral del sistema asegurando que el alcance incluya todos los límites y proyectos.",
    action: "Revisar y actualizar el manual del SGI asegurando cumplimiento de ISO 45001 e ISO 39001.",
    suggestedHours: 8,
    process: "GERENCIAL, GESTIÓN INTEGRAL",
    deliverables: "Manual del SGI actualizado",
  },
  {
    chapter: "4. CONTEXTO DE LA ORGANIZACIÓN",
    requirement: "4.4 Sistema de gestión de la SST",
    comment: "Mapa de procesos y caracterización por procesos.",
    action: "Actualizar Mapa de procesos (incluir control documental transversal) y actualizar caracterizaciones por proceso.",
    suggestedHours: 4,
    process: "TODOS LOS PROCESOS",
    deliverables: "Mapa de procesos y Caracterizaciones de proceso",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.1 Liderazgo y compromiso (Rendición de cuentas)",
    comment: "Comités trimestrales y rendición de cuentas semestral.",
    action: "Acompañar en el ejercicio de rendición de cuentas y diseño del modelo de presentación.",
    suggestedHours: 8,
    process: "TODOS LOS PROCESOS",
    deliverables: "Procedimiento de rendición de cuentas y Acta de rendición revisada",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.1 Liderazgo y compromiso (Alineación estratégica)",
    comment: "Alineación de objetivos y metas estratégicas con política y matriz de indicadores.",
    action: "Revisar alineación política, objetivos e indicadores de proceso, socializar a líderes y seguimiento.",
    suggestedHours: 4,
    process: "GERENCIAL, GESTIÓN INTEGRAL",
    deliverables: "Matriz estratégica",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.1 Liderazgo y compromiso (Presupuesto SST)",
    comment: "Presupuesto establecido y actualizado.",
    action: "Revisar documento del presupuesto para la vigencia actual.",
    suggestedHours: 1,
    process: "GERENCIAL, GESTIÓN INTEGRAL",
    deliverables: "Presupuesto SST vigente",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.1 Liderazgo y compromiso (Comités COPASST, CCL, Seguridad Vial)",
    comment: "Adecuar actas operativas y gerenciales evidenciando liderazgo y apoyo de la alta dirección.",
    action: "Revisar objetivos, reactivar comités trimestrales con gerencia y revisar registros de comités legales (COPASST, Convivencia laboral, Seguridad vial).",
    suggestedHours: 2,
    process: "GERENCIAL, GESTIÓN INTEGRAL",
    deliverables: "Registros de actas de reuniones de comités y agenda de reuniones",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.2 Política SST",
    comment: "Política integral vigente.",
    action: "Actualizar política, asegurar publicación y divulgación.",
    suggestedHours: 1,
    process: "TODOS LOS PROCESOS",
    deliverables: "Política actualizada y revisada",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.3 Roles, responsabilidades y autoridades / 2.3 Guía RUC",
    comment: "Organigrama, perfiles de cargo con responsabilidades SGI, matriz de responsabilidades.",
    action: "Revisar organización documental del proceso de Gestión Humana (hojas de vida, perfiles, inducción/reinducción, exámenes ocupacionales, capacitación, desempeño).",
    suggestedHours: 8,
    process: "GESTIÓN HUMANA",
    deliverables: "Registros del proceso de Gestión Humana",
  },
  {
    chapter: "5. LIDERAZGO",
    requirement: "5.4 Consulta y participación de los trabajadores",
    comment: "Procedimiento para la motivación, participación y consulta.",
    action: "Asegurar el cumplimiento del procedimiento y de la matriz de motivación, participación y consulta SST.",
    suggestedHours: 4,
    process: "TODOS LOS PROCESOS",
    deliverables: "Evidencias de cumplimiento Matriz de comunicación, participación y consulta",
  },
  {
    chapter: "6. PLANIFICACIÓN",
    requirement: "6.1.1 Acciones para abordar riesgos y oportunidades / 6.1.4 Planificación",
    comment: "Matriz de riesgos y oportunidades de procesos contemplando contexto SST y salud pública.",
    action: "Revisar y actualizar matriz de riesgos y oportunidades con base en el contexto y realizar seguimiento a riesgos materializados.",
    suggestedHours: 8,
    process: "TODOS LOS PROCESOS",
    deliverables: "Matriz de riesgos y oportunidades SST actualizada con seguimientos",
  },
  {
    chapter: "6. PLANIFICACIÓN",
    requirement: "6.1.1 Gestión del cambio legal e infraestructura",
    comment: "Procedimiento y formato de gestión del cambio.",
    action: "Documentar cambios de tipo legal y cambios asociados a nuevas infraestructuras / estructuras de almacenamiento.",
    suggestedHours: 4,
    process: "GESTIÓN INTEGRAL, GESTIÓN DE COMPRAS, CEDI",
    deliverables: "Registros de gestión del cambio",
  },
  {
    chapter: "6. PLANIFICACIÓN",
    requirement: "6.1.2 Identificación de Peligros - ISO 45001 (IPER)",
    comment: "Incluir todos los centros de trabajo y desplazamientos misionales.",
    action: "Revisar procedimiento de IPER, actualizar matriz IPER por centros de trabajo/sedes y actualizar matriz de riesgos viales.",
    suggestedHours: 20,
    process: "GESTIÓN INTEGRAL",
    deliverables: "Matrices de peligro actualizadas por centro de trabajo",
  },
  {
    chapter: "6. PLANIFICACIÓN",
    requirement: "6.2 Objetivos de la SST y planificación para lograrlos",
    comment: "Alineación con matriz de indicadores.",
    action: "Alinear Objetivos SST con matriz estratégica y de indicadores.",
    suggestedHours: 1,
    process: "GERENCIAL, GESTIÓN INTEGRAL",
    deliverables: "Matriz de indicadores actualizados y medidos",
  },
  {
    chapter: "7. APOYO",
    requirement: "7.1 Recursos",
    comment: "Asignación de recursos para mantenimiento y mejora del SGSST.",
    action: "Validar cómo se destinan y ejecutan los recursos para el mantenimiento y mejora del SGSST.",
    suggestedHours: 1,
    process: "GERENCIAL, GESTIÓN INTEGRAL",
    deliverables: "Presupuesto SST ejecutado",
  },
  {
    chapter: "7. APOYO",
    requirement: "7.2 Competencia / 7.3 Toma de conciencia",
    comment: "Validación con Gestión Humana y mecanismos de comunicación.",
    action: "Revisar organización documental de Gestión Humana (perfiles, inducción, exámenes ocupacionales, plan de capacitación y evaluación de desempeño).",
    suggestedHours: 8,
    process: "GESTIÓN HUMANA",
    deliverables: "Registros del proceso de competencia y toma de conciencia",
  },
  {
    chapter: "7. APOYO",
    requirement: "7.4 Comunicación",
    comment: "Comunicación de responsabilidades y autoridades a los roles de la organización.",
    action: "Revisar y actualizar matriz de comunicaciones y validar su aplicación y registros.",
    suggestedHours: 4,
    process: "GESTIÓN HUMANA",
    deliverables: "Matriz de comunicaciones actualizada y evidencias de aplicación",
  },
  {
    chapter: "7. APOYO",
    requirement: "7.5 Información documentada",
    comment: "Procedimiento de control documental, listado maestro, distribución y respaldos.",
    action: "Revisar la gestión y control documental por proceso asegurando uso de versión vigente y retención según Decreto 1072.",
    suggestedHours: 8,
    process: "GESTIÓN INTEGRAL",
    deliverables: "Listado maestro de documentos actualizado de acuerdo con el Decreto 1072",
  },
  {
    chapter: "8. CONTROL OPERACIONAL",
    requirement: "8.1 Planificación y Control Operacional",
    comment: "Revisión integral de controles operacionales y programas de gestión.",
    action: "Revisar controles operacionales (procedimientos, inspecciones, medicina preventiva, EMO, rehabilitación, PVE, higiene, mantenimiento, orden y aseo, EPP, riesgo químico, ambiental, plan anual, seguridad social, reglamento, COPASST, CCL, PESV).",
    suggestedHours: 8,
    process: "GESTIÓN INTEGRAL, GESTIÓN DEL SERVICIO",
    deliverables: "Evidencia de controles operacionales y Matriz de peligros actualizada",
  },
  {
    chapter: "8. CONTROL OPERACIONAL",
    requirement: "8.1.2 Eliminar peligros y reducir riesgos para la SST",
    comment: "Jerarquía de controles y programas de inspección.",
    action: "Validar adopción de medidas de intervención y ejecución de programas de inspecciones.",
    suggestedHours: 4,
    process: "GESTIÓN INTEGRAL, GESTIÓN DEL SERVICIO",
    deliverables: "Validación de la adopción de medidas y programas de inspecciones",
  },
  {
    chapter: "8. CONTROL OPERACIONAL",
    requirement: "8.1.2 Requisitos legales",
    comment: "Actualización normativa SST.",
    action: "Revisar y actualizar matriz de requisitos legales, revisar cambios normativos y validar cumplimiento.",
    suggestedHours: 8,
    process: "GESTIÓN INTEGRAL",
    deliverables: "Matriz de requisitos legales actualizada",
  },
  {
    chapter: "8. CONTROL OPERACIONAL",
    requirement: "8.1.3 Gestión del cambio operacional",
    comment: "Cambios legales y de infraestructura.",
    action: "Documentar cambios legales y de infraestructura y validar gestiones del cambio.",
    suggestedHours: 4,
    process: "GESTIÓN INTEGRAL, GESTIÓN DE COMPRAS, CEDI",
    deliverables: "Gestiones del cambio documentadas",
  },
  {
    chapter: "8. CONTROL OPERACIONAL",
    requirement: "8.1.4 Compras y 8.1.4.2 Contratistas",
    comment: "Control de compras de productos y servicios y requisitos HSE de contratistas.",
    action: "Revisión exhaustiva del proceso de compras, selección, evaluación y reevaluación de proveedores críticos y requisitos HSE de contratistas.",
    suggestedHours: 8,
    process: "GESTIÓN DE COMPRAS",
    deliverables: "Documentación y registros del proceso de compras y contratistas al día",
  },
  {
    chapter: "8. CONTROL OPERACIONAL",
    requirement: "8.2 Preparación y Respuesta ante Emergencia",
    comment: "Plan de emergencia, brigadas y simulacros.",
    action: "Revisión de plan de emergencia y simulacros por centro de trabajo (registros de planeación e informes de ejecución).",
    suggestedHours: 8,
    process: "GESTIÓN INTEGRAL, GESTIÓN DEL SERVICIO",
    deliverables: "Plan de emergencia actualizado y evidencias de ejecución de simulacros",
  },
  {
    chapter: "9. EVALUACIÓN DEL DESEMPEÑO",
    requirement: "9.1 Indicadores de gestión · 9.2 Auditoría interna · 9.3 Revisión por la dirección",
    comment: "Medición de indicadores, auditoría interna y revisión gerencial.",
    action: "Revisar medición y análisis de indicadores, acompañar auditoría interna y planes de mejoramiento, y revisar informe de revisión por la dirección.",
    suggestedHours: 13,
    process: "TODOS LOS PROCESOS / GERENCIAL",
    deliverables: "Indicadores actualizados, Planes de mejora e Informe de revisión gerencial",
  },
  {
    chapter: "10. MEJORA",
    requirement: "10.1 Generalidades · 10.2 Incidentes y acciones correctivas · 10.3 Mejora continua",
    comment: "Acciones correctivas (SAM), investigaciones de AT y oportunidades de mejora.",
    action: "Revisar procedimiento de acciones correctivas y auditorías, cerrar SAM en curso, verificar investigaciones de AT y estadísticas de accidentalidad.",
    suggestedHours: 14,
    process: "TODOS LOS PROCESOS / GESTIÓN INTEGRAL",
    deliverables: "Procedimientos actualizados, Registros SAM cerrados y estadísticas AT al día",
  },
  {
    chapter: "ACTIVIDADES INICIALES",
    requirement: "Diagnóstico, planeación con el cliente y seguimiento del PDT",
    comment: "Actividades transversales SOLPROSIG (4h diagnóstico + 8h revisión avances + 2h seguimiento PDT).",
    action: "Realización de planeación con el cliente, revisión de avances de procesos y seguimiento a la ejecución del plan de trabajo aprobado.",
    suggestedHours: 14,
    process: "SOLPROSIG",
    deliverables: "PDT Diagnóstico Inicial · Actas de Servicio (GPS-FOR-001) · Actas de seguimiento",
  },
];

/**
 * All 5 exact rows from `GPS-FOR-011 GESTIÓN DE ACTIVIDADES.xlsx` Sheet `GPS-FOR-011` (Rows 10-14),
 * totaling 20 programmed hours (`PROG = 20`, `EJE`, `PENDIENTES = PROG - EJE`, `% Cumplimiento = EJE / PROG`).
 */
export const GPS_FOR_011_EXACT_5_ACTIVITIES: GpsFor003ExactRowTemplate[] = [
  {
    chapter: "DIAGNÓSTICO INTEGRAL (GPS-FOR-011)",
    requirement: "Acción 1 · Revisión inicial del sistema de gestión (Parte I)",
    comment: "Validación de la conformidad de los procesos de la empresa conforme a los requisitos de las normas ISO 9001:2015, ISO 14001 e ISO 45001, sistema de gestión y marco legal aplicable.",
    action: "1. Revisión inicial del sistema de gestión",
    suggestedHours: 5,
    process: "Todos los procesos participantes",
    deliverables: "Ficha de revisión por proceso - Etapa 1 (GPS-FOR-011)",
  },
  {
    chapter: "DIAGNÓSTICO INTEGRAL (GPS-FOR-011)",
    requirement: "Acción 2 · Revisión inicial del sistema de gestión (Parte II)",
    comment: "Validación documental y por proceso de requisitos normativos ISO 9001 / 14001 / 45001 y Decreto 1072.",
    action: "2. Revisión inicial del sistema de gestión",
    suggestedHours: 5,
    process: "Todos los procesos participantes",
    deliverables: "Ficha de revisión por proceso - Etapa 2 (GPS-FOR-011)",
  },
  {
    chapter: "DIAGNÓSTICO INTEGRAL (GPS-FOR-011)",
    requirement: "Acción 3 · Visita de validación en campo",
    comment: "Verificación in situ de controles operacionales y aplicación por proceso.",
    action: "3. Visita de validación en campo",
    suggestedHours: 4,
    process: "Procesos operativos y misionales",
    deliverables: "Acta de visita de validación en campo (GPS-FOR-001 / GPS-FOR-011)",
  },
  {
    chapter: "ELABORACIÓN DE INFORME (GPS-FOR-011)",
    requirement: "Acción 4 · Elaboración de informe y propuesta de plan de trabajo",
    comment: "Consolidación de los hallazgos del diagnóstico, estructurados por norma y proceso, identificando aspectos positivos, hallazgos de preocupación y oportunidades de mejora, con conclusiones técnicas y recomendaciones priorizadas (No es un informe de auditoría).",
    action: "4. Elaboración de informe y propuesta de plan de trabajo",
    suggestedHours: 4,
    process: "Consultoría Técnica SOLPROSIG",
    deliverables: "Informe Técnico de Diagnóstico y Propuesta de Plan de Trabajo (GPS-FOR-011)",
  },
  {
    chapter: "SOCIALIZACIÓN DE INFORMES (GPS-FOR-011)",
    requirement: "Acción 5 · Reunión virtual de socialización de hallazgos",
    comment: "Presentación formal de los resultados del diagnóstico a la alta dirección, líderes de proceso y clientes, con el propósito de facilitar la toma de decisiones y el diseño del plan de acción para la mejora del Sistema de Gestión.",
    action: "5. Reunión virtual de socialización de hallazgos",
    suggestedHours: 2,
    process: "Alta Dirección, Líderes de Proceso y Cliente",
    deliverables: "Presentación socializada y Aprobación del Cliente / Proyectos (GPS-FOR-011)",
  },
];

export interface Gps003PreviaFormState {
  audInternaRev: string;
  audInternaCom: string;
  audInternaAcc: string;
  audExternaRev: string;
  audExternaCom: string;
  audExternaAcc: string;
  accidCentros: string;
  accidEventos: string;
  accidDetalle: string;
}

export function projectPriorInformation(data: TechnicalWorkspace) {
  if (data.projectData?.priorInformation) return { doc: null, state: { ...data.projectData.priorInformation } };
  const previous = parseGps003PreviaFromDocuments(data.documents);
  return previous.doc ? previous : { doc: null, state: Object.fromEntries(Object.keys(defaultGps003PreviaState()).map((key) => [key, ""])) as unknown as Gps003PreviaFormState };
}
export function projectOfferCharacteristics(data: TechnicalWorkspace) {
  if (data.projectData?.offer) return { doc: null, rows: data.projectData.offer.map((row) => ({ ...row })) };
  const previous = parseGps009OfferFromDocuments(data.documents);
  return previous.doc ? previous : { doc: null, rows: previous.rows.map((r) => ({ ...r, monthlyQuantity: 0, totalQuantity: 0, observation: "" })) };
}

export function firstActivityFromQuote(data: TechnicalWorkspace) {
  const source = data.core.sourceTechnical;
  if (data.activities.length || !source) return null;
  const join = (items: string[]) => (items ?? []).map(value => value.trim()).filter(Boolean).join(" · ");
  return {
    task: source.title.trim().slice(0, 200),
    hours: source.hours && source.hours > 0 ? String(source.hours) : "",
    requirement: join(source.requirements),
    action: source.methodology.trim() || source.objective.trim(),
    deliverables: join(source.deliverables),
  };
}

// Solo se ofrecen cantidades que no figuran ya en el mes ni en otros períodos.
export function pendingQuoteExpenses(data: TechnicalWorkspace, month: string, current: { label: string; quantity: number; amount: number }[]) {
  const recorded = [...current, ...data.periods.flatMap(period => period.month === month ? [] : period.expenseLines ?? [])];
  const key = (label: string) => label.trim().toLocaleLowerCase("es-CO").replace(/\s+/g, " ");
  const used = new Map<string, number>();
  for (const line of recorded) {
    const name = key(line.label);
    used.set(name, (used.get(name) ?? 0) + line.quantity);
  }
  return (data.core.sourceTechnical?.operatingItems ?? []).flatMap(item => {
    if (item.kind === "personal") return [];
    const name = key(item.description);
    const previous = used.get(name) ?? 0;
    used.set(name, Math.max(0, previous - item.quantity));
    const quantity = item.quantity - previous;
    return quantity > 0 ? [{ label: item.description, quantity, amount: item.unitCost }] : [];
  });
}

export type PlanSuggestion = {
  key: string;
  task: string;
  requirement: string;
  finding: string;
  recommendations: string;
  deliverables: string;
  fromOffer: boolean;
};

/** Preserve each source row, including two actions with identical wording. */
export function technicalPlanSuggestions(data: TechnicalWorkspace): PlanSuggestion[] {
  const p = projectPriorInformation(data).state;
  const details = data.projectData?.priorInformation;
  const diagnostics = [
    { criterion: "Auditoría interna", review: p.audInternaRev, finding: p.audInternaCom, action: p.audInternaAcc, notes: details?.internalNotes },
    { criterion: "Auditoría externa", review: p.audExternaRev, finding: p.audExternaCom, action: p.audExternaAcc, notes: details?.externalNotes },
    { criterion: "Accidentalidad", review: p.accidCentros, finding: p.accidEventos, action: p.accidDetalle, notes: details?.accidentNotes },
    ...(details?.additionalRows ?? []),
  ];
  const offer = projectOfferCharacteristics(data);
  const rows = data.projectData?.offer ?? (offer.doc ? offer.rows : []);
  return [
    ...diagnostics.map((row, i) => ({
      key: "diagnosis:" + i,
      task: row.action.trim(),
      requirement: ["Diagnóstico 003", row.criterion, row.review].filter(Boolean).join(" · "),
      finding: row.finding,
      recommendations: row.notes || "",
      deliverables: "",
      fromOffer: false,
    })),
    ...rows.map((row, i) => ({
      key: "offer:" + i,
      task: row.description.trim(),
      requirement: "Oferta 009 · " + row.description,
      finding: "",
      recommendations: row.observation,
      deliverables: row.evidence,
      fromOffer: true,
    })),
  ].filter((row) => row.task);
}

export const GPS_003_PREVIA_DOC_PREFIX = "GPS-FOR-003 · ÍTEM A:";
export const GPS_009_OFFER_DOC_PREFIX = "GPS-FOR-009 · Característica de la Oferta";

export function defaultGps003PreviaState(): Gps003PreviaFormState {
  return {
    audInternaRev: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[0].revision,
    audInternaCom: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[0].comentario,
    audInternaAcc: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[0].accionesCuidado.join("\n• "),
    audExternaRev: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[1].revision,
    audExternaCom: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[1].comentario,
    audExternaAcc: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[1].accionesCuidado.join("\n• "),
    accidCentros: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[2].revision,
    accidEventos: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[2].comentario,
    accidDetalle: GPS_FOR_003_INFORMACION_PREVIA_DEFAULT[2].accionesCuidado.join("\n• "),
  };
}

export function serializeGps003PreviaText(state: Gps003PreviaFormState): {
  summary: string;
  results: string;
} {
  return {
    summary: [
      "ÍTEM A: INFORMACIÓN PREVIA (HOJA 1 · GPS-FOR-003 V003)",
      `[AUD_INT_REV]: ${state.audInternaRev.replace(/\r?\n/g, " ")}`,
      `[AUD_INT_COM]: ${state.audInternaCom.replace(/\r?\n/g, " ")}`,
      `[AUD_EXT_REV]: ${state.audExternaRev.replace(/\r?\n/g, " ")}`,
      `[AUD_EXT_COM]: ${state.audExternaCom.replace(/\r?\n/g, " ")}`,
      `[ACCID_CEN]: ${state.accidCentros.replace(/\r?\n/g, " ")}`,
      `[ACCID_EVE]: ${state.accidEventos.replace(/\r?\n/g, " ")}`,
    ].join("\n"),
    results: [
      "[AUD_INT_ACC]:",
      state.audInternaAcc,
      "[AUD_EXT_ACC]:",
      state.audExternaAcc,
      "[ACCID_DET]:",
      state.accidDetalle,
      "[/PREVIA_END]",
      `[PREVIA_JSON]: ${JSON.stringify(state)}`,
    ].join("\n"),
  };
}

export function parseGps003PreviaFromDocuments(
  docs: TechnicalDocument[],
): { doc: TechnicalDocument | null; state: Gps003PreviaFormState } {
  const base = defaultGps003PreviaState();
  const matching = [...docs]
    .filter((d) => d.title.startsWith(GPS_003_PREVIA_DOC_PREFIX))
    .reverse()
    .sort((a, b) => b.version - a.version);
  const doc = matching[0] || null;
  if (!doc) return { doc: null, state: base };
  if (doc.officialFormData?.format === "GPS-FOR-003")
    return { doc, state: { ...doc.officialFormData.values } };

  const encoded = doc.results.match(/^\[PREVIA_JSON\]: (.+)$/m);
  if (encoded) {
    try {
      const saved = JSON.parse(encoded[1]);
      if (Object.keys(base).every((key) => typeof saved?.[key] === "string"))
        return { doc, state: saved as Gps003PreviaFormState };
    } catch { /* Older documents retain their readable fields below. */ }
  }

  const extractSingle = (tag: string, source: string, fallback: string) => {
    const match = source.match(new RegExp(`\\[${tag}\\]:[ \\t]*(.*)`));
    return match ? match[1].trim() : fallback;
  };
  const extractBlock = (
    startTag: string,
    endTag: string,
    source: string,
    fallback: string,
  ) => {
    const match = source.match(
      new RegExp(`\\[${startTag}\\]:[ \\t]*\\n([\\s\\S]*?)\\n\\[${endTag}\\]:?`),
    );
    return match ? match[1].trim() : fallback;
  };

  const legacySummary = doc.summary.match(/1\. ÚLTIMA AUDITORÍA INTERNA \((.*?)\): ([\s\S]*?)\n2\. ÚLTIMA AUDITORÍA EXTERNA \((.*?)\): ([\s\S]*?)\n3\. ACCIDENTALIDAD \((.*?)\): ([\s\S]*)$/);
  if (legacySummary) {
    [base.audInternaRev, base.audInternaCom, base.audExternaRev, base.audExternaCom, base.accidCentros, base.accidEventos] = legacySummary.slice(1);
    const blocks = doc.results.match(/AUDITORÍA INTERNA:\n• ([\s\S]*?)\n\nACCIONES DE CUIDADO — AUDITORÍA EXTERNA:\n• ([\s\S]*?)\n\nDETALLE DE ACCIDENTALIDAD Y CENTROS DE TRABAJO:\n• ([\s\S]*?)(?:\n\nRESUMEN PDT:|$)/);
    if (blocks) [base.audInternaAcc, base.audExternaAcc, base.accidDetalle] = blocks.slice(1);
  }
  return {
    doc,
    state: {
      audInternaRev: extractSingle("AUD_INT_REV", doc.summary, base.audInternaRev),
      audInternaCom: extractSingle("AUD_INT_COM", doc.summary, base.audInternaCom),
      audExternaRev: extractSingle("AUD_EXT_REV", doc.summary, base.audExternaRev),
      audExternaCom: extractSingle("AUD_EXT_COM", doc.summary, base.audExternaCom),
      accidCentros: extractSingle("ACCID_CEN", doc.summary, base.accidCentros),
      accidEventos: extractSingle("ACCID_EVE", doc.summary, base.accidEventos),
      audInternaAcc: extractBlock("AUD_INT_ACC", "AUD_EXT_ACC", doc.results, base.audInternaAcc),
      audExternaAcc: extractBlock("AUD_EXT_ACC", "ACCID_DET", doc.results, base.audExternaAcc),
      accidDetalle: extractBlock("ACCID_DET", "\\/PREVIA_END", doc.results, base.accidDetalle),
    },
  };
}

export function serializeGps009OfferRows(
  rows: GpsFor009OfferCharacteristic[],
): string {
  return JSON.stringify(rows);
}

export function parseGps009OfferFromDocuments(docs: TechnicalDocument[]): {
  doc: TechnicalDocument | null;
  rows: GpsFor009OfferCharacteristic[];
} {
  const matching = [...docs]
    .filter((d) => d.title.startsWith(GPS_009_OFFER_DOC_PREFIX))
    .reverse()
    .sort((a, b) => b.version - a.version);
  const doc = matching[0] || null;
  if (doc?.officialFormData?.format === "GPS-FOR-009")
    return { doc, rows: doc.officialFormData.rows.map((r) => ({ ...r })) };
  if (!doc || !doc.results.trim()) {
    return {
      doc: null,
      rows: GPS_FOR_009_OFFER_CHARACTERISTICS_DEFAULT.map((r) => ({ ...r })),
    };
  }
  const parsed: GpsFor009OfferCharacteristic[] = [];
  try {
    const saved = JSON.parse(doc.results);
    if (Array.isArray(saved) && saved.length > 0 && saved.every((r) =>
      typeof r.description === "string" && typeof r.evidence === "string" &&
      typeof r.observation === "string" && Number.isFinite(r.monthlyQuantity) &&
      r.monthlyQuantity >= 0 && Number.isFinite(r.totalQuantity) && r.totalQuantity >= 0))
      return { doc, rows: saved };
  } catch { /* Read the previous text representation for existing projects. */ }
  for (const line of doc.results.split(/\r?\n/)) {
    const parts = line.split(" | ").map((p) => p.trim());
    if (parts.length >= 4 && parts[0]) {
      parsed.push({
        description: parts[0],
        monthlyQuantity: Number(parts[1]) || 0,
        evidence: parts[2] || "",
        totalQuantity: Number(parts[3]) || 0,
        observation: parts[4] || "",
      });
    }
  }
  return {
    doc,
    rows:
      parsed.length > 0
        ? parsed
        : GPS_FOR_009_OFFER_CHARACTERISTICS_DEFAULT.map((r) => ({ ...r })),
  };
}
