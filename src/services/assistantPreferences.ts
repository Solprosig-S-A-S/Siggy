import { appStorage } from "../lib/accountStorage";
import type { ActiveModule } from "../lib/moduleNavigation";
import { sections, type Area } from "./workAreas";

const key = "assistant.preferences.v1";
const areas: Area[] = ["visit", "person", "quote", "request", "project", "order", "message", "bill"];
const sources: Partial<Record<ActiveModule, Area>> = {
  RECEPCION_ORDENES: "request", COTIZADOR_TRI_PANEL: "quote", BATCH_MASIVO_SURA: "quote", LUDICA_ESTUDIO_PEDAGOGICO: "visit",
  TECNICA_CONSULTORIA_SST: "project", LOGISTICA_TRANSPORTE: "order",
  FACILITADOR_PORTAL: "visit", OPERACIONES_PILA_AUDITORIA: "person",
};

export type Preferences = { base?:string; paused: boolean; focus: Area | ""; counts: Partial<Record<Area, number>> };
export const emptyPreferences = (): Preferences => ({ paused: false, focus: "", counts: {} });

export function readPreferences(): Preferences {
  const raw = appStorage.getItem(key);
  if (!raw) return emptyPreferences();
  const data = JSON.parse(raw);
  if (!data || typeof data.paused !== "boolean" || !data.counts || typeof data.counts !== "object" ||
      (data.focus !== "" && !areas.includes(data.focus))) throw Error("Preferencias no disponibles");
  const counts: Preferences["counts"] = {};
  for (const area of areas) {
    const total = data.counts[area];
    if (total != null) {
      if (!Number.isInteger(total) || total < 0 || total > 60) throw Error("Frecuencia no válida");
      counts[area] = total;
    }
  }
  if (data.base!==undefined) decodePrompt(data.base,areas);
  return { base:data.base, paused: data.paused, focus: data.focus, counts };
}

export function assistantPrompt(p: Preferences, allowed:Area[] = areas) {
  const top = allowed.filter(a=>(p.counts[a] ?? 0)>=2)
    .sort((a,b)=>(p.counts[b] ?? 0)-(p.counts[a] ?? 0))[0];
  return [
    p.focus && allowed.includes(p.focus) ? "Prioriza "+sections[p.focus]+"." : "",
    p.paused ? "Pausa el aprendizaje." : top ? "Suelo trabajar en "+sections[top]+"." : "",
  ].filter(Boolean).join(" ");
}

export function decodePrompt(text:unknown, allowed:Area[]): Preferences {
  if (typeof text!=="string" || text.length>120) throw Error("Frase no válida");
  const p = emptyPreferences();
  p.base = text;
  p.paused = text.includes("Pausa el aprendizaje.");
  p.focus = allowed.find(a=>text.includes("Prioriza "+sections[a]+".")) ?? "";
  const frequent = allowed.find(a=>text.includes("Suelo trabajar en "+sections[a]+"."));
  if (frequent) p.counts[frequent] = 2;
  if (assistantPrompt(p,allowed)!==text) throw Error("Frase no reconocida");
  return p;
}

export function writePreferences(next:Preferences) {
  appStorage.setItem(key, JSON.stringify(next));
  window.dispatchEvent(new Event("siggy:assistant-preferences"));
}

export function updatePreferences(patch: Partial<Preferences>) {
  const previous = readPreferences();
  const next = { ...previous, ...patch };
  writePreferences(next);
  if (assistantPrompt(previous)!==assistantPrompt(next)) {
    window.dispatchEvent(new Event("siggy:assistant-sync"));
  }
  return next;
}

// Only area weights are kept. Recent choices gradually outweigh older patterns.
export function learnArea(area: Area | undefined) {
  if (!area) return;
  try {
    const { paused, counts } = readPreferences();
    if (paused) return;
    if (Object.values(counts).reduce((n, x) => n + x, 0) >= 60) {
      for (const k of areas) if (counts[k]) counts[k] = Math.floor(counts[k]! / 2);
    }
    counts[area] = (counts[area] ?? 0) + 1;
    updatePreferences({ counts });
  } catch {
    // Storage failure must not interrupt navigation or replace unreadable preferences.
  }
}

export const moduleArea = (module?: ActiveModule) => module && sources[module];
