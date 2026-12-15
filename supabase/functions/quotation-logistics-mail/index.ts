import { requireAccess, AccessError } from "../_shared/authorization.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { readRequestText } from "../_shared/requestBody.ts";
import { sendLogisticsNotice } from "../_shared/logisticsMail.ts";
import { requestCompanyDetails } from "../_shared/companyRequest.ts";

import { draftTeamsMinutes } from "../_shared/teamsMinutes.ts";
import { sendAccessPacket } from "../_shared/accessMail.ts";

Deno.serve(async request => {
  const preflight = handleCorsPreflight(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    const { admin, client, user } = await requireAccess(request, ["admin_operaciones", "gerencia_general"]);
    const input = JSON.parse(await readRequestText(request, 7_100_000));
    if (input?.action === "request_company_details" && typeof input.id === "string" && /^[a-f0-9-]{36}$/i.test(input.id)) {
      return await requestCompanyDetails(admin, input.id);
    }
    if (input?.action === "preview_access" || input?.action === "send_access") return await sendAccessPacket(admin, user.id, input);
    if (input?.action === "teams_minutes") {
      if (typeof input.quoteId !== "string" || !/^[a-f0-9-]{36}$/i.test(input.quoteId)) {
        return jsonResponse({ message: "Selecciona una cotización para importar el acta." });
      }
      const plan = await client.rpc("open_quotation_logistics", { p_quote: input.quoteId });
      if (plan.error || !plan.data || !plan.data.revision || plan.data.revision !== input.revision) {
        return jsonResponse({ message: "Guarda o actualiza el acta antes de importar desde Teams." });
      }
      try {
        const draft = await draftTeamsMinutes(plan.data.preparation?.meetingReference, request.signal);
        return jsonResponse({ draft });
      } catch (failure) {
        return jsonResponse({ message: failure instanceof AccessError ? failure.message : "No se pudo importar la transcripción y preparar el acta." });
      }
    }
    let quoteId = input.quoteId;
    if (input.action === "accept") {
      if (typeof input.code !== "string" || !["empresa", "arl"].includes(input.kind) || typeof input.evidence !== "string") {
        return jsonResponse({ message: "Revisa los datos de aceptación." }, 400);
      }
      const { error } = await client.rpc("record_quotation_acceptance", { p_code: input.code, p_kind: input.kind, p_evidence: input.evidence });
      if (error) return jsonResponse({ message: error.message, accepted: false }, 200);
      const quote = await admin.from("cotizaciones").select("id").eq("codigo_consecutivo", input.code).maybeSingle();
      quoteId = quote.data?.id;
      if (!quoteId) return jsonResponse({ accepted: true, status: "failed" });
    } else if (input.action !== "notify" || typeof quoteId !== "string" || !/^[a-f0-9-]{36}$/i.test(quoteId)) {
      return jsonResponse({ message: "Revisa la identificación de la cotización." }, 400);
    }
    const status = await sendLogisticsNotice(admin, quoteId).catch(() => "failed");
    return jsonResponse({ accepted: input.action === "accept", status });
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status);
    return jsonResponse({ message: "No se pudo procesar la solicitud." }, 400);
  }
});
