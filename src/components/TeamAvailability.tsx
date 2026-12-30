import React,{useEffect,useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";

export function useBusyTeam(day?:string,start?:string,end?:string,skip?:string){
 const key=[day,start,end,skip].join("|");
 const [busy,set]=useState<{key:string;ids:string[]}>();
 useEffect(()=>{
   set(undefined);
   if(!day||!start||!end||end<=start)return;
   const db=getSupabaseClient();
   if(!db)return;
   const guard=captureAccountGuard();
   let active=true;
   const timer=setTimeout(async()=>{
    try{
     const {error,data}=await db.rpc("busy_team",{p_start:day+"T"+start+"-05:00",p_end:day+"T"+end+"-05:00",p_skip:skip||null});
     guard();if(active&&!error&&Array.isArray(data))set({key,ids:data});
    }catch{/* La base vuelve a comprobar el horario al guardar. */}
   },300);
   return ()=>{active=false;clearTimeout(timer);};
 },[day,start,end,skip,key]);
 return busy?.key===key?busy.ids:undefined;
}
export function ConsultantSlot({day,start,hours,worker}:{day:string;start:string;hours:string;worker?:string|null}){
 const minutes=Number(hours)*60;
 const [h,m]=start.split(":").map(Number);
 const last=h*60+m+Math.round(minutes);
 const end=last<1440&&minutes>0?String(Math.floor(last/60)).padStart(2,"0")+":"+String(last%60).padStart(2,"0"):"";
 const busy=useBusyTeam(day,start,end);
 return worker&&busy?<small role="status">{busy.includes(worker)?"Horario ocupado · elige otro horario":"Sin cruce en agenda"}</small>:null;
}
