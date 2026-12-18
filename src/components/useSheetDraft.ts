import { useState } from "react";
import { getAccountStorageScope } from "../lib/accountStorage";

// Separate drafts by tab, account, role, project and period. Clearing a saved
// draft never discards work being entered for a different client.
export function useSheetDraft<T>(key: string, initial: T, accepts?: (candidate: T) => boolean) {
  const storageKey = "siggy-sheet:" + getAccountStorageScope() + ":" + key;
  const [loaded] = useState(() => {
    try {
      const cached = sessionStorage.getItem(storageKey);
      if (!cached) return { draft: initial, dirty: false, warning: "" };
      const value = JSON.parse(cached) as T;
      if (accepts && !accepts(value)) throw new Error("Borrador incompatible");
      return { draft: value, dirty: true, warning: "" };
    } catch {
      return { draft: initial, dirty: false, warning: "No se pudo recuperar el borrador de esta pestaña. Revisa los datos antes de editar." };
    }
  });
  const [warning, setWarning] = useState(loaded.warning);
  const [draft, setDraft] = useState<T>(loaded.draft);
  const [dirty, setDirty] = useState(loaded.dirty);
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
