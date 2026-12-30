import type {InsumoBodegaItem,ItemCarritoPedido} from "../services/pedidosBodegaService";
import React from "react";
import {SavedInput} from "./SavedOptions";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard,getAccountStorageScope} from "../lib/accountStorage";
import {technicalSimulation} from "../lib/technicalSimulationMode";
import "./ActivityMaterials.css";

type Stock={sku:string;name:string;unit:string;stock:number;reserved:number;ordered:number};
type Snapshot={items:Stock[];lines:string[]};
function useStock(enabled:boolean,event?:string,revision?:unknown){
  const [round,refresh]=React.useReducer(n=>n+1,0);
  const [state,set]=React.useState<{key:string;data?:Snapshot;failed?:boolean}>();
  const key=JSON.stringify([getAccountStorageScope(),event,round]);
  React.useEffect(()=>{
    if(!enabled||technicalSimulation)return;
    let active=true;
    const controller=new AbortController(),guard=captureAccountGuard();
    const timer=setTimeout(()=>controller.abort(),12000);
    set(undefined);
    void (async()=>{
      const client=getSupabaseClient();
      if(!client)throw Error();
      const {data,error}=await client.rpc("activity_stock",{p_event:event??null}).abortSignal(controller.signal);
      guard();
      if(error||!Array.isArray(data?.items)||!Array.isArray(data.lines))throw Error();
      if(active)set({key,data});
    })().catch(()=>{if(active)set({key,failed:true})}).finally(()=>clearTimeout(timer));
    return ()=>{active=false;controller.abort();clearTimeout(timer)};
  },[key,enabled,event,revision]);
  return {...(enabled&&state?.key===key?state:{}),refresh};
}

// Keep a readable line per item in the existing calendar/assignment contract.
const marker="Material para la actividad: ";
export function materialsOf(value:string){
  const lines=value.split("\n");
  const materials=lines.filter(line=>line.startsWith(marker)).map(line=>line.slice(marker.length));
  return {materials,text:lines.filter(line=>!line.startsWith(marker)).join("\n")};
}
export function withMaterials(value:string,materials:string[]){
  return [value,...materials.filter(Boolean).map(name=>marker+name)].filter(Boolean).join("\n");
}
const fold=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
function parse(line:string){
  const match=/^(\d+) × (.+?)(?: \[SKU: (.+)\])?$/.exec(line);
  return match?{qty:Number(match[1]),name:match[2],sku:match[3]}:{name:line,qty:undefined,sku:undefined};
}
function format(name:string,qty?:number,sku?:string){
  return name&&qty?qty+" × "+name+(sku?" [SKU: "+sku+"]":""):name;
}
function needs(lines:string[]){
  const totals=new Map<string,number>();
  for(const line of lines){
    const {sku,qty}=parse(line);
    if(sku&&qty&&Number.isSafeInteger(qty))totals.set(sku,(totals.get(sku)??0)+qty);
  }
  return totals;
}

export function ActivityMaterials({value,onChange,disabled,limit=1000}:{
  value:string;onChange:(value:string)=>void;disabled?:boolean;limit?:number;
}){
  const {text,materials}=materialsOf(value);
  const [empty,show]=React.useState<number|null>(null);
  const [warning,warn]=React.useState(false);
  const [opened,open]=React.useState(false);
  const [changing,clear]=React.useState<number>();
  const [picker,pick]=React.useState<number>();
  const [query,search]=React.useState("");
  const {data,failed,refresh}=useStock(opened);
  const totals=needs(materials);
  const rows=materials.slice();
  if(empty!==null||!rows.length)rows.splice(empty??0,0,"");
  function update(next:string[],blank:number|null=null){
    const result=withMaterials(text,next);
    if(result.length>limit&&result.length>=value.length){warn(true);return}
    warn(false);show(blank);onChange(result);
  }
  return <details className="activity-materials" onToggle={e=>open(e.currentTarget.open)}>
    <summary>Materiales {materials.length?"("+materials.length+")":"· Opcional"}</summary>
    {rows.map((line,i)=>{
      const {name,qty,sku}=parse(line);
      const matches=picker===i?data?.items.filter(s=>fold(s.name+" "+s.sku).includes(fold(query))):undefined;
      const linked=data?.items.find(s=>s.sku===sku);
      const available=linked?Math.max(0,linked.stock-linked.reserved):0;
      const missing=sku?(totals.get(sku)??0)-available:0;
      function change(next:string){
        const copy=rows.slice();copy[i]=next;update(copy,next?null:i);
      }
      return <div className="material-row" key={i}>
        <label>Material
          <SavedInput catalog="resource" aria-label={"Material "+(i+1)} disabled={disabled}
            value={name} maxLength={200} placeholder="Nombre del material"
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}}}
            onChange={e=>change(format(e.target.value,qty))}/>
        </label>
        <label>Cantidad
          <input type="text" inputMode="numeric" disabled={disabled||!name} placeholder="—"
            key={line.replace(/^\d+ × /,"")} value={changing===i?"":qty??""}
            onChange={e=>{
              if(!e.target.value){clear(i);return}
              clear(undefined);
              const n=Number(e.target.value);
              if(Number.isSafeInteger(n)&&n>0&&n<=2147483647)change(format(name,n,sku));
            }}
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}}}
            onBlur={()=>clear(undefined)}/>
        </label>
        {name&&<button aria-label={"Quitar material "+(i+1)} type="button" disabled={disabled}
          onClick={()=>{pick(undefined);update(rows.filter((_,j)=>j!==i))}}>×</button>}
        {!technicalSimulation&&<div className="stock-actions">
          <button type="button" disabled={disabled} aria-expanded={picker===i}
            onClick={()=>{search(sku?"":name);pick(picker===i?undefined:i)}}>{sku?"Cambiar referencia":"Elegir de bodega"}</button>
          {sku&&<button type="button" disabled={disabled} onClick={()=>change(format(name,qty))}>Desvincular</button>}
        </div>}
        {linked&&<small className="stock-note" role="status">{sku} · {linked.stock} en bodega · {available} disponibles ({linked.unit})
          {missing>0&&<strong>Faltan {missing} para esta actividad. Puedes continuar.</strong>}</small>}
        {sku&&data&&!linked&&<small className="stock-note">{sku} · Referencia inactiva o retirada.</small>}
        {picker===i&&data&&<div className="stock-picker">
          <input placeholder="Buscar por nombre o código" aria-label="Buscar en bodega" value={query}
            onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/>
          <div>{!matches?.length?<small>Sin coincidencias. Puedes escribirlo como material libre.</small>:matches.map(s=>
            <button type="button" key={s.sku} disabled={disabled} onClick={()=>{
              change(format(s.name,qty??1,s.sku));pick(undefined);
            }}>{s.name} · {s.sku}<small>{Math.max(0,s.stock-s.reserved)} disponibles · {s.unit}</small></button>)}</div>
        </div>}
      </div>;
    })}
    {!technicalSimulation&&<div className="stock-actions">
      <small>{failed?"Bodega sin conexión. Puedes escribir los materiales y continuar.":data?"Planificar no reserva ni descuenta existencias.":"Consultando bodega…"}</small>
      <button type="button" onClick={refresh}>Actualizar</button>
    </div>}
    {materials.length>0&&empty===null&&<button type="button" disabled={disabled} onClick={()=>{pick(undefined);show(materials.length)}}>+ Otro material</button>}
    {warning&&<small role="alert">Hay poco espacio. Acorta las indicaciones o el nombre del material.</small>}
  </details>;
}

export function PlannedMaterials({event,catalog,cart,disabled,add}:{
  event:string;catalog:InsumoBodegaItem[];cart:ItemCarritoPedido[];disabled:boolean;
  add:(item:InsumoBodegaItem,quantity:number)=>void;
}){
  const {data,failed,refresh}=useStock(!!event,event,catalog);
  if(!data)return failed?<div>Plan de materiales sin conexión. <button type="button" onClick={refresh}>Reintentar</button></div>:null;
  const lines=materialsOf(data.lines.join("\n")).materials;
  if(!lines.length)return null;
  const totals=needs(lines);
  return <section className="planned-stock">
    <strong>Materiales de la actividad</strong>
    {Array.from(totals,([sku,qty])=>{
      const item=catalog.find(c=>c.sku===sku);
      const stock=data.items.find(s=>s.sku===sku);
      const inCart=cart.reduce((n,c)=>n+(c.sku===sku?c.cantidad_solicitada:0),0);
      const pending=Math.max(0,qty-(stock?.ordered??0)-inCart);
      return <div key={sku}>
        <b>{item?.nombre_insumo??sku} · {qty} {stock?.unit}</b>
        {item&&stock?<><small>{stock.ordered} ya solicitados · {inCart} en carrito · {Math.max(0,stock.stock-stock.reserved)} disponibles</small>
          {pending>0&&<button type="button" disabled={disabled} onClick={()=>add(item,pending)}>Añadir {pending} al carrito</button>}
        </>:<small>Referencia sin disponibilidad en el catálogo</small>}
      </div>;
    })}
    {lines.filter(l=>!parse(l).sku).map((l,i)=><div key={"manual"+i}>{l} · Sin vincular</div>)}
    <button type="button" onClick={refresh}>Actualizar cantidades</button>
  </section>;
}
