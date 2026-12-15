import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { jsonResponse } from "./cors.ts";

export async function requestCompanyDetails(admin: SupabaseClient, id: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  if (!key || !from) return jsonResponse({ message: "El correo de SIGGY está pendiente de configuración." });
  const profile = await admin
    .from("service_company_profiles")
    .select("approved_email,approved_at,receipt")
    .eq("company_id", id)
    .single();
  const company = await admin
    .from("empresas")
    .select("contacto_email,nombre_razon_social")
    .eq("id", id)
    .eq("activo", true)
    .single();
  const email = profile.data?.approved_email;
  if (
    profile.error ||
    company.error ||
    !email ||
    email !== company.data?.contacto_email ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)
  ) {
    return jsonResponse({ message: "Revisa la aprobación comercial y el correo registrado." });
  }
  if (profile.data?.receipt) return jsonResponse({ sent: true });
  const at = profile.data?.approved_at;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": "company-request/" + id + "/" + at,
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "SOLPROSIG · Datos para la prestación del servicio",
        text:
          "Buen día, equipo de " +
          company.data?.nombre_razon_social +
          ".\n\nPara preparar el servicio, por favor confirmen su razón social, NIT, dirección, municipio, persona de contacto, teléfono y correo de facturación. Si el servicio es para otra empresa, indiquen también sus datos y la referencia de la orden.\n\nPueden responder a este correo. Muchas gracias.\nSOLPROSIG",
      }),
    });
    const receipt = response.ok && (await response.json())?.id;
    if (typeof receipt !== "string" || !receipt) throw new Error();
    const saved = await admin
      .from("service_company_profiles")
      .update({ receipt })
      .eq("company_id", id)
      .eq("approved_at", at)
      .select("company_id")
      .single();
    if (saved.error)
      return jsonResponse({
        message:
          "El proveedor aceptó el correo, pero falta guardar el comprobante. Revisa el envío antes de repetirlo.",
      });
    return jsonResponse({ sent: true });
  } catch {
    return jsonResponse({
      message: "No se pudo confirmar el envío. Revisa el correo y vuelve a intentarlo.",
    });
  }
}
