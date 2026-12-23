import React,{useEffect,useRef,useState} from "react";
import {getAccountStorageScope,captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";
import {SharedRates} from "./SharedRates";
import type {Kind} from "../services/linePlanning";
import "../styles/linePrices.css";

export interface LinePrice {id:string;revision:number;kind:Kind;label:string;amount:number;preferred:boolean}
const units:Record<Kind,string>={personal:"Personal · hora",material:"Insumo · unidad",transporte:"Transporte · viaje",hospedaje:"Hospedaje · noche",otro:"Otro concepto · unidad"};
const cop=new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:0});
interface Props {
  technical:boolean;company?:string;agreement?:string;
  disabled?:boolean;
  canAdd?:boolean;
  onAdd:(price:LinePrice)=>void;
  onRate?:(value:number)=>void;
  currentRate?:number|null;
  onDefault?:(price?:LinePrice)=>void;
}

export function LinePrices({technical,company,agreement,onAdd,disabled,canAdd=true,onRate,currentRate,onDefault}:Props){
  const [prices,setPrices]=useState<LinePrice[]>([]);
  const [selected,select]=useState("");
  const [editing,edit]=useState<Partial<LinePrice>>();
  const [busy,wait]=useState(true);
  const [notice,say]=useState("");
  const [error,fail]=useState("");
  const request=useRef(0);
  const current=prices.find(p=>p.id===selected);
  const defaultPrice=prices.find(p=>p.preferred);
  async function sync(action:"list"|"save"|"delete"="list",entry?:Partial<LinePrice>){
    const seq=++request.current;
    wait(true);fail("");say("");
    try{
      const client=getSupabaseClient();
      const guard=captureAccountGuard();
      if(!client)throw new Error();
      const {data,error}=await client.rpc("my_line_prices",{
        p_scope:getAccountStorageScope(),p_line:technical?"TECNICA_HIGIENE":"LUDICA_VIVENCIAL",p_action:action,
        p_id:entry?.id??null,p_revision:entry?.revision??null,p_kind:entry?.kind??null,
        p_label:entry?.label?.trim()??null,p_amount:entry?.amount??null,p_preferred:!!entry?.preferred,
      });
      guard();
      if(seq!==request.current)return;
      if(error||!Array.isArray(data)){
        fail(error?.code==="P0001"?error.message:"No se confirmó la operación. Actualiza la lista antes de volver a intentar.");
        return;
      }
      const list:LinePrice[]=data;
      const preferred=list.find(p=>p.preferred);
      const matched=action==="save"?list.find(p=>entry?.id?p.id===entry.id:p.label===entry?.label?.trim().replace(/\s+/g," ")&&p.kind===entry?.kind):undefined;
      setPrices(list);select(matched?.id??preferred?.id??list[0]?.id??"");edit(undefined);onDefault?.(preferred);
      if(action!=="list")say(action==="save"?"Precio guardado. Puedes usarlo cuando quieras.":"Precio eliminado. Se conservan las partidas existentes.");
    }catch{if(seq===request.current)fail("No se pudo sincronizar. Revisa tu conexión.");}
    finally{if(seq===request.current)wait(false);}
  }
  useEffect(()=>{
    const timer=window.setTimeout(()=>void sync(),200);
    return ()=>{window.clearTimeout(timer);request.current++;};
  },[technical]);
  const locked=busy||disabled;
  return <div className="line-prices">
    <p>Guarda aquí los valores que usas con frecuencia. Solo aparecen en tu cuenta y en esta línea. Al añadir un precio se copia el valor y puedes ajustar la cantidad.</p>
    <div className="rate-actions">
      <strong>Mis precios · {technical?"Técnica":"Lúdica"}</strong>
      {prices.length>0&&<select aria-label="Mis precios guardados" className="input-clean" disabled={locked||!!editing}
        value={selected} onChange={e=>{select(e.target.value);say("");}}>
        {prices.map(p=><option key={p.id} value={p.id}>{p.preferred?"★ ":""}{p.label} · {cop.format(p.amount)} / {units[p.kind].split(" · ")[1]}</option>)}
      </select>}
      {!editing&&<>
        {current&&<>
          {current.kind==="personal"&&onRate&&<button type="button" className="action-btn-outline" disabled={locked||currentRate===current.amount}
            onClick={()=>{onRate(current.amount);say("Tarifa aplicada al personal que usa el valor estándar.");}}>Usar como tarifa</button>}
          <button type="button" className="action-btn-outline" disabled={locked||!canAdd} onClick={()=>{onAdd(current);say("Partida añadida. Revisa la cantidad y el valor.");}}>+ Añadir al {onRate?"presupuesto":"plan"}</button>
          <button type="button" className="action-btn-outline" disabled={locked} onClick={()=>{edit(current);say("");}}>Editar</button>
        </>}
        <button type="button" className="action-btn-outline" disabled={locked} onClick={()=>{edit({kind:"personal",label:"",amount:currentRate??undefined});say("");}}>+ Guardar precio</button>
      </>}
    </div>
    {editing&&<div className="rate-edit" onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}>
      <label>Tipo<select className="input-clean" value={editing.kind} disabled={locked} onChange={e=>edit({...editing,kind:e.target.value as Kind,preferred:false,amount:undefined})}>
        {Object.entries(units).map(([key,title])=><option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>Nombre del precio<input className="input-clean" disabled={locked} maxLength={150} value={editing.label} onChange={e=>edit({...editing,label:e.target.value})}/></label>
      <label>Valor en COP<input className="input-clean" type="number" disabled={locked} value={editing.amount??""} min={1} max={9999999999} step={1}
        onChange={e=>edit({...editing,amount:e.target.value?Number(e.target.value):undefined})}/></label>
      {editing.kind==="personal"&&<label className="rate-check"><input type="checkbox" disabled={locked} checked={!!editing.preferred} onChange={e=>edit({...editing,preferred:e.target.checked})}/> Predeterminada para nuevas filas de personal</label>}
      <div className="rate-actions">
        <button type="button" className="action-btn-primary" disabled={locked||!editing.label?.trim()||!Number.isSafeInteger(editing.amount)||!(editing.amount!>0&&editing.amount!<=9999999999)}
          onClick={()=>void sync("save",editing)}>Guardar precio</button>
        <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>{edit(undefined);fail("");}}>Cancelar</button>
        {editing.id&&<button type="button" className="action-btn-outline" disabled={locked} onClick={()=>{if(confirm("¿Eliminar este precio de tu lista?"))void sync("delete",editing);}}>Eliminar precio</button>}
      </div>
    </div>}
    {!editing&&<SharedRates key={String(technical)+company+agreement} technical={technical} company={company} agreement={agreement} onAdd={onAdd} onRate={onRate} disabled={locked} canAdd={canAdd}/>}
    {defaultPrice&&!editing&&<small>Por defecto {defaultPrice.label} · {cop.format(defaultPrice.amount)}/h. Se respeta la tarifa ya registrada.</small>}
    {notice&&<small role="status">{notice}</small>}
    {error&&<p role="alert">{error} <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>{if(!editing||confirm("¿Descartar esta edición y cargar la lista?"))void sync();}}>Actualizar precios</button></p>}
  </div>;
}
