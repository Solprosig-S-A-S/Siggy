import React,{useState} from "react";
import type {Settlement} from "../services/serviceSettlement";
import {planSummary} from "../services/linePlanning";
import {recovery} from "../services/operationalLinks";
import {pilotData,problem} from "../services/pilotData";
import "../styles/operationalLinks.css";

const money=(n?:number|null)=>n==null?"—":n.toLocaleString("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:2});
export function SettlementComparison({s,id,refresh}:{s:Settlement;id:string;refresh:()=>void}){
 const [busy,wait]=useState(false),[error,say]=useState("");
 const c=s.comparison;
 if(!c)return null;
 const plan=planSummary(c.items),by=recovery(c.items);
 const diff=c.budget!=null&&s.costs!=null?c.budget-s.costs:null;
 async function exclude(){
   if(!c)return;
   wait(true);say("");
   try{await pilotData("change_learning_sample",{p_quote:id,p_exclude:!c.excluded});refresh();}
   catch(e){say(problem(e));}finally{wait(false);}
 }
 return <section className="op-links">
   <h4>{c.line==="LUDICA_VIVENCIAL"?"Lúdica":"Técnica"} · Comparación operativa</h4>
   <p>Recurso de planificación {money(c.budget)} · Costo registrado {money(s.costs)} · Pagado en cierre {money(s.paid)} · Diferencia contra costo {money(diff)}</p>
   {diff!=null&&diff<0&&<p role="alert">Los costos superan el recurso aprobado.</p>}
   {!c.revision?<p>Sin versión del plan de gastos.</p>:<>
    <p>Plan v{c.revision} · Previsto {money(plan.planned)} · Pagado en línea {money(plan.paid)} · Neto tras devoluciones {money(plan.net)}</p>
    {plan.unreported>0&&<p role="alert">Faltan soportes o legalización por {money(plan.unreported)}.</p>}
    <strong>{c.provider||"Sin ARL registrada"}</strong>
    <div className="op-scroll"><table><thead><tr>{["Concepto","Previsto ARL","Pagado","Reconocido","Devuelto","Por recuperar","Neto"].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{(["transport","lodging"] as const).map(k=><tr key={k}><td>{k==="transport"?"Transporte":"Hospedaje"}</td>
      <td>{money(c.coverage?.[k])}</td>{Object.entries(by[k]).map(([label,value])=><td key={label}>{money(value)}</td>)}</tr>)}</tbody></table></div>
    <small>El pago de línea y el cierre pueden describir el mismo gasto. Se muestran por separado. Solo lo devuelto reduce el gasto de línea.</small>
    {Math.abs(plan.paid-s.paid)>.005&&<p>Revisa una diferencia de {money(Math.abs(plan.paid-s.paid))} entre pagos de línea y cierre.</p>}
   </>}
   <button type="button" className="action-btn-outline" disabled={busy} onClick={exclude}>{c.excluded?"Volver a incluir en referencias de ejecución":"Excluir de referencias de ejecución"}</button>
   {error&&<p role="alert">{error}</p>}
 </section>;
}
