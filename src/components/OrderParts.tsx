import React from "react";
import type {OrderValues} from "../services/arlImport";
import {readSites, type SitePart} from "../services/orderParts";
import {siteRows} from "../services/arlAssistance";

type Props={values:OrderValues;update:(values:OrderValues)=>void};

export function OrderSites({values,update}:Props){
  const sites=readSites(values);
  if(!sites.length)sites.push({name:"",hours:""});
  const used=sites.filter(s=>s.name.trim()||s.hours);
  const text=used.map(s=>s.name.trim()+": "+s.hours+" h").join("\n");
  const total=used.reduce((sum,s)=>sum+Number(s.hours||0),0);
  const difference=Number(values.hours||0)-total;
  const hours=(n:number)=>Number(n.toFixed(4)).toLocaleString("es-CO",{maximumFractionDigits:4})+" h";
  const valid=siteRows(text,Number(values.hours)).length>0;
  const change=(items:SitePart[])=>update({...values,siteItems:JSON.stringify(items),sites:""});
  return <section className="arl-wide arl-parts" aria-label="Distribución por sede">
    <header><strong>Distribución por sede</strong><button type="button" onClick={()=>change([...sites,{name:"",hours:""}])}>+ Agregar sede</button></header>
    <input type="hidden" name="siteItems" value={JSON.stringify(used)}/>
    <input type="hidden" name="sites" value={text}/>
    {sites.map((s,i)=><div className="arl-part-row" key={i}>
      <label>Sede {i+1}<input value={s.name} maxLength={130} placeholder="Nombre de la sede" onChange={e=>change(sites.map((v,j)=>i===j?{...s,name:e.target.value}:v))}/></label>
      <label>Horas<input aria-label={"Horas de la sede "+(i+1)} type="number" min="0" step="any" value={s.hours} onChange={e=>change(sites.map((v,j)=>i===j?{...s,hours:e.target.value}:v))}/></label>
      <button type="button" aria-label={"Quitar sede "+(i+1)} onClick={()=>change(sites.filter((_,j)=>i!==j))}>Quitar</button>
    </div>)}
    <small role="status">{hours(total)} distribuidas {values.hours?"de "+hours(+values.hours):""}
      {valid?" · Reparto completo":!used.length?" · Opcional":!values.hours?" · Indica las horas a programar":Math.abs(difference)>0.0001?
        (difference>0?(difference===1?" · Falta ":" · Faltan "):(difference===-1?" · Sobra ":" · Sobran "))+hours(Math.abs(difference)):" · Revisa nombres repetidos, campos vacíos y minutos completos."}
      {!valid&&used.length>0&&" · Puedes guardar. Las sugerencias de agenda se activan al completar el reparto."}</small>
  </section>;
}
