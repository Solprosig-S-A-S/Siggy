import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { jsonResponse } from "./cors.ts";
import { quotationAcceptanceHash } from "./quotationAcceptanceToken.ts";

const maxContent = 7_000_000;
interface Attachment { filename: string; content: string }

function attachmentValid(item: Attachment): boolean {
  if (!item || typeof item.filename !== "string" || !/^[\p{L}\p{N} ._()-]{1,110}\.(pdf|jpe?g|png)$/iu.test(item.filename) ||
      typeof item.content !== "string" || item.content.length > maxContent || !/^[A-Za-z0-9+/]*={0,2}$/.test(item.content) ||
      item.content.length % 4 !== 0) return false;
  const header = atob(item.content.slice(0, 12));
  return /\.pdf$/i.test(item.filename) ? header.startsWith("%PDF-") :
    /\.png$/i.test(item.filename) ? header.startsWith("\x89PNG\r\n\x1a\n") : header.startsWith("\xff\xd8\xff");
}

export async function sendAccessPacket(client: SupabaseClient, actor: string, input: Record<string, unknown>) {
  const bad = (message: string) => jsonResponse({ message }, 200);
  if (typeof input.quoteId !== "string" || !/^[a-f0-9-]{36}$/i.test(input.quoteId) ||
      typeof input.revision !== "number" || !Number.isSafeInteger(input.revision) || input.revision < 1) {
    return bad("Guarda la preparación antes de preparar el correo.");
  }
  const p_quote = input.quoteId, p_revision = input.revision;
  const { data, error } = await client.rpc("quotation_access_packet", { p_quote, p_revision });
  if (error || !data?.email) return bad("Actualiza la preparación. La cotización debe tener un correo de empresa confirmado en el despacho.");
  if (input.action === "preview_access") return jsonResponse({ recipient: data.email });
  if (input.recipient !== data.email) return bad("El destinatario cambió. Revisa nuevamente el correo.");
  if (!data.access?.requirements?.trim()) return bad("Escribe los requisitos del cliente en la preparación.");
  const attachments = input.attachments;
  if (!Array.isArray(attachments) || attachments.length > 5 || !attachments.every(attachmentValid) ||
      attachments.reduce((sum, item) => sum + item.content.length, 0) > maxContent ||
      new Set(attachments.map(item => item.filename.toLowerCase())).size !== attachments.length) {
    return bad("Selecciona hasta cinco PDF, PNG o JPEG diferentes con un máximo de 5 MB en total.");
  }
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("RESEND_FROM");
  if (!key || !from) return bad("Falta configurar el correo de envío.");
  const body = {
    from, to: [data.email], subject: `Autorización de ingreso · ${data.code}`,
    text: [`Solicitamos su autorización de ingreso para la actividad correspondiente a la cotización ${data.code}.`,
      data.venue && `Lugar: ${data.venue}`, `Requisitos: ${data.access.requirements}`,
      data.access.vehicle && `Vehículo: ${data.access.vehicle}`, data.access.epp && `EPP: ${data.access.epp}`,
      data.access.affiliation && "Afiliación a la ARL verificada por Logística.",
      data.access.evidence && `Referencias de soportes: ${data.access.evidence}`].filter(Boolean).join("\n\n"),
    attachments,
  };
  const encoded = JSON.stringify(body);
  const hash = await quotationAcceptanceHash(encoded);
  const claim = await client.rpc("claim_quotation_access_mail", { p_quote, p_revision, p_actor: actor, p_hash: hash });
  if (claim.data === "recorded") return jsonResponse({ sent: true, alreadyRecorded: true });
  if (claim.data === "different") return bad("El intento anterior usó otros adjuntos. Vuelve a seleccionarlos antes de reintentar.");
  if (claim.data === "pending") return bad("Hay un intento reciente. Espera unos momentos antes de reintentar.");
  if (claim.error || claim.data !== "claimed") return bad("No se pudo iniciar el envío. Comprueba la preparación guardada.");
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `logistics-access/${p_quote}/${p_revision}` },
      body: encoded,
    });
    const receipt = await result.json();
    if (result.ok && typeof receipt.id === "string" && receipt.id) {
      const saved = await client.rpc("finish_quotation_access_mail", { p_quote, p_revision, p_receipt: receipt.id });
      if (!saved.error) return jsonResponse({ sent: true });
    }
  } catch {
    return bad("No se pudo confirmar el correo. Puedes reintentar usando los mismos adjuntos.");
  }
  return bad("El proveedor no confirmó el envío. Puedes reintentar usando los mismos adjuntos.");
}
