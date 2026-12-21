import React, { useEffect, useState } from "react";
import type { TechnicalModule, CellFormula } from "../../../supabase/functions/_shared/technicalModules";
import { address, displayFormula, linkedModules } from "../../services/moduleCellFormula";
import { historyDay, historyTime, localModuleHistory } from "../../services/moduleHistory";
import { readCellActivity } from "../../services/technicalWorkflowService";
import { restoreCell } from "../../services/sheetTools";
import { SheetDialog } from "../SheetDialog";
import { captureAccountGuard } from "../../lib/accountStorage";

type Snapshot={id:string;value:string;formula?:CellFormula;at:number};
export function CellActivity({model,project,i,j,modules,locked,change,close}:{
  model:TechnicalModule;project:string;i:number;j:number;modules:TechnicalModule[];locked:boolean;
  change:(m:TechnicalModule)=>void;close:()=>void;
}) {
  const row=model.rows[i].id, field=model.fields[j];
  const [snapshots,set]=useState<Snapshot[]>([]);
  const [events,show]=useState<Awaited<ReturnType<typeof readCellActivity>>>([]);
  const [status,message]=useState("Consultando actividad…");
  const [error,warn]=useState("");
  const [day]=useState(()=>historyDay());
  useEffect(()=>{
    let live=true;
    const guard=captureAccountGuard();
    const check=()=>{ if(historyDay()!==day){live=false;set([]);show([]);message("Comenzó otro día en Cartagena.");} };
    const timer=window.setTimeout(check,Math.max(0,Date.parse(day+"T00:00:00-05:00")+86400000-Date.now()+50));
    document.addEventListener("visibilitychange",check);
    async function read(){
      const all=await localModuleHistory(project);
      const list=all.filter(e=>e.moduleId===model.id && !!e.restricted===model.restricted).sort((a,b)=>b.at-a.at);
      const previous:Snapshot[]=[];
      let last="";
      for(const meta of list) {
        if(!live || previous.length>=50 || day!==historyDay()) break;
        guard();
        const [entry]=await localModuleHistory(project,meta.id);
        const saved=entry?.module;
        const old=saved?.rows.find(r=>r.id===row);
        if(!old || saved?.fields.find(f=>f.id===field.id)?.kind!==field.kind) continue;
        const value=old.cells[field.id]??"", formula=old.formulas?.[field.id];
        const key=JSON.stringify([value,formula]);
        if(last===key) continue;
        previous.push({value,formula,id:meta.id,at:meta.at});last=key;
      }
      guard();
      if(live && day===historyDay()) set(previous);
    }
    Promise.allSettled([read(),readCellActivity(project,model.id,row,field.id)]).then(([local,remote])=>{
      if(!live || historyDay()!==day)return;
      if(remote.status==="fulfilled") show(remote.value);
      message((local.status==="rejected"?"No se pudieron leer las copias locales. ":"")+
        (remote.status==="rejected"?"No se pudo consultar la actividad compartida.":""));
    });
    return ()=>{live=false;window.clearTimeout(timer);document.removeEventListener("visibilitychange",check);};
  },[project,model.id,model.restricted,row,field.id,field.kind,day]);
  return <SheetDialog title={"Historial de "+address(i,j)+" · "+field.name} onDismiss={close}>
    <p>Hoy en Cartagena · Ediciones confirmadas y copias personales disponibles en este navegador.</p>
    {status && <p role="status">{status}</p>}{error && <p role="alert">{error}</p>}
    {!status && !events.length && !snapshots.length && <p>Sin cambios registrados hoy.</p>}
    {events.map(e=><p key={e.revision}>{historyTime.format(e.at)} · {e.actor} · Versión {e.revision}</p>)}
    {snapshots.map(s=><div key={s.id} className="pm-bar">
      <small>{historyTime.format(s.at)} · Tú · Copia local</small>
      <strong>{s.formula ? displayFormula(s.formula,linkedModules(model,modules)) : s.value || "Vacía"}</strong>
      <button type="button" disabled={locked || field.kind==="formula"} onClick={()=>{
        if(historyDay()!==day)return;
        try {change({...model,rows:restoreCell(model,modules,i,j,s)});close();}
        catch(e){warn((e as Error).message);}
      }}>Reponer en borrador</button>
    </div>)}
  </SheetDialog>;
}
