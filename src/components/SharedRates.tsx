import React,{useState} from "react";
import type {LinePrice} from "./LinePrices";
import {lineKey,pilotData,problem} from "../services/pilotData";
import {fold} from "../services/operationalLinks";
import "../styles/operationalLinks.css";

type Rate=Omit<LinePrice,"preferred">&{company:string;agreement:string;supplier:string;valid_from:string;valid_until:string|null;current:boolean};
const units={personal:"Personal / hora",transporte:"Transporte / viaje",hospedaje:"Hospedaje / noche",material:"Insumo / unidad",otro:"Otro / unidad"};
type Catalog={manage:boolean;rows:Rate[]};
export function SharedRates({technical,company="",agreement="",disabled,canAdd,onAdd,onRate}:{
 technical:boolean;company?:string;agreement?:string;disabled?:boolean;canAdd:boolean;onAdd:(p:LinePrice)=>void;onRate?:(value:number)=>void
}){
 const [data,set]=useState<Catalog>(),[draft,edit]=useState<Partial<Rate>>(),[busy,wait]=useState(false);
 const [message,say]=useState(""),[search,filter]=useState("");
 async function refresh(change?:object){
  wait(true);say("");
  try{
   set(await pilotData<Catalog>("line_agreement_prices",{p_line:lineKey(technical),p_change:change??null}));
   edit(undefined);if(change)say("Catálogo actualizado. Las partidas anteriores conservan su valor.");
  }catch(e){say(problem(e));}finally{wait(false);}
 }
 const matches=(r:Rate)=>(!r.company||fold(r.company)===fold(company))&&(!r.agreement||fold(r.agreement)===fold(agreement));
 const rows=data?.rows.filter(r=>fold([r.label,r.company,r.agreement,r.supplier].join(" ")).includes(fold(search)))
   .sort((a,b)=>Number(matches(b))-Number(matches(a)))??[];
 function use(r:Rate,standard=false){
   if(!matches(r)&&!window.confirm("Esta tarifa corresponde a otro cliente o convenio. ¿Usarla como referencia en este servicio?"))return;
   if(standard)onRate?.(r.amount);else onAdd({id:r.id,kind:r.kind,label:r.label,amount:r.amount,preferred:false,revision:r.revision});
   say("Referencia aplicada. Revisa la cantidad, la vigencia y el valor.");
 }
 return <details className="op-links" onToggle={e=>{if(e.currentTarget.open&&!data&&!busy)void refresh();}}>
   <summary>Precios del equipo · {technical?"Técnica":"Lúdica"}</summary>
   <p>Son precios de referencia para todos los que trabajan en esta línea. Revisa el cliente, el convenio y la vigencia antes de usarlos. Cambiar un precio aquí conserva los presupuestos anteriores.</p>
   <fieldset disabled={busy||disabled} onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault();}}>
     {!draft&&<div className="op-links-row"><label>Buscar<input value={search} placeholder="Nombre, empresa, convenio o proveedor" onChange={e=>filter(e.target.value)}/></label>
      <button className="action-btn-outline" type="button" onClick={()=>refresh()}>Actualizar</button>
      {data?.manage&&<button className="action-btn-outline" type="button" onClick={()=>edit({kind:"personal",company,agreement,valid_from:new Date().toLocaleDateString("sv-SE",{timeZone:"America/Bogota"})})}>+ Guardar para el equipo</button>}</div>}
     {draft&&data?.manage?<><div className="op-links-row">
       <label>Tipo<select value={draft.kind} onChange={e=>edit({...draft,kind:e.target.value as Rate["kind"]})}>
        {Object.entries(units).map(([k,name])=><option key={k} value={k}>{name}</option>)}</select></label>
       {([["label","Nombre",150],["company","Empresa",80],["agreement","Convenio o ARL",100],["supplier","Proveedor",120],["valid_from","Desde",10],["valid_until","Hasta",10]] as const).map(([key,name,length])=>
        <label key={key}>{name}<input type={key.startsWith("valid")?"date":"text"} maxLength={length} value={draft[key]??""}
          onChange={e=>edit({...draft,[key]:e.target.value})}/></label>)}
       <label>Precio COP<input type="number" value={draft.amount||""} min={1} max={9999999999} onChange={e=>edit({...draft,amount:Number(e.target.value)})}/></label>
      </div>
      <small>Empresa y convenio vacíos indican uso general. Al publicar, el precio estará visible para la línea.</small><br/>
      <button type="button" className="action-btn-primary" disabled={!draft.label?.trim()||!draft.valid_from||!draft.amount||!Number.isSafeInteger(draft.amount)}
       onClick={()=>refresh({...draft,action:"save",valid_until:draft.valid_until||null})}>Publicar tarifa</button>
      <button type="button" className="action-btn-outline" onClick={()=>edit(undefined)}>Cancelar</button>
      {draft.id&&<button type="button" className="action-btn-outline" onClick={()=>{if(confirm("¿Retirar esta tarifa de la línea?"))void refresh({id:draft.id,revision:draft.revision,action:"retire"});}}>Retirar</button>}
     </>:<div style={{maxHeight:320,overflow:"auto"}}>{rows.map(r=><div className="op-links-row" key={r.id}>
        <div style={{flex:"1 1 250px"}}><b>{r.label} · $ {r.amount.toLocaleString("es-CO")}</b> · {units[r.kind]}<br/>
        {[r.company||"General",r.agreement,r.supplier,r.valid_from,r.valid_until,r.current?"":"Fuera de vigencia"].filter(Boolean).join(" · ")}</div>
        {r.current&&canAdd&&<button type="button" className="action-btn-outline" onClick={()=>use(r)}>+ Partida</button>}
        {r.current&&onRate&&r.kind==="personal"&&<button type="button" className="action-btn-outline" onClick={()=>use(r,true)}>Usar por hora</button>}
        {data?.manage&&<button type="button" className="action-btn-outline" onClick={()=>edit(r)}>Editar</button>}
     </div>)}{data&&!rows.length&&<p>No hay precios para esta búsqueda. También puedes escribir el valor directamente en el presupuesto.</p>}</div>}
   </fieldset>
   <span role="status">{busy?"Consultando…":message}</span>
 </details>;
}
