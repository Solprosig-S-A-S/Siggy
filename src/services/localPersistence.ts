import type { WorkspaceDraft } from "../types/workspace";
export type { WorkspaceDraft } from "../types/workspace";
import { getAccountStorageScope, captureAccountGuard } from "../lib/accountStorage";
const DATABASE = "siggy-durable-workspace";
const STORE = "records";

export async function openLocalDatabase(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) throw new Error("Este navegador no permite almacenamiento persistente. Actívalo para conservar borradores y archivos.");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("No se pudo abrir el almacenamiento de este navegador."));
  });
}

export async function readLocalRecord<T>(key: string): Promise<T | undefined> {
  key = `${getAccountStorageScope()}|${key}`;
  const db = await openLocalDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readonly");
    const request = transaction.objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("No se pudo recuperar el borrador guardado."));
    transaction.oncomplete = () => db.close();
  });
}

export async function writeLocalRecord(key: string, value: unknown): Promise<void> {
  key = `${getAccountStorageScope()}|${key}`;
  const db = await openLocalDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(value, key);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onabort = transaction.onerror = () => { db.close(); reject(new Error("No se pudo guardar el archivo o borrador. Comprueba el espacio disponible en este navegador.")); };
  });
}

// Atomic compare-and-replace also protects writes made from different tabs.
export async function writeLocalRecordIfRevision(key:string,value:{revision:number},expectedRevision:number):Promise<void>{
  return replaceLocalRecordIfRevision(key,key,value,expectedRevision);
}
export async function replaceLocalRecordIfRevision(key:string,targetKey:string,value:{revision:number},expectedRevision:number):Promise<void>{
  const guard=captureAccountGuard(),scope=getAccountStorageScope();key=`${scope}|${key}`;targetKey=`${scope}|${targetKey}`;const db=await openLocalDatabase();
  try{guard();}catch(error){db.close();throw error;}
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),request=store.get(key);let conflict=false;
    request.onsuccess=()=>{if((request.result?.revision||0)!==expectedRevision){conflict=true;tx.abort();return;}if(targetKey===key){value.revision=Math.max(value.revision,(request.result?.revision||0)+1);store.put(value,key);return;}const target=store.get(targetKey);target.onsuccess=()=>{if(target.result?.pending?.length){conflict=true;tx.abort();return;}value.revision=Math.max(value.revision,(target.result?.revision||0)+1,(request.result?.revision||0)+1);store.put(value,targetKey);store.delete(key);};};
    tx.oncomplete=()=>{db.close();resolve();};
    tx.onabort=tx.onerror=()=>{db.close();reject(new Error(conflict?"El registro cambió en otra ventana. Recarga antes de guardar; tus datos se conservan.":"No se pudo confirmar el guardado local. Comprueba el espacio disponible."));};
  });
}

export async function deleteLocalRecord(key: string): Promise<void> {
  key = `${getAccountStorageScope()}|${key}`;
  const db = await openLocalDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(new Error("No se pudo actualizar la cola de sincronización.")); };
  });
}

export async function readLocalRecords<T>(prefix: string): Promise<T[]> {
  prefix = `${getAccountStorageScope()}|${prefix}`;
  const db = await openLocalDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly"), rows: T[] = [];
    const request = tx.objectStore(STORE).openCursor();
    request.onsuccess = () => { const cursor = request.result; if (!cursor) return; if (String(cursor.key).startsWith(prefix)) rows.push(cursor.value); cursor.continue(); };
    tx.oncomplete = () => { db.close(); resolve(rows); };
    tx.onerror = () => { db.close(); reject(new Error("No se pudieron consultar los registros pendientes.")); };
  });
}

export const loadWorkspaceDraft = () => readLocalRecord<WorkspaceDraft>("active-proposal");
export const saveWorkspaceDraft = (draft: WorkspaceDraft) => writeLocalRecord("active-proposal", draft);

export interface PendingFile { id: string; bucket: string; path: string; file: File; localUrl: string; cloudUrl?: string; lastError?: string }

let workerReady: Promise<void> | null = null;
async function ensureFileWorker() {
  if (!workerReady) workerReady = (async () => {
    if (!("serviceWorker" in navigator)) throw new Error("El navegador no permite conservar archivos. Utiliza HTTPS o localhost.");
    await navigator.serviceWorker.register("/local-files-sw.js");
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller?.scriptURL.endsWith("/local-files-sw.js")) await new Promise<void>((resolve, reject) => {
      const done = () => { if (navigator.serviceWorker.controller?.scriptURL.endsWith("/local-files-sw.js")) { clearTimeout(timer); navigator.serviceWorker.removeEventListener("controllerchange", done); resolve(); } };
      const timer = setTimeout(() => { navigator.serviceWorker.removeEventListener("controllerchange", done); reject(new Error("No se pudo activar el almacenamiento de archivos. Recarga la página.")); }, 5000);
      navigator.serviceWorker.addEventListener("controllerchange", done); done();
    });
  })().catch(error => { workerReady = null; throw error; });
  return workerReady;
}

export async function persistPendingFile(bucket: string, path: string, file: File): Promise<PendingFile> {
  const assertAccount = captureAccountGuard();
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Selecciona un archivo válido de hasta 20 MB.");
  await ensureFileWorker();
  assertAccount();
  const id = crypto.randomUUID();
  const record: PendingFile = { id, bucket, path, file, localUrl: `${location.origin}/_siggy/files/${getAccountStorageScope()}/${id}` };
  await writeLocalRecord(`file:${id}`, record);
  return record;
}

export async function listPendingFiles(): Promise<PendingFile[]> {
  return (await readLocalRecords<PendingFile>("file:")).filter(row => !row.cloudUrl);
}

export function isLocalFileUrl(url: string): boolean { return /\/_siggy\/files\//.test(url) || url.startsWith("blob:") || /^storage:(?!\/\/)/.test(url); }

