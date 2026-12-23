import React, { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { appStorage, captureAccountGuard, getAccountStorageScope } from "../lib/accountStorage";
import { technicalSimulation } from "../lib/technicalSimulationMode";
import { getSupabaseClient } from "../lib/supabase";

import "./SavedOptions.css";

type Catalog = "service-modality" | "activity-ludic" | "activity-technical" | "topic" | "company-kind" | "service-type" | "expense-category" | "expense-concept"
  | "budget-category" | "group" | "level" | "shift" | "stock-category" | "stock-unit"
  | "equipment-model" | "inventory-location" | "insurer-format" | "agreement" | "resource" | "bank" | "equipment-name";
type Entry = { catalog: Catalog; label: string };
const clean = (s: string) => s.trim().replace(/\s+/gu, " ");
const fold = (s: string) => clean(s).toLocaleLowerCase("es");
const prefix = technicalSimulation ? "simulation-suggestions:" : "suggestions:";
const keyOf = (e: Entry) => prefix + e.catalog + ":" + fold(e.label);
const Options = createContext<{ lists: Map<Catalog, string[]>; save: (e: Entry) => void }>({
  lists: new Map(), save: () => {},
});

function readCache() {
  const entries = new Map<string, Entry>();
  const queue = new Map<string, Entry>();
  let error = "";
  try {
    for (const key of appStorage.keys()) {
      if (!key.startsWith(prefix)) continue;
      const item = JSON.parse(appStorage.getItem(key) || "null");
      if (typeof item?.label !== "string" || keyOf(item) !== key) continue;
      entries.set(key, item);
      if (item.pending) queue.set(key, {catalog:item.catalog, label:item.label});
    }
  } catch { error = "No se pudieron leer tus opciones en este navegador."; }
  return { entries, queue, error };
}

// Mounted once per verified account/profile. Each new entry has its own durable retry key.
export function SavedOptionsProvider({children}: {children: React.ReactNode}) {
  const [cache] = useState(readCache);
  const [version, refresh] = useState(0);
  const [warning, warn] = useState(cache.error);
  const [guard] = useState(() => captureAccountGuard());
  const busy = useRef(false);
  const loaded = useRef(false);
  const lists = useMemo(() => {
    const result = new Map<Catalog, string[]>();
    for (const {catalog,label} of cache.entries.values()) {
      const values = result.get(catalog) || [];
      values.push(label);
      result.set(catalog, values);
    }
    return result;
  }, [cache, version]);

  async function synchronize() {
    if (technicalSimulation || busy.current) return;
    busy.current = true;
    try {
      guard();
      const client = getSupabaseClient();
      if (!client) throw new Error();
      do {
        const batch = loaded.current ? Array.from(cache.queue.values()).slice(0, 100) : [];
        const { data, error } = await client.rpc("sync_personal_options", {
          p_scope: getAccountStorageScope(), p_additions: batch,
        });
        guard();
        if (error || !Array.isArray(data)) throw new Error();
        for (const entry of data as Entry[]) {
          const key = keyOf(entry);
          if (!cache.entries.has(key) || cache.queue.has(key)) {
            cache.entries.set(key, entry);
            appStorage.setItem(key, JSON.stringify(entry));
          }
        }
        for (const item of batch) {
          appStorage.setItem(keyOf(item), JSON.stringify(item));
          cache.queue.delete(keyOf(item));
        }
        loaded.current = true;
        if (data.length) refresh(v => v + 1);
      } while (cache.queue.size);
      warn("");
    } catch {
      warn(cache.queue.size ? "Tus opciones nuevas están en este navegador. Falta sincronizarlas."
        : "No se pudieron actualizar tus opciones guardadas.");
    } finally { busy.current = false; }
  }

  useEffect(() => {
    void synchronize();
    window.addEventListener("online", synchronize);
    return () => window.removeEventListener("online", synchronize);
  }, []);

  function save(entry: Entry) {
    const key = keyOf(entry);
    if (!entry.label || cache.entries.has(key)) return;
    if (entry.label.length > 200) return warn("El texto se conserva en el campo. Para guardarlo como opción, usa hasta 200 caracteres.");
    try {
      guard();
      appStorage.setItem(key, JSON.stringify({...entry, pending: !technicalSimulation}));
      cache.entries.set(key, entry);
      refresh(v => v + 1);
      if (!technicalSimulation) {
        cache.queue.set(key, entry);
        void synchronize();
      }
    } catch { warn("No se guardó la opción. Comprueba el espacio del navegador y tu sesión."); }
  }

  return <Options.Provider value={{lists, save}}>
    {warning && <div role="status" className="saved-options-warning">{warning}{" "}
      {!technicalSimulation && <button type="button" onClick={() => void synchronize()}>Reintentar</button>}
      <button type="button" onClick={() => warn("")}>Cerrar</button>
    </div>}
    {children}
  </Options.Provider>;
}

export const companyKinds = ["Empresa","ARL","Aseguradora","Caja de compensación","Intermediario"];

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  catalog: Catalog; options?: readonly string[];
};
export function SavedInput({catalog, options = [], onBlur, onChange, onKeyDown, ...props}: InputProps) {
  const id = useId();
  const {lists, save} = useContext(Options);
  const dirty = useRef(false);
  const choices = new Map<string,string>();
  for (const option of [...options, ...(lists.get(catalog) ?? [])]) {
    if (option && option.length <= (props.maxLength ?? 200) && !choices.has(fold(option))) choices.set(fold(option), option);
  }
  function remember(input: HTMLInputElement) {
    const label = clean(input.value);
    if (dirty.current && label && !input.readOnly && !input.disabled && input.validity.valid && !choices.has(fold(label))) {
      save({catalog, label});
    }
    dirty.current = false;
  }
  return <>
    <input list={id} placeholder="Elige o escribe otra opción" {...props}
      onChange={e => { dirty.current = true; onChange?.(e); }}
      onKeyDown={e => {
        onKeyDown?.(e);
        if (e.key === "Enter" && !e.defaultPrevented && !e.nativeEvent.isComposing) remember(e.currentTarget);
      }}
      onBlur={e => { remember(e.currentTarget); onBlur?.(e); }} />
    <datalist id={id}>{Array.from(choices.values(), value => <option key={value} value={value}/>)}</datalist>
  </>;
}

export function ModalityField({kind, name, disabled, change}: {
  kind: "project" | "single"; name?: string | null; disabled?: boolean;
  change: (kind:"project" | "single", name?:string)=>void;
}) {
  const labels = {project:"Proyecto fijo", single:"Servicio puntual"};
  const value = name ?? labels[kind];
  return <>
    <label>Modalidad
      <SavedInput catalog="service-modality" maxLength={100} disabled={disabled}
        value={value} options={Object.values(labels)}
        onBlur={()=>{if(!value.trim()) change(kind)}}
        onChange={e=>{
          const next=e.target.value;
          const mode=(Object.keys(labels) as (keyof typeof labels)[]).find(k=>fold(labels[k])===fold(next));
          if(mode) change(mode);
          else change(kind,next);
        }}/>
    </label>
    {name?.trim() && <label>Se gestiona como
      <select value={kind} disabled={disabled} onChange={e=>change(e.target.value as typeof kind,name)}>
        <option value="single">Servicio puntual</option><option value="project">Proyecto fijo</option>
      </select>
    </label>}
  </>;
}

type Pair = readonly [string, string];
export function SavedSelect({catalog, label, options, value, onChange, maxLength, reserved = []}: {
  catalog: Catalog; label: string; options: readonly Pair[]; value: string;
  onChange: (value: string) => void; maxLength: number; reserved?: string[];
}) {
  const {lists, save} = useContext(Options);
  const [draft, edit] = useState<string | null>(null);
  const choices = new Map(options);
  for (const name of [...(lists.get(catalog) ?? []), value]) {
    if (name && !choices.has(name) && !reserved.some(item => fold(item) === fold(name))) choices.set(name, name);
  }
  const name = clean(draft || "");
  const blocked = !name || reserved.some(v => fold(v) === fold(name));
  function commit() {
    if (blocked) return;
    const known = Array.from(choices).find(([key,text]) => [fold(key),fold(text)].includes(fold(name)));
    if (!known) save({catalog, label: name});
    onChange(known?.[0] ?? name);
    edit(null);
  }
  if (draft !== null) return <div className="saved-option-editor">
    <input autoFocus aria-label={"Nueva opción de " + label} className="input-clean" maxLength={maxLength}
      ref={node => node?.setCustomValidity("Guarda la opción o cancela antes de continuar.")}
      placeholder="Escribe el nombre" value={draft} onChange={e => edit(e.target.value)}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault(); e.stopPropagation();
          if (e.key === "Enter") commit(); else edit(null);
        }
      }}/>
    <button type="button" className="action-btn-outline" disabled={blocked} onClick={commit}>Guardar</button>
    <button type="button" className="action-btn-outline" onClick={() => edit(null)}>Cancelar</button>
  </div>;
  return <select className="input-clean" aria-label={label} value={value}
    onChange={e => e.target.value ? onChange(e.target.value) : edit("")}>
    {Array.from(choices, ([key,text]) => <option key={key} value={key}>{text}</option>)}
    <option value="">+ Crear opción…</option>
  </select>;
}
