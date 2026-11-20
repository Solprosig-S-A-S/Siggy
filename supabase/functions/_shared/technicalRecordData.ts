export type TechnicalRecordKind = "visit_record" | "weekly_report" | "progress_report";
export type TechnicalRecordValues = Record<string, string | number>;
export type TechnicalRecordRows = Record<string, TechnicalRecordValues[]>;
export interface TechnicalRecordField {
  key: string; label: string; type?: "text" | "textarea" | "number" | "date" | "email";
  max?: number;
}
export interface TechnicalRecordTable { key: string; label: string; columns: TechnicalRecordField[] }
export const TECHNICAL_RECORD_FIELDS: Record<TechnicalRecordKind, TechnicalRecordField[]> = {
  visit_record: [
    { key: "modality", label: "Modalidad del servicio" },
    { key: "place", label: "Lugar de prestación" },
    { key: "date", label: "Fecha del servicio", type: "date" },
    { key: "time", label: "Hora de inicio" },
    { key: "duration", label: "Duración del servicio (horas)", type: "number" },
    { key: "clientRepresentative", label: "Responsable de la empresa" },
    { key: "clientPosition", label: "Cargo del responsable" },
    { key: "clientEmail", label: "Correo del responsable", type: "email" },
    { key: "clientPhone", label: "Teléfono del responsable" },
    { key: "objectives", label: "Objetivos de la reunión", type: "textarea" },
    { key: "topics", label: "Principales temas abordados", type: "textarea" },
    { key: "documentaryHours", label: "Horas documentales acordadas con el cliente", type: "number" },
    { key: "nextMeetingDate", label: "Fecha de la próxima reunión", type: "date" },
    { key: "observations", label: "Observación final del servicio", type: "textarea" },
    { key: "nextMeetingTopic", label: "Tema de la próxima reunión", type: "textarea" },
  ],
  weekly_report: [
    { key: "weekNumber", label: "Número de semana", type: "number", max: 53 },
    { key: "monthYear", label: "Mes y año del seguimiento" },
    { key: "plannedHours", label: "Horas semanales programadas", type: "number" },
    { key: "planCompliance", label: "Cumplimiento del plan (%)", type: "number", max: 100 },
    { key: "objectives", label: "Objetivo del acompañamiento", type: "textarea" },
    { key: "clientRepresentative", label: "Responsable de la empresa" },
    { key: "clientEmail", label: "Correo del responsable", type: "email" },
    { key: "concerns", label: "Observaciones y puntos de preocupación", type: "textarea" },
  ],
  progress_report: [
    { key: "followupNumber", label: "Número de seguimiento", type: "number" },
    { key: "totalFollowups", label: "Seguimientos totales", type: "number" },
    { key: "expectedProgress", label: "Avance esperado del período (%)", type: "number", max: 100 },
    { key: "optimization", label: "Gestión para optimizar los resultados", type: "textarea" },
    { key: "recommendations", label: "Recomendaciones y oportunidades de mejora", type: "textarea" },
    { key: "conclusions", label: "Conclusiones a la fecha", type: "textarea" },
    { key: "preparedBy", label: "Realiza" }, { key: "preparedDate", label: "Fecha de elaboración", type: "date" },
    { key: "reviewedBy", label: "Revisa" }, { key: "reviewedDate", label: "Fecha de revisión", type: "date" },
  ],
};
const activity = { key: "activityId", label: "Actividad del PDT" };
const due = { key: "dueDate", label: "Plazo", type: "date" as const };
const delays: TechnicalRecordTable = { key: "delays", label: "Actividades atrasadas", columns: [activity,
  { key: "description", label: "Descripción de la actividad" }, { key: "cause", label: "Causa del atraso" },
  { key: "severity", label: "Criticidad" }, { key: "action", label: "Acción" }, due] };
const problems: TechnicalRecordTable = { key: "problems", label: "Problemas actuales", columns: [
  { key: "description", label: "Problema / obstáculo" }, { key: "solution", label: "Solución" }, { key: "owner", label: "Responsable" }, due] };
const risks: TechnicalRecordTable = { key: "risks", label: "Riesgos y acciones preventivas", columns: [{key:"description",label:"Riesgo"}, {key:"severity",label:"Criticidad"}, {key:"solution",label:"Acción preventiva o inmediata"}, {key:"owner",label:"Responsable"}, due] };
export const TECHNICAL_RECORD_TABLES: Record<TechnicalRecordKind, TechnicalRecordTable[]> = {
  visit_record: [
    { key: "attendees", label: "Asistentes", columns: [{ key: "name", label: "Nombre" }, { key: "position", label: "Cargo" }] },
    { key: "services", label: "Descripción del servicio prestado", columns: [activity, { key: "description", label: "Actividad desarrollada" }, { key: "status", label: "Estado" }, { key: "severity", label: "Criticidad" }, { key: "owner", label: "Responsable" }, { key: "attendedBy", label: "Quién atendió" }, { key: "observation", label: "Observación" }] },
    { key: "clientCommitments", label: "Compromisos del cliente", columns: [{ key: "description", label: "Compromiso" }, { key: "owner", label: "Responsable" }, due] },
    { key: "companyCommitments", label: "Compromisos de SOLPROSIG", columns: [{ key: "description", label: "Compromiso" }, { key: "owner", label: "Responsable" }, due] },
    { key: "deliverables", label: "Documentación a entregar", columns: [{ key: "name", label: "Documento" }, { key: "medium", label: "Medio de entrega" }, due] }, risks,
  ],
  weekly_report: [
    { key: "work", label: "Actividades y temas desarrollados en la semana", columns: [
      { key: "date", label: "Fecha", type: "date" }, activity,
      { key: "onSiteHours", label: "Horas presenciales", type: "number" }, { key: "remoteHours", label: "Horas virtuales", type: "number" },
      { key: "results", label: "Actividades realizadas y resultados" }, { key: "consultantCommitment", label: "Compromiso del consultor" },
      { key: "clientCommitment", label: "Compromiso del cliente" }, { key: "pending", label: "Actividades pendientes" }, { key: "evidence", label: "Evidencia / documento entregado" },
    ] }, { key: "commitments", label: "Seguimiento de compromisos", columns: [
      {key:"description", label:"Compromiso establecido"}, {key:"owner", label:"Responsable"}, due,
      {key:"status", label:"Estado"}, {key:"comments", label:"Comentarios"}] }, delays,
  ],
  progress_report: [{key:"results", label:"Resultados del período", columns:[
    {key:"date", label:"Fecha", type:"date"}, {key:"consultant", label:"Consultor"}, activity,
    {key:"onSiteHours", label:"Horas presenciales", type:"number"}, {key:"remoteHours", label:"Horas virtuales", type:"number"},
    {key:"result", label:"Resultados alcanzados"}]}, delays, problems, risks],
};

export function validateTechnicalRecordData(kind: TechnicalRecordKind, values?: TechnicalRecordValues, rows?: TechnicalRecordRows, activityIds?: Set<string>) {
  const validate = (field: TechnicalRecordField, value: unknown) => {
    if (value === undefined || value === "") return;
    if (field.key === "activityId" && activityIds && !activityIds.has(String(value))) throw new Error("La actividad del registro no pertenece al proyecto.");
    if (field.type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (field.max !== undefined && value > field.max)) throw new Error(`Revisa ${field.label}.`);
    } else {
      if (typeof value !== "string" || value.length > 3000) throw new Error(`Revisa ${field.label}.`);
      if (field.type === "date") {
        const timestamp = Date.parse(value + "T12:00:00Z");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value)
          throw new Error(`Revisa ${field.label}.`);
      }
    }
  };
  if (values) {
    for (const [key, value] of Object.entries(values)) {
      const field = TECHNICAL_RECORD_FIELDS[kind].find((f) => f.key === key);
      if (!field) throw new Error("Campo del registro no admitido.");
      validate(field, value);
    }
  }
  if (rows) for (const [key, items] of Object.entries(rows)) {
    const table = TECHNICAL_RECORD_TABLES[kind].find((t) => t.key === key);
    if (!table || !Array.isArray(items) || items.length > 100) throw new Error("Revisa las filas del registro.");
    for (const row of items) for (const [column, value] of Object.entries(row)) {
      const field = table.columns.find((f) => f.key === column);
      if (!field) throw new Error("Columna del registro no admitida.");
      validate(field, value);
    }
  }
}

export interface TechnicalRecordSection {
  heading: string; paragraphs?: string[];
  table?: { headers: string[]; rows: string[][] };
}
export function technicalRecordSections(kind: TechnicalRecordKind, values: TechnicalRecordValues = {}, rows: TechnicalRecordRows = {}, activityTitle: (id: string) => string = (id) => id): TechnicalRecordSection[] {
  const sections: TechnicalRecordSection[] = [{ heading: kind === "visit_record" ? "Datos del servicio y reunión" : kind === "weekly_report" ? "Seguimiento semanal" : "Análisis del período", table: {
    headers: ["CAMPO", "DATO REGISTRADO"], rows: TECHNICAL_RECORD_FIELDS[kind].filter((f) => values[f.key] !== undefined && values[f.key] !== "").map((f) => [f.label, String(values[f.key])]),
  } }];
  for (const table of TECHNICAL_RECORD_TABLES[kind]) if (rows[table.key]?.length) sections.push({ heading: table.label, table: {
    headers: table.columns.map((c) => c.label), rows: rows[table.key].map((row) => table.columns.map((c) => c.key === "activityId" ? activityTitle(String(row[c.key] || "")) : String(row[c.key] ?? ""))),
  } });
  return sections;
}

export function technicalRecordText(sections: TechnicalRecordSection[]): string {
  return sections.map((section) => `${section.heading}\n${(section.paragraphs || []).join("\n")}${(section.table?.rows || []).map((row) => row.map((value, i) => `${section.table!.headers[i]}: ${value}`).join(" · ")).join("\n")}`).join("\n\n");
}
