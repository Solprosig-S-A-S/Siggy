import { useState } from "react";
import { getAccountStorageScope } from "../lib/accountStorage";

// Separate drafts by tab, account, role, project and period. Clearing a saved
// draft never discards work being entered for a different client.
export function useSheetDraft<T>(key: string, initial: T) {
  const storageKey = "siggy-sheet:" + getAccountStorageScope() + ":" + key;
  const [warning, setWarning] = useState("");
  const [draft, setDraft] = useState<T>(() => {
    try {
      const cached = sessionStorage.getItem(storageKey);
      return cached ? (JSON.parse(cached) as T) : initial;
    } catch {
      return initial;
    }
  });
  const [dirty, setDirty] = useState(() => {
    try {
      return !!sessionStorage.getItem(storageKey);
    } catch {
      return false;
    }
  });
  function change(next: T, saved = false) {
    setDraft(next);
    setDirty(!saved);
    try {
      if (saved) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify(next));
      setWarning("");
    } catch {
      setWarning("No se pudo actualizar la copia temporal. Guarda antes de salir.");
    }
  }
  return { draft, change, warning, dirty };
}
