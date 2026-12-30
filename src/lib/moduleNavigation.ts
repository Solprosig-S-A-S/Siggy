import { canAccessModule, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";

const moduleRoutes = {
  MAPA_PROCESOS: "mapa",
  COTIZADOR_TRI_PANEL: "cotizador",
  RECEPCION_ORDENES: "recepcion",
  BATCH_MASIVO_SURA: "lotes",
  LUDICA_ESTUDIO_PEDAGOGICO: "ludica",
  TECNICA_CONSULTORIA_SST: "tecnica",
  OPERACIONES_PILA_AUDITORIA: "operaciones",
  LOGISTICA_TRANSPORTE: "logistica",
  FACILITADOR_PORTAL: "facilitador",
  DIRECCION_GOBERNANZA_RAG: "conocimiento",
  USUARIOS_ACCESOS: "usuarios",
  TUTORIAL: "tutorial",
} as const;

export type ActiveModule = keyof typeof moduleRoutes;
const routeModules = new Map<string, ActiveModule>(
  (Object.entries(moduleRoutes) as Array<[ActiveModule, string]>).map(([module, route]) => [route, module]),
);

export function moduleFromSearch(search: string, role: AppRole): ActiveModule {
  const route = new URLSearchParams(search).get("modulo");
  const module = route ? routeModules.get(route) : undefined;
  if (module && canAccessModule(role, module)) return module;
  return role === "facilitador_externo" ? "FACILITADOR_PORTAL" : "MAPA_PROCESOS";
}

export function modulePath(module: ActiveModule, current: URL): string {
  const next = new URL(current);
  next.searchParams.set("modulo", moduleRoutes[module]);
  return next.pathname + next.search + next.hash;
}
