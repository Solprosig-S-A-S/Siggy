import React, { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { appStorage, captureAccountGuard, getAccountStorageScope } from "../lib/accountStorage";
import { technicalSimulation } from "../lib/technicalSimulationMode";
import { getSupabaseClient } from "../lib/supabase";

import "./SavedOptions.css";

const names={
  "delivery-document": "Documentos de entrega",
  "topic": "Temáticas",
  "company-kind": "Tipos de empresa",
  "service-type": "Servicios",
  "service-modality": "Modalidades",
  "activity-ludic": "Actividades de Lúdica",
  "activity-technical": "Actividades de Técnica",
  "specialty": "Especialidades",
  "municipality": "Municipios",
  "supplier": "Proveedores",
  "expense-category": "Categorías de gastos",
  "expense-concept": "Conceptos de gastos",
  "budget-category": "Categorías de presupuesto",
  "group": "Grupos",
  "level": "Niveles",
  "shift": "Jornadas",
  "stock-category": "Categorías de bodega",
  "stock-unit": "Unidades de medida",
  "equipment-model": "Modelos de equipos",
  "inventory-location": "Ubicaciones de inventario",
  "insurer-format": "Formatos de aseguradoras",
  "agreement": "Convenios",
  "resource": "Materiales y recursos",
  "bank": "Bancos",
  "equipment-name": "Equipos"
} as const;
type Catalog=keyof typeof names;
type Choice={scope:string;catalog:Catalog;label:string;visible:boolean};
const Library= createContext<{
  insurers:Map<string,string>;choices:Choice[];refresh:()=>void;loading:boolean;failed:boolean;
}>({insurers:new Map(),choices:[],refresh:()=>{},loading:true,failed:false});
function useLibrary(){
  const [insurers,setInsurers]=useState(new Map<string,string>());
  const [choices,set]=useState<Choice[]>([]);
  const [version,reload]=useState(0);
  const [loading,wait]=useState(true);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    if(technicalSimulation)return;
    let live=true;
    const guard=captureAccountGuard();
    async function load(){
      const db=getSupabaseClient();
      if(!db)throw Error();
      const rows:Choice[]=[];
      for(let offset=0;live;offset+=250){
        const {data,error}=await db.from("option_library").select("catalog,label,scope,visible")
          .order("scope").order("catalog").order("normalized").range(offset,offset+249);
        guard();
        if(error||!data)throw Error();
        rows.push(...data);
        if(data.length<250)break;
      }
      if(live){set(rows);fail(false);}
      const names=new Map<string,string>();
      for(let offset=0;live;offset+=250){
        const {data,error}=await db.from("arl_formats").select("name,active").order("name").range(offset,offset+249);
        guard();
        if(error||!data)break;
        for(const row of data)names.set(insurerKey(row.name),row.active?row.name:"");
        if(data.length<250)break;
      }
      if(live)setInsurers(names);
    }
    wait(true);
    void load().catch(()=>{if(live)fail(true)}).finally(()=>{if(live)wait(false)});
    const refresh=()=>reload(n=>n+1);
    window.addEventListener("siggy-formats-updated",refresh);
    window.addEventListener("focus",refresh);
    window.addEventListener("online",refresh);
    return ()=>{live=false;window.removeEventListener("siggy-formats-updated",refresh);window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh)};
  },[version]);
  return {insurers,choices,loading,failed,refresh:()=>reload(n=>n+1)};
}

export function OptionManager({role}:{role:string}){
  const {choices,refresh,loading,failed}=useContext(Library);
  const {personal}=useContext(Options);
  const [catalog,pick]=useState<Catalog>("topic");
  const [team,share]=useState(false);
  const [label,edit]=useState("");
  const [search,find]=useState("");
  const [notice,tell]=useState("");
  const [busy,wait]=useState(false);
  const scope=team?"team":getAccountStorageScope();
  const canShare=["gerencia_general","admin_operaciones","tecnica_higiene","ludica_vivencial"].includes(role);
  const rows=new Map<string,Choice>();
  if(!team)for(const label of personal.get(catalog)||[])rows.set(fold(label),{scope,catalog,label,visible:true});
  for(const row of choices)if(row.catalog===catalog && row.scope===scope)rows.set(fold(row.label),row);
  async function write(label:string,visible:boolean,target=scope){
    const guard=captureAccountGuard();
    wait(true);tell("");
    try{
      const db=getSupabaseClient();
      if(!db)throw Error();
      const {error}=await db.from("option_library").upsert({scope:target,catalog,label:clean(label),visible},{onConflict:"scope,catalog,normalized"}).select("label").single();
      guard();
      if(error)throw error;
      edit("");refresh();tell(visible?(target==="team"?"Opción compartida con el equipo.":"Opción guardada."):"Opción oculta. Se conservan los registros anteriores.");
    }catch{tell("No se pudo guardar el cambio. Revisa la conexión y los permisos.");}
    finally{wait(false)}
  }
  const filtered=[...rows.values()].filter(r=>fold(r.label).includes(fold(search))).sort((a,b)=>a.label.localeCompare(b.label,"es"));
  return <section className="profile-panel option-manager">
    <h3>Listas de opciones</h3>
    <p>Los nombres que escribes en los campos con sugerencias quedan en tu lista personal. El equipo solo ve lo que compartas.</p>
    <fieldset disabled={busy}>
      <label>Lista<select value={catalog} onChange={e=>{pick(e.target.value as Catalog);edit("");find("");tell("")}}>
        {Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1],"es")).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select></label>
      <label>Visibilidad<select value={team?"team":"own"} onChange={e=>{share(e.target.value==="team");edit("");find("");tell("")}}>
        <option value="own">Solo para mí</option><option value="team">Compartidas con el equipo</option>
      </select></label>
      {(!team||canShare)&&<form onSubmit={e=>{e.preventDefault();if(clean(label))void write(label,true)}}>
        <input aria-label="Nueva opción" placeholder="Escribe una opción" maxLength={200} value={label} onChange={e=>edit(e.target.value)}/>
        <button className="action-btn-primary" disabled={!clean(label)||loading}>{team?"Compartir":"Guardar"}</button>
      </form>}
      <input type="search" placeholder="Buscar en esta lista" aria-label="Buscar en esta lista" value={search} onChange={e=>find(e.target.value)}/>
      {failed&&<button type="button" onClick={refresh}>No se pudo cargar · Reintentar</button>}
      {notice&&<p role="status">{notice}</p>}
      {!filtered.length&&<p>{loading?"Cargando…":"Sin opciones para esta selección."}</p>}
      {filtered.map(r=><div className="option-line" key={r.label}><span>{r.label}{!r.visible?" · Oculta":""}</span>
        {!team&&canShare&&r.visible&&<button type="button" onClick={()=>void write(r.label,true,"team")}>Compartir</button>}
        {(!team||canShare)&&<button type="button" onClick={()=>void write(r.label,!r.visible)}>{r.visible?"Ocultar":"Restaurar"}</button>}
      </div>)}
    </fieldset>
  </section>;
}
type Entry = { catalog: Catalog; label: string };
const clean = (s: string) => s.trim().replace(/\s+/gu, " ");
const fold = (s: string) => clean(s).toLocaleLowerCase("es");
const prefix = technicalSimulation ? "simulation-suggestions:" : "suggestions:";
const keyOf = (e: Entry) => prefix + e.catalog + ":" + fold(e.label);
const Options = createContext<{ personal:Map<Catalog,string[]>; lists: Map<Catalog, string[]>; save: (e: Entry) => void }>({
  personal:new Map(),lists: new Map(), save: () => {},
});

export function useDeliveryDocuments(){
  const {lists,save}=useContext(Options);
  const catalog="delivery-document";
  return {saved:lists.get(catalog)??[],remember:(label:string)=>save({catalog,label:clean(label)})};
}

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
  const library=useLibrary();
  const personal = useMemo(() => {
    const result = new Map<Catalog, string[]>();
    for (const {catalog,label} of cache.entries.values()) {
      const values = result.get(catalog) || [];
      values.push(label);
      result.set(catalog, values);
    }
    return result;
  }, [cache, version]);

  const lists=useMemo(()=>{
    const combined=new Map<Catalog,string[]>();
    const personalFlags=new Map(library.choices.filter(r=>r.scope!=="team").map(r=>[keyOf(r),r.visible]));
    for(const [catalog,labels] of personal)combined.set(catalog,labels.filter(label=>personalFlags.get(keyOf({catalog,label}))!==false));
    for(const row of library.choices){
      if(!row.visible)continue;
      const values=combined.get(row.catalog)||[];
      if(!values.some(v=>fold(v)===fold(row.label)))values.push(row.label);
      combined.set(row.catalog,values);
    }
    return combined;
  },[personal,library.choices]);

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

  return <Library.Provider value={library}><Options.Provider value={{personal,lists, save}}>
    {warning && <div role="status" className="saved-options-warning">{warning}{" "}
      {!technicalSimulation && <button type="button" onClick={() => void synchronize()}>Reintentar</button>}
      <button type="button" onClick={() => warn("")}>Cerrar</button>
    </div>}
    {children}
  </Options.Provider></Library.Provider>;
}

export const companyKinds = ["Empresa","ARL","Aseguradora","Caja de compensación","Intermediario"];

const insurerKey=(s:string)=>fold(s).replace(/^arl\s+/,"").replace(/^colmena seguros$/,"colmena");
type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  catalog: Catalog; options?: readonly string[];
};
export function SavedInput({catalog, options = [], onBlur, onChange, onKeyDown, ...props}: InputProps) {
  const id = useId();
  const {lists, save} = useContext(Options);
  const {insurers}=useContext(Library);
  const dirty = useRef(false);
  const choices = new Map<string,string>();
  const agreement=catalog==="agreement";
  for (const option of [...options, ...(lists.get(catalog) ?? []),...(agreement?insurers.values():[])]) {
    if(agreement&&insurers.has(insurerKey(option))&&insurers.get(insurerKey(option))!==option)continue;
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
