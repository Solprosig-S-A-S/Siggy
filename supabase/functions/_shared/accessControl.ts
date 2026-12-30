export const ACCESS_REQUEST_LEASE_MS = 15 * 60 * 1000;
export const APP_ROLES = ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene", "facilitador_externo"] as const;
export type AppRole = typeof APP_ROLES[number];
export const ROLE_LABELS: Record<AppRole, string> = { gerencia_general: "Dirección", admin_operaciones: "Operaciones", ludica_vivencial: "Línea A · Lúdica", tecnica_higiene: "Línea B · Técnica", facilitador_externo: "Facilitador" };
export function normalizeRole(value: unknown): AppRole | null {
  const role = typeof value === "string" ? value.toLowerCase() : "";
  return APP_ROLES.includes(role as AppRole) ? role as AppRole : null;
}
export function canUseLine(role: AppRole, line: string): boolean {
  const normalizedLine = line === "LUDICA" ? "LUDICA_VIVENCIAL" : line === "NO_LUDICA" ? "TECNICA_HIGIENE" : line === "MIXTA_INTEGRAL" ? "MIXTA" : line;
  return ["gerencia_general", "admin_operaciones"].includes(role) || (role === "ludica_vivencial" && normalizedLine === "LUDICA_VIVENCIAL") || (role === "tecnica_higiene" && normalizedLine === "TECNICA_HIGIENE");
}
export function canSeeEconomics(role: AppRole, _line: string): boolean {
  // Commercial sales/margins are distinct from a project's operational budget.
  return ["gerencia_general", "admin_operaciones"].includes(role);
}
export function canManageCalendarCategory(role: AppRole, category: string): boolean {
  return ["gerencia_general", "admin_operaciones"].includes(role) ||
    (role === "ludica_vivencial" && ["ludica_arl", "pausa_activa"].includes(category)) ||
    (role === "tecnica_higiene" && ["capacitacion", "inspeccion", "auditoria", "reunion_coordinacion", "despacho"].includes(category));
}
export type Permission = "generate" | "approve" | "dispatch" | "verify_pila" | "logistics" | "audit" | "manage_users" | "governance" | "ludica_catalog" | "technical_catalog";
const INTERNAL: AppRole[] = ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"];
export function hasPermission(role: AppRole, permission: Permission): boolean {
  if (role === "gerencia_general") return true;
  if (permission === "manage_users" || permission === "governance") return false;
  if (["dispatch", "verify_pila", "logistics", "audit"].includes(permission)) return role === "admin_operaciones";
  if (permission === "ludica_catalog") return role === "ludica_vivencial";
  if (permission === "technical_catalog") return role === "tecnica_higiene";
  return INTERNAL.includes(role);
}
export function canAccessModule(role: AppRole, module: string): boolean {
  if (module === "TUTORIAL") return APP_ROLES.includes(role);
  if (module === "USUARIOS_ACCESOS") return hasPermission(role, "manage_users");
  if (module === "DIRECCION_GOBERNANZA_RAG") return hasPermission(role, "governance");
  if (role === "facilitador_externo") return module === "FACILITADOR_PORTAL";
  if (module === "FACILITADOR_PORTAL") return ["gerencia_general", "admin_operaciones"].includes(role);
  if (module === "OPERACIONES_PILA_AUDITORIA") return hasPermission(role, "verify_pila");
  if (module === "LOGISTICA_TRANSPORTE") return hasPermission(role, "logistics");
  if (module === "TECNICA_CONSULTORIA_SST") return ["gerencia_general", "admin_operaciones", "tecnica_higiene"].includes(role);
  if (["LUDICA_ESTUDIO_PEDAGOGICO", "CALENDARIO_OPERATIVO", "RECEPCION_ORDENES"].includes(module)) return INTERNAL.includes(role);
  return ["MAPA_PROCESOS", "COTIZADOR_TRI_PANEL", "BATCH_MASIVO_SURA", "FACILITADOR_PORTAL"].includes(module);
}
