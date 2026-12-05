import { readRequestText } from "../_shared/requestBody.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { emailError } from "../_shared/inputConstraints.ts";
import { normalizeRole } from "../_shared/accessControl.ts";

Deno.serve(async req => {
  const preflight = handleCorsPreflight(req); if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    const raw = await readRequestText(req, 8000); if (raw.length > 8000) return jsonResponse({ message: "La solicitud es demasiado extensa." }, 413);
    const input = JSON.parse(raw), email = String(input.email || "").trim(), name = String(input.display_name || "").trim(), reason = String(input.reason || "").trim(), role = normalizeRole(input.requested_role);
    const format = emailError(email, true);
    if (format || !name || name.length > 150 || !reason || reason.length > 1000 || !role || role === "gerencia_general") return jsonResponse({ message: format || "Completa nombre, área y motivo de la solicitud dentro de los límites indicados." }, 400);
    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const forwarded = (req.headers.get("x-forwarded-for") || "")
      .split(",")
      .map(part => part.trim())
      .filter(Boolean);
    const ip = req.headers.get("x-real-ip")?.trim() || forwarded.at(-1) || "unknown";
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}:${ip}`));
    const clientKey = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
    const client = createClient(Deno.env.get("SUPABASE_URL") || "", secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.rpc("submit_app_access_request", { p_email: email, p_name: name, p_role: role, p_reason: reason, p_client_key: clientKey });
    if (error) return jsonResponse({ message: error.message.includes("Demasiadas") ? "Se alcanzó el límite de solicitudes. Intenta más tarde." : "No se pudo registrar la solicitud. Comprueba el despliegue del servicio de accesos." }, error.message.includes("Demasiadas") ? 429 : 503);
    return jsonResponse({ message: "Solicitud recibida. La administración revisará tu acceso. Si se aprueba, recibirás una invitación por correo." });
  } catch { return jsonResponse({ message: "No se pudo procesar la solicitud. Revisa los campos e intenta nuevamente." }, 400); }
});
