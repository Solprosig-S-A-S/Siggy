import { getSupabaseClient } from "../lib/supabase";
import { AppRole, normalizeRole } from "../../supabase/functions/_shared/accessControl.ts";

export interface AuthenticatedIdentity {
  id: string;
  email: string;
  role: AppRole;
  accesses?: AppRole[];
  displayName: string;
  facilitatorId: string | null;
}

/** Only the server may grant line permissions on top of Operations. */
export function hasLineAccess(identity:AuthenticatedIdentity, line:"ludica_vivencial"|"tecnica_higiene"){
  return identity.role===line || (identity.role==="admin_operaciones" && !!identity.accesses?.includes(line));
}

export async function getCurrentSessionEmail(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data: session } = await client.auth.getSession();
    if (!session?.session?.access_token) return null;
    const { data, error } = await client.auth.getUser(session.session.access_token);
    if (error || !data?.user || data.user.is_anonymous) return null;
    return data.user.email || null;
  } catch {
    return null;
  }
}

export async function verifyCurrentIdentity(): Promise<AuthenticatedIdentity | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data: session } = await client.auth.getSession();
  if (!session?.session) return null;
  const { data, error } = await client.auth.getUser(session.session.access_token);
  if (error || !data?.user || data.user.is_anonymous) throw new Error("No se pudo validar la sesión. Vuelve a iniciar sesión.");
  const { data: access, error: accessError } = await client.rpc("get_my_app_access");
  if (accessError) throw new Error("Falta activar el control de accesos en Supabase. Aplica la migración de usuarios; no se concedieron permisos locales.");
  const { data: current } = await client.auth.getSession();
  if (!current?.session || current.session.user.id !== data.user.id) throw new Error("La sesión cambió durante la comprobación. Vuelve a intentarlo.");
  const row = Array.isArray(access) ? access[0] : access;
  const role = normalizeRole(row?.role);
  if (!row?.active || !role) throw new Error("Tu cuenta todavía no tiene un acceso activo. Contacta con la administración.");
  return {
    id: data.user.id,
    email: data.user.email || "",
    role,
    accesses: role==="admin_operaciones" && Array.isArray(row.accesses)
      ? [role, ...(["ludica_vivencial","tecnica_higiene"] as const).filter(r=>row.accesses.includes(r))]
      : [role],
    displayName: row.display_name || data.user.email || "Cuenta",
    facilitatorId: row.facilitator_id || null,
  };
}
