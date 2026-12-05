import { captureAccountGuard } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
import { getAccountScope, getAccountStorageScope } from "../lib/accountStorage";
import { getRuntimeConfig, getSupabaseClient } from "../lib/supabase";
import { parseStorageReference } from "../../supabase/functions/_shared/storageReferences.ts";
import { listPendingFiles, persistPendingFile, writeLocalRecord, PendingFile, readLocalRecord } from "./localPersistence";

export async function uploadStoredFile(record: PendingFile): Promise<string> {
  const assertAccount = captureAccountGuard();
  if (!record.path.startsWith(`${getAccountScope()}/`)) throw new Error("El archivo pertenece a otra cuenta.");
  const client = getSupabaseClient();
  if (!client) throw new Error("Configura Supabase para subir los archivos pendientes.");
  const { error } = await client.storage.from(record.bucket).upload(record.path, record.file, { contentType: record.file.type || "application/octet-stream", upsert: true });
  assertAccount();
  if (error) throw new Error(error.message || "Supabase no confirmó la subida del archivo.");
  let url = "";
  {
    const { data, error: signError } = await client.storage.from(record.bucket).createSignedUrl(record.path, 3600);
    assertAccount();
    if (signError || !data?.signedUrl) throw new Error("El archivo se subió, pero no se pudo obtener un enlace de acceso.");
    url = data.signedUrl;
  }
  const canonicalRef = `storage://${record.bucket}/${record.path}`;
  await writeLocalRecord(`file:${record.id}`, { ...record, cloudUrl: canonicalRef, lastError: undefined });
  assertAccount();
  return url;
}

export async function storeAndUploadFile(bucket: string, path: string, file: File, localOnly = false) {
  const assertAccount = captureAccountGuard();
  const account = getAccountScope();
  if (!path.startsWith(`${account}/`)) path = `${account}/${path}`;
  const record = await persistPendingFile(bucket, path, file);
  assertAccount();
  if (localOnly) return { url: record.localUrl, uploadedToCloud: false };
  try { return { url: await uploadStoredFile(record), uploadedToCloud: true }; }
  catch (error) {
    assertAccount();
    await writeLocalRecord(`file:${record.id}`, { ...record, lastError: error instanceof Error ? error.message : "No se pudo subir el archivo." });
    assertAccount();
    window.dispatchEvent(new Event("siggy_pending_files_updated"));
    return { url: record.localUrl, uploadedToCloud: false };
  }
}

export async function resolveStoredFileUrl(url: string): Promise<string> {
  const assertAccount = captureAccountGuard();
  if (!url) return url;
  if (!url.startsWith("storage://")) {
    let target: URL;
    try { target = new URL(url, location.origin); }
    catch { throw new Error("La dirección del archivo no es válida."); }
    if (!["https:", "http:", "blob:"].includes(target.protocol) || target.username || target.password) {
      throw new Error("La dirección del archivo no está permitida.");
    }
  }
  const match = url.match(/\/_siggy\/files\/([^/]+)\/([\w-]+)/);
  if (match) {
    if (match[1] !== getAccountStorageScope()) throw new Error("El archivo local pertenece a otra cuenta o perfil.");
    const record = await readLocalRecord<PendingFile>(`file:${match[2]}`);
    assertAccount();
    if (!record?.cloudUrl) return url;
    url = record.cloudUrl;
  }
  const client = getSupabaseClient();
  const configured = getRuntimeConfig().supabaseUrl;
  if (!client || !configured) return url;
  if (!url.startsWith("storage://")) {
    let parsed: URL;
    try { parsed = new URL(url); } catch { return url; }
    if (parsed.origin !== new URL(configured).origin || !parsed.pathname.startsWith("/storage/v1/object/")) return url;
  }
  const object = parseStorageReference(url, configured);
  const { data, error } = await client.storage.from(object.bucket).createSignedUrl(object.path, 3600);
  assertAccount();
  if (error || !data?.signedUrl) throw new Error("No se pudo renovar el acceso al archivo. Comprueba tu sesión y sus permisos.");
  return data.signedUrl;
}

let retrying = false;
export async function retryPendingFiles(): Promise<{ uploaded: number; pending: number; errors: string[] }> {
  const assertAccount = captureAccountGuard();
  if (retrying) return { uploaded: 0, pending: (await listPendingFiles()).length, errors: ["Ya hay una sincronización en curso."] };
  retrying = true;
  const errors: string[] = [], replacements = new Map<string, string>();
  try {
    for (const file of await listPendingFiles()) {
      try {
        replacements.set(file.localUrl, await uploadStoredFile(file));
        assertAccount();
      }
      catch (error) {
        assertAccount(); errors.push(`${file.file.name}: ${error instanceof Error ? error.message : "No se pudo subir."}`);
      }
    }
    const replace = (raw: string) => { for (const [local, remote] of replacements) raw = raw.replaceAll(local, remote); return raw; };
    if (replacements.size) {
      for (const key of localStorage.keys().filter(key => key.startsWith("siggy_"))) {
        const old = localStorage.getItem(key)!; const updated = replace(old);
        if (updated !== old) localStorage.setItem(key, updated);
      }
      window.dispatchEvent(new Event("siggy_files_synced"));
    }
    return { uploaded: replacements.size, pending: (await listPendingFiles()).length, errors };
  } finally { retrying = false; window.dispatchEvent(new Event("siggy_pending_files_updated")); }
}
