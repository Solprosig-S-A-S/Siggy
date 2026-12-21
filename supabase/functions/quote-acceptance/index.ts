import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { readRequestText } from "../_shared/requestBody.ts";
import { quotationAcceptanceHash, quotationPdfPath } from "../_shared/quotationAcceptanceToken.ts";

import { sendLogisticsNotice } from "../_shared/logisticsMail.ts";

Deno.serve(async request => {
  const preflight = handleCorsPreflight(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    const input = JSON.parse(await readRequestText(request, 8192));
    if (!input || typeof input.token !== "string" || !/^[a-f0-9]{64}$/.test(input.token) ||
        (!["view", "accept", "document","inquiry"].includes(input.action) ||
          (input.action === "document" && !["technical", "economic"].includes(input.kind)))) {
      return jsonResponse({ message: "El enlace no es válido." }, 400);
    }
    const projectUrl = Deno.env.get("SUPABASE_URL") || "";
    const client = createClient(projectUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
      { auth: { persistSession: false, autoRefreshToken: false } });
    if(input.action==="inquiry"){
      if(!["Consulta","Cambio solicitado","Nuevo servicio","Reclamación"].includes(input.subject) ||
        typeof input.body!=="string" || input.body.trim().length<5 || input.body.length>1200)
        return jsonResponse({message:"Revisa la solicitud."},400);
      const {data:ticket,error}=await client.rpc("submit_customer_inquiry",{
        p_hash:await quotationAcceptanceHash(input.token),p_subject:input.subject,p_body:input.body.trim(),
      });
      if(error||!ticket)return jsonResponse({message:"No se registró la solicitud. Comprueba la vigencia del enlace y el límite diario."},error?503:400);
      return jsonResponse({ticket});
    }
    const { data, error } = await client.rpc("quotation_link_access", {
      p_hash: await quotationAcceptanceHash(input.token), p_accept: input.action === "accept",
    });
    if (error) return jsonResponse({ message: "No se pudo consultar la aceptación. Intenta de nuevo." }, 503);
    if (!data) return jsonResponse({ message: "Este enlace venció, fue sustituido o la propuesta aún no está disponible." }, 404);
    const { quoteId, technical, economic, ...review } = data;
    if (input.action === "accept") {
      await sendLogisticsNotice(client, quoteId).catch(() => "failed");
      return jsonResponse(review);
    }
    if (input.action === "document") {
      const reference = input.kind === "technical" ? technical : economic;
      if (typeof reference !== "string") return jsonResponse({ message: "Este PDF no está disponible para tu enlace." }, 404);
      const path = quotationPdfPath(reference, projectUrl, quoteId, input.kind);
      const { data: signed, error } = await client.storage.from("propuestas-pdf").createSignedUrl(path, 300);
      if (error || !signed?.signedUrl) return jsonResponse({ message: "No se pudo abrir el PDF de la cotización." }, 503);
      return jsonResponse({ url: signed.signedUrl });
    }
    return jsonResponse({ ...review, documents: [...(technical ? ["technical"] : []), ...(economic ? ["economic"] : [])] });
  } catch {
    return jsonResponse({ message: "No se pudo procesar el enlace de aceptación." }, 400);
  }
});
