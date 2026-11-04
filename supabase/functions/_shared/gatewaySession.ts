import { normalizeRole } from "./accessControl.ts";

// Shared by the local development/review servers; checks the same database registry as production.
export class GatewaySessionError extends Error { constructor(message: string, public status = 401) { super(message); } }
export async function verifyGatewaySession(token: string, url: string, publicKey: string) {
  if (!token) throw new GatewaySessionError("Inicia sesión antes de utilizar Gemini.");
  if (!url || !publicKey) throw new GatewaySessionError("Configura la conexión de Supabase en el servidor.", 503);
  const headers = { apikey: publicKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  try {
    const userResponse = await fetch(`${url.replace(/\/$/, "")}/auth/v1/user`, { headers, signal: AbortSignal.timeout(10000) });
    const user = await userResponse.json();
    if (!userResponse.ok || !user?.id || user.is_anonymous) throw new GatewaySessionError("La sesión no es válida o ha caducado.");
    const accessResponse = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/get_my_app_access`, { method: "POST", headers, body: "{}", signal: AbortSignal.timeout(10000) });
    if (!accessResponse.ok) throw new GatewaySessionError("Falta activar el control de accesos en Supabase.", 503);
    const access = await accessResponse.json();
    const row = Array.isArray(access) ? access[0] : access;
    const role = normalizeRole(row?.role);
    if (!row?.active || !role) throw new GatewaySessionError("Esta cuenta no tiene un acceso activo.", 403);
    return { id: user.id, role };
  } catch (error) {
    if (error instanceof GatewaySessionError) throw error;
    throw new GatewaySessionError("No se pudo comprobar el acceso a Gemini. Revisa la conexión e intenta nuevamente.", 503);
  }
}
