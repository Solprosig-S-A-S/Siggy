// ========================================================================================
// SUPABASE EDGE FUNCTIONS - CORS & SECURITY HEADERS
// ========================================================================================

// One configured production origin; never reflect an untrusted Origin header.
function appOrigin(): string {
  try {
    const url = new URL(Deno.env.get("APP_SITE_URL") || "");
    return url.protocol === "https:" && !url.username && !url.password ? url.origin : "";
  } catch { return ""; }
}

export const corsHeaders: Record<string, string> = {
  ...(appOrigin() ? { "Access-Control-Allow-Origin": appOrigin() } : {}),
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-siggy-role, x-request-id",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Vary": "Origin",
};

export function handleCorsPreflight(req: Request): Response | null {
  const origin = req.headers.get("origin");
  // Native clients have no Origin and still require authentication separately.
  if (origin !== null && origin !== appOrigin()) {
    return jsonResponse({ message: "Origen no permitido." }, 403);
  }
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }
  return null;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

