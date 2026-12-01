export const supportCriteria = {
  legibility: "Nitidez y lectura",
  completeness: "Páginas, bordes y orientación",
  alterations: "Tachones o enmiendas visibles",
  company: "Nombre de empresa",
  template: "Formato u homologación visible",
} as const;

const findings = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["clear", "check", "unknown"] },
    note: { type: "string" },
    field: { type: "string" },
    correction: { type: "string" },
    pages: { type: "array", items: { type: "integer" } },
  },
  required: ["status", "note", "field", "correction", "pages"],
};

export const billingSupportScanSchema = {
  type: "object",
  properties: { legibility: findings, completeness: findings, alterations: findings },
  required: ["legibility", "completeness", "alterations"],
};

export const supportScanSchema = {
  type: "object",
  properties: Object.fromEntries(Object.keys(supportCriteria).map(key => [key, findings])),
  required: Object.keys(supportCriteria),
};

export type SupportCheck = {
  status: "clear" | "check" | "unknown";
  note: string;
  pages: number[];
  field?: string;
  correction?: string;
};

export type SupportChecks = Record<keyof typeof supportCriteria, SupportCheck>;

export function parseSupportChecks(output: unknown, isPdf: boolean): SupportChecks {
  const checks = output as Record<string, Partial<SupportCheck>> | null;
  return Object.fromEntries(Object.keys(supportCriteria).map(criterion => {
    const item = checks?.[criterion];
    if (!item || !["clear", "check", "unknown"].includes(item.status ?? "") ||
        typeof item.note !== "string" || !item.note.trim()) {
      return [criterion, { status: "unknown", note: "Sin lectura suficiente para este criterio.", pages: [] }];
    }
    const pages = isPdf && item.status === "check" && Array.isArray(item.pages)
      ? [...new Set(item.pages.filter(page => Number.isInteger(page) && page >= 1 && page <= 1000))]
        .sort((first, second) => first - second).slice(0, 5)
      : [];
    const field = typeof item.field === "string" ? item.field.trim().slice(0, 120) : "";
    const correction = typeof item.correction === "string" && item.status !== "clear"
      ? item.correction.trim().slice(0, 240) : "";
    return [criterion, { status: item.status, note: item.note.trim().slice(0, 360), pages,
      ...(field && item.status !== "clear" ? { field } : {}),
      ...(correction ? { correction } : {}),
    }];
  })) as SupportChecks;
}
