import React, { useEffect, useRef, useState } from "react";
import { updateModules, validateModules, type TechnicalModule } from "../../supabase/functions/_shared/technicalModules";
import { captureAccountGuard } from "../lib/accountStorage";
import { errorMessage } from "../lib/errors";
import { getSupabaseClient } from "../lib/supabase";
import type { PlanSource } from "../services/linePlanning";
import type { TechnicalCommand } from "../services/technicalWorkflowService";
import { CellSelectionBar, ModuleCellScope } from "./technical/ModuleCellMenu";
import { ModuleHistory } from "./technical/ModuleHistory";
import { ProjectModule, type LiveModuleDraft } from "./technical/ProjectModule";

interface Workbook {
  revision: number;
  modules: TechnicalModule[];
}

async function loadWorkbook(quoteId: string, revision?: number, modules?: TechnicalModule[]): Promise<Workbook> {
  const guard = captureAccountGuard();
  const client = getSupabaseClient();
  if (!client) throw new Error("Comprueba la conexión de SIGGY.");
  const { data, error } = await client.rpc("ludic_modules", {
    p_quote: quoteId, p_revision: revision ?? null, p_modules: modules ?? null,
  });
  guard();
  if (error) throw error;
  if (!data || !Number.isInteger(data.revision)) throw new Error("No se pudo leer la versión guardada.");
  validateModules(data.modules);
  if (data.modules.some((module: TechnicalModule) => module.restricted)) {
    throw new Error("El libro contiene módulos con permisos incompatibles.");
  }
  return data;
}

export function LudicServiceModules({ quoteId, sources }: { quoteId: string; sources: PlanSource[] }) {
  const [workbook, setWorkbook] = useState<Workbook>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [history, setHistory] = useState(false);
  const drafts = useRef(new Map<string, LiveModuleDraft>()).current;
  const mounted = useRef(false);
  const pending = useRef(false);

  async function refresh() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const saved = await loadWorkbook(quoteId);
      if (mounted.current) {
        setWorkbook(saved);
        setNotice("");
      }
    } catch (error) {
      if (mounted.current) setNotice(errorMessage(error, "No se pudo consultar el libro."));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; };
  }, [quoteId]);

  async function save(command: TechnicalCommand) {
    if (!workbook || pending.current || command.type !== "project_data" || command.field !== "modules") return false;
    pending.current = true;
    setBusy(true);
    try {
      const modules = updateModules(workbook.modules, command, false);
      const saved = await loadWorkbook(quoteId, workbook.revision, modules);
      if (mounted.current) {
        setWorkbook(saved);
        setNotice("Módulos guardados.");
      }
      return true;
    } catch (error) {
      if (mounted.current) setNotice(errorMessage(error, "No se pudo guardar el libro."));
      return false;
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function copyWorkbook() {
    if (!workbook || workbook.modules.length || !sourceId || pending.current) return;
    const source = sources.find(service => service.id === sourceId && service.id !== quoteId);
    if (!source || !window.confirm("¿Copiar los módulos, sus datos y sus fórmulas de " + source.code + "?")) return;
    pending.current = true;
    setBusy(true);
    try {
      const original = await loadWorkbook(source.id);
      if (!original.modules.length) {
        setNotice("El servicio de origen aún no tiene módulos.");
        return;
      }
      const modules = original.modules.map(module => ({ ...module, version: 1 }));
      const saved = await loadWorkbook(quoteId, workbook.revision, modules);
      if (mounted.current) {
        setWorkbook(saved);
        setSourceId("");
        setNotice("Módulos copiados. Revisa sus valores para este servicio.");
      }
    } catch (error) {
      if (mounted.current) setNotice(errorMessage(error, "No se pudo copiar el libro."));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const project = "ludica-" + quoteId;
  const props = {
    project, prefix: project + "-", locked: busy, finance: false,
    modules: workbook?.modules ?? [], drafts, save, teamLabel: "Equipo de Lúdica, Operaciones y Dirección",
  };
  return <section className="line-plan" aria-label="Módulos de Lúdica">
    <div className="plan-bar">
      <h3>Tablas y cálculos</h3>
      <button type="button" className="action-btn-outline" disabled={busy} onClick={() => void refresh()}>Actualizar</button>
      {workbook && <>
        <button type="button" className="action-btn-outline" disabled={busy} onClick={() => setHistory(true)}>Historial de este navegador</button>
        <button type="button" className="action-btn-primary" disabled={busy || creating} onClick={() => setCreating(true)}>+ Módulo</button>
      </>}
    </div>
    {!workbook && busy && <p role="status">Cargando módulos…</p>}
    {notice && <p role="status">{notice}</p>}
    {workbook && !workbook.modules.length && !creating && <>
      <p>Crea una tabla para calcular honorarios, materiales o gastos adicionales y guardarla con este servicio.</p>
      {sources.length > 1 && <div className="plan-bar">
        <select className="input-clean" aria-label="Servicio de origen" value={sourceId} disabled={busy}
          onChange={event => setSourceId(event.target.value)}>
          <option value="">Elegir otro servicio de Lúdica</option>
          {sources.filter(service => service.id !== quoteId).map(service =>
            <option key={service.id} value={service.id}>{service.code} · {service.company} · {service.title}</option>)}
        </select>
        <button type="button" className="action-btn-outline" disabled={!sourceId || busy}
          onClick={() => void copyWorkbook()}>Copiar tablas y fórmulas</button>
      </div>}
    </>}
    {workbook && <ModuleCellScope>
      {!!workbook.modules.length && <CellSelectionBar/>}
      {workbook.modules.map(module => <ProjectModule key={module.id} {...props} source={module}/>)}
      {creating && <ProjectModule {...props} close={() => setCreating(false)}/>}
      {history && <ModuleHistory {...props} localOnly restoreNote={setNotice} dismiss={() => setHistory(false)}/>}
    </ModuleCellScope>}
  </section>;
}
