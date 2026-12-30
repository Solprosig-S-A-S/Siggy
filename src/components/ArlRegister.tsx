import React,{useState} from "react";
import {formats} from "../services/arlImport";
import {ArlSummary,orderStage as state,type ArlReceipt} from "./ArlInbox";

const normalize=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

const group=(r:ArlReceipt)=>r.details.origin==="direct"?"Directa":r.details.formatSnapshot?r.issuer:formats.find(f=>normalize(r.issuer).replace(/^arl\s+/,"")===normalize(f))||"Otra ARL";
const local=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Bogota"});
const received=(r:ArlReceipt)=>local.format(new Date(r.received_at));
const currency=(v:number)=>"$ "+v.toLocaleString("es-CO");
export function ArlRegister({rows,user,review,refresh,inspection}:{inspection?:{id:string};rows:ArlReceipt[];user:string;review:(r:ArlReceipt)=>void;refresh:()=>void}){
  const [company,setCompany]=useState<string>("");
  const [query,setQuery]=useState("");
  const [line,setLine]=useState("");
  const [status,setStatus]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [selected,select]=useState("");
  const applied=React.useRef<typeof inspection>();
  React.useEffect(()=>{
    if(!inspection||inspection===applied.current)return;
    const row=rows.find(r=>r.id===inspection.id);
    if(!row)return;
    applied.current=inspection;
    setLine("");setStatus("");setFrom("");setTo("");setQuery(row.reference);
    setCompany(group(row));select(row.id);
    requestAnimationFrame(()=>document.getElementById("pilot-order-"+row.id)?.scrollIntoView({block:"center"}));
  },[inspection,rows]);
  const filtered=rows.filter(r=>(!line||r.destination===line)&&(!status||state(r)===status)&&
    (!from||received(r)>=from)&&(!to||received(r)<=to)&&
    normalize([r.issuer,r.reference,r.company,r.nit,r.service,r.contact,r.details.phone,r.details.email,r.details.sites,r.details.pact,r.details.companyCode,r.details.schedule,r.details.client,r.details.suggested,r.details.provider].join(" ")).includes(normalize(query)));
  const groups=[...new Set([...formats,...rows.map(group),"Directa"])];
  const current=company|| (filtered[0]?group(filtered[0]):"SURA");
  return <section className="arl-register">
    <div className="arl-controls">
      <label>Buscar<input type="search" value={query} placeholder="Empresa, NIT, pacto, secuencia…" onChange={e=>{setQuery(e.target.value);setCompany("");}}/></label>
      <label>Línea<select value={line} onChange={e=>setLine(e.target.value)}><option value="">Todas</option><option value="pending">Sin línea</option><option value="ludic">Lúdica</option><option value="technical">Técnica</option></select></label>
      <label>Estado<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todos</option>{["En supervisión","Por planificar","En planificación","Agenda parcial","Agendada","Orden registrada"].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Recibida desde<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Hasta<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
      <button type="button" onClick={()=>{setFrom("");setTo("");setLine("");setStatus("");setQuery("");}}>Limpiar</button>
      <button type="button" onClick={refresh}>Actualizar</button>
    </div>
    {from&&to&&from>to&&<p role="alert">El inicio del filtro es posterior al final.</p>}
    <div className="arl-cards">{groups.map(f=>{
      const list=filtered.filter(r=>group(r)===f);
      return <button type="button" key={f} aria-pressed={current===f} onClick={()=>setCompany(f)}>
        <strong>{f==="Otra ARL"?"Otras ARL":f} · {list.length}</strong>
        <span>{list.filter(r=>r.needs_review).length} en supervisión</span>
        <span>{list.some(r=>r.budget!==null)?currency(list.reduce((sum,r)=>sum+(r.budget??0),0))+" registrados":"Sin valores"}</span>
      </button>;
    })}</div>
    {groups.map(f=>{
      const list=filtered.filter(r=>group(r)===f);
      return <div key={f} hidden={current!==f} className="arl-grid">
        {!list.length?<p>Sin órdenes de {f} para estos filtros.</p>:<table aria-label={"Órdenes de "+f}>
          <thead><tr>{["Recepción","Orden y empresa","Línea","Estado","Valor (COP)","Detalle"].map(t=><th key={t}>{t}</th>)}</tr></thead>
          <tbody>{current===f&&list.map(r=><React.Fragment key={r.id}><tr>
            <td>{received(r)}</td><td><strong>{r.details.pact?"Secuencia ":""}{r.reference}</strong>{r.details.pact&&" · Pacto "+r.details.pact}<br/>{r.company||"Empresa pendiente"}<br/><small>{r.service||"Actividad pendiente"}</small></td>
            <td>{r.destination==="pending"?"Sin línea":r.destination==="technical"?"Técnica":"Lúdica"}</td><td>{state(r)}</td><td>{r.budget===null?"Sin informar":currency(r.budget)}</td>
            <td><button id={"pilot-order-"+r.id} type="button" aria-expanded={selected===r.id} onClick={()=>select(selected===r.id?"":r.id)}>{selected===r.id?"Cerrar":"Ver"}</button></td>
          </tr>{selected===r.id&&<tr><td colSpan={6}><ArlSummary row={r}/>
            {r.reviewed_at&&<p>Revisada el {local.format(new Date(r.reviewed_at))}</p>}
            {r.needs_review&&<button type="button" disabled={!user} onClick={()=>review(r)}>{r.destination==="pending"?"Asignar línea":user===r.received_by?"Editar orden":"Supervisar"}</button>}
          </td></tr>}</React.Fragment>)}</tbody>
        </table>}
      </div>;
    })}
  </section>;
}
