import { useEffect, useState } from "react";
import { captureAccountGuard, getAccountStorageScope } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";
import type { AuthenticatedIdentity } from "./authService";
import { availableAreas, type Area } from "./workAreas";
import { assistantPrompt, decodePrompt, readPreferences, writePreferences, type Preferences } from "./assistantPreferences";

type Status = "pending" | "syncing" | "ready" | "offline" | "invalid";
type Sync = { status: Status; conflict?: string };
const pending: Sync = {status:"pending"};
let state: {scope:string; sync:Sync} | undefined;
const changed = "siggy:assistant-preferences";
const retry = "siggy:assistant-sync";

export function useAssistantSettings() {
  const snapshot = () => {
    try {
      const sync = state?.scope === getAccountStorageScope() ? state.sync : pending;
      return { preferences: readPreferences(), sync };
    } catch { return { preferences: null, sync: {status:"invalid"} as Sync }; }
  };
  const [value, setValue] = useState(snapshot);
  useEffect(() => {
    const refresh = () => setValue(snapshot());
    refresh();
    window.addEventListener(changed, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(changed, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return value;
}

export function retryAssistantSync() { window.dispatchEvent(new Event(retry)); }

export function resolvePrompt(remote:string, keepLocal:boolean, areas:Area[]) {
  const local = readPreferences();
  writePreferences(keepLocal ? {...local, base:remote} : decodePrompt(remote,areas));
  retryAssistantSync();
}

// Only one short, validated preference string per role. Never authorize with user metadata.
export async function syncPrompt(identity: Pick<AuthenticatedIdentity,"id"|"role">, guard:()=>void):Promise<Sync> {
  guard();
  if (getAccountStorageScope() !== identity.id + ":" + identity.role) return {status:"offline"};
  const client = getSupabaseClient();
  if (!client) return {status:"offline"};
  const field = "siggy_assistant_v1_" + identity.role;
  const areas = availableAreas(identity.role);
  const { data, error } = await client.auth.getUser();
  guard();
  if (error || data.user?.id !== identity.id || data.user.is_anonymous) return {status:"offline"};
  const remote = data.user.user_metadata?.[field] ?? "";
  let local: Preferences, incoming: Preferences;
  try {
    incoming = decodePrompt(remote,areas);
    local = readPreferences();
  } catch { return {status:"invalid"}; }
  const prompt = assistantPrompt(local,areas);
  if (prompt === remote) {
    if (local.base !== remote) writePreferences({...local,base:remote});
    return {status:"ready"};
  }
  if (prompt === (local.base ?? "")) {
    writePreferences(incoming);
    return {status:"ready"};
  }
  if (remote !== (local.base ?? "")) return {status:"pending",conflict:remote};

  const { data: { session } } = await client.auth.getSession();
  guard();
  if (session?.user.id !== identity.id || client !== getSupabaseClient()) return {status:"offline"};
  const result = await client.auth.updateUser({data:{[field]:prompt}});
  guard();
  if (result.error || result.data.user?.id !== identity.id ||
      result.data.user.user_metadata?.[field] !== prompt) return {status:"offline"};
  // Keep any edits made during the request dirty for the next pass.
  const latest = readPreferences();
  if (latest.base !== local.base && latest.base !== prompt) return pending;
  writePreferences({...latest,base:prompt});
  return assistantPrompt(latest,areas) === prompt ? {status:"ready"} : pending;
}

export function useAssistantSync(identity: AuthenticatedIdentity) {
  useEffect(() => {
    const scope = identity.id + ":" + identity.role;
    if (getAccountStorageScope() !== scope) return;
    const check = captureAccountGuard();
    let active = true, running = false, again = false;
    let timer:number | undefined;
    function guard() {
      check();
      if (!active) throw Error("Sesión cerrada");
    }
    function publish(sync: Sync) {
      state = {scope,sync};
      window.dispatchEvent(new Event(changed));
    }
    async function run() {
      if (!active) return;
      if (running) { again = true; return; }
      running = true;
      publish({status:"syncing"});
      try {
        const result = await syncPrompt(identity,guard);
        guard();
        publish(result);
        if (result.status==="pending" && result.conflict===undefined) again=true;
      } catch {
        if (active) publish({status:"offline"});
      } finally {
        running = false;
        if (again && active) { again=false; schedule(); }
      }
    }
    function schedule() {
      window.clearTimeout(timer);
      publish(pending);
      timer = window.setTimeout(run,1000);
    }
    const resume = () => { if (!document.hidden) schedule(); };
    void run();
    window.addEventListener(retry,schedule);
    window.addEventListener("online",resume);
    window.addEventListener("focus",resume);
    document.addEventListener("visibilitychange",resume);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener(retry,schedule);
      window.removeEventListener("online",resume);
      window.removeEventListener("focus",resume);
      document.removeEventListener("visibilitychange",resume);
      if (state?.scope===scope) state=undefined;
    };
  },[identity.id,identity.role]);
}
