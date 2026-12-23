import React,{useEffect,useRef,useState} from "react";
import {pilotData,problem} from "../services/pilotData";
import {stockNeeds,fold,type Warehouse} from "../services/operationalLinks";
import {readQuoteBudget,readRequestedQuoteRows} from "../services/quoteBudget";
import type {CotizacionGuardadaRecord} from "../types/enterprise";
import type {PlanLogisticoOrden} from "../services/logisticaInsumosAiService";
import "../styles/operationalLinks.css";

export function quoteMaterials(q:CotizacionGuardadaRecord){
 const rows=readQuoteBudget(q.propuesta_economica_payload?.matriz_presupuesto)?.rows??
   readRequestedQuoteRows(q.propuesta_tecnica_payload?.cantidades_ludica);
 return rows.filter(r=>r.kind==="material").map(r=>({key:r.id,label:r.description,quantity:r.quantity}));
}
export async function checkStock(q:CotizacionGuardadaRecord|string,change?:object){
 const source=await pilotData<Warehouse&{materials:ReturnType<typeof quoteMaterials>}>("quote_stock",{p_code:typeof q==="string"?q:q.codigo_consecutivo,p_link:change??null});
 const local=typeof q==="string"?source.materials:quoteMaterials(q);
 if(local.length!==source.materials.length||local.some(m=>!source.materials.some(s=>s.key===m.key&&s.label===m.label&&s.quantity===m.quantity)))
   throw Error("La cotización cambió o aún no está sincronizada. Actualiza los datos antes de comparar.");
 return {...stockNeeds(local,source),source};
}
export type Check=Awaited<ReturnType<typeof checkStock>>;
export function stockSnapshot({items,links}:Check){
 return JSON.stringify([items,links.map(m=>[m.key,m.label,m.stock?.sku,m.quantity])]);
}
export function limitPurchases(plan:PlanLogisticoOrden,check:Check){
 const rows=plan.itemsComprar.flatMap(row=>{
  const key=fold(row.nombre);
  const matches=check.items.filter(s=>fold(s.sku)===key||fold(s.name)===key||
    check.links.some(m=>m.stock?.sku===s.sku&&fold(m.label)===key));
  if(matches.length!==1||!matches[0].gap||fold(matches[0].unit)!==fold(row.unidad))return [];
  return [{...row,nombre:matches[0].name,cantidad:matches[0].gap,costoTotalEstimado:matches[0].gap*row.costoUnitarioEstimado,sku:matches[0].sku}];
 });
 const unique=rows.filter((r,i)=>rows.findIndex(x=>x.sku===r.sku)===i);
 const missing=check.items.filter(x=>x.gap&&!unique.some(r=>r.sku===x.sku));
 return {...plan,itemsComprar:unique,presupuestoTotalCompras:unique.reduce((s,r)=>s+r.costoTotalEstimado,0),
   resumenEjecutivoIA:"Compras limitadas a faltantes con unidad verificada. "+
     (check.missing?check.missing+" materiales pendientes de revisión manual. ":"")+(missing.length?
     "Revisa manualmente los faltantes sin precio compatible: "+missing.map(i=>i.name).join(", ")+".":"")};
}

export function StockComparison({quote,disabled,onChange}:{quote:CotizacionGuardadaRecord|string;disabled:boolean;onChange?:()=>void}){
 const [view,show]=useState<Check>(),[notice,say]=useState(""),[busy,wait]=useState(false);
 const seq=useRef(0);
 async function load(change?:object){
   const id=++seq.current;wait(true);say("");
   try{const value=await checkStock(quote,change);if(seq.current===id){
     show(value);if(change){onChange?.();say("Vínculo guardado en la cotización.");}
   }}catch(e){if(id===seq.current){show(undefined);say(problem(e));}}
   finally{if(id===seq.current)wait(false);}
 }
 useEffect(()=>{void load();return ()=>{seq.current++;};},[quote]);
 return <section className="op-links">
  <strong>Materiales y faltantes de bodega</strong>
  <button className="action-btn-outline" type="button" disabled={busy||disabled} onClick={()=>load()}>Actualizar existencias</button>
  <p role="status">{busy?"Consultando…":notice}</p>
  {view&&<>
    <p>Vincula cada material con su código y comprueba la unidad. Se descuentan los pedidos pendientes de otras actividades y las entregas de este servicio.</p>
    {view.links.map(m=><div key={m.key} className="op-links-row">
      <b>{m.quantity??"?"} × {m.label}</b>
      <label>Código de bodega<select value={m.stock?.sku??""} disabled={busy||disabled} onChange={e=>{
        if(!e.target.value&&!m.previous)return;
        void load({key:m.key,label:m.label,previous:m.previous,sku:e.target.value||null});
      }}>
       <option value="">Sin vincular</option>{view.source.items.map(s=><option key={s.sku} value={s.sku}>{s.sku} · {s.name} · {s.unit}</option>)}
      </select></label>
      {!m.stock&&m.suggested&&<button type="button" disabled={busy||disabled} className="action-btn-outline"
        onClick={()=>load({key:m.key,label:m.label,previous:m.previous,sku:m.suggested!.sku})}>Vincular {m.suggested.sku} · {m.suggested.unit}</button>}
    </div>)}
    {view.items.length>0&&<div className="op-scroll"><table><thead><tr>{["SKU","Cotizado","Stock","Otros pedidos","Entregado","Solicitado","Pedir a bodega","Falta comprar"].map(s=><th key={s}>{s}</th>)}</tr></thead>
    <tbody>{view.items.map(r=><tr key={r.sku}><td>{r.sku} · {r.unit}</td><td>{r.quantity??"?"}</td><td>{r.stock}</td><td>{r.reserved}</td><td>{r.delivered}</td><td>{r.requested}</td>
      <td>{r.toOrder??"?"}</td><td><b>{r.gap??"?"}</b>{r.safety&&" · Revisar mínimo"}</td></tr>)}</tbody></table></div>}
    <p>{view.missing?view.missing+" materiales pendientes de vínculo o cantidad. Puedes preparar el plan. Revisa estos materiales por separado antes de comprar.":"Se recalculan los faltantes antes de guardar. El stock se mueve al despachar."}</p>
  </>}
 </section>;
}
