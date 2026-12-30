import {OrderFocus} from "./OrderFocus";
import {ActivityMaterials,materialsOf,withMaterials} from "./ActivityMaterials";
import {sourceGroups,sourceLabels} from "../services/arlSourceFields";
import {OrderMatches} from "./OrderMatches";
import {OrderEvidence} from "./OrderEvidence";
import {ArlFormatMenu} from "./ArlFormatMenu";
import {customFields,snapshot,fallbackFormats,type ArlFormat} from "../services/arlFormats";
import {getAccountStorageScope} from "../lib/accountStorage";
import React,{useEffect,useState} from "react";
import {colmenaQuantityIssue,extras,formats,type Format,type OrderValues} from "../services/arlImport";
import {OrderSites} from "./OrderParts";
import {splitContact,readSites} from "../services/orderParts";
import {assistOrder} from "../services/arlAssistance";
import type {ArlReceipt} from "./ArlInbox";

type OrderDraft={keepSource?:boolean;failedRead?:boolean;fileName?:string;template?:ArlFormat;id:string;values:OrderValues;format:Format;destination:string;raw:string;message:string;allowAI:boolean};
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

export function OrderFields({row,line,direct,requestId,original,orders,editing}:{editing:boolean;orders:ArlReceipt[];original:React.MutableRefObject<File|undefined>;requestId:string;row?:ArlReceipt;line?:ArlReceipt["destination"];direct?:boolean}){
  const manual=row?row.details?.origin==="direct":!!direct;
  const [draft]=useState(()=>row?undefined:readOrderDraft(manual));
  const [failedRead,setFailedRead]=useState(draft?.failedRead||false);
  const [fileName,setFileName]=useState(draft?.fileName||"");
  const [destination,setDestination]=useState(row?.destination==="pending"?"":row?.destination||draft?.destination||line||"");
  const [draftStatus,setDraftStatus]=useState("");
  const [template,setTemplate]=useState<ArlFormat|undefined>(()=>manual?undefined:row?snapshot(row.details?.formatSnapshot)||fallbackFormats.find(f=>f.name===row.issuer):draft?.template||fallbackFormats.find(f=>f.name===draft?.format));
  const format=template?.base||"Otra ARL";
  const custom=customFields(template);
  const supplemental=sourceLabels(format);
  function choose(next?:ArlFormat){
    if((raw||Object.values(values).some(Boolean))&&!window.confirm("¿Aplicar el formato y limpiar los datos del formulario actual?"))return false;
    original.current=undefined;setFileName("");setFailedRead(false);setTemplate(next);setValues({});setRaw("");setMessage("");return true;
  }
  const [message,setMessage]=useState(draft?.message||"");
  const [raw,setRaw]=useState(draft?.raw||"");
  const [keepSource,setKeepSource]=useState(draft?.keepSource??true);
  const [allowAI,setAllowAI]=useState(draft?.allowAI??true);
  const [reading,setReading]=useState(false);
  const [values,setValues]=useState<OrderValues>(()=>splitContact(row ? {
    ...Object.fromEntries(Object.entries(row.details||{}).map(([k,v])=>[k,Array.isArray(v)?JSON.stringify(v):v])),...Object.fromEntries(Object.entries(row).map(([k,v])=>[k,String(v??"")])),
    hours:row.minutes?String(+(row.minutes/60).toFixed(2)):"",time:row.at_time?.slice(0,5)||""
  } : draft?.values||{}));
  useEffect(()=>{
    if(row)return;
    try{
      if(!fileName&&!raw&&!destination&&!Object.values(values).some(Boolean)){
        clearOrderDraft(manual,requestId);setDraftStatus("");return;
      }
      sessionStorage.setItem(draftKey(manual),JSON.stringify({id:requestId,keepSource,failedRead,fileName,template,format,destination,values,raw,message,allowAI}));
      setDraftStatus("Borrador en esta pestaña · Falta guardar en SIGGY");
    }catch{setDraftStatus("No se pudo conservar el borrador en esta pestaña. Guarda antes de cerrar.");}
  },[row,requestId,keepSource,failedRead,fileName,manual,template,format,destination,values,raw,message,allowAI]);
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
      if(next.sites&&!readSites(values).some(s=>s.name||s.hours))delete merged.siteItems;

      for(const [k,v] of Object.entries(splitContact(next))){
        if(v&&(!merged[k]?.trim()||merged[k]==="Pendiente"))merged[k]=v;
      }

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
    {template?<><input type="hidden" name="issuer" value={template.name}/><input type="hidden" name="formatSnapshot" value={JSON.stringify({...template,documents:undefined})}/></>:input("issuer","Nombre de la ARL",true,"text",150)}
    </>}
    {!row && template?.mode!=="manual" && <label className="arl-wide"><span><input type="checkbox" style={{width:"auto",minHeight:0}} checked={allowAI} disabled={reading} onChange={e=>setAllowAI(e.target.checked)}/> Completar con IA si hace falta</span><small>Para leer anexos, escaneos o datos incompletos, SIGGY enviará el texto o el PDF a Gemini. Revisa las sugerencias antes de enviar.</small></label>}
    {!row && (!template||template.mode==="both"||template.mode==="pdf"||formats.includes(template.name as Format)) && <label className="arl-wide">Orden en PDF · con texto o escaneada
      <input type="file" accept="application/pdf" disabled={reading} onChange={e=>{const f=e.target.files?.[0];if(f)void organize(f);e.target.value="";}}/>
    </label>}
    {!row && (!template||template.mode==="both"||template.mode==="text"||formats.includes(template.name as Format)) && <div className="arl-wide arl-chat">
      <label>Pega el mensaje {template?.name&&"de "+template.name}<textarea rows={4} disabled={reading} value={raw} onChange={e=>setRaw(e.target.value)}
        placeholder={format!=="Colmena"&&format!=="Seguros Bolívar"?"Pega los datos de una sola orden":format==="Colmena"?"Desde No. Orden de Servicio hasta Observaciones":"Incluye el pacto de la empresa y la secuencia de la orden"}/></label>
      {!manual&&raw.trim()&&<label><span><input type="checkbox" name="keepSource" checked={keepSource} onChange={e=>setKeepSource(e.target.checked)} style={{width:"auto",minHeight:0}}/> Conservar el mensaje original para supervisión y consulta de la línea</span></label>}
      <input type="hidden" name="sourceText" value={raw}/>
      <button type="button" disabled={reading||!raw.trim()} onClick={()=>void organize()}>Organizar mensaje</button>
    </div>}
    {fileName&&original.current&&<p className="arl-wide">Se guardará el PDF original con la orden · {fileName}</p>}
    {fileName&&!original.current&&<label className="arl-wide">Sin adjuntar · {fileName}. Puedes guardar solo los datos o volver a adjuntar el PDF.
      <input type="file" accept="application/pdf" disabled={reading} onChange={e=>{const file=e.target.files?.[0];if(file){if(file.name!==fileName||file.size>15000000||!file.size||file.type!=="application/pdf"){e.target.value="";setMessage("Selecciona el PDF original del borrador o vuelve a leer la nueva orden.");return;}original.current=file;setFileName(file.name);setMessage("PDF adjunto. Comprueba que corresponde a esta orden.");}}}/>
    </label>}
    {row?.details?.sourceText&&<details className="arl-wide arl-source"><summary>Mensaje original recibido</summary><pre>{row.details.sourceText}</pre></details>}
    {row&&<div className="arl-wide"><OrderEvidence row={row}/></div>}
    {(message||reading)&&<p role="status" className="arl-wide">{reading?"Organizando los datos de la orden…":message}</p>}
    {failedRead&&!reading&&<small className="arl-wide">La lectura falló. Revisa los campos antes de guardar.</small>}
    {(values.company||values.service||values.reference)&&<OrderFocus className="arl-wide"
      source={manual?"Orden directa":template?.name||values.issuer||"ARL"}
      reference={values.reference||"Número provisional"} company={values.company} service={values.service}
      status={[values.hours?values.hours+" h":"",destination==="ludic"?"Lúdica":destination==="technical"?"Técnica":"Línea por elegir"].filter(Boolean).join(" · ")}/>}
    <fieldset disabled={reading} className="arl-wide"><legend>{editing?"Corregir datos":row?"Supervisar y corregir":"Verificar la orden"}</legend>
      <div className="arl-wide arl-route" role="group" aria-label="Línea de destino">
        <strong>Línea de destino <small>Obligatoria</small></strong>
        {(["ludic","technical"] as const).map(key=><label key={key}>
          <input type="radio" required name="destination" checked={destination===key} value={key} onChange={()=>setDestination(key)}/>
          {key==="ludic"?"Línea A · Lúdica":"Línea B · Técnica"}
        </label>)}
      </div>
      {format==="Seguros Bolívar"&&input("pact","Pacto de la empresa",true,"text",100)}
      {input("reference",format==="Seguros Bolívar"?"Secuencia de la orden":"Número de orden",false,"text",100)}
      {format==="Seguros Bolívar"&&<p className="arl-wide">El pacto identifica a la empresa. Cada orden tiene su propia secuencia. El cronograma se registra por separado.</p>}
      <small>Si falta el número se genera uno provisional. Puedes actualizarlo en la ficha de orden.</small>
      <strong className="arl-wide arl-heading">Empresas y servicio</strong>
      {manual?input("issuer","Empresa cliente",true,"text",150):input("client","Empresa cliente (por defecto, la ARL)",false,"text",200)}
      {input("suggested","Profesional solicitado",false,"text",180)}
      {input("company","Empresa usuaria",true,"text",200)}
      {input("nit","NIT de la usuaria",false,"text",30)}
      <OrderMatches orders={orders} skip={row?.id} values={values} update={setValues} reading={reading}/>
      {input("service","Servicio o actividad",true,"text",180)}
      <div className="arl-wide arl-contact">
        {input("contact","Nombre del contacto",false,"text",180)}
        {input("phone","Teléfono del contacto",false,"tel",60)}
        {input("email","Correo del contacto",false,"text",300)}
        {values.orderEmail!==undefined&&input("orderEmail","Correo general de la orden",false,"text",300)}
      </div>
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
      {format==="Seguros Bolívar"&&values.quantity&&!values.hours&&<small className="arl-wide">La cantidad programada se conserva en unidades. Indica las horas solo si están autorizadas.</small>}
      {input("hours",format==="Colmena"?"Horas pendientes a programar":"Horas autorizadas",!values.quantity,"number")}
      {quantityIssue&&<strong className="arl-wide" role="alert">{quantityIssue}</strong>}
      {input("budget","Valor total de la orden (COP)",true,"number")}
      {input("transport","Transporte (COP)",false,"number")}
      {!manual && template && <strong className="arl-wide arl-heading">Información proporcionada por {template.name}</strong>}
      {Object.entries(extras[format]).filter(([k])=>!(k in supplemental)&&!["pact","sites","email"].includes(k)).map(([k,label])=>input(k,label,false,["note","riskNotes"].includes(k)?"area":"text",["note","riskNotes"].includes(k)?4000:300))}
      {Object.entries(sourceGroups[format]||{}).map(([title,group])=>
        <details key={title} className="arl-wide arl-source">
          <summary>{title} · {Object.keys(group).filter(k=>values[k]?.trim()).length} datos</summary>
          <div>{Object.entries(group).map(([k,label])=>input(k,label,false,["economicActivity","planDescription","objective","travelNote","materialNote"].includes(k)?"area":"text",1000))}</div>
        </details>)}
      {Object.entries(custom).map(([key,label])=>input(key,label.replace(/\s*\*$/,""),label.endsWith("*"),"text",300))}
      {format!=="Otra ARL" && <OrderSites values={values} update={setValues}/>}
      {values.rate && quantity && values.budget && Math.abs(+values.rate * +quantity - +values.budget)>0.5 &&
        <strong className="arl-wide" role="alert">Cantidad por tarifa difiere del total. Verifica los adicionales.</strong>}

      <input type="hidden" name="instructions" value={values.instructions||""}/>
      <label className="arl-wide">Indicaciones de la orden
        <textarea rows={3} value={materialsOf(values.instructions||"").text}
          maxLength={Math.max(0,1000-(values.instructions||"").length+materialsOf(values.instructions||"").text.length)}
          onChange={e=>setValues({...values,instructions:withMaterials(e.target.value,materialsOf(values.instructions||"").materials)})}/>
      </label>
      <ActivityMaterials value={values.instructions||""} disabled={reading} onChange={instructions=>setValues({...values,instructions})}/>
      {(values.instructions||"").length>1000&&<strong role="alert">Resume las indicaciones y materiales a 1.000 caracteres.</strong>}
      <small className="arl-wide">{!destination?"Elige la línea de destino para continuar.":editing?"Guarda los cambios y confirma la orden desde la línea de destino.":"Revisa el destino antes de enviar."}</small>
      <div className="arl-wide arl-submit"><span>{values.company||"Empresa pendiente"} · {destination==="ludic"?"Lúdica":destination==="technical"?"Técnica":"Sin línea"} · {values.reference||"Número provisional"}</span>
        <button className="action-btn-primary" type="submit" disabled={!destination}>{editing?"Guardar cambios":row?"Aprobar y enviar a la línea":"Guardar y enviar a supervisión"}</button>
      </div>
    </fieldset>
  </>;
}
