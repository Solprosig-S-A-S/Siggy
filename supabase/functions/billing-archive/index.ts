import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { jsonResponse } from "../_shared/cors.ts";
import { parseStorageReference } from "../_shared/storageReferences.ts";

interface Job {
  claim_id: string;
  claim_version: string;
  accepted_by: string;
  claim_code: string;
  billing_period: string;
  lease_id: string;
  files: Array<{ url: string; kind: "cuenta" | "pila" | "soporte" }>;
}
class ArchiveIssue extends Error {
  constructor(message: string, readonly permanent = false) { super(message); }
}

const fileLimit = 8 * 1024 * 1024;

async function verifyWorker(request: Request, key: string) {
  if (key.length < 32) return false;
  const received = request.headers.get("authorization") || "";
  const encoder = new TextEncoder();
  const expected = await crypto.subtle.digest("SHA-256", encoder.encode(`Bearer ${key}`));
  const actual = await crypto.subtle.digest("SHA-256", encoder.encode(received));
  const receivedBytes = new Uint8Array(actual);
  return new Uint8Array(expected).reduce((difference, byte, index) => difference | (byte ^ receivedBytes[index]), 0) === 0;
}

async function dropboxToken(key: string, secret: string, refresh: string): Promise<string> {
  const response = await fetch("https://api.dropbox.com/oauth2/token", {
    method: "POST", signal: AbortSignal.timeout(10_000), redirect: "error",
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: key, client_secret: secret, refresh_token: refresh }),
  });
  if (!response.ok) throw new ArchiveIssue("Dropbox no confirmó la autorización.");
  const data = await response.json();
  if (typeof data.access_token !== "string" || !data.access_token) throw new ArchiveIssue("Dropbox no entregó una sesión válida.");
  return data.access_token;
}

function archiveReference(ref: string, job: Job, projectUrl: string) {
  const code = job.claim_code.replace(/[^a-zA-Z0-9_-]/g, "_");
  const object = parseStorageReference(ref, projectUrl);
  const base = `${job.accepted_by}/cuentas_cobro/${code}/`;
  if (object.bucket !== "documentos-firmados" || !object.path.startsWith(base) ||
      object.path.slice(base.length).includes("/")) throw new ArchiveIssue("Hay un soporte fuera de esta cuenta.", true);
  return object;
}

async function archiveJob(client: SupabaseClient, job: Job, projectUrl: string, destination: string, token: string) {
  if (!job.files.some(file => file.kind === "cuenta")) throw new ArchiveIssue("La cuenta no tiene un PDF confirmado para archivar.", true);
  if (job.files.length > 8 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(job.billing_period)) {
    throw new ArchiveIssue("Revisa el período y la cantidad de soportes de esta cuenta.", true);
  }
  const code = job.claim_code.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 72);
  const folder = `${destination}/${job.billing_period}/${code}-${job.claim_version.slice(0, 16)}`;
  const sources = job.files.map<Job["files"][number] & {
    bytes?: Uint8Array<ArrayBuffer>;
    object?: { bucket: string; path: string };
  }>(file => {
    if (file.url.startsWith("data:application/pdf;base64,") && file.kind === "cuenta") {
      if (file.url.length > Math.ceil(fileLimit * 4 / 3) + 40) throw new ArchiveIssue("El PDF supera el tamaño de archivo admitido.", true);
      try { return { ...file, bytes: Uint8Array.from(atob(file.url.split(",", 2)[1]), char => char.charCodeAt(0)) }; }
      catch { throw new ArchiveIssue("La cuenta tiene un PDF inválido.", true); }
    }
    try { return { ...file, object: archiveReference(file.url, job, projectUrl) }; }
    catch { throw new ArchiveIssue("Hay un soporte fuera de esta cuenta o sin referencia de archivo válida.", true); }
  });
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index];
    let bytes = source.bytes;
    if (!bytes && source.object) {
      const result = await client.storage.from(source.object.bucket).download(source.object.path);
      if (result.error || !result.data) throw new ArchiveIssue("Supabase no pudo recuperar uno de los soportes.");
      if (result.data.size > fileLimit) throw new ArchiveIssue("Un soporte supera 8 MB.", true);
      bytes = new Uint8Array(await result.data.arrayBuffer());
    }
    if (!bytes || !bytes.length || bytes.length > fileLimit) throw new ArchiveIssue("Hay un soporte vacío o demasiado grande.", true);
    const original = source.object?.path.split("/").pop() || "";
    const rawExtension = original.match(/\.(pdf|jpe?g|png|webp|xlsx|docx)$/i)?.[1].toLowerCase();
    const signature = String.fromCharCode(...bytes.slice(0, 5));
    if (source.kind === "cuenta" && signature !== "%PDF-") throw new ArchiveIssue("El documento principal no es un PDF válido.", true);
    const extension = signature === "%PDF-" ? "pdf"
      : signature.startsWith("\xff\xd8\xff") ? "jpg"
      : signature.startsWith("\x89PNG") ? "png"
      : rawExtension || "bin";
    const path = `${folder}/${source.kind}-${index + 1}.${extension}`;
    const response = await fetch("https://content.dropboxapi.com/2/files/upload", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12_000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream",
        "Dropbox-API-Arg": JSON.stringify({ path, mode: "overwrite", autorename: false, mute: true }) },
      body: bytes as Uint8Array<ArrayBuffer>,
    });
    if (!response.ok) throw new ArchiveIssue("Dropbox no confirmó la copia de un soporte.");
    await response.body?.cancel();
  }
}

Deno.serve(async request => {
  if (request.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  if (!await verifyWorker(request, Deno.env.get("BILLING_ARCHIVE_WORKER_KEY") || "")) return jsonResponse({ message: "Acceso denegado." }, 403);
  const projectUrl = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("BILLING_DROPBOX_APP_KEY") || "";
  const secret = Deno.env.get("BILLING_DROPBOX_APP_SECRET") || "";
  const refresh = Deno.env.get("BILLING_DROPBOX_REFRESH_TOKEN") || "";
  const destination = Deno.env.get("BILLING_DROPBOX_FOLDER") || "";
  if (!key || !secret || !refresh || !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(destination)) {
    return jsonResponse({ message: "Falta configurar el archivo de Contabilidad." }, 503);
  }
  const client = createClient(projectUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: job, error } = await client.rpc("claim_billing_archive");
  if (error) return jsonResponse({ message: "La cola de archivo no está disponible." }, 503);
  if (!job) return jsonResponse({ processed: 0 });
  const started = Date.now();
  let result = "archived", failure: string | undefined;
  try {
    await archiveJob(client, job, projectUrl, destination, await dropboxToken(key, secret, refresh));
  } catch (error) {
    failure = error instanceof ArchiveIssue ? error.message : "No se pudo completar el archivo. Se reintentará.";
    result = error instanceof ArchiveIssue && error.permanent ? "blocked" : "queued";
  }
  const saved = await client.rpc("finish_billing_archive", { p_claim: job.claim_id, p_version: job.claim_version, p_lease: job.lease_id,
    p_result: result, p_failure: failure });
  if (saved.error || !saved.data) return jsonResponse({ message: "No se pudo confirmar el resultado del archivo." }, 503);
  return jsonResponse({ processed: 1, status: result, elapsedMs: Date.now() - started });
});
