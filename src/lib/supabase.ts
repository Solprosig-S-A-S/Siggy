// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — CLIENTE SUPABASE DINÁMICO Y GESTOR DE CREDENCIALES EN VIVO
// ========================================================================================

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { technicalSimulation } from "./technicalSimulationMode";

export interface RuntimeCloudConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const CONFIG_STORAGE_KEY = "siggy_v45_cloud_credentials";

export function getRuntimeConfig(): RuntimeCloudConfig {
  if (technicalSimulation) return { supabaseUrl: "", supabaseAnonKey: "" };
  const env = import.meta.env;
  if (env.MODE === "qa") {
    return env.VITE_SUPABASE_URL === "https://localhost:5188"
      ? { supabaseUrl: env.VITE_SUPABASE_URL, supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || "" }
      : { supabaseUrl: "", supabaseAnonKey: "" };
  }
  let parsed: Partial<RuntimeCloudConfig> = {};
  try {
    const previous = JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY) || "{}");
    parsed = { supabaseUrl: previous.supabaseUrl, supabaseAnonKey: previous.supabaseAnonKey };
    // Remove secrets stored by previous versions from browser persistence.
    if (previous.geminiApiKey || previous.anthropicApiKey || previous.resendApiKey) localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(parsed));
    localStorage.removeItem("siggy_gemini_config_revision");
  } catch { /* Public environment settings remain available. */ }
  return { supabaseUrl: parsed.supabaseUrl || env.VITE_SUPABASE_URL || "", supabaseAnonKey: parsed.supabaseAnonKey || env.VITE_SUPABASE_ANON_KEY || "" };
}

export function saveRuntimeConfig(config: RuntimeCloudConfig): void {
  if (technicalSimulation) throw new Error("El simulador utiliza los datos de este navegador.");
  if (import.meta.env.MODE === "qa") throw new Error("La conexión del entorno de pruebas es local y fija.");
  const trimmedUrl = config.supabaseUrl.trim();
  const trimmedKey = config.supabaseAnonKey.trim();
  if (trimmedUrl) {
    let parsedUrl: URL;
    try { parsedUrl = new URL(trimmedUrl); } catch { throw new Error("La URL de Supabase no es válida."); }
    if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
      throw new Error("La URL de Supabase debe usar HTTPS sin credenciales embebidas.");
    }
  }
  if (trimmedKey.startsWith("sb_secret_")) throw new Error("Utiliza la clave pública de Supabase; la clave secreta pertenece al servidor.");
  try {
    const segment = (trimmedKey.split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = segment + "=".repeat((4 - (segment.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (payload.role === "service_role") throw new Error("La clave service_role no se puede guardar en el navegador. Utiliza la clave pública anon.");
  } catch (error) { if (error instanceof Error && error.message.includes("service_role")) throw error; }
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ supabaseUrl: trimmedUrl, supabaseAnonKey: trimmedKey }));
  cachedClient = null;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const cfg = getRuntimeConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
  const url = cfg.supabaseUrl;
  const key = cfg.supabaseAnonKey;
  cachedClient = createClient(url, key);
  return cachedClient;
}

export const supabase: SupabaseClient | null = getSupabaseClient();

export function isLiveSupabaseConfigured(): boolean {
  const cfg = getRuntimeConfig();
  return Boolean(
    cfg.supabaseUrl &&
      cfg.supabaseUrl.startsWith("https://") &&
      cfg.supabaseAnonKey &&
      cfg.supabaseAnonKey.length > 20,
  );
}

export function isLiveGeminiConfigured(): boolean {
  if (technicalSimulation) return false;
  // Route configured, not a claim that Google is reachable. Requests report actual status.
  return Boolean(import.meta.env.DEV || import.meta.env.MODE === "review" || isLiveSupabaseConfigured());
}

/** Configuration does not grant access: sharing requires a real Auth session. */
export async function hasCloudSession(): Promise<boolean> {
  try { return Boolean((await getSupabaseClient()?.auth.getSession())?.data?.session?.access_token); }
  catch { return false; }
}

export function formatCOPCurrency(value: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);
}
