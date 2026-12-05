// Copied into the isolated project before local Edge Functions start.
const api = Deno.env.get("SUPABASE_URL") ?? "";
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (!/^http:\/\/(?:kong|127\.0\.0\.1|localhost)(?::\d+)?$/.test(api) || !service) {
  throw new Error("El correo de prueba solo admite el Supabase local.");
}
const send = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== "https://api.resend.com" || url.pathname !== "/emails") {
    return send(input, options);
  }
  const message = JSON.parse(String(options?.body ?? "{}"));
  const recipients = Array.isArray(message.to) ? message.to : [message.to];
  if (!recipients.length || recipients.some(email => !/^[^@]+@example\.test$/i.test(String(email)))) {
    return Response.json({ message: "El buzón de prueba solo admite destinatarios @example.test." }, { status: 400 });
  }
  const key = new Headers(options?.headers).get("idempotency-key") ?? crypto.randomUUID();
  const id = `QA-${key.replace(/[^A-Za-z0-9_-]/g, "")}`;
  const stored = await send(`${api}/storage/v1/object/siggy-qa-mail/${id}.json`, {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify({ to: recipients, subject: message.subject, html: message.html, time: new Date().toISOString() }),
  });
  return stored.ok
    ? Response.json({ id })
    : Response.json({ message: "El buzón local no pudo conservar el mensaje." }, { status: 502 });
};
