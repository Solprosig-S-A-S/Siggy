import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { AppRole, canUseLine, normalizeRole } from "./accessControl.ts";

export class AccessError extends Error { constructor(message: string, public status = 403) { super(message); } }
export async function requireAccess(req: Request, roles?: readonly AppRole[]) {
  const authorization = req.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) throw new AccessError("Inicia sesión para continuar.", 401);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user || data.user.is_anonymous) throw new AccessError("La sesión no es válida o ha caducado.", 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: access, error: accessError } = await admin.from("app_user_access").select("role,active,display_name").eq("user_id", data.user.id).maybeSingle();
  if (accessError) throw new AccessError("El control de accesos no está disponible. Comprueba la migración de usuarios.", 503);
  const role = normalizeRole(access?.role);
  if (!access?.active || !role) throw new AccessError("Esta cuenta no tiene acceso activo a la aplicación.");
  if (roles && !roles.includes(role)) throw new AccessError("Tu cuenta no tiene permiso para esta operación.");
  const operation = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "unknown";
  const limit = ["gemini-gateway", "generate-quote", "batch-quote-sura", "transport-route"].includes(operation) ? 10 : 120;
  const { data: allowed, error: limitError } = await admin.rpc("consume_security_request", {
    p_user: data.user.id, p_operation: operation, p_limit: limit,
  });
  if (limitError) throw new AccessError("El control de solicitudes no está disponible.", 503);
  if (allowed !== true) throw new AccessError("Demasiadas solicitudes. Intenta de nuevo en un minuto.", 429);
  return { user: data.user, role, client, admin };
}
export function assertLine(role: AppRole, line: string): void {
  if (!canUseLine(role, line)) throw new AccessError("La solicitud pertenece a otra línea de servicio.");
}
export async function assertFacilitator(context: Awaited<ReturnType<typeof requireAccess>>, id: string) {
  if (["gerencia_general", "admin_operaciones"].includes(context.role)) return;
  if (context.role !== "facilitador_externo") throw new AccessError("Esta operación está reservada a Operaciones o al facilitador titular.");
  const { data, error } = await context.admin.from("facilitadores").select("id").eq("id", id).eq("user_id", context.user.id).eq("activo", true).maybeSingle();
  if (error || !data) throw new AccessError("Solo puedes actualizar tus propios soportes y actividades.");
}
