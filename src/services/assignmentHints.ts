import {appStorage} from "../lib/accountStorage";
import {technicalSimulation} from "../lib/technicalSimulationMode";
import type {LudicaCalendarEvent} from "./ludicaCalendarService";
import {hasCoordinates,haversineKm,type MapLocation} from "../../supabase/functions/_shared/location";
import {visitEnd,visitSlot} from "./visitSlot";

export const fold=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase().replace(/\s+/g," ");
export const patternKey=(line:"A"|"B",issuer:string,service:string)=>
  JSON.stringify([line,fold(issuer||""),fold(service||"")]);
type Pattern={id:string;key:string;docs:string[];materials:string[];workers:string[];at:number};
const storage="assignment-patterns-v1";
function read():Pattern[]{
  try{
    const data=JSON.parse(appStorage.getItem(storage)||"[]");
    return data.filter((p:Pattern)=>p.at>Date.now()-180*86400000&&[p.docs,p.materials,p.workers].every(a=>Array.isArray(a)&&a.every(v=>typeof v==="string")));
  }catch{return []}
}
export function learn(p:Omit<Pattern,"at">){
  if(technicalSimulation||!p.id||!JSON.parse(p.key)[2])return;
  try{
    const list=read().filter(x=>x.id!==p.id);
    appStorage.setItem(storage,JSON.stringify([{...p,at:Date.now()},...list].slice(0,200)));
  }catch{/* Suggestions never change the outcome of an assignment. */}
}
export function habits(key:string){
  const rows=read().filter(p=>p.key===key).slice(0,10);
  function frequent(field:"workers"|"materials"|"docs"){
    const count=new Map<string,{name:string;n:number}>();
    for(const row of rows){
      const seen=new Set<string>();
      for(const value of row[field]){
        const k=fold(value);
        if(!k||seen.has(k))continue;
        seen.add(k);
        const entry=count.get(k)??{name:value,n:0};
        entry.n++;count.set(k,entry);
      }
    }
    return Array.from(count.values()).filter(x=>x.n>=2).sort((a,b)=>b.n-a.n).map(x=>x.name);
  }
  return {docs:frequent("docs"),materials:frequent("materials"),workers:frequent("workers")};
}
export type WindowEvent=Pick<LudicaCalendarEvent,"assigned_worker_id"|"co_workers"|"status"|"start_time"|"end_time"|"activity_location">;
function forWorker(rows:WindowEvent[],id:string){
  return rows.filter(r=>r.status!=="cancelled"&&(r.assigned_worker_id===id||r.co_workers?.includes(id)));
}
const stamp=(day:string,time:string)=>Date.parse(day+"T"+time+":00-05:00");
function gap(event:WindowEvent,location?:MapLocation|null){
  const other=event.activity_location;
  // Indicative buffer for transfers, never changes a scheduled visit.
  if(!location||!other||!hasCoordinates(other)||!hasCoordinates(location))return 15;
  const km=haversineKm(other.latitude,other.longitude,location.latitude,location.longitude);
  return km<0.1?0:Math.max(15,Math.ceil(km*3));
}
export function suggestion(rows:WindowEvent[],workers:string[],date:string,start:string,minutes:number,location?:MapLocation|null,now=Date.now()){
  if(!workers.length||!visitSlot(date+"T08:00")||!Number.isInteger(minutes)||minutes<=0)return;
  const relevant=workers.flatMap(id=>forWorker(rows,id)).map(e=>({start:Date.parse(e.start_time),end:Date.parse(e.end_time),buffer:gap(e,location)*60000}));
  const free=(t:number)=>t>=now&&relevant.every(e=>t>=e.end+e.buffer||t+minutes*60000<=e.start-e.buffer);
  if(start&&visitSlot(date+"T"+start)&&visitEnd(start,minutes)&&free(stamp(date,start)))return;
  for(let m=420;m+minutes<=1080;m+=15){
    const time=String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
    if(free(stamp(date,time)))return {time,end:visitEnd(time,minutes)};
  }
}
export function fit(rows:WindowEvent[],id:string,specialty:string,title:string,regular:string[],date:string,time:string,minutes:number,location?:MapLocation|null){
  const interests=fold(title).split(/\W+/).filter(w=>w.length>=5&&!["sobre","desde","entre","empresa","actividad"].includes(w));
  const matches=interests.some(w=>fold(specialty).includes(w.slice(0,6)));
  const known=regular.includes(id);
  const reasons:string[]=[];
  let score=0;
  if(matches){score+=3;reasons.push("Especialidad afín")}
  if(known){score+=2;reasons.push("Habitual")}
  if(date&&time&&minutes>0&&visitSlot(date+"T"+time)){
    const t=stamp(date,time),end=t+minutes*60000;
    const visits=forWorker(rows,id);
    if(visits.some(e=>Date.parse(e.start_time)<end&&Date.parse(e.end_time)>t))return {score:-10,label:"Posible cruce"};
    const previous=visits.filter(e=>Date.parse(e.end_time)<=t&&t-Date.parse(e.end_time)<=3*3600000)
      .sort((a,b)=>Date.parse(b.end_time)-Date.parse(a.end_time))[0];
    if(previous&&location&&hasCoordinates(location)&&previous.activity_location&&hasCoordinates(previous.activity_location)){
      const distance=haversineKm(location.latitude,location.longitude,previous.activity_location.latitude,previous.activity_location.longitude);
      if(t-Date.parse(previous.end_time)<gap(previous,location)*60000){score-=6;reasons.push("Revisa el traslado")}
      else if(distance<5){score++;reasons.push("Visita anterior cercana")}
    }
  }
  return {score,label:reasons.join(" · ")};
}
