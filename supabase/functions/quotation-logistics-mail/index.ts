import { hasConfirmedQuotationBudget } from "../_shared/quotationBudgetGate.ts";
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
    if(input.action==="decide"){
      if(typeof input.approved!=="boolean" || typeof input.revision!=="string" ||
        !Number.isInteger(input.scopeRevision) || !/^[a-f0-9-]{36}$/i.test(input.quoteId) ||
        (input.retention!=null && (!Number.isFinite(input.retention)||input.retention<0||input.retention>100))){
        return jsonResponse({message:"Revisa la versión y los datos del pase."});
      }
      const {data:quote,error:readError}=await admin.from("cotizaciones").select(
        "id,canal,propuesta_tecnica_payload,duracion_horas,activity_location,requires_financial_review,subtotal_operativo,subtotal_insumos,subtotal_honorarios,costo_transporte,total_propuesta,base_gravable,iva_porcentaje,margen_comercial_porcentaje,valor_margen_comercial,valor_iva,propuesta_economica_payload"
      ).eq("id",input.quoteId).eq("actualizado_en",input.revision).maybeSingle();
      if(readError||!quote)return jsonResponse({message:"La cotización cambió. Actualiza e inténtalo de nuevo."});
      if(input.approved && (!hasConfirmedQuotationBudget(quote) || (quote.canal==="ARL_SURA" && input.arlConfirmed!==true)))
        return jsonResponse({message:"Revisa la matriz confirmada y las aprobaciones correspondientes."});
      const {data,error}=await admin.rpc(input.visitAt && input.approved?"decide_quote_with_visit":"decide_quote",{...(input.visitAt && input.approved?{p_visit:input.visitAt}:{}),p_id:quote.id,p_revision:input.revision,p_actor:user.id,
        p_approved:input.approved,p_hours:input.hours??null,p_retention:input.retention??null,p_scope_revision:input.scopeRevision});
      if(error)return jsonResponse({message:error.code==="P0001"?error.message:"No se pudo guardar la respuesta. Revisa la versión y sus datos."});
      return jsonResponse({saved:true,...data});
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
