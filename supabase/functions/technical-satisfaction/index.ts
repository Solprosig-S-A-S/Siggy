import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { jsonResponse, handleCorsPreflight } from "../_shared/cors.ts";
import { readRequestText } from "../_shared/requestBody.ts";
import { quotationAcceptanceHash } from "../_shared/quotationAcceptanceToken.ts";

Deno.serve(async request => {
  const preflight = handleCorsPreflight(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    const input = JSON.parse(await readRequestText(request, 12000));
    if (!input || typeof input.token !== "string" || !/^[a-f0-9]{64}$/.test(input.token) || !["view", "submit"].includes(input.action) ||
        (input.action === "submit" && (!input.response || typeof input.response !== "object"))) {
      return jsonResponse({ message: "Solicitud inválida." }, 400);
    }
    const client = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
      { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.rpc("technical_satisfaction_link", {
      p_hash: await quotationAcceptanceHash(input.token), p_response: input.action === "submit" ? input.response : null,
    });
    if (error) return jsonResponse({ message: "No se pudo registrar la encuesta. Revisa las calificaciones y el comentario." }, 422);
    if (!data) return jsonResponse({ message: "El enlace venció o fue reemplazado." }, 404);
    return jsonResponse(data);
  } catch { return jsonResponse({ message: "No se pudo consultar la encuesta." }, 400); }
});
