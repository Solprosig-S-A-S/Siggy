import React,{useState} from "react";
import {captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";
import type {ArlReceipt} from "./ArlInbox";

const bucket="siggy-order-originals";
export async function saveOriginal(id:string,file:File){
  const guard=captureAccountGuard();
  const db=getSupabaseClient();
  if(!db||file.size>15000000||await file.slice(0,5).text()!=="%PDF-")throw Error("Elige un PDF válido de hasta 15 MB.");
  guard();
  const {error}=await db.storage.from(bucket).upload(id+".pdf",file,{contentType:"application/pdf",upsert:false});
  guard();
  if(error)throw Error("No se confirmó la subida. Comprueba si el original ya está disponible antes de reintentar.");
}
const labels:Record<string,string>={reference:"número",number:"número",client:"cliente",issuer:"emisor",company:"empresa usuaria",service:"actividad",details:"datos del formato",budget:"presupuesto",value:"valor",minutes:"horas",scheduled_minutes:"horas agendadas",instructions:"indicaciones",description:"descripción",delivery:"entregables",documents:"documentos",starts:"inicio",ends:"fin",due:"plazo",report:"informe",transport:"transporte",travel:"viáticos",destination:"línea",contact:"contacto",address:"dirección",suggested:"profesional",admin:"administración",reserve:"imprevistos",profit:"utilidad",vat:"IVA",retention:"retención",event_id:"jornada",visit_ids:"agenda",order_id:"orden",project_id:"proyecto",at_time:"hora",pact:"pacto",schedule:"cronograma",nit:"NIT"};
type RecordChange={action:string;fields:string[];at_time:string;actor:string|null};

export function OrderEvidence({row}:{row:ArlReceipt}){
  const [log,set]=useState<RecordChange[]>();
  const [notice,tell]=useState("");
  const [busy,wait]=useState(false);
  const [retry,allow]=useState(false);
  const [user,identify]=useState("");
  async function run(action:"history"|"download"|"retry",file?:File){
    const guard=captureAccountGuard();
    wait(true);tell("");
    try{
      const db=getSupabaseClient();if(!db)throw Error("Sin conexión");
      const {data}=await db.auth.getSession();guard();
      identify(data.session?.user.id||"");
      if(action==="history"){
        const result=await db.from("order_change_log").select("action,fields,at_time,actor").eq("intake_id",row.id).order("id",{ascending:false}).limit(50);
        guard();
        if(result.error)throw Error("No se pudo consultar el historial.");
        set(result.data||[]);
      }else if(action==="download"){
        const result=await db.storage.from(bucket).download(row.id+".pdf");
        guard();
        if(result.error||!result.data){allow(true);throw Error("PDF no disponible. Comprueba la conexión o vuelve a adjuntarlo si quedó pendiente.");}
        const link=document.createElement("a");link.href=URL.createObjectURL(result.data);
        link.download="Orden-"+row.reference.replace(/[^a-z0-9_-]/gi,"_")+".pdf";link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),60000);allow(false);
      }else if(file){
        await saveOriginal(row.id,file);guard();allow(false);tell("PDF original guardado.");
      }
    }catch(e){tell(e instanceof Error?e.message:"Intenta nuevamente.");}
    finally{wait(false);}
  }
  return <div>
    <div className="arl-controls">
      {row.details?.original==="pdf"&&<button type="button" disabled={busy} onClick={()=>void run("download")}>Descargar PDF original</button>}
      <button type="button" disabled={busy} onClick={()=>log?set(undefined):void run("history")}>{log?"Cerrar historial":"Ver historial"}</button>
    </div>
    {retry&&row.needs_review&&user===row.received_by&&<label>Reintentar con el PDF original<input type="file" accept="application/pdf" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void run("retry",file);e.target.value=""}}/></label>}
    {notice&&<p role="status">{notice}</p>}
    {log&&<div><small>Últimos 50 cambios registrados</small>
      {!log.length&&<p>Sin cambios registrados desde la activación del historial.</p>}
      {log.map((v,i)=><p key={i}><strong>{v.action}</strong> · {new Date(v.at_time).toLocaleString("es-CO",{timeZone:"America/Bogota"})} · {v.actor===user?"Tú":v.actor?"Cuenta "+v.actor.slice(0,8):"Sistema"}
        <br/>{[...new Set(v.fields.map(f=>labels[f]).filter(Boolean))].join(" · ")}</p>)}
    </div>}
  </div>;
}
