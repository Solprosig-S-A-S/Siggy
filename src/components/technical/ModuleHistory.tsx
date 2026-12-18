import React, { useEffect, useRef, useState } from "react";
import { validateModule, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import { captureAccountGuard, getAccountStorageScope } from "../../lib/accountStorage";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { historyDay, historyTime, localModuleHistory, protectChange, recoverMissing, visibleHistory, type HistoryEntry } from "../../services/moduleHistory";
import { readModuleHistory } from "../../services/technicalWorkflowService";
import { SheetDialog } from "../SheetDialog";
import { ProjectModule, readableDraft, type ProjectModuleProps } from "./ProjectModule";
import "./ModuleHistory.css";

interface Props extends ProjectModuleProps {
  restoreNote:(text:string) => void;
  dismiss:() => void;
}

function moduleDraft(project:string, id:string) {
  return sessionStorage.getItem("siggy-sheet:" + getAccountStorageScope() + ":module:" + project + ":" + id);
}

export function ModuleHistory({ dismiss, restoreNote, ...props }:Props) {
  const { modules, finance, locked, project, save, prefix, drafts } = props;
  const [today,setToday] = useState(() => historyDay());
  const [entries,setEntries] = useState<HistoryEntry[]>([]);
  const [loading,setLoading] = useState(true);
  const [warning,setWarning] = useState("");
  const [error,setError] = useState("");
  const [working,setWorking] = useState("");
  const [search,setSearch] = useState("");
  const [recovery,setRecovery] = useState<TechnicalModule>();
  const [recoveryKey,setRecoveryKey] = useState("");
  const mounted = useRef(false);
  const current = useRef(props);
  current.current = props;

  useEffect(() => {
    mounted.current = true;
    const check = () => {
      if (historyDay() !== today) {
        setEntries([]);
        setRecovery(undefined);
        setSearch("");
        setToday(historyDay());
        setError("Comenzó un nuevo día en Cartagena. El historial de ayer ya no está disponible.");
      }
    };
    const midnight = Date.parse(today + "T00:00:00-05:00") + 86400000;
    const timer = window.setTimeout(check, Math.max(250,midnight - Date.now() + 50));
    document.addEventListener("visibilitychange", check);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",check);
    };
  },[today]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setWarning("");
    Promise.allSettled([localModuleHistory(project),readModuleHistory(project)]).then(results => {
      if (!active || today !== historyDay()) return;
      const all = results.flatMap(r => r.status === "fulfilled" ? r.value : []);
      setEntries(all.sort((a,b) => b.at-a.at));
      setWarning(results.map((r,i) => r.status === "fulfilled" ? "" :
        i ? "No se pudo consultar el historial del servidor." : "No se pudo leer el historial de este navegador.").filter(Boolean).join(" "));
      setLoading(false);
    });
    return () => { active = false; };
  },[today,project]);

  async function recover(entry:HistoryEntry, merge = false) {
    if (working || locked) return;
    const guard = captureAccountGuard();
    setWorking(entry.id);
    setError("");
    try {
      const [item] = await (entry.source === "local" ? localModuleHistory(project,entry.id) : readModuleHistory(project,entry.id));
      guard();
      if (!mounted.current || current.current.locked) return;
      if (!item || item.id !== entry.id || !visibleHistory(item,current.current.modules,current.current.finance))
        throw new Error("Esta versión caducó o ya no está disponible para tu perfil.");
      if (typeof item.note === "string") {
        restoreNote(item.note);
        dismiss();
        return;
      }
      const previous = item.module;
      if (!previous || !readableDraft(previous) || previous.id !== entry.moduleId) throw new Error("La versión no se puede leer.");
      const latest = current.current.modules.find(m => m.id === previous.id);
      if (!merge) {
        setRecoveryKey("recover-" + today + "-" + entry.id);
        setRecovery({ ...previous, id:crypto.randomUUID(), version:0,
          title: (previous.title.trim() || "Módulo").slice(0,85) + " · recuperado",
          restricted: !!(previous.restricted || latest?.restricted || item.restricted) });
        return;
      }
      if (!latest || latest.version !== modules.find(m => m.id === previous.id)?.version)
        throw new Error("El módulo cambió. Abre el historial nuevamente.");
      const draft = drafts.get(latest.id);
      if (draft && draft.model.version !== latest.version) throw new Error("Este borrador está desactualizado. Recupera una copia aparte.");
      if (!draft && moduleDraft(project,latest.id)) throw new Error("Muestra el módulo con + Cuadro para reponer datos en su borrador o recupera una copia.");
      const base = draft?.model || latest;
      const patch = recoverMissing(base,previous);
      if (!patch.rows && !patch.columns && !patch.values)
        throw new Error("No hay vacíos que reponer. Para consultar valores que cambiaron, recupera una copia.");
      validateModule(patch.module,modules);
      if (!window.confirm("¿Reponer en " + (draft ? "el borrador de " : "") + "«" + latest.title + "»? Filas nuevas: " + patch.rows + ". Columnas nuevas: " +
        patch.columns + ". Celdas vacías a completar: " + patch.values + ". Se conservarán los valores actuales.")) return;
      await protectChange(project,"Antes de reponer faltantes",base);
      guard();
      if (!mounted.current || current.current.locked || !visibleHistory(item,current.current.modules,current.current.finance) ||
        latest.version !== current.current.modules.find(m => m.id === latest.id)?.version ||
        drafts.get(latest.id)?.model !== draft?.model || (!draft && moduleDraft(project,latest.id)))
        throw new Error("El historial o el módulo cambió. Revisa la versión actual.");
      if (draft) draft.restore({...patch.module,version:latest.version});
      else if (!await save({type:"project_data",field:"modules",id:latest.id,expectedVersion:latest.version,value:patch.module}))
        throw new Error("No se pudieron reponer los datos. Revisa la versión actual y vuelve a intentarlo.");
      dismiss();
      requestAnimationFrame(() => document.getElementById(prefix+"module-"+latest.id)?.scrollIntoView({block:"center"}));
    } catch (cause) { setError((cause as Error).message || "No se pudo recuperar la versión."); }
    finally { setWorking(""); }
  }

  if (recovery) return <ProjectModule {...props} recovery={recovery} recoveryKey={recoveryKey} close={dismiss} />;
  const shown = entries.filter(e => visibleHistory(e,modules,finance) &&
    (e.reason + " " + e.title).toLocaleLowerCase("es").includes(search.trim().toLocaleLowerCase("es")));
  return <SheetDialog title="Historial de hoy" onDismiss={dismiss} busy={!!working} showError>
    <div className="pm-history">
      <p>Tu actividad en este proyecto hasta la medianoche de Cartagena. Al cambiar de día, estas versiones dejan de estar disponibles.</p>
      <p>Recupera una copia para revisarla antes de guardarla. <strong>Reponer faltantes</strong> añade filas y columnas eliminadas y completa celdas vacías del módulo guardado.</p>
      <input type="search" aria-label="Buscar en el historial" placeholder="Buscar por módulo o cambio" value={search}
        onChange={e => setSearch(e.target.value)} />
      {warning && <p role="alert">{warning}</p>}
      {error && <p role="alert">{error}</p>}
      {loading ? <p role="status">Consultando versiones…</p> : !shown.length ?
        <p role="status">{search ? "No se encontraron coincidencias." : "Todavía no tienes cambios recuperables de hoy."}</p> :
        <ul>{shown.map(item => {
          const existing = modules.some(m => m.id === item.moduleId);
          return <li key={item.id}>
            <div><time dateTime={new Date(item.at).toISOString()}>{historyTime.format(item.at)}</time>
              <small>{item.source === "cloud" ? "Servidor" : technicalSimulation ? "Simulador" : "Este navegador"}</small></div>
            <div><strong>{item.title}</strong><span>{item.reason}</span>
              {item.moduleId && <small>{item.rows} filas · {item.columns} columnas{item.restricted && " · Restringido"}</small>}</div>
            <div>
              {existing && <button type="button" disabled={!!working || locked} onClick={() => recover(item,true)}>Reponer faltantes</button>}
              <button type="button" className="sheet-primary" disabled={!!working || locked} onClick={() => recover(item)}>
                {working === item.id ? "Recuperando…" : item.moduleId ? "Recuperar copia" : "Recuperar nota"}
              </button>
            </div>
          </li>;
        })}</ul>}
    </div>
  </SheetDialog>;
}
