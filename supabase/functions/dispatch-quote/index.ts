import { readRequestText } from "../_shared/requestBody.ts";
import { hasCoordinates } from "../_shared/location.ts";
import { requireAccess, assertLine, assertFacilitator, AccessError } from "../_shared/authorization.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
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
    if (quote.requires_financial_review) throw new Error("La propuesta necesita revisión económica. Operaciones debe recalcular y guardar los importes antes del despacho.");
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
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([quote.propuesta_tecnica_payload, quote.propuesta_economica_payload, quote.document_images, company.contacto_email, gestor, arlName])));
    const version = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("").slice(0, 24);
    const receipts = { ...quote.dispatch_receipts };
    const technicalLink = `<p><a href="${escape(quote.pdf_tecnico_url)}">Descargar propuesta metodológica</a></p>`;
    const economicLink = `<p><a href="${escape(quote.pdf_economico_url)}">Descargar propuesta económica</a></p>`;
    const messages = quote.canal === "ARL_SURA" ? [
      { recipient: company.contacto_email, role: "EMPRESA_USUARIA_SURA", documentType: "SALIDA_1A", subject: `Propuesta metodológica · ${quote.codigo_consecutivo}`, html: `<h2>Propuesta metodológica de servicios SST</h2><p>Estimado equipo de ${escape(company.nombre_razon_social)}, presentamos el alcance y el cronograma de la actividad.</p>${technicalLink}` },
      { recipient: gestor, role: "GESTOR_ARL_SURA", documentType: "SALIDA_1B", subject: `Propuesta económica · ${escape(arlName)} · ${quote.codigo_consecutivo}`, html: `<h2>Propuesta económica · Convenio ${escape(arlName)}</h2><p>Empresa: ${escape(company.nombre_razon_social)} · NIT ${escape(company.nit)}</p>${economicLink}` },
    ] : [{ recipient: company.contacto_email, role: "CLIENTE_PARTICULAR_DIRECTO", documentType: "INTEGRAL", subject: `Propuesta de servicios SST · ${quote.codigo_consecutivo}`, html: `<h2>Propuesta de servicios SST</h2><p>Estimado equipo de ${escape(company.nombre_razon_social)}, presentamos nuestra propuesta para su revisión.</p>${technicalLink}${economicLink}` }];
    for (const message of messages) {
      const key = `${quote.id}-${version}-${message.documentType}`;
      let providerId = receipts[key]?.providerId;
      if (!providerId) {
        const response = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify({ from: sender, to: [message.recipient], subject: message.subject, html: message.html }) });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.id) throw new Error(`El proveedor no confirmó el envío a ${message.recipient}. ${result?.message || "Intenta nuevamente."}`);
        providerId = result.id;
        dispatches.push({ recipient: message.recipient, role: message.role, documentType: message.documentType, providerId });
        receipts[key] = { providerId, recipient: message.recipient, sentAt: new Date().toISOString() };
        const { error: receiptError } = await client.from("cotizaciones").update({ dispatch_receipts: receipts }).eq("id", quote.id);
        if (receiptError) throw new Error(`El correo a ${message.recipient} fue enviado, pero no se pudo guardar su comprobante. Revisa el proveedor antes de reintentar.`);
      } else dispatches.push({ recipient: message.recipient, role: message.role, documentType: message.documentType, providerId });
    }
    const { error: updateError } = await client.from("cotizaciones").update({ estado: "DESPACHADO", despachado_por: accessContext.user.email || accessContext.user.id, fecha_despacho: new Date().toISOString() }).eq("id", quote.id);
    if (updateError) throw new Error("El proveedor confirmó los envíos, pero no se pudo actualizar el estado de la propuesta.");
    return jsonResponse({ status: "DISPATCHED", dispatches });
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status);
    return jsonResponse({ status: dispatches.length ? "PARTIAL_DISPATCH" : "DISPATCH_ERROR", dispatches, message: `${dispatches.length ? `Hay ${dispatches.length} envío(s) confirmado(s). ` : ""}${error instanceof Error ? error.message : "No se pudo completar el despacho."}` }, 502);
  }
});
