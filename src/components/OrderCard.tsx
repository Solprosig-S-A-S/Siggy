import React,{useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import "../styles/order-card.css";

import {AssignmentReview,type Allocation} from "./AssignmentReview";
const rates={admin:"Administración",reserve:"Imprevistos",profit:"Utilidad",vat:"IVA",retention:"Retención"};
export type Card={quoteTotal?:number|null;authorizedBudget?:number|null;catalog?:string;roster?:Allocation[];fixedHours?:boolean;revision:number;body:Record<string,string|number>;received?:string;activity?:string};
export function operationalBudget(card?:Card){
 if(card?.quoteTotal!=null)return card.authorizedBudget??undefined;
 return card?.body.value!=null?Number(card.body.value):undefined;
}
export const BoardCard=React.createContext<((data:Card)=>void)|null>(null);
export function OrderCard({kind,id,assignmentRevision}:{kind:"defaults"|"event"|"quote"|"arl"|"manual";id?:string;assignmentRevision?:string}){
 const publish=React.useContext(BoardCard);

 const config=kind==="defaults";
 const [card,set]=useState<Card>();
 const [busy,wait]=useState(false);
 const [notice,say]=useState("");
 const [dirty,mark]=useState(false);
 React.useEffect(()=>{
   if(publish&&!dirty)void run();
 },[publish,kind,id,assignmentRevision]);
 const b=card?.body??{};
 async function run(save=false){
   if(busy)return;
   wait(true);say("");
   try{
     const guard=captureAccountGuard();
     const db=getSupabaseClient();
     if(!db)throw Error("Conecta SIGGY para consultar la ficha.");
     const result=await db.rpc("operation_card",{p_kind:kind,p_id:id??null,...(save?{p_body:b,p_rev:card?.revision}:{})});
     guard();
     if(result.error)throw Error(result.error.code==="23505"?"Número duplicado o ficha modificada. Vuelve a cargar.":result.error.message);
     set(result.data);publish?.(result.data);mark(false);say(save?"Cambios guardados.":"");
   }catch(e){say(e instanceof Error?e.message:"No se pudo abrir la orden.");}finally{wait(false);}
 }
 function change(key:string,v:string){
   if(!card)return;
   mark(true);const body={...b};
   if(!v && (key in rates || ["travel","value","due","teamSize","totalMinutes"].includes(key)))delete body[key];
   else body[key]=v;
   set({...card,body});say("");
 }
 function field(key:string,label:string,type="text"){
   const props={value:b[key]??"",onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>change(key,e.target.value)};
   return <label key={key}>{label}{type==="area"?<textarea rows={3} maxLength={4000} {...props}/>:<input type={type} min={type==="number"?0:undefined} maxLength={200} {...props}/>}</label>
 }
 return <details className="order-card" onToggle={e=>{if(e.currentTarget.open&&!dirty&&!busy)void run();}}>
   <summary>{config?"Configuración de órdenes · Documentos y porcentajes":"Equipo, horas y documentos de la orden"} {b.number} {publish&&!card&&notice?"· No se pudo cargar. Abre para reintentar.":""}</summary>
   {card&&!config&&card.roster&&<>
     <AssignmentReview rows={card.roster} budget={operationalBudget(card)} travel={Number(b.travel||0)} total={Number(card.body.totalMinutes||0)} count={Number(card.body.teamSize||0)} reload={()=>run()} dirty={dirty||busy}/>
     <button type="button" className="action-btn-outline" disabled={busy||dirty} onClick={()=>void run()}>Actualizar entregas</button>
   </>}
   {card&&<fieldset disabled={busy}>
     {config&&field("fileCatalog","Catálogo de documentos · Un nombre por línea","area")}
     {!config&&<>
       {field("teamSize","Facilitadores previstos","number")}
       <label>Horas-persona autorizadas (suma de todas las asignaciones)<input type="number" min="0" step="any" readOnly={card.fixedHours}
         value={b.totalMinutes?+(Number(b.totalMinutes)/60).toFixed(4):""} onChange={e=>change("totalMinutes",e.target.value?String(Math.round(+e.target.value*60)):"")}/></label>
       {field("requiredFiles","Obligatorios por persona · Un nombre por línea","area")}
       <div>{[...new Set((card.catalog||"").split("\n").map(s=>s.trim()).filter(Boolean))].map(title=>{
         const names=String(b.requiredFiles||"").split("\n").map(s=>s.trim()).filter(Boolean);
         return <button key={title} type="button" aria-pressed={names.includes(title)} onClick={()=>change("requiredFiles",(names.includes(title)?names.filter(s=>s!==title):[...names,title]).join("\n"))}>{names.includes(title)?"✓ ":"+ "}{title}</button>;
       })}</div>
       {b.documents&&<button type="button" onClick={()=>change("requiredFiles",[...new Set((String(b.requiredFiles||"")+"\n"+String(b.documents)).split("\n").map(s=>s.trim()).filter(Boolean))].join("\n"))}>Pasar entregables a la lista de Flutter</button>}
       <small>Cada persona entrega sus propios archivos desde Flutter. Define la lista antes de la primera entrega. Sin lista obligatoria se mantiene el flujo anterior de cobro.</small>
       <strong>{card.activity} · Recibida {card.received||"sin fecha registrada"}</strong>
       {field("number",b.pact?"Secuencia de la orden":"Número de orden")}
       {field("due","Entrega de documentos","date")}
       {field("client","Empresa cliente o ARL")}{field("company","Empresa usuaria")}
       {field("suggested","Profesional solicitado")}
       {(b.pact||b.schedule)&&<>{field("pact","Pacto de la empresa")}{field("schedule","Cronograma")}</>}
       {field("description","Descripción de la orden","area")}{field("documents","Indicaciones de documentos de origen","area")}
       <label>¿Requiere informe?<select value={b.report||"Pendiente"} onChange={e=>change("report",e.target.value)}>
         <option>Pendiente</option><option>Sí</option><option>No</option></select></label>
       {card.quoteTotal!=null&&<strong>Total comercial $ {card.quoteTotal.toLocaleString("es-CO")} · {card.authorizedBudget!=null?"Presupuesto autorizado $ "+card.authorizedBudget.toLocaleString("es-CO"):"Pendiente de autorización"}</strong>}
       {field("value",card.quoteTotal!=null?"Valor de referencia (COP) · no cambia el saldo":"Valor de la orden (COP)","number")}{field("travel","Viáticos (COP)","number")}
     </>}
     <small>{config?"Se aplican como referencia hasta guardar cada ficha.":"Estimaciones independientes sobre el valor de la orden. No modifican el presupuesto aprobado."}</small>
     {Object.entries(rates).map(([key,label])=><label key={key}>{label} %
       <span><button type="button" disabled={!b[key]||+b[key]<=1} aria-label={"Reducir "+label} onClick={()=>change(key,String(Math.max(1,+b[key]-1)))}>−</button>
       <input type="number" min="1" max="100" step="any" value={b[key]??""} onChange={e=>change(key,e.target.value)}/>
       <button type="button" disabled={+b[key]>=100} aria-label={"Aumentar "+label} onClick={()=>change(key,String(Math.min(100,Number(b[key]||0)+1)))}>+</button></span>
       {b.value!=null&&b[key]!=null&&<small>$ {Math.round(+b.value*+b[key]/100).toLocaleString("es-CO")}</small>}</label>)}
     <button type="button" className="action-btn-primary" onClick={()=>void run(true)}>Guardar ficha</button>
   </fieldset>}
   <div role="status">{busy?"Procesando…":notice}</div>
   {!busy&&notice&&<button type="button" onClick={()=>void run()}>Recargar ficha guardada</button>}
 </details>;
}
