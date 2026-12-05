import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { jsonResponse } from "../_shared/cors.ts";

type Job = { bucket_id: string; object_name: string; source_updated_at: string; lease_id: string };
const maxBytes = 20 * 1024 * 1024;

async function authorized(request: Request, key: string): Promise<boolean> {
  if (key.length < 32) return false;
  const encode = new TextEncoder();
  const expected = new Uint8Array(await crypto.subtle.digest("SHA-256", encode.encode(`Bearer ${key}`)));
  const actual = new Uint8Array(await crypto.subtle.digest("SHA-256", encode.encode(request.headers.get("authorization") || "")));
  return expected.reduce((difference, byte, index) => difference | (byte ^ actual[index]), 0) === 0;
}

async function token(key: string, secret: string, refresh: string): Promise<string> {
  const response = await fetch("https://api.dropbox.com/oauth2/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: key, client_secret: secret, refresh_token: refresh }),
  });
  if (!response.ok) throw new Error("Dropbox no confirmó la autorización.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("access_token" in data) || typeof data.access_token !== "string" || !data.access_token)
    throw new Error("Dropbox no entregó una sesión válida.");
  return data.access_token;
}

async function destinationPath(folder: string, job: Job): Promise<string> {
  // Include the source revision so a delayed worker cannot overwrite a newer copy.
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${job.bucket_id}\0${job.object_name}\0${job.source_updated_at}`));
  const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
  const bucket = job.bucket_id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "bucket";
  const name = (job.object_name.split("/").pop() || "archivo").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "archivo";
  return `${folder}/${bucket}/${hash}-${name}`;
}

Deno.serve(async request => {
  if (request.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  if (!await authorized(request, Deno.env.get("DROPBOX_BACKUP_WORKER_KEY") || "")) return jsonResponse({ message: "Acceso denegado." }, 403);
  const key = Deno.env.get("BILLING_DROPBOX_APP_KEY") || "", secret = Deno.env.get("BILLING_DROPBOX_APP_SECRET") || "";
  const refresh = Deno.env.get("BILLING_DROPBOX_REFRESH_TOKEN") || "", folder = Deno.env.get("DROPBOX_BACKUP_FOLDER") || "";
  if (!key || !secret || !refresh || !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(folder))
    return jsonResponse({ message: "Falta configurar la copia de Dropbox." }, 503);
  const client = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    { auth: { persistSession: false, autoRefreshToken: false } });
  const claimed = await client.rpc("claim_dropbox_storage_backup");
  if (claimed.error) return jsonResponse({ message: "La cola de copia no está disponible." }, 503);
  if (!claimed.data) return jsonResponse({ processed: 0 });
  const job = claimed.data as Job;
  let failure: string | null = null;
  try {
    const downloaded = await client.storage.from(job.bucket_id).download(job.object_name);
    if (downloaded.error || !downloaded.data) throw new Error("No se pudo recuperar el archivo de Supabase.");
    if (downloaded.data.size > maxBytes) throw new Error("El archivo supera el límite de copia de 20 MB.");
    const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
    const upload = await fetch("https://content.dropboxapi.com/2/files/upload", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${await token(key, secret, refresh)}`, "Content-Type": "application/octet-stream",
        "Dropbox-API-Arg": JSON.stringify({ path: await destinationPath(folder, job), mode: "overwrite", autorename: false, mute: true }) },
      body: bytes,
    });
    if (!upload.ok) throw new Error("Dropbox no confirmó la copia del archivo.");
    await upload.body?.cancel();
  } catch (error) { failure = error instanceof Error ? error.message : "No se pudo copiar el archivo."; }
  const finished = await client.rpc("finish_dropbox_storage_backup", {
    p_bucket: job.bucket_id, p_name: job.object_name, p_lease: job.lease_id, p_ok: failure === null, p_error: failure,
  });
  if (finished.error || !finished.data) return jsonResponse({ message: "La copia cambió durante el envío; se volverá a revisar." }, 409);
  return jsonResponse({ processed: 1, status: failure ? "queued" : "archived" });
});
