import type { TechnicalModule } from "../../supabase/functions/_shared/technicalModules";
import { captureAccountGuard, getAccountStorageScope } from "../lib/accountStorage";
import { technicalSimulation } from "../lib/technicalSimulationMode";
import { restoreColumnFormula } from "./moduleFormula";

export interface HistoryEntry {
  id: string;
  at: number;
  reason: string;
  source: "cloud" | "local";
  title: string;
  moduleId?: string;
  restricted?: boolean;
  rows?: number;
  columns?: number;
  module?: TechnicalModule;
  note?: string;
}
type LocalEntry = HistoryEntry & { scope: string; day: string };
const date = new Intl.DateTimeFormat("sv-SE", { timeZone:"America/Bogota", year:"numeric", month:"2-digit", day:"2-digit" });
export const historyDay = (at = Date.now()) => date.format(at);
export const historyTime = new Intl.DateTimeFormat("es-CO", { timeZone:"America/Bogota", hour:"2-digit", minute:"2-digit", second:"2-digit" });
export const historyWarning = "No se pudo proteger el cambio en el historial de hoy. Comprueba el espacio y los permisos del navegador.";
const scope = (project: string) => JSON.stringify([getAccountStorageScope(), project]);
const database = "siggy-daily-module-history" + (technicalSimulation ? "-simulation" : "");

let connection: Promise<IDBDatabase> | undefined;
function open() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve,reject) => {
      const request = indexedDB.open(database,1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const entries = db.createObjectStore("entries",{ keyPath:"id" });
        entries.createIndex("day","day");
        entries.createIndex("scope",["scope","day"]);
        db.createObjectStore("content");
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        db.onclose = () => { connection = undefined; };
        resolve(db);
      };
    });
    connection.catch(() => { connection = undefined; });
  }
  return connection;
}

async function run<T>(write: boolean, start: (meta:IDBObjectStore, data:IDBObjectStore, done:(t:T) => void) => void) {
  const db = await open();
  return new Promise<T>((resolve,reject) => {
    const tx = db.transaction(["entries","content"],write ? "readwrite" : "readonly");
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error(historyWarning));
    try { start(tx.objectStore("entries"),tx.objectStore("content"),value => { result = value; }); }
    catch (cause) { tx.abort(); reject(cause); }
  });
}

// Metadata and content are removed together, including expired entries of signed-out accounts.
export function purgeModuleHistory() {
  return run<void>(true,(meta,data) => {
    const request = meta.index("day").openKeyCursor(IDBKeyRange.upperBound(historyDay(),true));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      meta.delete(cursor.primaryKey);
      data.delete(cursor.primaryKey);
      cursor.continue();
    };
  });
}

export function startHistoryCleanup() {
  let timer: number;
  function check() {
    window.clearTimeout(timer);
    const today = historyDay();
    try {
      for (const key of Object.keys(sessionStorage)) {
        const date = key.match(/^siggy-sheet:.*:module:[^:]+:recover-(\d{4}-\d{2}-\d{2})-/)?.[1];
        if (date && date < today) sessionStorage.removeItem(key);
      }
    } catch { /* Session storage can be blocked independently of IndexedDB. */ }
    void purgeModuleHistory().catch(() => { /* A blocked store also reports a warning on use. */ });
    const tomorrow = Date.parse(historyDay() + "T00:00:00-05:00") + 86400000;
    timer = window.setTimeout(check, Math.max(1000, tomorrow-Date.now()+50));
  }
  check();
  window.addEventListener("pageshow",check);
  document.addEventListener("visibilitychange",() => { if (!document.hidden) check(); });
}

export async function protectChange(project:string, reason:string, value:TechnicalModule | string) {
  return saveEntry(scope(project), reason, value, typeof value === "string" ? { title:"Nota personal" } : {
    moduleId:value.id, title:value.title.trim() || "Módulo sin nombre", restricted:value.restricted,
    rows:value.rows.length, columns:value.fields.length,
  });
}

async function saveEntry(owner:string, reason:string, value:unknown, info:Pick<HistoryEntry,"title"|"moduleId"|"restricted"|"rows"|"columns">) {
  const guard = captureAccountGuard();
  const at = Date.now(), day = historyDay(at);
  const entry: LocalEntry = {
    scope:owner, day, at, id:crypto.randomUUID(), reason, source:"local", ...info,
  };
  await run<void>(true,(meta,data) => {
    guard();
    meta.add(entry);
    data.add(value,entry.id);
  });
  guard();
  if (day !== historyDay()) throw new Error("Cambió el día. Repite la operación.");
}

async function readEntries<T>(owner:string, id?:string) {
  const guard = captureAccountGuard(), today = historyDay();
  const entries = await run<(LocalEntry & { value?:T })[]>(false,(meta,data,done) => {
    if (!id) {
      const req = meta.index("scope").getAll([owner,today]);
      req.onsuccess = () => done(req.result);
      return;
    }
    const info = meta.get(id);
    info.onsuccess = () => {
      const entry = info.result as LocalEntry | undefined;
      if (!entry || entry.scope !== owner || entry.day !== today) return done([]);
      const content = data.get(id);
      content.onsuccess = () => done([{...entry, value:content.result}]);
    };
  });
  guard();
  return today === historyDay() ? entries : [];
}

export async function localModuleHistory(project:string, id?:string):Promise<HistoryEntry[]> {
  return (await readEntries<TechnicalModule|string>(scope(project),id)).map(({value,...entry}) =>
    typeof value === "string" ? {...entry,note:value} : {...entry,module:value});
}

// Keep editor copies separate even if a project happens to have the same name.
const editorScope = (section:string) => JSON.stringify([getAccountStorageScope(),"editor",section]);
export async function protectEditor<T>(section:string, title:string, value:T, reason="Antes de eliminar") {
  const guard = captureAccountGuard();
  try { await saveEntry(editorScope(section),reason,value,{title}); }
  catch { guard(); throw new Error(historyWarning); }
  guard();
}

export function editorHistory(section:string) {
  return readEntries(editorScope(section)).then(rows => rows.sort((a,b) => b.at-a.at));
}

export async function readEditorCopy<T>(section:string,id:string) {
  const [row] = await readEntries<T>(editorScope(section),id);
  if (!row || row.value == null || historyDay(row.at) !== historyDay())
    throw new Error("Esta copia ya no está disponible en el historial de hoy.");
  return row.value;
}

export function visibleHistory(entry:HistoryEntry, modules:TechnicalModule[], finance:boolean) {
  return historyDay(entry.at) === historyDay() &&
    (finance || (!entry.restricted && !entry.module?.restricted && !modules.some(m => m.id === entry.moduleId && m.restricted)));
}

export function moduleChange(before:TechnicalModule, after:TechnicalModule) {
  if (after.fields.length < before.fields.length) return "Columna eliminada";
  if (after.rows.length < before.rows.length) return "Fila eliminada";
  if (before.title && before.title !== after.title) return "Nombre anterior";
  if (before.description && before.description !== after.description) return "Descripción anterior";
  if (before.fields !== after.fields) {
    const fields = new Map(after.fields.map(f => [f.id,f]));
    for (const old of before.fields) {
      const next = fields.get(old.id);
      if (next && (old.kind !== next.kind || (old.formula && old.formula !== next.formula) ||
        (old.name && old.name !== next.name) || (old.choices && old.choices !== next.choices))) return "Configuración anterior";
    }
  }
  if (before.rows !== after.rows) {
    const rows = new Map(after.rows.map(r => [r.id,r]));
    for (const old of before.rows) {
      const next = rows.get(old.id);
      if (!next || old === next) continue;
      if (old.formulas && Object.keys(old.formulas).some(id => old.formulas?.[id] !== next.formulas?.[id]))
        return "Fórmula anterior";
      if (Object.entries(old.cells).some(([id,v]) => v && v !== next.cells[id])) return "Datos anteriores";
    }
  }
  return "";
}

// A previous version can fill holes, but never replaces a value, a formula or a renamed field.
function insertMissing<T extends { id:string }>(current:T[], previous:T[]) {
  const result = [...current];
  const known = new Set(current.map(item => item.id));
  previous.forEach((item,index) => {
    if (!known.has(item.id)) result.splice(index,0,item);
  });
  return result;
}

export function recoverMissing(current:TechnicalModule, previous:TechnicalModule) {
  if (current.id !== previous.id || current.restricted !== previous.restricted)
    throw new Error("No es posible combinar versiones con distinto módulo o acceso.");
  const merged = insertMissing(current.fields,previous.fields);
  const existing = new Set(current.fields.map(field => field.id));
  const fields = merged.map(field => !existing.has(field.id) && field.kind === "formula" && field.formula
    ? {...field,formula:restoreColumnFormula(field.formula,previous.fields,merged)}
    : field);
  const kinds = new Map(previous.fields.map(f => [f.id,f.kind]));
  const old = new Map(previous.rows.map(r => [r.id,r]));
  let values = 0;
  const rows = insertMissing(current.rows,previous.rows).map(row => {
    const prior = old.get(row.id);
    if (!prior) return row;
    if (prior === row) {
      // A removed row is copied as a unit, including any old values and operations.
      for (const field of fields) {
        if (kinds.has(field.id) && field.kind !== kinds.get(field.id) &&
            (prior.cells[field.id] || prior.formulas?.[field.id]))
          throw new Error("Cambió el tipo de la columna [" + field.name + "]. Recupera una copia para revisarla.");
      }
      return row;
    }
    const cells = { ...row.cells }, formulas = { ...row.formulas };
    for (const f of fields) {
      const id = f.id;
      if (cells[id] || formulas[id] || f.kind === "formula" || f.kind !== kinds.get(id)) continue;
      if (prior.formulas?.[id]) {
        delete cells[id];
        formulas[id] = prior.formulas[id];
      } else if (prior.cells[id]) cells[id] = prior.cells[id];
      else continue;
      values++;
    }
    return { ...row, cells, ...(Object.keys(formulas).length ? { formulas } : {}) };
  });
  return { module:{...current,fields,rows,version:current.version+1}, values,
    rows:rows.length-current.rows.length, columns:fields.length-current.fields.length };
}
