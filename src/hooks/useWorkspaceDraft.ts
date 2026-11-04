import { useEffect, useRef, useState } from "react";
import { loadWorkspaceDraft, saveWorkspaceDraft } from "../services/localPersistence";
import { restoreWorkspaceDraft, workspaceFingerprint } from "../services/workspaceDraftService";
import { errorMessage } from "../lib/errors";
import type { WorkspaceDraft } from "../types/workspace";

export function useWorkspaceDraft(snapshot: WorkspaceDraft, apply: (draft: WorkspaceDraft) => void, assertAccount: () => void) {
  const [ready, setReady] = useState(false), [status, setStatus] = useState("Recuperando borrador…");
  const latest = useRef(snapshot), applyLatest = useRef(apply), writeChain = useRef<Promise<void>>(Promise.resolve()), revision = useRef(0);
  latest.current = snapshot; applyLatest.current = apply;
  const fingerprint = workspaceFingerprint(snapshot);
  useEffect(() => {
    let stopped = false;
    void loadWorkspaceDraft().then(raw => {
      assertAccount(); if (stopped) return;
      if (raw) applyLatest.current(restoreWorkspaceDraft(raw, latest.current));
      setStatus(raw ? "Borrador recuperado en este navegador" : "Autoguardado en este navegador"); setReady(true);
    }).catch(error => { if (!stopped) setStatus(errorMessage(error)); });
    return () => { stopped = true; };
  }, [assertAccount]);
  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    const current = ++revision.current;
    setStatus("Guardando borrador…");
    const persist = () => {
      const value = { ...latest.current, savedAt: new Date().toISOString() };
      // Serialize writes so an older IndexedDB transaction cannot replace a newer draft.
      writeChain.current = writeChain.current.catch(() => {}).then(async () => { assertAccount(); await saveWorkspaceDraft(value); assertAccount(); });
      void writeChain.current.then(() => { if (!stopped && current === revision.current) setStatus("Borrador guardado en este navegador"); })
        .catch(error => { if (!stopped && current === revision.current) setStatus(errorMessage(error)); });
    };
    const timer = window.setTimeout(persist, 350);
    const flush = () => { clearTimeout(timer); persist(); };
    const visibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", visibility);
    return () => { stopped = true; clearTimeout(timer); window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", visibility); };
  }, [ready, fingerprint, assertAccount]);
  return { ready, status };
}
