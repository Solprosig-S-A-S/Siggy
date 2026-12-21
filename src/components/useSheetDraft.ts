import { useRef, useState } from "react";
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
  const past = useRef<T[]>([]), future = useRef<T[]>([]);
  function store(next:T, saved:boolean) {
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
  function change(next:T, saved=false, previous=dirty ? draft : initial, keepHistory=false) {
    if (!keepHistory) {
      past.current = saved ? [] : [...past.current.slice(-29),previous];
      future.current = [];
    }
    store(next,saved);
  }
  function travel(redo=false, transform?:(target:T)=>T, previous=draft) {
    const [from,to]=redo ? [future,past] : [past,future];
    if (!from.current.length) return;
    const target=from.current[from.current.length-1];
    const next=transform ? transform(target) : target;
    to.current.push(previous);
    from.current.pop();
    store(next,false);
  }
  function clearHistory() { past.current=[]; future.current=[]; }
  return { draft, change, warning, dirty, travel, clearHistory, undo:!!past.current.length, redo:!!future.current.length };
}

export function sheetShortcut(event:React.KeyboardEvent, travel:(redo:boolean)=>void) {
  if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  event.stopPropagation();
  travel(key==="y" || event.shiftKey);
}
