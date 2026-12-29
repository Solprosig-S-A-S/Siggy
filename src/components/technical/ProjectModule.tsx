import React, { useRef, useState } from "react";
import { referencingModule, validateModule, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import type { TechnicalCommand } from "../../services/technicalWorkflowService";
import { historyWarning, moduleChange, protectChange } from "../../services/moduleHistory";
import { captureAccountGuard } from "../../lib/accountStorage";
import { SheetDialog } from "../SheetDialog";
import { sheetShortcut, useSheetDraft } from "../useSheetDraft";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { checkLocks } from "../../services/sheetTools";
import { gridChecks, gridDefaults, useSheetPreferences } from "./useSheetPreferences";
import { blankField, checkPendingNames, ModuleFields } from "./ModuleFields";
import { blankRow, ModuleTable } from "./ModuleTable";
import { CellSelectionBar, ModuleCellScope } from "./ModuleCellMenu";
import "./ProjectModule.css";

export type LiveModuleDraft = { model:TechnicalModule; restore:(next:TechnicalModule) => void };
const pendingAutoSave = new WeakSet<Map<string,LiveModuleDraft>>();
export interface ProjectModuleProps {
  recovery?: TechnicalModule;
  recoveryKey?: string;
  drafts:Map<string,LiveModuleDraft>;
  modules: TechnicalModule[];
  project: string;
  prefix: string;
  locked: boolean;
  finance: boolean;
  teamLabel?: string;
  source?: TechnicalModule;
  save: (command: TechnicalCommand) => Promise<boolean>;
  close?: () => void;
}
function blankModule(): TechnicalModule {
  return { id: crypto.randomUUID(), title: "", description: "", restricted: false,
    fields: [blankField()], rows: [blankRow()], version: 0 };
}

// Drafts can have missing labels and incomplete formulas. Only require a renderable structure here.
export function readableDraft(m: TechnicalModule) {
  return typeof m?.id === "string" && typeof m.title === "string" && typeof m.description === "string" &&
    Number.isInteger(m.version) && Array.isArray(m.fields) && Array.isArray(m.rows) &&
    m.fields.every(f => typeof f?.id === "string" && typeof f.name === "string" &&
      (!("pendingName" in f) || typeof f.pendingName === "string") &&
      typeof (f.formula ?? "") === "string" && typeof (f.choices ?? "") === "string") &&
    m.rows.every(r => typeof r?.id === "string" && r.cells && typeof r.cells === "object" &&
      Object.values(r.cells).every(v => typeof v === "string") &&
      (!r.formulas || Object.values(r.formulas).every(f => typeof f?.expression === "string" &&
        Array.isArray(f.refs) && f.refs.every(ref => typeof ref?.row === "string" && typeof ref.field === "string"))));
}

export function ProjectModule({ project, prefix, locked, finance, source, save, close, modules, recovery, recoveryKey, drafts, teamLabel = "Equipo técnico interno" }: ProjectModuleProps) {
  const [initial] = useState(() => source || recovery || blankModule());
  const [editing, setEditing] = useState(!source);
  const [dataOnly, setDataOnly] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const [protecting,setProtecting] = useState(false);
  const [historyError,setHistoryError] = useState("");
  const editingInput = useRef<Element | null>(null);
  locked = locked || protecting;
  const { draft, change, dirty, warning, travel, undo, redo, clearHistory } = useSheetDraft(
    "module:" + project + ":" + (source?.id || recoveryKey || "new"), initial,
    m => readableDraft(m) && (source ? m.id === source.id : m.version === 0),
  );
  const model = dirty ? draft : source || initial;
  const prefs = useSheetPreferences("grid:"+project+":"+model.id,gridDefaults,gridChecks);
  const autoEnabled = !prefs.damaged && prefs.value.auto;
  const [automatic,setAutomatic] = useState(false);
  const [offline,setOffline] = useState(!technicalSimulation && !navigator.onLine);
  const historyVersion = useRef(model.version);
  const active = useRef(true);
  React.useEffect(()=>{
    active.current = true;
    function network() { setOffline(!technicalSimulation && !navigator.onLine); }
    window.addEventListener("online",network);
    window.addEventListener("offline",network);
    return ()=>{
      active.current = false;
      window.removeEventListener("online",network);
      window.removeEventListener("offline",network);
    };
  },[]);
  React.useLayoutEffect(() => {
    if (!source || !dirty) return;
    drafts.set(source.id, { model, restore:next => {
      checkLocks(model,next,prefs.value.locks);
      setError(""); setAutomatic(false); change(next,false,model);
    } });
    return () => { drafts.delete(source.id); };
  },[source,dirty,model,drafts,change]);
  const stale = dirty && (model.version !== (source?.version ?? 0) || (source && source.id !== model.id));
  const sectionId = prefix + "module-" + model.id;
  const resumeInput = useRef<{input:HTMLInputElement; start:number|null; end:number|null}>();
  // The temporary save lock disables the field, which blurs it in Chrome.
  // Only restore its caret if the user hasn't moved on to another control.
  React.useLayoutEffect(()=>{
    if (locked || saving.current || !resumeInput.current) return;
    const {input,start,end}=resumeInput.current;
    resumeInput.current=undefined;
    if (!input.isConnected || input.disabled || document.hidden || document.activeElement!==document.body ||
        document.querySelector("dialog[open]") || !document.getElementById(sectionId)?.contains(input)) return;
    input.focus({preventScroll:true});
    if (start!==null && end!==null) input.setSelectionRange(start,end);
  },[locked,sectionId]);
  React.useEffect(()=>{
    if (!dirty || technicalSimulation) return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  // Never publish an abandoned/recovered draft on mount or a design/access change.
  React.useEffect(()=>{
    if (!source || !dirty || !automatic || !autoEnabled || stale || locked || editing || offline || error || historyError) return;
    let timer = window.setTimeout(function attempt() {
      if (!active.current || saving.current) return;
      if (pendingAutoSave.has(drafts) || document.querySelector("dialog[open], .pm-picking") || document.hidden) {
        timer = window.setTimeout(attempt,500);
        return;
      }
      pendingAutoSave.add(drafts);
      const input=document.activeElement;
      if (input instanceof HTMLInputElement && input.closest(".pm-grid") && document.getElementById(sectionId)?.contains(input))
        resumeInput.current={input,start:input.selectionStart,end:input.selectionEnd};
      void commit("save").finally(()=>pendingAutoSave.delete(drafts));
    },900);
    return () => window.clearTimeout(timer);
  },[model,modules,dirty,automatic,autoEnabled,stale,locked,editing,offline,error,historyError]);
  function step(forward:boolean) {
    if (locked || stale || saving.current || historyVersion.current !== model.version) return;
    try {
      travel(forward,previous=>{
        const next={...previous,version:model.version};
        checkLocks(model,next,prefs.value.locks);
        void protectChange(project,forward?"Antes de rehacer":"Antes de deshacer",model).catch(()=>setHistoryError(historyWarning));
        setAutomatic(false);
        setError("");
        return next;
      },model);
    } catch (e) { setError((e as Error).message); }
  }
  function keyboard(e:React.KeyboardEvent) {
    if ((e.target as HTMLElement).closest("dialog") !== e.currentTarget.closest("dialog")) return;
    sheetShortcut(e,step);
  }
  function edit(next: TechnicalModule, intent?: "restore") {
    if (saving.current || locked) return;
    const shared=Object.keys(model.annotations??{}).filter(k=>model.annotations?.[k]?.protected);
    try { checkLocks(model,next,[...prefs.value.locks,...shared]); }
    catch (cause) { setError((cause as Error).message); return; }
    if(next.annotations && (next.rows.length<model.rows.length || next.fields.length<model.fields.length)){
      const rows=new Set(next.rows.map(r=>r.id)),fields=new Set(next.fields.map(f=>f.id));
      next={...next,annotations:Object.fromEntries(Object.entries(next.annotations).filter(([key])=>{
        const [row,field]=key.split("/");return rows.has(row)&&fields.has(field);
      }))};
    }
    const reason = moduleChange(model,next);
    const input = document.activeElement;
    const typing = input instanceof HTMLTextAreaElement ||
      (input instanceof HTMLInputElement && ["text","search","email","tel"].includes(input.type));
    if (reason && (!typing || input !== editingInput.current || reason.includes("eliminada") ||
      (input instanceof HTMLInputElement && input.value === "") || (input instanceof HTMLTextAreaElement && input.value === ""))) {
      editingInput.current = typing ? input : null;
      void protectChange(project, reason, model).catch(() => { editingInput.current = null; setHistoryError(historyWarning); });
    }
    setError("");
    const sameDesign = source && next.restricted===source.restricted && next.title===source.title &&
      JSON.stringify(next.annotations)===JSON.stringify(source.annotations) &&
      next.rows.length===source.rows.length && next.rows.every((row,i)=>row.id===source.rows[i].id) &&
      next.description===source.description && JSON.stringify(next.fields)===JSON.stringify(source.fields);
    setAutomatic(!!sameDesign && intent!=="restore" && !editing && (!dirty || automatic));
    if (historyVersion.current!==model.version) clearHistory();
    historyVersion.current=model.version;
    change(next,false,model);
  }
  function dismiss() {
    setEditing(false);
    setDataOnly(false);
    close?.();
  }
  async function discard() {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar de este módulo?")) return;
    if (locked || saving.current) return;
    saving.current = true;
    setProtecting(true);
    try { await protectChange(project, "Borrador descartado", model); }
    catch { setHistoryError(historyWarning); return; }
    finally { saving.current = false; setProtecting(false); }
    change(source || initial, true);
    setError("");
    dismiss();
  }
  async function commit(mode: "save" | "delete" | "copy") {
    if (locked || saving.current || (stale && mode !== "copy")) return;
    const copy = mode === "copy";
    const id = copy ? crypto.randomUUID() : model.id;
    const expectedVersion = copy ? 0 : model.version;
    const title = model.title.trim();
    const linked = mode === "delete" && referencingModule(modules, id);
    if(mode==="delete" && Object.values(source?.annotations??{}).some(item=>item.protected))
      return setError("Quita la protección del equipo y guarda antes de eliminar el módulo.");
    if (mode === "delete" && prefs.value.locks.some(key=>model.rows.some(row=>key.startsWith(row.id+"/")) &&
      model.fields.some(f=>key.endsWith("/"+f.id))))
      return setError("Desbloquea las celdas protegidas antes de eliminar el módulo.");
    if (linked) return setError("El módulo «" + linked.title + "» utiliza estos datos. Modifica su fórmula antes de eliminar este módulo.");
    if (mode === "delete" && !window.confirm("¿Eliminar «" + source?.title +
      "» y todas sus filas del proyecto para todos los usuarios? Podrás recuperarlo en Historial de hoy hasta medianoche en Cartagena.")) return;
    setError("");
    saving.current = true;
    try {
      const value = mode === "delete" ? null : {
        ...model, id, version: expectedVersion + 1,
        title: copy && title ? (title.slice(0, 92) + " · copia") : title,
        fields: model.fields.map(f => ({ ...f, name: f.name.trim() })),
      };
      if (value) {
        checkPendingNames(value.fields);
        validateModule(value, modules);
      }
      if (source && !copy) {
        setProtecting(true);
        const guard = captureAccountGuard();
        try {
          if (dirty && mode === "delete") await protectChange(project,"Borrador antes de eliminar",model);
          await protectChange(project,mode === "delete" ? "Módulo eliminado" : "Antes de guardar cambios",source);
          guard();
          if (!active.current) return;
        } catch { setHistoryError(historyWarning); return; }
      }
      if (!await save({ type: "project_data", field: "modules", value, id, expectedVersion })) {
        setError("No se pudo guardar. Tu borrador sigue disponible.");
        return;
      }
      if (value) historyVersion.current=value.version;
      change(value || initial, true, model, !!source && mode==="save");
      setAutomatic(false);
      setHistoryError("");
      dismiss();
      if (value && (!source || copy)) requestAnimationFrame(() => {
        const panel = document.getElementById(prefix + "module-" + id);
        panel?.focus({ preventScroll: true });
        panel?.scrollIntoView({ block: "center" });
      });
    } catch (cause) {
      setDataOnly(false);
      setError((cause as Error).message);
    }
    finally { saving.current = false; setProtecting(false); }
  }
  const status = <>
    {prefs.warning && <p role="alert">{prefs.warning}</p>}
    <small role="status" className={dirty ? "pm-dirty" : ""}>{dirty ? "Borrador en esta pestaña · "+
      (saving.current ? "guardando…" : offline ? "sin conexión" : automatic && autoEnabled && !error && !historyError && !stale && !editing ? "guardado automático pendiente" : "pulsa Guardar para sincronizar") :
      source ? (technicalSimulation ? "Guardado en el simulador" : "Versión guardada del proyecto") : "Sin crear"}</small>
    {warning && <p role="alert">{warning}</p>}
    {historyError && <p role="alert">{historyError} Los cambios ya guardados se conservan.</p>}
    {stale && <p role="alert">El módulo cambió. Conserva tu trabajo como copia o descarta el borrador para ver la versión actual.</p>}
    {error && <p role="alert">{error}</p>}
  </>;
  const actions = <>
    <button type="button" disabled={locked || !!stale || !undo || historyVersion.current!==model.version} onClick={()=>step(false)} title="Ctrl + Z">Deshacer edición</button>
    <button type="button" disabled={locked || !!stale || !redo || historyVersion.current!==model.version} onClick={()=>step(true)} title="Ctrl + Y">Rehacer edición</button>
    {source && <label className="pm-auto"><input type="checkbox" checked={autoEnabled} disabled={prefs.damaged}
      onChange={e=>prefs.update({auto:e.target.checked})} /> Autoguardar datos</label>}
    <button type="button" className="sheet-primary" disabled={locked || !!stale || (!dirty && !!source)}
      onClick={() => commit("save")}>{source ? "Guardar cambios del módulo" : recovery ? "Guardar copia recuperada" : "Crear módulo"}</button>
    {dirty && <button type="button" disabled={locked} onClick={discard}>Descartar borrador</button>}
    {source && (editing || stale) && <button type="button" disabled={locked} onClick={() => commit("copy")}>
      {dirty ? "Guardar como copia" : "Duplicar módulo"}
    </button>}
  </>;
  return <>
    {source && <section id={sectionId} onKeyDown={keyboard} tabIndex={-1} aria-label={source.title} className="client-sheet-panel project-module"
      onBlurCapture={() => { editingInput.current = null; }}>
      <div className="sheet-tools service-period-bar">
        <h3>{model.title || source.title}</h3>
        {model.restricted && <small>Dirección y Operaciones</small>}
        <button type="button" onClick={() => setEditing(true)}>Configurar módulo</button>
      </div>
      {model.description && <p className="pm-description">{model.description}</p>}
      {!editing && <>
        <ModuleTable model={model} modules={modules} finance={finance} change={edit} locked={locked} prefs={prefs} project={project} />
        <div className="pm-bar pm-footer">{status}{actions}</div>
      </>}
    </section>}
    {editing && <ModuleCellScope><SheetDialog title={source ? "Configurar módulo" : recovery ? "Revisar copia recuperada" : "Nuevo módulo personalizado"}
      headerDetail={<CellSelectionBar />}
      busy={saving.current} onDismiss={dismiss} wide showError>
      <div className="project-module pm-editor" onKeyDown={keyboard} onBlurCapture={() => { editingInput.current = null; }}>
        {recovery && <p>Esta copia se guardará como un módulo nuevo. Tus cambios más recientes se conservarán.</p>}
        <fieldset disabled={locked}>
          <div hidden={dataOnly}>
          <div className="pm-meta">
            <label>Nombre del módulo
              <input maxLength={100} value={model.title} placeholder="Nombre del cuadro" onChange={e => edit({ ...model, title: e.target.value })} />
            </label>
            <label>Qué hace y cómo se usa
              <textarea maxLength={2000} rows={2} value={model.description}
                placeholder="Explica para qué sirve, qué se registra y qué calcula."
                onChange={e => edit({ ...model, description: e.target.value })} />
            </label>
            {finance ? <label>Acceso
              <select value={model.restricted ? "restricted" : "team"} onChange={e => {
                if (source?.restricted && e.target.value === "team" &&
                  !window.confirm("¿Compartir el módulo y sus datos con coordinación técnica al guardar?")) return;
                edit({ ...model, restricted: e.target.value === "restricted" });
              }}>
                <option value="team">Equipo técnico interno</option>
                <option value="restricted">Dirección y Operaciones</option>
              </select>
            </label> : <small>Acceso para {teamLabel}</small>}
          </div>
          <ModuleFields model={model} modules={modules} change={edit} />
          </div>
          <div className="pm-preview"><strong>{dataOnly && model.title ? model.title : "Datos y resultados"}</strong>
            <small>Puedes pegar filas de otra hoja en las columnas editables. Los cálculos pertenecen a este módulo y no registran pagos.</small>
          </div>
          <ModuleTable model={model} modules={modules} finance={finance} change={edit} locked={locked} prefs={prefs} project={project} />
        </fieldset>
        <div className="pm-bar pm-footer">
          <button type="button" aria-pressed={dataOnly} onClick={() => setDataOnly(!dataOnly)}>
            {dataOnly ? "Ver configuración" : "Ampliar tabla"}
          </button>
          {status}{actions}
          {source && <button type="button" className="pm-delete" disabled={locked || !!stale} onClick={() => commit("delete")}>Eliminar módulo</button>}
        </div>
      </div>
    </SheetDialog></ModuleCellScope>}
  </>;
}
