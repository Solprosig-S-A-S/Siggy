import React,{useEffect,useState} from "react";
import type {CotizacionGuardadaRecord as Quote} from "../types/enterprise";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import "../styles/arl-intake.css";

const label=(q:Quote)=>q.linea_operativa==="LUDICA_VIVENCIAL"?"Lúdica":"Técnica";
const money=(v:number)=>v.toLocaleString("es-CO",{style:"currency",currency:"COP"});
const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Bogota"});
const simple=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
type Props={quotes:Quote[];open:(q:Quote)=>void;plan?:(q:Quote)=>void;showMoney:(q:Quote)=>boolean;disabled?:boolean};
function Detail({q,actions}:{q:Quote;actions:Props}){
 const [state,set]=useState<{accepted:boolean;decision?:boolean;resource?:number;net:number;hours?:number;total:number}>();
 const [error,warn]=useState(false);
 useEffect(()=>{
   let active=true;
   const check=captureAccountGuard();
   void (async()=>{
     try{
       const res=await getSupabaseClient()?.rpc("quotation_acceptance_history",{p_code:q.codigo_consecutivo});
       check();
       if(!res?.data||res.error||res.data.id!==q.id)throw Error();
       if(active)set(res.data);
     }catch{if(active)warn(true);}
   })();
   return ()=>{active=false;};
 },[q.id,q.codigo_consecutivo]);
 const ready=state?.accepted&&state.resource!=null;
 return <div className="arl-summary">
   <strong>{ready?"Aceptada · "+label(q):state?.decision===false?"No aceptada":state?.accepted?"Presupuesto por confirmar":error?"No se pudo verificar la respuesta en SIGGY":state?"Pendiente de respuesta":"Comprobando la versión guardada…"}</strong>
   <span>{[q.empresa_nit,q.contacto_email,q.nombre_arl,q.activity_location?.label||q.municipio_destino].filter(Boolean).join(" · ")}</span>
   <span>{q.duracion_horas} h de servicio · {q.aforo} participantes{state?.hours!=null?" · "+state.hours+" h de equipo":""}</span>
   {state&&actions.showMoney(q)&&<span>Total {money(state.total)} · Sin IVA {money(state.net)}{state.resource!=null?" · Para planificar "+money(state.resource):""}</span>}
   <div className="arl-controls">
     <button type="button" disabled={actions.disabled} onClick={()=>actions.open(q)}>Abrir en cotizador</button>
     {ready&&actions.plan&&<button type="button" className="action-btn-primary" disabled={actions.disabled} onClick={()=>actions.plan?.(q)}>Planificar y asignar en {label(q)}</button>}
   </div>
 </div>;
}
export function QuotationRegister(props:Props){
 const [query,search]=useState(""),[line,dest]=useState(""),[from,start]=useState(""),[to,end]=useState(""),[code,select]=useState("");
 const [feedback,say]=useState(""),[busy,wait]=useState(false);
 const date=(q:Quote)=>Number.isFinite(Date.parse(q.creado_en))?day.format(new Date(q.creado_en)):"";
 const rows=props.quotes.filter(q=>(!line||line===label(q))&&(!from||date(q)>=from)&&(!to||date(q)<=to)&&simple([q.empresa_nombre,q.empresa_nit,q.tematica,q.codigo_consecutivo].join(" ")).includes(simple(query))).sort((a,b)=>b.creado_en.localeCompare(a.creado_en));
 async function find(file:File){
   wait(true);say("");select("");
   try{
     if(file.size>15000000)throw Error("Usa un PDF de hasta 15 MB.");
     const pdf=await import("pdfjs-dist");
     pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
     const task=pdf.getDocument({data:await file.arrayBuffer()});
     const codes=new Set<string>();
     try{
       const doc=await task.promise;
       if(doc.numPages>60)throw Error("Busca por consecutivo para documentos de más de 60 páginas.");
       for(let i=1;i<=doc.numPages;i++){
         const text=(await (await doc.getPage(i)).getTextContent()).items.map(t=>"str" in t?t.str:"").join(" ").toUpperCase().replace(/\s*-\s*/g,"-");
         const tokens=new Set(text.match(/[A-Z0-9]+(?:-[A-Z0-9]+)*/g));
         for(const q of props.quotes)if(tokens.has(q.codigo_consecutivo.toUpperCase()))codes.add(q.codigo_consecutivo);
       }
     }finally{await task.destroy();}
     if(codes.size!==1)throw Error(codes.size?"Se detectaron varias cotizaciones. Busca por consecutivo.":"No encontré un consecutivo de tu registro en el PDF. Busca por empresa o código.");
     const match=[...codes][0];search(match);select(match);dest("");start("");end("");
     say("Compara el PDF con la versión guardada. Leer el archivo no registra una aceptación.");
   }catch(e){say(e instanceof Error?e.message:"No se pudo leer el PDF.");}finally{wait(false);}
 }
 return <details className="arl-inbox">
   <summary>Cotizaciones propias · {props.quotes.length} <span>Buscar y asignar</span></summary>
   <div className="arl-register"><div className="arl-controls">
     <label>Buscar<input type="search" placeholder="Empresa, NIT, tema o código" value={query} onChange={e=>search(e.target.value)}/></label>
     <label>Destino<select value={line} onChange={e=>dest(e.target.value)}><option value="">Ambas líneas</option><option>Lúdica</option><option>Técnica</option></select></label>
     <label>Creada desde<input type="date" value={from} onChange={e=>start(e.target.value)}/></label>
     <label>Hasta<input type="date" value={to} onChange={e=>end(e.target.value)}/></label>
     <button type="button" onClick={()=>{search("");dest("");start("");end("");say("");}}>Limpiar</button>
   </div>
   <label>Localizar por PDF de SIGGY<input type="file" accept="application/pdf" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void find(f);e.target.value="";}}/></label>
   <p role="status">{busy?"Leyendo documento…":feedback||"Abre una cotización para consultar la aceptación de la empresa."}</p>
   <div className="arl-grid">{!rows.length?<p>Sin cotizaciones para estos filtros.</p>:<table><thead><tr><th>Creación</th><th>Empresa y consecutivo</th><th>Servicio</th><th>Destino</th><th>Detalle</th></tr></thead>
   <tbody>{rows.map(q=><React.Fragment key={q.codigo_consecutivo}><tr>
     <td>{date(q)}</td><td>{q.empresa_nombre}<br/>{q.codigo_consecutivo}</td><td>{q.tematica}</td><td>{label(q)}</td>
     <td><button type="button" aria-expanded={code===q.codigo_consecutivo} onClick={()=>select(code===q.codigo_consecutivo?"":q.codigo_consecutivo)}>{code===q.codigo_consecutivo?"Cerrar":"Ver"}</button></td>
   </tr>{code===q.codigo_consecutivo&&<tr><td colSpan={5}><Detail key={q.id+q.actualizado_en} q={q} actions={props}/></td></tr>}</React.Fragment>)}</tbody></table>}</div></div>
 </details>;
}
