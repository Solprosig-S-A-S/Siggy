import {OrderMatches} from "./OrderMatches";
import {OrderEvidence} from "./OrderEvidence";
import {ArlFormatMenu} from "./ArlFormatMenu";
import {customFields,snapshot,fallbackFormats,type ArlFormat} from "../services/arlFormats";
import {getAccountStorageScope} from "../lib/accountStorage";
import React,{useEffect,useState} from "react";
import {colmenaQuantityIssue,extras,formats,type Format,type OrderValues} from "../services/arlImport";
import {assistOrder,siteRows} from "../services/arlAssistance";
import type {ArlReceipt} from "./ArlInbox";

type OrderDraft={failedRead?:boolean;fileName?:string;template?:ArlFormat;id:string;values:OrderValues;format:Format;destination:string;raw:string;message:string;allowAI:boolean};
function draftKey(direct:boolean){return "siggy:order:"+getAccountStorageScope()+":"+String(direct)}
export function readOrderDraft(direct:boolean):OrderDraft|undefined{
  try{
    const draft=JSON.parse(sessionStorage.getItem(draftKey(direct))||"null");
    if(draft?.id && formats.includes(draft.format) && draft.values)return draft;
  }catch{return;}
}
export function clearOrderDraft(direct:boolean,id:string){
  try{if(readOrderDraft(direct)?.id===id)sessionStorage.removeItem(draftKey(direct));}catch{/* Storage unavailable. */}
}

export function OrderFields({row,line,direct,requestId,original,orders}:{orders:ArlReceipt[];original:React.MutableRefObject<File|undefined>;requestId:string;row?:ArlReceipt;line?:ArlReceipt["destination"];direct?:boolean}){
  const manual=row?row.details?.origin==="direct":!!direct;
  const [draft]=useState(()=>row?undefined:readOrderDraft(manual));
  const [failedRead,setFailedRead]=useState(draft?.failedRead||false);
  const [fileName,setFileName]=useState(draft?.fileName||"");
  const [destination,setDestination]=useState(row?.destination==="pending"?"":row?.destination||draft?.destination||line||"");
  const [draftStatus,setDraftStatus]=useState("");
  const [template,setTemplate]=useState<ArlFormat|undefined>(()=>manual?undefined:row?snapshot(row.details?.formatSnapshot)||fallbackFormats.find(f=>f.name===row.issuer):draft?.template||fallbackFormats.find(f=>f.name===draft?.format));
  const format=template?.base||"Otra ARL";
  const custom=customFields(template);
  function choose(next?:ArlFormat){
    if((raw||Object.values(values).some(Boolean))&&!window.confirm("¿Aplicar el formato y limpiar los datos del formulario actual?"))return false;
    original.current=undefined;setFileName("");setFailedRead(false);setTemplate(next);setValues(next?.documents?{delivery:next.documents}:{});setRaw("");setMessage("");return true;
  }
  const [message,setMessage]=useState(draft?.message||"");
  const [raw,setRaw]=useState(draft?.raw||"");
  const [allowAI,setAllowAI]=useState(draft?.allowAI??true);
  const [reading,setReading]=useState(false);
  const [values,setValues]=useState<OrderValues>(()=>row ? {
    ...row.details,...Object.fromEntries(Object.entries(row).map(([k,v])=>[k,String(v??"")])),
    hours:row.minutes?String(+(row.minutes/60).toFixed(2)):"",time:row.at_time?.slice(0,5)||""
  } : draft?.values||{});
  useEffect(()=>{
    if(row)return;
    try{
      if(!fileName&&!raw&&!destination&&!Object.values(values).some(Boolean)){
        clearOrderDraft(manual,requestId);setDraftStatus("");return;
      }
      sessionStorage.setItem(draftKey(manual),JSON.stringify({id:requestId,failedRead,fileName,template,format,destination,values,raw,message,allowAI}));
      setDraftStatus("Borrador en esta pestaña · Falta guardar en SIGGY");
    }catch{setDraftStatus("No se pudo conservar el borrador en esta pestaña. Guarda antes de cerrar.");}
  },[row,requestId,failedRead,fileName,manual,template,format,destination,values,raw,message,allowAI]);
  function input(key:string,label:string,required=false,type="text",limit=250){
    const props={name:key,value:values[key]??"",maxLength:limit,
      onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setValues({...values,[key]:e.target.value})};
    return <label key={key} className={type==="area"?"arl-wide":""}>{label}{required&&!props.value.trim()&&<small> · Por completar</small>}
      {type==="area"?<textarea {...props} rows={3}/>:<input {...props} type={type} max={type==="number"?key==="hours"?10000:999999999999:undefined} min={type==="number"?key==="hours"?0.01:0:undefined}
        step={key==="hours"?"0.01":undefined}/>}
      {props.value.length>limit && <strong role="alert">Resume el texto a {limit} caracteres.</strong>}
    </label>;
  }
  async function organize(file?:File){
    if(file&&(original.current||fileName)&&!window.confirm("¿Cambiar el original? Se conservarán los campos ya escritos. Comprueba que se trata de la misma orden."))return;
    setFailedRead(false);setReading(true);
    try{
      const {values:next,message:notice}=await assistOrder(format,raw,file,allowAI,custom,template?.name);
      if(["reference","company","nit"].some(k=>values[k]?.trim()&&next[k]&&values[k].trim().toLowerCase()!==next[k].trim().toLowerCase()))
        throw Error("El identificador o la empresa difiere del formulario. Comprueba que sea la misma orden.");
      if(file){original.current=file;setFileName(file.name);}
      const merged={...values};
      for(const [k,v] of Object.entries(next)){
        if(v&&(!merged[k]?.trim()||merged[k]==="Pendiente"||(k==="delivery"&&merged[k]===template?.documents)))merged[k]=v;
      }
      if(!merged.delivery)merged.delivery=template?.documents||"";
      if(!merged.client)merged.client=template?.name||merged.issuer||"";
      if(!manual&&!template&&!merged.issuer)merged.issuer=merged.client;
      if(manual&&!merged.issuer)merged.issuer=merged.client;
      setValues(merged);
      setMessage(notice+" Se conservaron los datos escritos. Revisa los importes y las fechas.");
    } catch(e){setFailedRead(true);setMessage((e instanceof Error?e.message:"Revisa el formato de la orden.")+(Object.values(values).some(Boolean)?" Se conservan los datos anteriores.":""));}
    finally{setReading(false);}
  }
  const quantityIssue=format==="Colmena"?colmenaQuantityIssue(values):"";
  const quantity=values.quantity||(format==="Colmena"&&values.requested)||values.hours;
  return <>
    {!row && draftStatus && <div className="arl-wide arl-draft"><span>{draftStatus}</span>
      <button type="button" disabled={reading} onClick={()=>{
        if(!window.confirm("¿Descartar este borrador y empezar otra orden?"))return;
        original.current=undefined;setFileName("");setFailedRead(false);setValues({});setRaw("");setDestination("");setMessage("");clearOrderDraft(manual,requestId);
      }}>Descartar borrador</button></div>}
    {manual?<><input type="hidden" name="origin" value="direct"/><strong>Orden directa</strong></>:<>
    {!row?<ArlFormatMenu selected={template} choose={choose} disabled={reading}/>:<strong>{row.issuer}</strong>}
    {template?<><input type="hidden" name="issuer" value={template.name}/><input type="hidden" name="formatSnapshot" value={JSON.stringify(template)}/></>:input("issuer","Nombre de la ARL",true,"text",150)}
    </>}
    {!row && template?.mode!=="manual" && <label className="arl-wide"><span><input type="checkbox" style={{width:"auto",minHeight:0}} checked={allowAI} disabled={reading} onChange={e=>setAllowAI(e.target.checked)}/> Completar con IA si hace falta</span><small>Para leer anexos, escaneos o datos incompletos, SIGGY enviará el texto o el PDF a Gemini. Revisa las sugerencias antes de enviar.</small></label>}
    {!row && (!template||template.mode==="both"||template.mode==="pdf"||formats.includes(template.name as Format)) && <label className="arl-wide">Orden en PDF · con texto o escaneada
      <input type="file" accept="application/pdf" disabled={reading} onChange={e=>{const f=e.target.files?.[0];if(f)void organize(f);e.target.value="";}}/>
    </label>}
    {!row && (!template||template.mode==="both"||template.mode==="text"||formats.includes(template.name as Format)) && <div className="arl-wide arl-chat">
      <label>Pega el mensaje {template?.name&&"de "+template.name}<textarea rows={4} disabled={reading} value={raw} onChange={e=>setRaw(e.target.value)}
        placeholder={format!=="Colmena"&&format!=="Seguros Bolívar"?"Pega los datos de una sola orden":format==="Colmena"?"Desde No. Orden de Servicio hasta Observaciones":"Incluye el pacto de la empresa y la secuencia de la orden"}/></label>
      <button type="button" disabled={reading||!raw.trim()} onClick={()=>void organize()}>Organizar mensaje</button>
    </div>}
    {fileName&&original.current&&<p className="arl-wide">Se guardará el PDF original con la orden · {fileName}</p>}
    {fileName&&!original.current&&<label className="arl-wide">Sin adjuntar · {fileName}. Puedes guardar solo los datos o volver a adjuntar el PDF.
      <input type="file" accept="application/pdf" disabled={reading} onChange={e=>{const file=e.target.files?.[0];if(file){if(file.name!==fileName||file.size>15000000||!file.size||file.type!=="application/pdf"){e.target.value="";setMessage("Selecciona el PDF original del borrador o vuelve a leer la nueva orden.");return;}original.current=file;setFileName(file.name);setMessage("PDF adjunto. Comprueba que corresponde a esta orden.");}}}/>
    </label>}
    {row&&<div className="arl-wide"><OrderEvidence row={row}/></div>}
    {(message||reading)&&<p role="status" className="arl-wide">{reading?"Organizando los datos de la orden…":message}</p>}
    {failedRead&&!reading&&<small className="arl-wide">La lectura falló. Revisa los campos antes de guardar.</small>}
    <fieldset disabled={reading} className="arl-wide"><legend>{row?"Supervisar y corregir":"Verificar la orden"}</legend>
      <label>Línea de destino<select name="destination" value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Sin línea · dejar en supervisión</option>
        <option value="ludic">Línea A · Lúdica</option><option value="technical">Línea B · Técnica</option>
      </select></label>
      {format==="Seguros Bolívar"&&input("pact","Pacto de la empresa",true,"text",100)}
      {input("reference",format==="Seguros Bolívar"?"Secuencia de la orden":"Número de orden",false,"text",100)}
      {format==="Seguros Bolívar"&&<p className="arl-wide">El pacto identifica a la empresa. Cada orden tiene su propia secuencia. El cronograma se registra por separado.</p>}
      <small>Si falta el número se genera uno provisional. Puedes actualizarlo en la ficha de orden.</small>
      <strong className="arl-wide arl-heading">Empresas y servicio</strong>
      {manual?input("issuer","Empresa cliente",true,"text",150):input("client","Empresa cliente (por defecto, la ARL)",false,"text",200)}
      {input("suggested","Profesional solicitado",false,"text",180)}
      <label>¿Requiere informe?<select name="report" value={values.report||"Pendiente"} onChange={e=>setValues({...values,report:e.target.value})}>
        <option>Pendiente</option><option>Sí</option><option>No</option></select></label>
      {input("company","Empresa usuaria",true,"text",200)}
      {input("nit","NIT de la usuaria",false,"text",30)}
      <OrderMatches orders={orders} skip={row?.id} values={values} update={setValues} reading={reading}/>
      {input("service","Servicio o actividad",true,"text",180)}
      {input("contact","Contacto y teléfono",false,"text",180)}
      {input("address","Lugar o dirección")}
      <strong className="arl-wide arl-heading">Fechas y horario</strong>
      {input("starts","Fecha prevista o inicio",false,"date")}
      {input("ends","Vencimiento",false,"date")}
      {input("time","Hora de inicio de la visita",false,"time")}
      {input("visitDate","Fecha exacta de visita (opcional)",false,"date")}
      {values.time && <small className="arl-wide">{values.visitDate || (values.starts && (!values.ends || values.starts===values.ends) && format!=="SURA")
        ?"Tras la supervisión aparecerá en la agenda para asignar equipo."
        :"Indica el día exacto de la visita. La vigencia por sí sola no reserva horario."}</small>}
      <strong className="arl-wide arl-heading">Horas y valores</strong>
      {format==="Colmena"&&values.remaining&&<small>Solicitado {values.requested||"—"} · Ejecutado {values.done||"—"} · Pendiente {values.remaining}. Verifica las horas antes de enviar.</small>}
      {input("hours",format==="Colmena"?"Horas pendientes a programar":"Horas autorizadas",!values.quantity,"number")}
      {quantityIssue&&<strong className="arl-wide" role="alert">{quantityIssue}</strong>}
      {input("budget","Valor total de la orden (COP)",true,"number")}
      {input("transport","Transporte (COP)",false,"number")}
      {!manual && template && <strong className="arl-wide arl-heading">Datos de {template.name}</strong>}
      {Object.entries(extras[format]).filter(([k])=>k!=="pact").map(([k,label])=>input(k,label,false,["note","sites","riskNotes"].includes(k)?"area":"text",k==="note"?4000:k==="sites"?2000:300))}
      {Object.entries(custom).map(([key,label])=>input(key,label.replace(/\s*\*$/,""),label.endsWith("*"),"text",300))}
      {format==="Colmena" && <small className="arl-wide">{values.sites && siteRows(values.sites,+values.hours).length ? "El reparto coincide con las horas de la orden." : "Para sugerir actividades escribe una sede por línea, por ejemplo «Sede Centro: 3 h». La suma debe coincidir con las horas de la orden."}</small>}
      {values.rate && quantity && values.budget && Math.abs(+values.rate * +quantity - +values.budget)>0.5 &&
        <strong className="arl-wide" role="alert">Cantidad por tarifa difiere del total. Verifica los adicionales.</strong>}
      <strong className="arl-wide arl-heading">Entregables e indicaciones</strong>
      {template?.documents&&<div className="arl-wide"><small>Requisitos del convenio</small><p style={{whiteSpace:"pre-line"}}>{template.documents}</p>
        <button type="button" onClick={()=>{
          const docs=[...new Set([values.delivery||"",template.documents||""].join("\n").split("\n").map(v=>v.trim()).filter(Boolean))];
          setValues({...values,delivery:docs.join("\n")});
        }}>Añadir los requisitos que falten</button></div>}
      {input("delivery","Entregables",true,"area",500)}
      {input("instructions","Indicaciones de la orden",false,"area",1000)}
      <small className="arl-wide">Puedes guardar con datos pendientes. Sin destino, la orden queda en supervisión hasta elegir una línea.</small>
      <div className="arl-wide arl-submit"><span>{values.company||"Empresa pendiente"} · {destination==="ludic"?"Lúdica":destination==="technical"?"Técnica":"Sin línea"} · {values.reference||"Número provisional"}</span>
        <button className="action-btn-primary" type="submit">{row?"Aprobar y enviar a la línea":"Guardar y enviar a supervisión"}</button>
      </div>
    </fieldset>
  </>;
}
