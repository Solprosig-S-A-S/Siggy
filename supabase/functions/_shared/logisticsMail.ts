import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

export async function sendLogisticsNotice(client: SupabaseClient, quoteId: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  const to = Deno.env.get("LOGISTICS_CONTACT_EMAIL");
  const app = Deno.env.get("APP_SITE_URL");
  if (!key || !from || !to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !app?.startsWith("https://")) {
    return "unconfigured";
  }
  const { data, error } = await client.rpc("claim_quotation_logistics_mail", { p_quote: quoteId });
  if (error) return "failed";
  if (!data) return "not_due";
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `logistics-acceptance/${quoteId}` },
      body: JSON.stringify({ from, to: [to], subject: `Cotización aceptada · ${data.code}`,
        text: `Ya puedes preparar la logística de la cotización ${data.code} de ${data.company || "la empresa"}.${data.topic ? "\nActividad: " + data.topic : ""}\n\nAbre SIGGY e ingresa a Logística y transporte para consultar el presupuesto y preparar la actividad.\n${app}` }),
    });
    if (!result.ok) return "failed";
    const receipt = await result.json();
    if (typeof receipt.id !== "string" || !receipt.id) return "failed";
    const saved = await client.rpc("finish_quotation_logistics_mail", { p_quote: quoteId, p_receipt: receipt.id });
    return saved.error ? "failed" : "sent";
  } catch {
    return "failed";
  }
}
