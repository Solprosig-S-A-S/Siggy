import { hasConfirmedQuotationBudget } from "../_shared/quotationBudgetGate.ts";
import { readRequestText } from "../_shared/requestBody.ts";
import { hasCoordinates } from "../_shared/location.ts";
import { requireAccess, AccessError } from "../_shared/authorization.ts";
import { quotationAcceptanceHash, quotationAcceptanceToken, quotationDocumentHash } from "../_shared/quotationAcceptanceToken.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { assertZeroMonetaryLeakage } from "../_shared/firewall.ts";
import { emailError } from "../_shared/inputConstraints.ts";

const escape = (text: unknown) => String(text ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const validEmail = (email: string) => !emailError(email, true);

Deno.serve(async req => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  const dispatches: Array<{ recipient: string; role: string; documentType: string; providerId: string }> = [];
  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones"]);
    const input = JSON.parse(await readRequestText(req, 2_000_000));
    const client = accessContext.admin;
    const { data: quote, error } = await client.from("cotizaciones").select("*, empresas(*)").eq("id", input.cotizacion_id).single();
    if (error || !quote) return jsonResponse({ message: "No se encontró la cotización guardada." }, 404);
    if (!hasCoordinates(quote.activity_location)) throw new Error("La propuesta debe tener un lugar seleccionado en el mapa antes de enviarse.");
    if (!hasConfirmedQuotationBudget(quote)) {
      return jsonResponse({ message: "La cotización necesita una propuesta actualizada con el presupuesto confirmado antes del despacho." }, 409);
    }
    if (!quote.dispatch_receipts || typeof quote.dispatch_receipts !== "object") throw new Error("Falta aplicar la migración de comprobantes de envío. No se envió ningún correo.");
    const apiKey = Deno.env.get("RESEND_API_KEY"), sender = Deno.env.get("RESEND_FROM");
    if (!apiKey || !sender) throw new Error("Configura RESEND_API_KEY y RESEND_FROM con un remitente verificado. No se envió ningún correo.");
    assertZeroMonetaryLeakage(quote.propuesta_tecnica_payload);
    const arlName = quote.nombre_arl || quote.propuesta_tecnica_payload?.nombre_arl || quote.propuesta_economica_payload?.nombre_arl || "ARL SURA";
    const company = quote.empresas || {}, gestor = input.gestor_sura_email_override || company.gestor_sura_email;
    if (!validEmail(company.contacto_email) || (quote.canal === "ARL_SURA" && !validEmail(gestor))) throw new Error("Completa los correos válidos de todos los destinatarios antes de enviar.");
    if (![quote.pdf_tecnico_url, quote.pdf_economico_url].every(url => typeof url === "string" && url.startsWith("https://"))) throw new Error("Genera y guarda ambos documentos antes de enviarlos.");
    if (quote.facilitador_asignado_id) {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit" }).formatToParts(new Date());
      const period = `${parts.find(p => p.type === "year")?.value}-${parts.find(p => p.type === "month")?.value}`;
      const { data: pila, error: pilaError } = await client.from("validaciones_seguridad_social").select("verificado_por_operaciones,bloqueado_para_servicio,soporte_pago_url").eq("facilitador_id", quote.facilitador_asignado_id).eq("periodo_mes_anio", period).maybeSingle();
      if (pilaError || !pila?.verificado_por_operaciones || pila.bloqueado_para_servicio || !pila.soporte_pago_url) throw new Error("El facilitador necesita un soporte PILA vigente y verificado antes del envío.");
    }
    const budgetQuote = quote.propuesta_tecnica_payload?.flujo_presupuesto === true;
    const snapshot = budgetQuote ? await quotationDocumentHash(quote, company) : null;
    if (budgetQuote && (input.snapshot_version !== snapshot || input.pdf_tecnico_url !== quote.pdf_tecnico_url ||
        input.pdf_economico_url !== quote.pdf_economico_url)) {
      throw new Error("La propuesta o sus PDF cambiaron. Vuelve a preparar el envío.");
    }
    const payload = [quote.propuesta_tecnica_payload, quote.propuesta_economica_payload, quote.document_images, company.contacto_email, gestor, arlName];
    if (snapshot) payload.push(snapshot);
    const version = (await quotationAcceptanceHash(JSON.stringify(payload))).slice(0, 24);
    const receipts = { ...quote.dispatch_receipts };
    let technicalLink = `<p><a href="${escape(quote.pdf_tecnico_url)}">Descargar propuesta metodológica</a></p>`;
    let economicLink = `<p><a href="${escape(quote.pdf_economico_url)}">Descargar propuesta económica</a></p>`;
    const messages = quote.canal === "ARL_SURA" ? [
      { recipient: company.contacto_email, role: "EMPRESA_USUARIA_SURA", documentType: "SALIDA_1A", subject: `Propuesta metodológica · ${quote.codigo_consecutivo}`, html: () => `<h2>Propuesta metodológica de servicios SST</h2><p>Estimado equipo de ${escape(company.nombre_razon_social)}, presentamos el alcance y el cronograma de la actividad.</p>${technicalLink}` },
      { recipient: gestor, role: "GESTOR_ARL_SURA", documentType: "SALIDA_1B", subject: `Propuesta económica · ${escape(arlName)} · ${quote.codigo_consecutivo}`, html: () => `<h2>Propuesta económica · Convenio ${escape(arlName)}</h2><p>Empresa: ${escape(company.nombre_razon_social)} · NIT ${escape(company.nit)}</p>${economicLink}` },
    ] : [{ recipient: company.contacto_email, role: "CLIENTE_PARTICULAR_DIRECTO", documentType: "INTEGRAL", subject: `Propuesta de servicios SST · ${quote.codigo_consecutivo}`, html: () => `<h2>Propuesta de servicios SST</h2><p>Estimado equipo de ${escape(company.nombre_razon_social)}, presentamos nuestra propuesta para su revisión.</p>${technicalLink}${economicLink}` }];
    const acceptanceLinks = new Map<string, string>();
    if (budgetQuote) {
      const site = Deno.env.get("APP_SITE_URL") || "";
      const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      if (!/^https:\/\/[A-Za-z0-9.-]+\/?$/.test(site) || !secret) throw new Error("Configura APP_SITE_URL HTTPS para incluir los enlaces de aceptación.");
      const links = await Promise.all(messages.map(async message => {
        const kind = message.documentType === "SALIDA_1B" ? "arl" : "empresa";
        const token = await quotationAcceptanceToken(secret, quote.id, version, kind);
        const acceptanceUrl = new URL("/#aceptar-cotizacion=" + token, site);
        acceptanceLinks.set(message.documentType, acceptanceUrl.href);
        return { kind, email: message.recipient.trim(), hash: await quotationAcceptanceHash(token) };
      }));
      const { data: documents, error } = await client.rpc("prepare_quotation_acceptance", {
        p_id: quote.id, p_updated: quote.actualizado_en, p_version: version, p_links: links,
      });
      if (error) throw new Error(error.message);
      if (!documents?.technical || !documents?.economic) throw new Error("No están disponibles los PDF preparados para este despacho.");
      technicalLink = '<p><a href="' + escape(documents.technical) + '">Descargar propuesta metodológica</a></p>';
      economicLink = '<p><a href="' + escape(documents.economic) + '">Descargar propuesta económica</a></p>';
    }
    for (const message of messages) {
      const acceptanceUrl = acceptanceLinks.get(message.documentType);
      const html = acceptanceUrl ? message.html() + '<p><a href="' + escape(acceptanceUrl) + '">Revisar y aceptar esta versión</a></p>' : message.html();
      const key = `${quote.id}-${version}-${message.documentType}`;
      let providerId = receipts[key]?.providerId;
      if (!providerId) {
        const response = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify({ from: sender, to: [message.recipient], subject: message.subject, html }) });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.id) throw new Error(`El proveedor no confirmó el envío a ${message.recipient}. ${result?.message || "Intenta nuevamente."}`);
        providerId = result.id;
        dispatches.push({ recipient: message.recipient, role: message.role, documentType: message.documentType, providerId });
        receipts[key] = { providerId, recipient: message.recipient, sentAt: new Date().toISOString() };
        const { error: receiptError } = budgetQuote
          ? await client.rpc("record_quotation_delivery", { p_id: quote.id, p_key: key, p_receipt: receipts[key] })
          : await client.from("cotizaciones").update({ dispatch_receipts: receipts }).eq("id", quote.id);
        if (receiptError) throw new Error(`El correo a ${message.recipient} fue enviado, pero no se pudo guardar su comprobante. Revisa el proveedor antes de reintentar.`);
      } else dispatches.push({ recipient: message.recipient, role: message.role, documentType: message.documentType, providerId });
    }
    const actor = accessContext.user.email || accessContext.user.id;
    const { error: updateError } = budgetQuote
      ? await client.rpc("finish_quotation_dispatch", { p_id: quote.id, p_version: version, p_actor: actor })
      : await client.from("cotizaciones").update({ estado: "DESPACHADO", despachado_por: actor, fecha_despacho: new Date().toISOString() }).eq("id", quote.id);
    if (updateError) throw new Error("El proveedor confirmó los envíos, pero no se pudo actualizar el estado de la propuesta.");
    return jsonResponse({ status: "DISPATCHED", dispatches });
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status);
    return jsonResponse({ status: dispatches.length ? "PARTIAL_DISPATCH" : "DISPATCH_ERROR", dispatches, message: `${dispatches.length ? `Hay ${dispatches.length} envío(s) confirmado(s). ` : ""}${error instanceof Error ? error.message : "No se pudo completar el despacho."}` }, 502);
  }
});
