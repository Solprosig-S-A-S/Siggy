import {splitContact} from "../services/orderParts";
import React,{useEffect,useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import type {OrderValues} from "../services/arlImport";
import type {ArlReceipt} from "./ArlInbox";

const norm=(s="")=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]/g,"");
type Company={id:string;nit:string;nombre_razon_social:string;direccion:string;contacto_nombre:string;contacto_email:string;contacto_telefono:string};
export function OrderMatches({values:v,update,orders,skip,reading}:{values:OrderValues;update:React.Dispatch<React.SetStateAction<OrderValues>>;orders:ArlReceipt[];skip?:string;reading:boolean}){
 const [matches,set]=useState<Company[]>([]);
 const [notice,say]=useState("");
 const nit=v.nit?.trim()||"",name=v.company?.trim()||"";
 useEffect(()=>{
   set([]);say("");
   if(reading||(!nit&&name.length<3))return;
   const db=getSupabaseClient(),guard=captureAccountGuard();
   if(!db)return;
   let active=true;
   const timer=setTimeout(async()=>{
    try{
     const base=db.from("empresas").select("id,nit,nombre_razon_social,direccion,contacto_nombre,contacto_email,contacto_telefono").eq("activo",true);
     const {data,error}=await (nit?base.eq("nit",nit):base.ilike("nombre_razon_social",name.replace(/[%_]/g,"")+"%")).limit(6);
     guard();if(!active||error||!data)return;
     const exact=data.filter(c=>(!nit||norm(c.nit)===norm(nit))&&(!name||norm(c.nombre_razon_social)===norm(name)));
     if(exact.length===1&&data.length<6){
       const c=exact[0];
       update(prev=>({...prev,company:prev.company||c.nombre_razon_social,nit:prev.nit||c.nit||""}));
       say("Empresa identificada. Comprueba si la dirección y el contacto de la ficha corresponden a esta visita.");
     }
     set(data);
    }catch{/* El directorio es opcional. */}
   },400);
   return ()=>{active=false;clearTimeout(timer);};
 },[nit,name,reading,update]);
 const previous=orders.find(o=>o.id!==skip&&o.destination!=="pending"&&!o.needs_review&&
   (nit?!!norm(nit)&&norm(nit)===norm(o.nit)&&(!name||norm(name)===norm(o.company)):
     norm(name).length>=3&&norm(name)===norm(o.company)&&!!o.nit&&
     !orders.some(x=>norm(name)===norm(x.company)&&x.nit&&norm(x.nit)!==norm(o.nit))));
 const similar=orders.filter(o=>o.id!==skip&&((norm(v.reference)&&norm(v.reference)===norm(o.reference))||
  ((nit?norm(nit)===norm(o.nit):!!name&&norm(name)===norm(o.company))&&((v.starts&&v.starts===o.starts)||(v.service&&norm(v.service)===norm(o.service)))))).slice(0,4);
 return <div className="arl-wide">
   {notice&&<small>{notice}</small>}
   {matches.map(c=><button type="button" key={c.id} onClick={()=>update(prev=>({...prev,company:c.nombre_razon_social,nit:c.nit||prev.nit||"",address:prev.address||c.direccion||"",contact:prev.contact||c.contacto_nombre||"",phone:prev.phone||c.contacto_telefono||"",email:prev.email||c.contacto_email||""}))}>
     Usar ficha · {c.nombre_razon_social} · {c.nit}</button>)}
   {!reading&&previous&&!matches.length&&(!v.nit||!v.company||!v.address||!v.contact||!v.phone||!v.email)&&<button type="button" onClick={()=>{
     const info=splitContact({contact:previous.contact||"",phone:previous.details?.phone||"",email:previous.details?.email||""});
     update(prev=>({...prev,company:prev.company||previous.company,nit:prev.nit||previous.nit||"",
       address:prev.address||previous.address||"",contact:prev.contact||info.contact||"",phone:prev.phone||info.phone||"",email:prev.email||info.email||""}));
     say("Revisa la sede y el contacto de la orden anterior.");
   }}>Completar campos vacíos con la orden {previous.reference} · {previous.company}</button>}
   {similar.length>0&&<p role="status">Revisa posibles duplicados · {similar.map(o=>[o.issuer,o.reference,o.company,o.starts].filter(Boolean).join(" ")).join(" / ")}</p>}
 </div>;
}
