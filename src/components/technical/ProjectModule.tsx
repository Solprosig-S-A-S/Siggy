import React, { useRef, useState } from "react";
import { validateModule, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import type { TechnicalCommand } from "../../services/technicalWorkflowService";
import { historyWarning, moduleChange, protectChange } from "../../services/moduleHistory";
import { captureAccountGuard } from "../../lib/accountStorage";
import { SheetDialog } from "../SheetDialog";
import { useSheetDraft } from "../useSheetDraft";
import { blankField, checkPendingNames, ModuleFields } from "./ModuleFields";
import { blankRow, ModuleTable } from "./ModuleTable";
import { CellSelectionBar, ModuleCellScope } from "./ModuleCellMenu";
import "./ProjectModule.css";

export type LiveModuleDraft = { model:TechnicalModule; restore:(next:TechnicalModule) => void };
export interface ProjectModuleProps {
  recovery?: TechnicalModule;
  recoveryKey?: string;
  drafts:Map<string,LiveModuleDraft>;
  modules: TechnicalModule[];
  project: string;
  prefix: string;
  locked: boolean;
  finance: boolean;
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

export function ProjectModule({ project, prefix, locked, finance, source, save, close, modules, recovery, recoveryKey, drafts }: ProjectModuleProps) {
  const [initial] = useState(() => source || recovery || blankModule());
  const [editing, setEditing] = useState(!source);
  const [dataOnly, setDataOnly] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const [protecting,setProtecting] = useState(false);
  const [historyError,setHistoryError] = useState("");
  const editingInput = useRef<Element | null>(null);
  locked = locked || protecting;
  const { draft, change, dirty, warning } = useSheetDraft(
    "module:" + project + ":" + (source?.id || recoveryKey || "new"), initial,
    m => readableDraft(m) && (source ? m.id === source.id : m.version === 0),
  );
  const model = dirty ? draft : source || initial;
  React.useLayoutEffect(() => {
    if (!source || !dirty) return;
    drafts.set(source.id, { model, restore:next => { setError(""); change(next); } });
    return () => { drafts.delete(source.id); };
  },[source,dirty,model,drafts,change]);
  const stale = dirty && (model.version !== (source?.version ?? 0) || (source && source.id !== model.id));
  const sectionId = prefix + "module-" + model.id;
  function edit(next: TechnicalModule) {
    if (saving.current) return;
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
    change(next);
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
        } catch { setHistoryError(historyWarning); return; }
      }
      if (!await save({ type: "project_data", field: "modules", value, id, expectedVersion })) {
        setError("No se pudo guardar. Tu borrador sigue disponible.");
        return;
      }
      change(initial, true);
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
    {dirty && <small className="pm-dirty">Borrador en esta pestaña · falta guardar</small>}
    {warning && <p role="alert">{warning}</p>}
    {historyError && <p role="alert">{historyError} Los cambios ya guardados se conservan.</p>}
    {stale && <p role="alert">El módulo cambió. Conserva tu trabajo como copia o descarta el borrador para ver la versión actual.</p>}
    {error && <p role="alert">{error}</p>}
  </>;
  const actions = <>
    <button type="button" className="sheet-primary" disabled={locked || !!stale || (!dirty && !!source)}
      onClick={() => commit("save")}>{source ? "Guardar cambios del módulo" : recovery ? "Guardar copia recuperada" : "Crear módulo"}</button>
    {dirty && <button type="button" disabled={locked} onClick={discard}>Descartar borrador</button>}
    {source && (editing || stale) && <button type="button" disabled={locked} onClick={() => commit("copy")}>
      {dirty ? "Guardar como copia" : "Duplicar módulo"}
    </button>}
  </>;
  return <>
    {source && <section id={sectionId} tabIndex={-1} aria-label={source.title} className="client-sheet-panel project-module"
      onBlurCapture={() => { editingInput.current = null; }}>
      <div className="sheet-tools service-period-bar">
        <h3>{model.title || source.title}</h3>
        {model.restricted && <small>Dirección y Operaciones</small>}
        <button type="button" onClick={() => setEditing(true)}>Configurar módulo</button>
      </div>
      {model.description && <p className="pm-description">{model.description}</p>}
      {!editing && <>
        <ModuleTable model={model} modules={modules} change={edit} locked={locked} />
        <div className="pm-bar pm-footer">{status}{actions}</div>
      </>}
    </section>}
    {editing && <ModuleCellScope><SheetDialog title={source ? "Configurar módulo" : recovery ? "Revisar copia recuperada" : "Nuevo módulo personalizado"}
      headerDetail={<CellSelectionBar />}
      busy={saving.current} onDismiss={dismiss} wide showError>
      <div className="project-module pm-editor" onBlurCapture={() => { editingInput.current = null; }}>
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
            </label> : <small>Compartido con el equipo técnico interno</small>}
          </div>
          <ModuleFields model={model} change={edit} />
          </div>
          <div className="pm-preview"><strong>{dataOnly && model.title ? model.title : "Datos y resultados"}</strong>
            <small>Puedes pegar filas de Excel en las columnas editables. Los cálculos pertenecen a este módulo y no registran pagos.</small>
          </div>
          <ModuleTable model={model} modules={modules} change={edit} locked={locked} />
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
