import React,{useState} from "react";
import {technicalMonthlyBalance,technicalSummary, technicalAllocationHours,type TechnicalWorkspace} from "../../services/technicalWorkflowService";
import {money} from "../ServiceClients";
import {SheetDialog} from "../SheetDialog";
import {historyDay} from "../../services/moduleHistory";

type Props={data:TechnicalWorkspace;others:TechnicalWorkspace[];available:number|null;ceiling:number|null;remaining:number|null;month:string;close:()=>void;edit:(id:string)=>void};
const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
function figures(d:TechnicalWorkspace){
  const t=technicalSummary(d);
  const planned=d.periods.filter(p=>p.approved).reduce((s,p)=>s+p.fixedCosts+p.reserveAmount,0);
  const unknown=d.assignments.some(a=>a.hourlyPay==null && technicalAllocationHours(d,a)>0);
  return [t.plannedHours,t.recognizedHours,money(t.resource),unknown?"Tarifas pendientes":money(t.committed+planned),money(t.expenses),money(t.balance),
    unknown?"Pendiente":money(t.resource-planned-t.committed)];
}
export function ProjectAnalysis({data,others,available,ceiling,remaining,month,close,edit}:Props){
  const [other,select]=useState(others[0]?.core.id||"");
  const target=others.find(d=>d.core.id===other);
  const [cases,update]=useState([{name:"A",hours:"",rate:"",costs:"0"},{name:"B",hours:"",rate:"",costs:"0"}]);
  const periods=technicalMonthlyBalance(data);
  const max=Math.max(1,...periods.map(p=>Math.max(p.resource+p.additional,p.expenses)));
  const from=data.core.startDate,to=data.core.endDate;
  const endMonth=new Date(Date.parse(month+"-01")+32*86400000);
  const end=new Date(Date.UTC(endMonth.getUTCFullYear(),endMonth.getUTCMonth(),0)).toISOString().slice(0,10);
  const left=days([from,month+"-01",historyDay()].sort().pop()!,[to,end].sort()[0])+1;
  const span=Math.max(1,days(from,to)+1);
  const a=figures(data),b=target?figures(target):[];
  const [zoom,scale]=useState(1);
  return <SheetDialog title="Análisis · Cronograma y escenarios" wide onDismiss={close}>
    <div className="wb-tools">
      <h3>003 / 011 · Cronograma de {from} a {to}</h3>
      <label>Ampliar cronograma<input type="range" min="1" max="5" value={zoom} onChange={e=>scale(+e.target.value)}/></label>
      <div className="wb-scroll"><div style={{minWidth:700*zoom}}>
        {data.activities.map(task=>{
          const begin=task.scheduledDate||task.month+"-01";
          const duration=Math.max(1,days(begin,task.dueDate)+1);
          return <button type="button" key={task.id} className="wb-gantt" onClick={()=>edit(task.id)}>
            <span>{task.title} · {task.plannedHours} h</span>
            <span className="wb-track"><i style={{left:100*Math.max(0,days(from,begin))/span+"%",width:100*duration/span+"%",background:task.status==="cancelled"?"#9099a3":"#10796d"}}/></span>
            <span>{task.scheduledDate||task.month} → {task.dueDate}</span>
          </button>;
        })}
        {!data.activities.length&&<p>El cronograma se llenará al registrar las actividades.</p>}
      </div></div>
      <h3>009 · Recursos y salidas por mes</h3>
      {periods.map(p=><div className="wb-bars" key={p.month}><b>{p.month}</b>
        <div><span style={{width:(p.resource+p.additional)*100/max+"%"}}/><span style={{width:p.expenses*100/max+"%"}}/></div>
        <span>Recursos {money(p.resource+p.additional)} · Salidas {money(p.expenses)} · Saldo {money(p.balance)}</span></div>)}
      <h3>¿Qué pasaría si…? · {month}</h3>
      <p>Simulación sin guardar. Saldo para asignar {available==null?"pendiente":money(available)} · Media diaria {available!=null&&left>0?money(Math.floor(available/left)):"sin días o fondos confirmados"}.</p>
      {cases.map((c,i)=>{
        const cost=Number(c.hours)*Number(c.rate)+Number(c.costs);
        const warning=!(+c.hours>0)||!c.rate||+c.rate<0||+c.costs<0?"Completa las cifras":remaining!=null&&+c.hours>remaining?"Supera las horas libres":ceiling!=null&&+c.rate>ceiling?"Supera la tarifa máxima":available==null?"Saldo pendiente":cost>available?"Supera el saldo":"Dentro de la proyección";
        return <div key={i} className="wb-row wb-line"><b>Escenario {c.name}</b>
          {(["hours","rate","costs"] as const).map((key,j)=><label key={key}>{["Horas","Tarifa COP","Otros gastos"][j]} {c.name}
            <input type="number" min="0" step="any" value={c[key]} onChange={e=>update(cases.map(x=>x===c?{...c,[key]:e.target.value}:x))}/></label>)}
          <span>{warning} · Costo {money(cost)} · Restan {available==null?"—":money(available-cost)}</span></div>;
      })}
      <h3>Comparación de proyectos · Presupuestos mensuales aprobados</h3>
      <label>Comparar con<select value={other} onChange={e=>select(e.target.value)}><option value="">Solo el proyecto actual</option>
        {others.map(d=><option key={d.core.id} value={d.core.id}>{d.core.company} · {d.core.title}</option>)}</select></label>
      <div className="wb-scroll"><table><thead><tr><th>Indicador</th><th>{data.core.title}</th>{target&&<th>{target.core.title}</th>}</tr></thead>
        <tbody>{["Horas del plan","Horas reconocidas","Recurso","Comprometido con reservas y fijos","Pagado","Saldo de caja","Recurso menos compromisos"].map((label,i)=>
          <tr key={label}><th>{label}</th><td>{a[i]}</td>{target&&<td>{b[i]}</td>}</tr>)}</tbody></table></div>
    </div>
  </SheetDialog>;
}
