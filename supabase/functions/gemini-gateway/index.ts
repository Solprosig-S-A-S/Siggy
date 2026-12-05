import { readRequestText } from "../_shared/requestBody.ts";
import { requireAccess, AccessError } from "../_shared/authorization.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { executeGemini, GeminiGatewayError } from "../_shared/geminiGateway.ts";

Deno.serve(async req => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (!["POST", "GET"].includes(req.method)) return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    if (req.method === "GET") {
      await requireAccess(req);
      return jsonResponse({ geminiConfigured: !!Deno.env.get("GEMINI_API_KEY"), mailConfigured: !!(Deno.env.get("RESEND_API_KEY") && Deno.env.get("RESEND_FROM")) });
    }
    await requireAccess(req, ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"]);
    const raw = await readRequestText(req, 16 * 1024 * 1024);
    if (raw.length > 16 * 1024 * 1024) return jsonResponse({ message: "El archivo es demasiado grande. Máximo 10 MB." }, 413);
    return jsonResponse(await executeGemini(JSON.parse(raw), Deno.env.get("GEMINI_API_KEY") || "", req.signal));
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status);
    return jsonResponse({ message: error instanceof Error ? error.message : "No se pudo completar la solicitud de Gemini.", code: error instanceof GeminiGatewayError ? error.code : undefined }, error instanceof GeminiGatewayError ? error.status : 400);
  }
});
