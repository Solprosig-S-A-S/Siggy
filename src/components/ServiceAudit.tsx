import React,{useState} from "react";
import {cop} from "../services/workCenter";
import {pilotData,problem} from "../services/pilotData";

interface Version {
  source:"plan"|"movement"; revision:number; author:string; moment:string;
  detail:{items?:{kind:string;label:string;quantity:number;cost:number;paid:number;recognized:number;returned:number;settled:boolean}[];
    reference?:string;kind?:string;amount?:number;net?:number;paid?:number;cancelled?:boolean};
}
const local=new Intl.DateTimeFormat("es-CO",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Bogota"});

export function ServiceAudit({id}:{id:string}){
  const [rows,setRows]=useState<Version[]>([]);
  const [loaded,setLoaded]=useState(false),[busy,wait]=useState(false),[error,warn]=useState("");
  const [more,setMore]=useState(false);
  async function load(offset:number){
    if(busy)return;
    wait(true);warn("");
    try{
      const data=await pilotData<Version[]>("service_audit_timeline",{p_quote:id,p_offset:offset});
      setRows(old=>offset?[...old,...data]:data);
      setMore(data.length===20);
      setLoaded(true);
    }catch(e){warn(problem(e));}finally{wait(false);}
  }
  return <details onToggle={e=>{if(e.currentTarget.open&&!loaded)void load(0);}}>
    <summary>Quién cambió el presupuesto y los movimientos</summary>
    <button type="button" disabled={busy} onClick={()=>void load(0)}>Actualizar historial</button>
    {busy&&<p role="status">Consultando versiones…</p>}
    {error&&<p role="alert">{error}</p>}
    {loaded&&!rows.length&&<p>Sin versiones registradas para este servicio.</p>}
    {rows.map(({moment,author,source,revision,detail:d})=>
      <details key={source+revision}>
        <summary>{local.format(new Date(moment))} · {author} · {source==="plan"?"Plan de gastos":d.cancelled?"Anulación":d.kind==="invoice"?"Factura":"Gasto"} v{revision} {d.reference}</summary>
        {source==="movement"?<p>Bruto {cop(d.amount)} · Neto {cop(d.net)} · Abonado {cop(d.paid)}</p>:
          d.items?.map((item,i)=><p key={i}><b>{item.label||item.kind}</b> · Cantidad {item.quantity} · Precio {cop(item.cost)} · Pagado {cop(item.paid)} · Reconocido {cop(item.recognized)} · Devuelto {cop(item.returned)} · {item.settled?"Legalizado":"Sin legalizar"}</p>)}
      </details>)}
    {more&&<button type="button" disabled={busy} onClick={()=>void load(rows.length)}>Ver anteriores</button>}
  </details>;
}
