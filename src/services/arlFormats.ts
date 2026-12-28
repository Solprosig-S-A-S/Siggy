import {extras,formats,type Format} from "./arlImport";

export type ArlFormat={documents?:string;name:string;base:Format;mode:"pdf"|"text"|"both"|"manual";labels:string;active:boolean;revision:number};
export const fallbackFormats:ArlFormat[]=formats.slice(0,3).map(base=>({name:base,base,mode:base==="SURA"?"pdf":"text",labels:"",active:true,revision:1}));
export function snapshot(raw?:string):ArlFormat|undefined{
  try{
    const f=JSON.parse(raw||"null");
    if(f && formats.includes(f.base)&&typeof f.labels==="string"&&typeof f.name==="string"&&["pdf","text","both","manual"].includes(f.mode))return f;
  }catch{/* Órdenes anteriores al catálogo. */}
}
export const customFields=(template?:ArlFormat)=>Object.fromEntries(
  (template?.labels||"").split("\n").map(s=>s.trim()).filter(Boolean).map((label,i)=>["arlExtra"+i,label])
);
export function orderLabels(issuer:string,raw?:string){
  const template=snapshot(raw);
  return {...extras[template?.base||formats.find(f=>f===issuer)||"Otra ARL"],...customFields(template)};
}
