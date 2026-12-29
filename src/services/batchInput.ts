import type {MapLocation} from "../../supabase/functions/_shared/location";
import {hasCoordinates} from "../../supabase/functions/_shared/location";
import {rideEstimate,routeReferences} from "./routeEstimate";
import {isCartagenaMunicipality} from "./transportEstimate";

// The delimiter belongs to the file, not to each cell. Preserve quoted line breaks.
export function batchRows(input:string){
 const text=input.trim().replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
 const delimiter=text.split("\n")[0].replace(/"(?:[^"]|"")*"/g,"").match(/[;\t|,]/)?.[0]??";";
 const rows:string[][]=[];
 let row:string[]=[],cell="",quoted=false,closed=false;
 for(let i=0;i<=text.length;i++){
   const c=text[i]??"\n";
   if(quoted){
     if(c!=='"')cell+=c;
     else if(text[i+1]==='"'){cell+='"';i++}
     else {quoted=false;closed=true}
   }else if(c===delimiter||c==="\n"){
     row.push(cell.trim());cell="";closed=false;
     if(c==="\n"){if(row.some(Boolean))rows.push(row);row=[]}
   }else if(c==='"'&&!cell.trim()&&!closed){quoted=true;cell=""}
   else if(closed&&c.trim())throw Error("Revisa las comillas de la fila "+(rows.length+1));
   else cell+=c;
 }
 if(quoted)throw Error("Faltan comillas de cierre en el archivo.");
 return rows;
}

export function batchLine(raw:string){
 const name=raw.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[ _-]+/g," ");
 if(["LUDICA","LUDICA VIVENCIAL","A","LINEA A"].includes(name))return "LUDICA";
 if(["TECNICA","TECNICA HIGIENE","NO LUDICA","B","LINEA B"].includes(name))return "NO_LUDICA";
 return null;
}

export async function batchRoute(parts:string[]){
 if(!isCartagenaMunicipality(parts[4]))throw Error("El cálculo por coordenadas está disponible en Cartagena.");
 const point=(index:number):MapLocation=>({latitude:Number(parts[index].replace(",",".")),longitude:Number(parts[index+1].replace(",",".")),label:"",municipality:parts[4],source:"map"});
 const origin=point(10),destination=point(12);
 if(!hasCoordinates(origin)||!hasCoordinates(destination)||origin.latitude===destination.latitude&&origin.longitude===destination.longitude)
   throw Error("Revisa las coordenadas de salida y llegada.");
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),15000);
 try{
   const {road,outbound,inbound}=await routeReferences(origin,destination,true,controller.signal);
   const a=rideEstimate(origin,destination,road.outbound,outbound);
   const b=rideEstimate(destination,origin,road.inbound,inbound);
   if(!a||!b)throw Error("No se pudo estimar la ruta. Revisa los puntos.");
   return {origin,destination,amount:a.amount+b.amount,source:[a.source,b.source].join(" · ")};
 }finally{clearTimeout(timeout)}
}
