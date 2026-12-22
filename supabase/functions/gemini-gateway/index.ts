import { assistantQuota } from "../_shared/assistantQuota.ts";
import { readRequestText } from "../_shared/requestBody.ts";
import { requireAccess, AccessError } from "../_shared/authorization.ts";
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
    const {user,admin}=await requireAccess(req, ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"]);
    const raw = await readRequestText(req, 16 * 1024 * 1024);
    if (raw.length > 16 * 1024 * 1024) return jsonResponse({ message: "El archivo es demasiado grande. Máximo 10 MB." }, 413);
    const input=JSON.parse(raw);
    const key=Deno.env.get("GEMINI_API_KEY") || "";
    const status=input?.operation==="assistant-status";
    // Older clients omit the operation. Recognize the personal assistant filter schema too.
    const props=input?.schema?.properties;
    const assistant=input?.operation==="assistant-search" || (props?.compatible && props?.area && props?.issues);
    if (status || assistant) {
      if (!status && (!key || !Array.isArray(input.parts) || input.parts.length!==1 ||
          typeof input.parts[0]?.text!=="string" || !input.parts[0].text.trim() ||
          input.parts[0].text.length>500 || input.parts[0].inlineData)) {
        return jsonResponse({message:"Consulta del asistente no disponible."},400);
      }
      const quota=await assistantQuota(admin,user.id,!status);
      if (status || !quota.granted) return jsonResponse({assistantRemaining:quota.remaining});
      const result=await executeGemini({...input,operation:"generate"},key,req.signal);
      return jsonResponse({...result,assistantRemaining:quota.remaining});
    }
    return jsonResponse(await executeGemini(input, key, req.signal));
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status);
    return jsonResponse({ message: error instanceof Error ? error.message : "No se pudo completar la solicitud de Gemini.", code: error instanceof GeminiGatewayError ? error.code : undefined }, error instanceof GeminiGatewayError ? error.status : 400);
  }
});
