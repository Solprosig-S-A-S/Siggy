import React, {useState} from "react";
import type { CotizacionGuardadaRecord } from "../types/enterprise";
import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { quotationDurationHours } from "../../supabase/functions/_shared/quotationBudgetGate";
import { agendaLine } from "../services/lineAgenda";

type Route = "LUDICA" | "NO_LUDICA" | "MIXTA";
type Experience = { id:string; topic:string; minutes:number; code?:string; participants?:number; space?:CotizacionGuardadaRecord["espacio"] };

export function savedExperiences(line:Route, quotes:readonly CotizacionGuardadaRecord[], events:readonly LudicaCalendarEvent[], current:string) {
  const entries: Experience[]=[];
  const ludic=line==="LUDICA";
  for (const q of quotes) {
    if (q.codigo_consecutivo===current || !q.tematica?.trim() || (q.linea_operativa==="LUDICA_VIVENCIAL")!==ludic) continue;
    const duration=quotationDurationHours(q.duracion_horas,q.propuesta_tecnica_payload);
    if(!duration) continue;
    entries.push({id:"q-"+q.id,topic:q.tematica,minutes:Math.round(duration*60),code:q.codigo_consecutivo,participants:q.aforo,space:q.espacio});
  }
  for(const e of events){
    if(e.status==="cancelled" || e.cotizacion_id || e.consecutivo_siggy || (agendaLine(e)==="ludic")!==ludic || !e.title?.trim()) continue;
    const minutes=Math.round((Date.parse(e.end_time)-Date.parse(e.start_time))/60000);
    if(minutes>0) entries.push({id:"e-"+e.id,topic:e.activity_type?.trim() || e.title,minutes});
  }
  return entries;
}

export function ActivityStart({line,canA,canB,locked,change,quotes,events,code,apply,minHours,maxHours}:{
  line:Route; canA:boolean; canB:boolean; locked:boolean; change:(line:Route)=>void;
  quotes:readonly CotizacionGuardadaRecord[]; events:readonly LudicaCalendarEvent[]; code:string;
  apply:(entry:Experience)=>void; minHours:number; maxHours:number;
}){
  const [selected,select]=useState("");
  const [notice,say]=useState("");
  const library=React.useMemo(()=>savedExperiences(line,quotes,events,code),[line,quotes,events,code]);
  const entry=library.find(x=>x.id===selected);
  return <section className="activity-start" aria-label="Destino de la cotización">
    <strong>¿Quién realizará la actividad?</strong>
    <div className="activity-routes" role="group" aria-label="Línea de destino">
      {([["LUDICA",canA,"A · Lúdica","Dinámicas y talleres. Distribuye materiales, transporte y facilitadores. Elige día y hora en la agenda."],
         ["NO_LUDICA",canB,"B · Técnica","Auditorías y consultoría. Abre el proyecto, reparte horas por orden y programa las visitas de cada consultor."]] as const)
        .map(([value,allowed,title,detail])=><button type="button" key={value} disabled={!allowed||locked}
          aria-pressed={line===value} onClick={()=>{if(value!==line){change(value);select("");say("");}}}>
          <strong>{line===value?"✓ ":""}{title}</strong><span>{detail}</span>
        </button>)}
    </div>
    {line==="MIXTA" && <p>Esta versión es mixta. Técnica recibe el proyecto y coordina la participación de Lúdica.</p>}
    <p>Prevé personal, tiempo y gastos en el presupuesto. Al finalizar, confirma si fue aprobada. El total y el presupuesto sin IVA llegan a <strong>{line==="LUDICA"?"Lúdica":"Técnica"}</strong>.</p>
    {!locked && <details>
      <summary>Reutilizar una experiencia de {line==="LUDICA"?"Lúdica":"Técnica"} ({library.length})</summary>
      <p>Las cotizaciones guardadas y las actividades sin cotización aparecen aquí automáticamente. Puedes copiar el tema, la duración y, si existen, el aforo y el espacio. Revisa los recursos antes de confirmar.</p>
      {library.length>0 && <div className="plan-bar">
        <select className="input-clean" aria-label="Banco de experiencias del cotizador" value={entry?.id || ""} onChange={e=>{select(e.target.value);say("");}}>
          <option value="">Elige una actividad anterior…</option>
          {library.map(x=><option key={x.id} value={x.id}>{x.topic} · {x.minutes} min · {x.code || "Agenda"}</option>)}
        </select>
        <button type="button" className="action-btn-outline" disabled={!entry} onClick={()=>{
          if(!entry)return;
          if(entry.minutes<minHours*60 || entry.minutes>maxHours*60 || entry.topic.length>100){
            say("La duración o el tema supera los límites del cotizador. Introduce los datos de la nueva versión manualmente.");return;
          }
          apply(entry);say("Datos copiados. Revisa el cliente, la ubicación y el presupuesto de esta cotización.");
        }}>Usar datos de la actividad</button>
      </div>}
      {notice && <p role="status">{notice}</p>}
    </details>}
  </section>;
}
