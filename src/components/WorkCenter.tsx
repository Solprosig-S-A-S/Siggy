import {PilotIntegrity} from "./PilotIntegrity";
import {OrderCard} from "./OrderCard";
import {ArlInbox} from "./ArlInbox";
import {QuotationRegister} from "./QuotationRegister";
import { ROLE_LABELS } from "../../supabase/functions/_shared/accessControl";
import { resolvePrompt, retryAssistantSync, useAssistantSettings } from "../services/assistantSync";
import { assistantPrompt, learnArea, moduleArea, updatePreferences, type Preferences } from "../services/assistantPreferences";
import type { ActiveModule } from "../lib/moduleNavigation";
import { SavedInput, companyKinds } from "./SavedOptions";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {buildWork,availableAreas,emptySupplement,sections,cop,localDay,fold,permittedTriggers,matchWatch,triggers,validWatch,
 type Item,type WorkSource,type Area,type Client,type Trigger,type Watch,type Inquiry,type Supplement} from "../services/workCenter";
import {startFilters,initial,parseWork,readWork,saveWork,selectWork,dayOffset,askWatch,hasAmount,exportSelection,type Settings,type Filters} from "../services/workCenterTools";
import {loadSupplement,resolveMessage,logContact} from "../services/workCenterSources";
import {stages,monthlyProjection,type Follow} from "../services/workCenter";
import {exportService} from "../services/workCenterTools";
import {captureAccountGuard} from "../lib/accountStorage";
import {bogotaTime} from "../services/ludicaCalendarService";
import {Documents,getCompanyDetails,companyDetailFields,saveCompanyDetails,type CompanyDetails,type CompanyInput,type Company} from "./ServiceClients";
import {requestGemini} from "../services/geminiClient";
import {assistantHelp, helpKey} from "../services/assistantHelp";
import {ASSISTANT_LIMIT} from "../../supabase/functions/_shared/assistantLimit";
import "./WorkCenter.css";
import {ServiceClosings,ServiceSettlement} from "./ServiceSettlement";

type Model=ReturnType<typeof buildWork>;
const WorkRoutes=React.lazy(()=>import("./WorkRoutes"));
type View="panel"|"list"|"clients"|"rules"|"report"|"assistant"|"sales"|"map";
type Props=WorkSource&{onOrder?:(row:import("./ArlInbox").ArlReceipt)=>void;onQuote?:(q:WorkSource["quotes"][number],plan:boolean)=>void;currentModule?:ActiveModule;onClose:()=>void;open:(item:Item)=>void; start?:View|"today"|"messages"|"alerts"|"field"};
const time=(row:Item)=>row.event?bogotaTime(row.event.start_time)+" – "+bogotaTime(row.event.end_time):"";
const quantity=(n?:number)=>n==null?"—":n.toLocaleString("es-CO",{maximumFractionDigits:4});
const modes:Record<Filters["mode"],string>={all:"Todos",issues:"Con pendientes",stars:"Favoritos",recent:"Recientes",rules:"Mis reglas"};
const modeKeys=Object.keys(modes) as Filters["mode"][];
const summary=(rows:Item[],field:"amount"|"hours"|"transport"|"balance"|"received")=>{
  const values=rows.map(r=>r[field]).filter((n):n is number=>n!=null&&Number.isFinite(n));
  return values.length?values.reduce((a,b)=>a+b,0):undefined;
};
function NewCompany({saved,types}:{saved:(c:Company)=>void;types:string[]}){
  const form=useRef<HTMLDialogElement>(null);
  const [status,warn]=useState("");
  const [busy,wait]=useState(false);
  const [dirty,change]=useState(false);
  const discard=()=>!busy&&(!dirty||window.confirm("¿Descartar la ficha de empresa sin guardar?"));
  return <>
    <button className="wc-main" onClick={()=>form.current?.showModal()}>+ Crear empresa</button>
    <dialog ref={form} className="wc-new-company" aria-label="Crear empresa"
      onCancel={e=>{if(!discard())e.preventDefault();}}
      onClose={e=>{e.currentTarget.querySelector("form")?.reset();change(false);warn("");}}>
      <form onChange={()=>change(true)} onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const fields=Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v])=>[k,String(v).trim()])) as CompanyInput;
        if(!fields.name||!fields.kind||!/^[0-9][0-9.-]{2,19}$/.test(fields.nit)){warn("Revisa la razón social, el tipo y el NIT.");return;}
        wait(true);warn("");
        try{const result=await saveCompanyDetails(null,fields);form.current?.close();saved(result);}
        catch(err){warn((err as Error).message);}finally{wait(false);}
      }}>
        <h3>Crear empresa</h3>
        <fieldset disabled={busy}>
          <div className="wc-dual">
            <label>Razón social<input name="name" maxLength={150} required/></label>
            <label>NIT<input name="nit" maxLength={20} required/></label>
            <label>Correo principal<input name="email" type="email" maxLength={150} required/></label>
            <label>Tipo de empresa<SavedInput catalog="company-kind" name="kind" maxLength={100} required
              options={[...companyKinds,...types].filter(s=>s!=="Sin clasificar")} /></label>
            {companyDetailFields.map(([key,label,max])=><label key={key}>{label}<input name={key} type={key==="billingEmail"?"email":"text"} maxLength={max}/></label>)}
          </div>
          <small>La ficha quedará en el directorio compartido, pendiente de aprobación. No se enviará ningún correo.</small>
          {status&&<p role="alert">{status}</p>}
          <div className="wc-actions">
            <button type="button" onClick={()=>{if(discard())form.current?.close();}}>Cancelar</button>
            <button type="submit" className="wc-main">{busy?"Guardando…":"Guardar y abrir ficha"}</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  </>;
}

function CompanyCard({company,finance}:{company:Client;finance:boolean}){
  const c=company.directory;
  const [details,show]=useState<CompanyDetails>();
  const [error,warn]=useState("");
  useEffect(()=>{
    if(!c)return;
    let active=true;
    void getCompanyDetails(c.id).then(d=>{if(active)show(d);}).catch(()=>{if(active)warn("Datos adicionales sin confirmar.");});
    return ()=>{active=false;};
  },[c]);
  return <div className="wc-card">
    <strong>{company.name}</strong> · {company.nit?"NIT "+company.nit:"Sin NIT confirmado"}
    {c&&<><p>{[c.kind,c.email,c.approved?"Aprobada":"Por aprobar",c.sent?"Solicitud enviada":""].filter(Boolean).join(" · ")}</p>
      <div className="wc-fields">{companyDetailFields.map(([key,label])=>details?.[key]&&<span key={key}><small>{label}</small>{details[key]}</span>)}</div>
      {finance&&<div className="service-sheet"><Documents company={c}/></div>}</>}
    {!c&&<small>Datos del registro de origen. Sin enlace único al directorio.</small>}
    {error&&<small>{error}</small>}
  </div>;
}

function Sales({quotes,refresh,today,loading,open,busy,wait}:{quotes:Item[];refresh:()=>void;today:string;loading:boolean;open:(item:Item)=>void;busy:boolean;wait:(value:boolean)=>void}){
  const [task,edit]=useState<{key:string;version:number;stage:Follow["stage"];note:string;due:string}>();
  const [query,search]=useState("");
  const [error,warn]=useState("");
  const filtered=quotes.filter(r=>fold([r.title,r.subtitle,r.code].join(" ")).includes(fold(query)));
  const current=quotes.find(q=>q.key===task?.key);
  const changed=(current?.history?.[0]?.revision??0)!==task?.version;
  const pending=!!task && (Boolean(task.note.trim())||task.stage!==(current?.history?.[0]?.stage??stages[0])||task.due!==(current?.history?.[0]?.due??""));
  useEffect(()=>{
    if(!pending)return;
    const leave=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",leave);
    return ()=>window.removeEventListener("beforeunload",leave);
  },[pending]);
  function begin(r:Item,stage:Follow["stage"]){
    if(busy||loading||!r.history||task&&!window.confirm("¿Descartar la gestión en edición?"))return;
    edit({key:r.key,stage,note:"",due:stage===stages[3]?"":r.history[0]?.due||"",version:r.history[0]?.revision??0});
    warn("");
  }
  return <>
    <div className="wc-actions"><input type="search" aria-label="Buscar oportunidad" value={query} onChange={e=>search(e.target.value)} placeholder="Buscar oportunidad"/>
      <span>{filtered.length} propuestas</span></div>
    <p>Arrastra una propuesta o pulsa su título para registrar la próxima gestión. El cambio se comparte con la línea y mantiene el estado oficial de la cotización.</p>
    {task&&current&&<fieldset className="wc-card" data-unsaved={pending} disabled={busy}>
      <h3>{current.subtitle} · {current.code}</h3>
      <div className="wc-actions">
        <label>Etapa<select value={task.stage} onChange={e=>edit({...task,stage:e.target.value as Follow["stage"],due:e.target.value===stages[3]?"":task.due})}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Próximo contacto<input type="date" disabled={task.stage===stages[3]} value={task.due} onChange={e=>edit({...task,due:e.target.value})}/></label>
      </div>
      <label>Nota para el equipo<textarea rows={2} maxLength={1000} value={task.note} onChange={e=>edit({...task,note:e.target.value})} placeholder="Evita incluir datos financieros o sensibles."/></label>
      {changed&&<p role="alert">La ficha cambió. Revisa el historial y vuelve a abrir la propuesta.</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="wc-actions">
        <button className="wc-main" disabled={loading||busy||changed} onClick={async()=>{
          wait(true);warn("");
          try{await logContact(current,task.stage,task.note,task.due);edit(undefined);refresh();}
          catch(e){warn((e as Error).message);}finally{wait(false);}
        }}>Guardar gestión</button>
        <button disabled={busy} onClick={()=>{if(!pending||window.confirm("¿Descartar la gestión en edición?"))edit(undefined);}}>Cancelar</button>
        <button disabled={busy} onClick={()=>open(current)}>Ver propuesta</button>
      </div>
      {current.history?.map(h=><p key={h.revision}>{localDay(h.logged_at)} · {h.stage} {h.due&&"· Próximo contacto "+h.due}<small>{h.note}</small></p>)}
    </fieldset>}
    <div className="wc-board">{stages.map(s=>{
      const group=filtered.filter(q=>(q.history?.[0]?.stage||stages[0])===s);
      return <section className="wc-card" key={s} onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault();const quote=filtered.find(q=>q.key===e.dataTransfer.getData("text/siggy-quote"));if(quote)begin(quote,s);
      }}>
        <h3>{s} · {group.length}</h3>
        {group.map(r=><button key={r.key} disabled={!r.history||busy||loading} draggable onDragStart={e=>e.dataTransfer.setData("text/siggy-quote",r.key)}
          onClick={()=>begin(r,s)}><strong>{r.subtitle}</strong><small>{r.code} · {r.title}</small>
          {r.state} {r.amount!=null&&" · "+cop(r.amount)}
          {r.history?.[0]?.due&&<small className={r.history[0].due<=today?"wc-tag":""}>Contacto · {r.history[0].due}</small>}
        </button>)}
      </section>;
    })}</div>
  </>;
}

function Rules({model,allowed,settings,change,today,see}:{model:Model;allowed:Trigger[];settings:Settings;change:(s:Settings)=>boolean;today:string;see:(r:Item)=>void}){
  const blank=():Watch=>({id:crypto.randomUUID(),name:"",amount:0,effect:"alert",enabled:true,metric:allowed[0]});
  const [draft,edit]=useState(blank);
  const [prompt,write]=useState("");
  const [busy,wait]=useState(false);
  const [error,warn]=useState("");
  const preview=model.rows.filter(r=>matchWatch({...draft,enabled:true},r,today));
  const existing=settings.rules.some(w=>w.id===draft.id);
  function save(rules:Watch[]){
    if(rules.length>40){warn("Puedes guardar hasta 40 reglas.");return;}
    if(change({...settings,rules})){edit(blank());write("");warn("");}
  }
  return <div className="wc-dual">
    <div className="wc-card">
      <h3>{existing?"Editar seguimiento":"Crear seguimiento"}</h3>
      <p>Las reglas se comprueban en Inicio y al abrir o actualizar el centro. Son personales y se guardan en este navegador.</p>
      <fieldset disabled={busy}>
        <label>Describe una regla<textarea rows={3} maxLength={500} value={prompt} onChange={e=>write(e.target.value)} placeholder={model.external?"Destaca las actividades de los próximos 2 días":"Avísame de cotizaciones enviadas hace 15 días sin respuesta"}/></label>
        <button disabled={!prompt.trim()} onClick={async()=>{
          wait(true);warn("");
          try{const suggestion=await askWatch(prompt,allowed);edit({...suggestion,id:draft.id,enabled:draft.enabled});}
          catch(e){warn((e as Error).message);}finally{wait(false);}
        }}>Proponer con IA</button>
        <small>Se envía la instrucción a Gemini. Evita datos personales. También puedes elegir la regla manualmente.</small>
        <label>Condición<select value={draft.metric} onChange={e=>edit({...draft,metric:e.target.value as Trigger,amount:0})}>
          {allowed.map(k=><option value={k} key={k}>{triggers[k]}</option>)}</select></label>
        {hasAmount(draft.metric)&&<label>{draft.metric==="charge"?"Superior a (COP)":["due","visit"].includes(draft.metric)?"Hasta (días)":"Desde (días)"}
          <input type="number" min={0} step={1} value={Number.isFinite(draft.amount)?draft.amount:""} onChange={e=>edit({...draft,amount:e.target.valueAsNumber})}/></label>}
        <label>Nombre<input value={draft.name} placeholder={triggers[draft.metric]} maxLength={100} onChange={e=>edit({...draft,name:e.target.value})}/></label>
        <label>Acción<select value={draft.effect} onChange={e=>edit({...draft,effect:e.target.value as Watch["effect"]})}><option value="alert">Mostrar aviso</option><option value="star">Destacar fila</option></select></label>
        <p role="status">Vista previa · {preview.length} coincidencias</p>
        {preview.slice(0,5).map(r=><small key={r.key}>{r.day} · {r.title} · {r.subtitle}</small>)}
        <div className="wc-actions"><button className="wc-main" disabled={!validWatch({...draft,name:draft.name||triggers[draft.metric]},allowed)}
          onClick={()=>{const next={...draft,name:draft.name||triggers[draft.metric]};save(existing?settings.rules.map(w=>w.id===draft.id?next:w):[...settings.rules,next]);}}>
          {existing?"Actualizar regla":"Guardar regla"}</button>
          <button onClick={()=>{edit(blank());write("");warn("");}}>Limpiar</button></div>
      </fieldset>
      {error&&<p role="alert">{error}</p>}
    </div>
    <div><h3>Mis reglas · {settings.rules.length}</h3>
      {!settings.rules.length&&<p>Aquí verás las coincidencias, con acceso al registro que origina cada aviso.</p>}
      {settings.rules.map(w=>{
        const hits=model.rows.filter(r=>matchWatch(w,r,today));
        return <div className="wc-card" key={w.id}><strong>{w.name}</strong><small>{triggers[w.metric]} {hasAmount(w.metric)?quantity(w.amount):""} · {w.enabled?hits.length+" coincidencias":"Pausada"}</small>
          <div className="wc-actions"><button disabled={busy} onClick={()=>{edit(w);write("");}}>Editar</button>
            <button disabled={busy} onClick={()=>save(settings.rules.map(x=>x===w?{...x,enabled:!w.enabled}:x))}>{w.enabled?"Pausar":"Activar"}</button>
            <button disabled={busy} onClick={()=>{if(window.confirm("¿Quitar esta regla personal?"))save(settings.rules.filter(x=>x!==w));}}>Quitar</button></div>
          {!!hits.length&&<details><summary>Ver coincidencias</summary>{hits.map(r=><button className="wc-link" key={r.key} onClick={()=>see(r)}>{r.title} · {r.subtitle}</button>)}</details>}
        </div>;
      })}
    </div>
  </div>;
}

function Report({rows,model,today,areas,see}:{rows:Item[];model:Model;today:string;areas:Area[];see:(r:Item)=>void}){
  const [client,setClient]=useState("");
  const [project,setProject]=useState("");
  const [month,select]=useState(today.slice(0,7));
  const last=dayOffset(month+"-01",-1).slice(0,7);
  const months=[last,month];
  const measures:[Area,string,("amount"|"hours"|"transport"|"balance"|"received")?,string?][]=[
    ["quote","Propuestas registradas"],["visit","Visitas realizadas",undefined,"Realizada"],["visit","Visitas abiertas"],["order","Despachos"],
    ["bill","Cuentas radicadas"],["bill","Cuentas aprobadas por pagar","amount","APROBADA"],["bill","Cuentas pagadas","amount","PAGADA"],
    ...(model.finance?[["quote","Valor propuesto","amount"],["quote","Transporte presupuestado","transport"],["order","Transporte pactado","transport"]] as [Area,string,"amount"|"transport"][]:[])
  ];
  const deals=rows.filter(r=>r.area==="quote");
  const pipeline=["Borrador","Aprobada","Enviada","Por agendar","Agendada","Ejecutada","Auditada"];
  const all=rows.filter(r=>r.area==="project");
  const companies=new Set(all.flatMap(r=>r.companies));
  const options=all.filter(r=>!client||r.companies.includes(client));
  const projects=options.filter(r=>!project||r.id===project);
  return <div className="wc-dual">
    <div className="wc-card">
      <h3>Comparación mensual</h3>
      <label>Mes de corte<input type="month" min="2000-01" max="9999-12" value={month} onChange={e=>{if(e.target.value&&e.target.validity.valid)select(e.target.value);}}/></label>
      <table><thead><tr><th>Indicador</th>{months.map(m=><th key={m}>{m}</th>)}</tr></thead>
        <tbody>{measures.filter(([area])=>areas.includes(area)).map(([area,name,field,state])=>
          <tr key={name}><td>{name}</td>{months.map(m=>{
            const sample=rows.filter(r=>r.day.startsWith(m)&&r.area===area&&(!state||r.state===state)&&(name!=="Visitas abiertas"||!r.finished)&&(area!=="bill"||!["BORRADOR","RECHAZADA"].includes(r.state)));
            return <td key={m}>{field?cop(summary(sample,field)):sample.length}</td>;
          })}</tr>)}</tbody></table>
      <small>Último despacho o actualización de la propuesta, fecha de la actividad, creación de la orden y radicación de la cuenta. El estado corresponde al momento de la consulta.</small>
    </div>
    <div className="wc-card"><h3>{model.external?"Mi agenda":"Etapas comerciales"}</h3>
      {model.external?<p>{rows.filter(r=>r.area==="visit"&&r.finished).length} actividades realizadas</p>:pipeline.map(s=>{
        const count=deals.filter(r=>r.state===s).length;
        return <div className="wc-bar" key={s}><span>{s}</span><meter min={0} max={deals.length||1} value={count}/><b>{count}</b></div>;
      })}
    </div>
    {model.finance&&<ServiceClosings quotes={deals} see={see}/>}
    {model.finance&&<section className="wc-card" style={{gridColumn:"1 / -1"}}>
      <h3>Facturación técnica</h3>
      <div className="wc-dual">
        <label>Empresa usuaria o pagadora<select value={client} onChange={e=>{setClient(e.target.value);setProject("");}}>
          <option value="">Todas las empresas</option>
          {[...companies].map(k=><option key={k} value={k}>{model.clients.get(k)?.name} · {model.clients.get(k)?.nit}</option>)}
        </select></label>
        <label>Proyecto técnico<select value={project} onChange={e=>setProject(e.target.value)}>
          <option value="">Todos los proyectos</option>
          {options.map(p=><option key={p.id} value={p.id}>{p.title} · {p.code||p.subtitle}</option>)}
        </select></label>
      </div>
      {!projects.length?<p>Sin proyectos en la selección.</p>:<>
        <p>{projects.length} proyectos · Todos los meses · Por cobrar <b>{cop(summary(projects,"balance"))}</b> · Registrado como cobrado <b>{cop(summary(projects,"received"))}</b></p>
        <h4>Proyección desde el mes de corte</h4>
        <table><thead><tr><th>Mes registrado</th><th>Facturas pendientes</th><th>Gastos y pagos pendientes</th><th>Diferencia pendiente</th><th>Resultado operativo</th></tr></thead>
          <tbody>{monthlyProjection(projects,month).map(m=><tr key={m.month}><th>{m.month}</th>
            {m.count?<><td>{cop(m.receivable)}</td><td>{cop(m.payable)}</td><td>{cop(m.difference)}</td><td>{cop(m.result??undefined)}
              {m.included<m.count&&<small style={{display:"block"}}>{m.included?"Parcial":"Sin resultado"} · {m.included} de {m.count} proyectos</small>}</td></>:
              <td colSpan={4}>Sin registros</td>}</tr>)}</tbody>
        </table>
        <small>El mes registrado puede diferir del vencimiento. La diferencia resta los pagos pendientes de las facturas pendientes.
          El resultado operativo incluye los proyectos con facturas, importes netos y tarifas de las horas reconocidas. Si faltan datos se indica la cobertura. Los saldos pendientes incluyen todos los proyectos del mes.</small>
      </>}
    </section>}
  </div>;
}

function Details({item:r,model,settings,change,open,resolve,see,loading,refresh}:{item:Item;model:Model;settings:Settings;change:(s:Settings)=>boolean;open:()=>void;resolve:(m:Inquiry)=>void;see:(r:Item)=>void;loading:boolean;refresh:()=>void}){
  const [exporting,setExporting]=useState(false);
  const [failed,setFailed]=useState("");
  const people=r.event?model.candidates(r.event,settings.buffer):[];
  const links=model.rows.filter(other=>other.key!==r.key && r.serviceIds?.some(id=>other.serviceIds?.includes(id)))
    .sort((a,b)=>a.day.localeCompare(b.day)||a.key.localeCompare(b.key));
  const t=r.fieldTotals;
  return <section className="wc-card wc-detail">
    <small>{sections[r.area]} · {r.day} {time(r)}</small><h3>{r.title}</h3>
    <p>{r.subtitle}</p>
    {r.contact&&<p>{r.contact}</p>}
    {r.companies.map((key,i)=><p key={key}>{r.companies.length===2&&["Usuaria · ","Pagadora · "][i]}{model.clients.get(key)?.name}</p>)}
    <small>{r.state} · {r.code}</small>
    {r.issues.map(s=><span className="wc-tag" key={s}>{s}</span>)}
    {r.hours!=null&&<p>{quantity(r.hours)} h</p>}
    {r.amount!=null&&<p>{r.area==="bill"?"Total de la cuenta completa":"Valor de la propuesta"} · {cop(r.amount)}</p>}
    {r.transport!=null&&<p>Transporte {r.area==="order"?"pactado":"cotizado"} · {cop(r.transport)}</p>}
    {r.balance!=null&&<p>Por cobrar · {cop(r.balance)}</p>}
    {model.finance&&r.settlement&&<ServiceSettlement id={r.id} data={r.settlement} refresh={refresh} loading={loading}/>}
    {t&&<section className="wc-costs">
      <h4>{r.area==="quote"?"Conciliación del servicio":"Conciliación de la visita"}</h4>
      {r.control&&<p>{r.control.plans} planes · {r.control.unread} por leer · {r.control.reports??0} informes · {r.control.pending} solicitudes pendientes</p>}
      <table><thead><tr><th>Etapa</th><th>Honorarios</th><th>Transporte</th></tr></thead>
        <tbody>
          {r.area==="quote"&&<tr><th>Aceptado</th><td>{cop(t.budgetFees)}</td><td>{cop(t.budgetTravel)}</td></tr>}
          <tr><th>Previsto</th><td>{cop(t.planned)}</td><td>{cop(t.estimated)}</td></tr>
          <tr><th>Declarado</th><td>—</td><td>{cop(t.reported)}</td></tr>
          <tr><th>Radicado</th><td>{cop(t.claimFees)}</td><td>{cop(t.claimTravel)}</td></tr>
        </tbody>
      </table>
      {t.paid!=null&&<p>Pagado en estos conceptos · {cop(t.paid)}</p>}
      <small>Las etapas no se suman entre sí. El guion indica que falta un importe confirmado. Se excluyen otros viáticos.</small>
      {model.finance&&r.area==="quote"&&<p><button disabled={exporting} onClick={async()=>{
        setExporting(true);setFailed("");
        try{await exportService(r,model.rows,localDay());}catch{setFailed(r.key);}finally{setExporting(false);}
      }}>{exporting?"Preparando informe…":"Descargar informe del servicio"}</button>
        {failed===r.key&&<span role="alert">No se pudo generar el informe. Actualiza los datos y vuelve a intentarlo.</span>}</p>}
      {!!r.control?.duplicates&&<p>{r.control.duplicates} personas registraron el mismo origen y valores de ida y regreso. Revisa sus partes del viaje antes de aprobar.</p>}
    </section>}
    {r.message?<><p style={{whiteSpace:"pre-wrap"}}>{r.message.body}</p><button className="wc-main" onClick={()=>resolve(r.message!)}>{r.finished?"Reabrir solicitud":"Marcar atendida"}</button></>:
      <button className="wc-main" onClick={open}>Abrir en {sections[r.area]}</button>}
    {!!r.stock?.length&&<><h4>Lista de preparación</h4>{r.stock.map((s,i)=><label className="wc-check" key={i}><input type="checkbox"/>{s.qty} × {s.name}</label>)}<small>Comprobación temporal. El despacho se registra en Bodega.</small></>}
    {r.event&&!model.external&&!r.finished&&<>
      <h4>Posibles reemplazos</h4>
      <label>Margen de traslado<select value={settings.buffer} onChange={e=>change({...settings,buffer:+e.target.value})}>
        {[0,15,30,45,60,90,120].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>
      <small>Según línea, habilitación registrada y agenda visible. Confirma competencia, trayecto y seguridad social del período antes de asignar.</small>
      {!people.length&&<p>Sin candidatos con estos criterios.</p>}
      {people.map(p=><button className="wc-link" key={p.id} onClick={()=>{const row=model.rows.find(x=>x.area==="person"&&x.id===p.id);if(row)see(row);}}>{p.nombre_completo} · {p.especialidad}</button>)}
    </>}
    {!!links.length&&<><h4>Recorrido del servicio</h4>{links.map(x=><button className="wc-link" key={x.key} onClick={()=>see(x)}>
      {x.day} · {sections[x.area]} · {x.title} · {x.state}</button>)}</>}
  </section>;
}
function Assistant({today,areas,rows,apply,role,current,settings,loading}:{
  today:string; areas:Area[]; rows:Item[]; apply:(filters:Filters)=>void;
  role:WorkSource["identity"]["role"]; current?:Area; settings:Settings; loading:boolean;
}){
  const [text,ask]=useState("");
  const [busy,wait]=useState(false);
  const [error,warn]=useState("");
  const examples:[string,Partial<Filters>][]=[
    ["Qué tengo hoy",{area:"visit",from:today,to:today}],
    ["Agenda de mañana",{area:"visit",from:dayOffset(today,1),to:dayOffset(today,1)}],
    ["Cruces de horario",{area:"visit",query:"Cruce de horario"}],
    ["Sin asignar",{area:"visit",query:"Sin asignar"}],
    ["Actividades sin cerrar",{area:"visit",query:"Sin cerrar"}],
    ["Cuentas por corregir",{area:"bill",query:"Corregir cuenta"}],
    ["Despachos pendientes",{area:"order",mode:"issues"}],
    ["Respuestas pendientes",{area:"quote",state:"Enviada"}],
    ["Documentos vencidos",{area:"project",query:"Documento vencido"}],
    ["Solicitudes sin atender",{area:"message",mode:"issues"}],
  ];
  const canAsk = role!=="facilitador_externo";
  const [remaining,setRemaining] = useState<number>();
  const [retryStatus,recheck] = useState(0);
  const cards = assistantHelp(areas,today);
  const [moreHelp,showMoreHelp]=useState(false);
  useEffect(()=>{
    if (!canAsk) return;
    let active=true;
    const guard=captureAccountGuard();
    setRemaining(undefined);
    void requestGemini({operation:"assistant-status"}).then(result=>{
      guard();
      if (active) setRemaining(result.assistantRemaining);
    }).catch(()=>{ /* Local help remains available. The server checks every search. */ });
    return ()=>{active=false;};
  },[canAsk,today,retryStatus]);
  const automatic = !canAsk || remaining===0;
  function helpOnly(question:string, exhausted:boolean) {
    const reason=exhausted ? "Ya usaste tus consultas de IA de hoy. Se renuevan a medianoche en Cartagena. " : "";
    setReply({question,message:reason+"Puedes abrir una tarjeta de ayuda, escribir «Mis pendientes» o buscar por nombre en Mi centro."});
    ask("");
  }
  async function query(){
    const guard=captureAccountGuard();
    wait(true);warn("");
    try{
      const result=await requestGemini({operation:"assistant-search",
        system:(prompt ? "Preferencia solo para búsquedas ambiguas. "+prompt+" Respeta siempre la pregunta explícita. " : "") +
        "Traduce la pregunta a un filtro de registros de SIGGY, fecha de Cartagena "+today+". Solo búsquedas. Devuelve compatible false si se necesita otra operación. area de "+JSON.stringify(areas.map(k=>[k,sections[k]]))+" o all. from y to en YYYY-MM-DD, vacíos si no aplica. query solo palabras que aparezcan en el registro, por ejemplo Mamonal. issues para pendientes.",
        parts:[{text}],schema:{type:"object",required:["compatible","area","from","to","query","issues"],properties:{
          compatible:{type:"boolean"},area:{type:"string",enum:[...areas,"all"]},from:{type:"string"},to:{type:"string"},query:{type:"string"},issues:{type:"boolean"}}}});
      guard();
      setRemaining(result.assistantRemaining);
      if (!result.text) { helpOnly(text,result.assistantRemaining===0); return; }
      const answer=JSON.parse(result.text.replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""));
      const validDay=(v:string)=>v===""||typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v)&&localDay(v)===v;
      if(answer?.compatible!==true||!["all",...areas].includes(answer.area)||!validDay(answer.from)||!validDay(answer.to)||
        answer.from&&answer.to&&answer.from>answer.to||typeof answer.query!=="string"||answer.query.length>180||typeof answer.issues!=="boolean")
        throw new Error("No se pudo traducir la pregunta a filtros autorizados. Prueba con otra consulta.");
      setReply({question:text,filters:{...startFilters,area:answer.area,query:answer.query,from:answer.from,to:answer.to,mode:answer.issues?"issues":"all"}});
      ask("");
    }catch{
      warn("No se pudo completar la consulta. Puedes usar la ayuda rápida.");
      recheck(n=>n+1);
    }finally{wait(false);}
  }
  const { preferences, sync } = useAssistantSettings();
  const prompt = preferences ? assistantPrompt(preferences,areas) : "";
  const [storageError, setStorageError] = useState("");
  const [reply, setReply] = useState<{question:string; filters?:Filters; message?:string}>();
  const response = useRef<HTMLDivElement>(null);
  useEffect(() => { response.current?.scrollIntoView({block:"nearest"}); }, [reply]);
  function configure(patch: Partial<Preferences>) {
    try { updatePreferences(patch); setStorageError(""); }
    catch { setStorageError("No se pudo guardar el cambio en este navegador."); }
  }
  function resolve(keepLocal:boolean) {
    if (sync.conflict === undefined) return;
    try { resolvePrompt(sync.conflict,keepLocal,areas); setStorageError(""); }
    catch { setStorageError("No se pudo guardar la elección."); }
  }
  const priority:Record<typeof role,Area[]> = {
    gerencia_general:["quote","bill","project"], admin_operaciones:["request","order","person","bill"],
    tecnica_higiene:["project","visit","request"], ludica_vivencial:["visit","request","quote"],
    facilitador_externo:["visit","bill","person"],
  };
  const focus = preferences?.focus && areas.includes(preferences.focus) ? preferences.focus : "";
  const weight = (a:Area) => preferences?.paused ? 0 : preferences?.counts[a] || 0;
  const frequent = areas.filter(a=>weight(a)>=2).sort((a,b)=>weight(b)-weight(a))[0];
  const relevant = areas.map(area=>{
    const group = rows.filter(r=>r.area===area);
    const pending = group.filter(r=>r.issues.length);
    const agenda = area==="visit" && group.some(r=>r.day===today);
    const rank = priority[role].indexOf(area);
    const score = (pending.length?100:0) + (agenda?15:0) + (focus===area?45:0) +
      (current===area?12:0) + Math.min(24,weight(area)*3) + (rank<0?0:10-rank*2);
    const reason = focus===area ? "Tu prioridad" : area===frequent ? "Uso frecuente" :
      area===current ? "Sección actual" : rank>=0 ? "Por tu perfil" : "En tus registros";
    const filters:Filters = {...startFilters,area,...(pending.length ? {mode:"issues" as const} : agenda ? {from:today,to:today} : {})};
    const count = pending.length || (agenda ? group.filter(r=>r.day===today).length : group.length);
    const detail = pending.length
      ? pending.every(r=>r.issues.includes(pending[0].issues[0])) ? pending[0].issues[0] : "Revisar pendientes"
      : agenda ? "Actividades de hoy" : "Registros disponibles";
    return {area,score,reason,filters,count,detail};
  }).filter(r=>r.count>0).sort((a,b)=>b.score-a.score);
  const suggestions = relevant.slice(0,3);
  const showResults = (filters:Filters) => {
    if (filters.area!=="all") learnArea(filters.area);
    apply(filters);
  };
  const matches = reply?.filters ? selectWork(rows,reply.filters,settings,today) : [];
  const quick = examples.filter(([,x])=>x.area!=="all"&&areas.includes(x.area!));
  function submit() {
    if (!text.trim() || busy) return;
    const question=text.trim();
    const key=helpKey(question);
    const card=cards.find(c=>c.match.test(key));
    const direct=quick.find(([name])=>fold(name)===key);
    warn("");
    if (card) setReply({question,message:card.answer,filters:card.filters});
    else if (direct) setReply({question,filters:{...startFilters,...direct[1]}});
    else if (/^(que (hago|debo hacer|me recomiendas|tengo que hacer)|por donde (empiezo|empezar)|mis prioridades)( hoy| ahora)?$/.test(key)) {
      const first=suggestions[0];
      setReply({question,filters:first?.filters,message:first
        ? "Te sugiero empezar por "+sections[first.area]+". "+first.detail+"."
        : "No encontré registros en las fuentes consultadas."});
    } else if (automatic) {
      helpOnly(question,canAsk);
    } else if (["hola","buenas","ayuda","que puedes hacer","gracias"].includes(key)) {
      helpOnly(question,false);
    } else { void query(); return; }
    ask("");
  }
  return <>
    <div className="wc-advice">
      <div className="wc-intro">
        <small>{ROLE_LABELS[role]}</small>
        <h3>¿Por dónde empezar?</h3>
        {loading ? <p>Revisando tus áreas…</p> : !suggestions.length ? <p>No hay registros disponibles en las fuentes consultadas.</p> :
          suggestions.map(({area,reason,filters,count,detail})=>
            <button key={area} onClick={()=>showResults(filters)}>
              <span><strong>{sections[area]}</strong> · {reason}<small>{detail}</small></span>
              <b>{count} →</b>
            </button>)}
      </div>
      <section className="wc-help" aria-label="Ayuda rápida">
        <h3>Ayuda rápida <small>Sin gastar IA</small></h3>
        {cards.slice(0,moreHelp?cards.length:3).map(card=><details key={card.title}>
          <summary>{card.title}</summary>
          <p>{card.answer}</p>
          {card.filters && <button disabled={loading} onClick={()=>showResults(card.filters!)}>Ver registros →</button>}
        </details>)}
        {cards.length>3 && <button className="wc-link" aria-expanded={moreHelp} onClick={()=>showMoreHelp(!moreHelp)}>
          {moreHelp?"Ver menos":"Más respuestas ("+(cards.length-3)+")"}
        </button>}
      </section>
      <details>
        <summary>Consultas directas</summary>
        {quick.map(([name,x])=><button key={name} className="wc-link" onClick={()=>showResults({...startFilters,...x})}>{name} →</button>)}
      </details>
      <details>
        <summary>Mis preferencias</summary>
        <label>Priorizar entre mis tareas
          <select value={focus} disabled={!preferences} onChange={e=>configure({focus:e.target.value as Preferences["focus"]})}>
            <option value="">Según mi perfil y actividad</option>
            {areas.map(a=><option value={a} key={a}>{sections[a]}</option>)}
          </select>
        </label>
        <p><strong>Mi frase</strong> · {prompt || "Sin preferencias personalizadas"}</p>
        <small>Solo la frase se sincroniza entre dispositivos para este perfil. Los conteos quedan en el navegador.</small>
        <p role="status">{{pending:"Pendiente de sincronizar",syncing:"Sincronizando…",ready:"Sincronizado",offline:"Sin conexión con tu cuenta. Se conserva la copia local.",invalid:"Frase no reconocida. Se conserva la copia original."}[sync.status]}</p>
        {sync.conflict !== undefined ? <>
          <p>Otro dispositivo cambió la frase. En tu cuenta figura «{sync.conflict || "Sin preferencias"}».</p>
          <div className="wc-actions">
            <button onClick={()=>resolve(false)}>Usar la de mi cuenta</button>
            <button onClick={()=>resolve(true)}>Conservar la de aquí</button>
          </div>
        </> : sync.status==="offline" && <button onClick={retryAssistantSync}>Reintentar</button>}
        <small>{preferences?.paused ? "Aprendizaje en pausa." : frequent ? "Área más frecuente · "+sections[frequent] : "Aún sin un hábito destacado."}</small>
        <div className="wc-actions">
          <button disabled={!preferences} onClick={()=>configure({paused:!preferences?.paused})}>{preferences?.paused?"Reanudar aprendizaje":"Pausar aprendizaje"}</button>
          <button disabled={!preferences} onClick={()=>configure({counts:{}})}>Borrar hábitos</button>
        </div>
      </details>
      {(!preferences||storageError)&&<p role="alert">{storageError||"No se pudieron leer tus preferencias. Se conservan sin cambios."}</p>}
      {reply && <div ref={response} className="wc-reply" role="status">
        <p>{reply.question}</p>
        {reply.message && <strong>{reply.message}</strong>}
        {reply.filters && (matches.length ?
          <button onClick={()=>showResults(reply.filters!)}>Ver resultados ({matches.length}) →</button> :
          <p>Sin coincidencias. Prueba con otra fecha o actividad.</p>)}
      </div>}
    </div>
    <form className="wc-composer" onSubmit={e=>{e.preventDefault();submit();}}>
      {error&&<p role="alert">{error}</p>}
      <div>
        <input aria-label="Pregunta" disabled={busy} value={text} maxLength={500} placeholder="¿Qué hago hoy?" onChange={e=>ask(e.target.value)}/>
        <button className="wc-main" disabled={loading||busy||!text.trim()}>{busy?"Buscando…":"Enviar"}</button>
      </div>
      <small className="wc-quota" role="status">{!canAsk ? "Ayuda automática sin límite" :
        remaining===0 ? "Ayuda automática · La IA vuelve a medianoche (Cartagena)" :
        remaining==null ? "Hasta "+ASSISTANT_LIMIT+" consultas con IA al día" :
        "IA disponible hoy · "+remaining+" de "+ASSISTANT_LIMIT}</small>
      {!automatic && <small>Gemini recibe las preguntas libres, la fecha, tus áreas y tu frase. Evita datos sensibles.</small>}
    </form>
  </>;
}

export default function WorkCenter(props:Props){
  const {identity,onClose}=props;
  const areas=availableAreas(identity.role), allowed=permittedTriggers(identity.role);
  const [page,setPage]=useState<View>(props.start==="list"&&identity.role!=="facilitador_externo"?"panel":props.start==="today"||props.start==="messages"||props.start==="alerts"||props.start==="field"?"list":props.start||"list");
  const [now,tick]=useState(Date.now);
  const today=localDay(now);
  const [settings,setSettings]=useState<Settings>(initial);
  const [undo,keep]=useState<Settings[]>([]);
  const base=useRef<string|null>(null), broken=useRef(false);
  const [issue,warn]=useState("");
  const [loaded,setLoaded]=useState<{result:Supplement;warnings:string[]}>();
  const [round,reload]=useState(0);
  const [inspection,inspect]=useState<{id:string}>();
  const [loading,setLoading]=useState(true);
  const [busy,wait]=useState(false);
  const [filters,filter]=useState<Filters>(()=>props.start==="today"?{...startFilters,from:today,to:today,area:"visit"}:
    props.start==="field"?{...startFilters,query:"Campo ·",mode:"issues"}:
    props.start==="messages"?{...startFilters,area:"message",mode:"issues"}:props.start==="alerts"?{...startFilters,mode:"rules"}:startFilters);
  const [focus,select]=useState("");
  const [pinned,pin]=useState("");
  const [limit,more]=useState(60);
  const [search,find]=useState("");
  const [sort,order]=useState<"priority"|"date"|"new"|"name"|"amount">("priority");
  const dialog=useRef<HTMLDialogElement>(null);
  const guard=useMemo(captureAccountGuard,[identity.id,identity.role]);
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    try{
      base.current=readWork();
      setSettings(parseWork(base.current,areas,allowed));
    }catch{broken.current=true;warn("No se pudieron leer tus ajustes. Se conserva el original sin sobrescribirlo.");}
    const timer=setInterval(()=>tick(Date.now()),30000);
    return ()=>{clearInterval(timer);node.close();};
  },[]);
  useEffect(()=>{
    let active=true;
    setLoading(true);
    void loadSupplement(identity,()=>active).then(value=>{if(active)setLoaded(value);}).catch(()=>{
      if(active)setLoaded({result:emptySupplement,warnings:["No se pudieron verificar los datos adicionales"]});
    }).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[identity.id,identity.role,round]);
  function change(s:Settings,remember=true){
    try{
      guard();
      if(broken.current)throw new Error("Los ajustes no están disponibles.");
      base.current=saveWork(base.current,s);
      if(remember)keep(prev=>[settings,...prev].slice(0,15));
      setSettings(s);warn("");return true;
    }catch(e){warn((e as Error).message);return false;}
  }
  const model=useMemo(()=>buildWork(props,loaded?.result??emptySupplement,today,now),
    [identity.id,identity.role,props.quotes,props.events,props.orders,props.people,props.audits,props.mail,loaded,now]);
  const {rows,clients,external,finance}=model;
  const hits=useMemo(()=>new Map(rows.map(r=>[r.key,settings.rules.filter(w=>matchWatch(w,r,today))])),[rows,settings.rules,today]);
  const score=(r:Item)=>(hits.get(r.key)?.length?4:0)+(r.issues.length?2:0)+(settings.stars.includes(r.key)?1:0);
  const visible=useMemo(()=>selectWork(rows,filters,settings,today).sort((a,b)=>{
    if(sort==="priority"&&filters.mode==="recent")return settings.recent.indexOf(a.key)-settings.recent.indexOf(b.key);
    if(sort==="priority"&&score(a)!==score(b))return score(b)-score(a);
    if(sort==="name")return a.title.localeCompare(b.title,"es");
    if(sort==="amount")return (b.amount??-1)-(a.amount??-1);
    return (sort==="new"?-1:1)*(a.day.localeCompare(b.day)||(a.event?.start_time||"").localeCompare(b.event?.start_time||""));
  }),[rows,filters,sort,settings,today]);
  const selected=rows.find(r=>r.key===focus), comparison=rows.find(r=>r.key===pinned);
  const available=[...settings.order,...areas.filter(k=>!settings.order.includes(k))];
  const group=(area:Area)=>rows.filter(r=>r.area===area);
  function patch(p:Partial<Filters>){filter({...filters,...p});more(60);select("");}
  const mayLeave=()=>!busy&&(!dialog.current?.querySelector('[data-unsaved="true"]')||
    window.confirm("Hay una gestión comercial sin guardar. ¿Descartarla y salir?"));
  function dismiss(){if(mayLeave())onClose();}
  function apply(f:Filters){filter(f);setPage("list");more(60);select("");}
  function see(r:Item){
    if(!mayLeave())return;
    learnArea(r.area);
    select(r.key);
    if(page!=="list"){filter(startFilters);pin("");setPage("list");}
    change({...settings,recent:[r.key,...settings.recent.filter(k=>k!==r.key)].slice(0,50)},false);
    requestAnimationFrame(()=>dialog.current?.querySelector<HTMLElement>(".wc-aside")?.scrollIntoView({block:"nearest"}));
  }
  const chosen=clients.get(filters.client);
  const tabs:[View,string][]=[...(!external?[["panel","Panel operativo"]] as [View,string][]:[]),["list","Registros"],...(!external?[["clients","Empresas"],["sales","Seguimiento comercial"]] as [View,string][]:[]),["map","Mapa del día"],["assistant","Asistente"],["rules","Reglas"],["report",identity.role==="gerencia_general"?"Gerencia":"Informe"]];
  const counts=new Map<string,number>();
  for(const r of rows)for(const c of r.companies)counts.set(c,(counts.get(c)??0)+1);
  async function resolve(m:Inquiry){
    if(busy||!window.confirm(m.resolved_at?"¿Reabrir la solicitud?":"¿Marcar como atendida? El cliente no recibirá un correo automático."))return;
    wait(true);
    try{await resolveMessage(m);guard();reload(n=>n+1);}
    catch(e){warn((e as Error).message);}finally{wait(false);}
  }
  function reorder(k:Area,at:number){
    const next=available.filter(x=>x!==k);
    next.splice(at,0,k);change({...settings,order:next});
  }
  const notices=rows.filter(r=>hits.get(r.key)?.length);
  const clientOptions=Array.from(clients.values()).filter(c=>fold(c.name+" "+c.nit+" "+c.directory?.kind).includes(fold(search))||
    !!search&&!!search.replace(/\D/g,"")&&c.nit?.replace(/\D/g,"").includes(search.replace(/\D/g,"")));
  const chatting = page==="assistant";
  return <dialog ref={dialog} className="wc" data-chat={chatting || undefined} data-compact={settings.compact} aria-label={chatting?"Asistente personal":"Mi centro de trabajo"}
    onCancel={e=>{if(e.target!==e.currentTarget)return;e.preventDefault();dismiss();}}>
    {chatting ? <header className="wc-header">
      <h2>Asistente personal</h2>
      <div className="wc-actions">
        <button onClick={()=>setPage("list")}>Mi centro</button>
        <button aria-label="Cerrar asistente" onClick={dismiss}>✕</button>
      </div>
    </header> : <>
    <header className="wc-header">
      <div><small>SIGGY / {identity.displayName} · {today}</small><h2>Mi centro de trabajo</h2></div>
      <div className="wc-actions">
        <button disabled={!undo.length} onClick={()=>{if(change(undo[0],false))keep(undo.slice(1));}}>Deshacer ajuste</button>
        <button onClick={()=>change({...settings,compact:!settings.compact})}>{settings.compact?"Ampliar":"Compactar"}</button>
        <button disabled={loading||busy} onClick={()=>{tick(Date.now());reload(n=>n+1);}}>Actualizar fuentes</button>
        <button disabled={busy} className="wc-main" onClick={dismiss}>Cerrar</button>
      </div>
    </header>
    <nav>{tabs.map(([id,title])=><button aria-pressed={page===id} key={id} disabled={busy} onClick={()=>{if(page!==id&&mayLeave())setPage(id);}}>{title}{id==="rules"&&notices.length?" · "+notices.length:""}</button>)}</nav>
    </>}
    <div className="wc-body" key={page}>
      {loading?<p role="status">Consultando fuentes autorizadas…</p>:!!loaded?.warnings.length&&(chatting ?
        <details className="wc-partial"><summary>Vista parcial · Ver fuentes pendientes</summary>{loaded.warnings.join(" · ")}</details> :
        <p role="alert">Vista parcial · {loaded.warnings.join(" · ")}</p>)}
      {issue&&<p role="alert">{issue}</p>}
      {page==="sales"&&!external&&<Sales quotes={group("quote")} today={today} open={see} refresh={()=>reload(n=>n+1)} loading={loading} busy={busy} wait={wait}/>}
      {page==="clients"&&!external&&<><div className="wc-actions"><input type="search" placeholder="Empresa, NIT o tipo" aria-label="Buscar empresa" value={search} onChange={e=>find(e.target.value)}/><span>{clientOptions.length} empresas</span>
        {!loading&&<NewCompany types={loaded?.result.directory.map(c=>c.kind)??[]} saved={c=>{
          setLoaded(prev=>prev&&({...prev,result:{...prev.result,directory:[c,...prev.result.directory.filter(d=>d.id!==c.id)]}}));
          pin("");find("");apply({...startFilters,client:"d:"+c.id});
        }}/>}</div>
        <p>Los expedientes se agrupan por vínculos de servicio o NIT único. Los registros sin identificación se mantienen separados.</p>
        <div className="wc-clients">{!loading&&!clientOptions.length&&<p role="status">{search?"No hay coincidencias. Revisa el NIT o la razón social.":"Sin empresas disponibles en las fuentes consultadas."}</p>}
        {clientOptions.map(c=><button key={c.key} onClick={()=>{pin("");apply({...startFilters,client:c.key});order("new");}}>
          <strong>{c.name}</strong><small>{[c.nit,c.directory?.kind].filter(Boolean).join(" · ")||"Sin identificación"}</small>
          {counts.get(c.key)||0} registros →</button>)}</div></>}
      {chatting&&<Assistant today={today} areas={areas} rows={rows} apply={apply} settings={settings} loading={loading} role={identity.role} current={moduleArea(props.currentModule)}/>}
      {page==="panel"&&!external&&<ArlInbox management revision={String(round)} dashboard={{rows,source:props,today,see,close:dismiss,go:row=>{
        if(mayLeave()&&props.onOrder){guard();onClose();props.onOrder(row);}
      }}}/>}
      {page==="map"&&<React.Suspense fallback={<p>Abriendo mapa…</p>}><WorkRoutes rows={rows} finance={finance} today={today} open={see}/></React.Suspense>}
      {page==="rules"&&identity.role==="gerencia_general"&&<OrderCard kind="defaults"/>}
      {page==="rules"&&<Rules model={model} allowed={allowed} settings={settings} change={change} today={today} see={see}/>}
      {page==="report"&&identity.role==="gerencia_general"&&<>
        <PilotIntegrity key={identity.id+":"+round} rows={rows} partial={loading||!!loaded?.warnings.length} see={see}
          order={id=>inspect({id})} refresh={()=>{tick(Date.now());reload(n=>n+1)}}/>
        {props.onQuote&&<QuotationRegister quotes={props.quotes} open={q=>props.onQuote?.(q,false)} plan={q=>props.onQuote?.(q,true)} showMoney={()=>true}/>}
        <ArlInbox management inspection={inspection} revision={String(round)}/>
      </>}
      {page==="report"&&<Report rows={rows} model={model} today={today} areas={areas} see={see}/>}

      {page==="list"&&<>
        <div className="wc-summary">
          <button aria-pressed={filters.mode==="issues"} onClick={()=>apply({...startFilters,mode:"issues"})}><b>{rows.filter(r=>r.issues.length).length}</b> Con pendientes</button>
          <button onClick={()=>apply({...startFilters,area:"visit",from:today,to:today})}><b>{group("visit").filter(r=>r.day===today).length}</b> Actividades hoy</button>
          <button onClick={()=>apply({...startFilters,mode:"rules"})}><b>{notices.length}</b> Avisos personales</button>
          {finance&&<button onClick={()=>apply({...startFilters,area:"project",query:"Factura por cobrar"})}><b>{cop(summary(group("project"),"balance"))}</b> Por cobrar · Técnica</button>}
        </div>
        {chosen&&<CompanyCard key={chosen.key} company={chosen} finance={finance}/>}
        {filters.client&&!chosen&&<p>Empresa sin confirmar. Actualiza las fuentes o limpia los filtros.</p>}
        <div className="wc-actions wc-areas">
          <button aria-pressed={filters.area==="all"} onClick={()=>patch({area:"all",state:""})}>Todas las áreas</button>
          {available.map((k,i)=><button key={k} draggable title="Arrastra para ordenar o usa Alt y las flechas" onDragStart={e=>e.dataTransfer.setData("text/siggy-area",k)}
            onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const a=e.dataTransfer.getData("text/siggy-area") as Area;if(areas.includes(a))reorder(a,i);}}
            onKeyDown={e=>{if(e.altKey&&["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();reorder(k,Math.max(0,i+(e.key==="ArrowLeft"?-1:1)));}}}
            aria-pressed={filters.area===k} onClick={()=>patch({area:k,state:""})}>{sections[k]} · {group(k).filter(r=>!filters.client||r.companies.includes(filters.client)).length}</button>)}
        </div>
        <div className="wc-actions wc-filters">
          <input type="search" value={filters.query} aria-label="Buscar registros" placeholder="Buscar por código, empresa, lugar o material" onChange={e=>patch({query:e.target.value})}/>
          <select aria-label="Mostrar" value={filters.mode} onChange={e=>patch({mode:e.target.value as Filters["mode"]})}>{modeKeys.map(k=><option key={k} value={k}>{modes[k]}</option>)}</select>
          <select aria-label="Estado" value={filters.state} onChange={e=>patch({state:e.target.value})}><option value="">Todos los estados</option>
            {Array.from(new Set(rows.filter(r=>filters.area==="all"||r.area===filters.area).map(r=>r.state))).sort().map(s=><option key={s}>{s}</option>)}</select>
          <label>Desde<input type="date" value={filters.from} onChange={e=>patch({from:e.target.value})}/></label>
          <label>Hasta<input type="date" value={filters.to} onChange={e=>patch({to:e.target.value})}/></label>
          <button onClick={()=>{apply(startFilters);pin("");order("priority");}}>Limpiar filtros</button>
        </div>
        {filters.from>filters.to&&filters.to&&<p role="alert">Revisa el intervalo de fechas.</p>}
        <div className="wc-actions">
          <b>{visible.length} resultados</b>
          <select aria-label="Orden" value={sort} onChange={e=>order(e.target.value as typeof sort)}>
            <option value="priority">Prioridad</option><option value="new">Más recientes</option><option value="date">Fecha ascendente</option>
            <option value="name">Nombre</option>{(finance||external)&&<option value="amount">Mayor importe</option>}
          </select>
          <button onClick={()=>{
            const name=window.prompt("Nombre de la vista en este navegador")?.trim().slice(0,60);
            if(!name)return;
            if(settings.views.some(v=>v.name===name)){warn("Ya existe una vista con ese nombre.");return;}
            change({...settings,views:[...settings.views,{name,filters}]});
          }}>Guardar vista</button>
          <button disabled={!visible.length||busy||loading} onClick={async()=>{
            wait(true);try{await exportSelection(visible,finance||external,today);}catch{warn("No se generó el archivo.");}finally{wait(false);}
          }}>Descargar hoja (.xlsx)</button>
          {settings.views.map(v=><span key={v.name}><button onClick={()=>apply(v.filters)}>{v.name}</button>
            <button aria-label={"Quitar vista "+v.name} onClick={()=>change({...settings,views:settings.views.filter(x=>x!==v)})}>×</button></span>)}
        </div>
        {filters.area==="bill"&&<small>Una cuenta puede cubrir varias empresas. Se muestra su importe completo. Los avisos de duplicado requieren revisión.</small>}
        {filters.area==="order"&&<details className="wc-card"><summary>Preparación consolidada · pedidos sin entregar en esta vista</summary>
          {Array.from(visible.filter(r=>!r.finished).flatMap(r=>r.stock??[]).reduce((m,s)=>m.set(s.name,(m.get(s.name)??0)+s.qty),new Map<string,number>())).map(([name,qty])=>
            <p key={name}>{name} · {quantity(qty)}</p>)}</details>}
        <div className="wc-split">
          <div className="wc-grid" tabIndex={0}>
            <table><thead><tr><th>★</th><th>Fecha</th><th>Área</th><th>Registro</th><th>Estado y avisos</th>{(finance||external)&&<th>Importe</th>}</tr></thead>
              <tbody>{visible.slice(0,limit).map(r=>{
                const starred=settings.stars.includes(r.key);
                const triggered=hits.get(r.key)??[];
                return <tr key={r.key} data-flag={triggered.some(w=>w.effect==="star")} data-chosen={r.key===focus}>
                  <td><button aria-pressed={starred} aria-label={"Favorito "+r.title} onClick={()=>change({...settings,stars:starred?settings.stars.filter(k=>k!==r.key):[...settings.stars,r.key]})}>{starred?"★":"☆"}</button></td>
                  <td>{r.day||"—"}<small>{time(r)}</small></td><td>{sections[r.area]}</td>
                  <td><button className="wc-link" onClick={()=>see(r)}>{r.title}</button><small>{[r.subtitle,r.code].filter(Boolean).join(" · ")}</small></td>
                  <td>{r.state}<div>{[...r.issues,...triggered.map(w=>w.name)].map((s,i)=><span className="wc-tag" key={i}>{s}</span>)}</div></td>
                  {(finance||external)&&<td>{cop(r.amount)}</td>}</tr>;
              })}</tbody></table>
            {!visible.length&&!loading&&<p>Sin resultados en las fuentes disponibles.</p>}
            {visible.length>limit&&<button onClick={()=>more(limit+60)}>Ver más registros</button>}
          </div>
          {(selected||comparison)&&<div className="wc-aside">
            <div className="wc-actions">{selected&&<button onClick={()=>pin(selected.key)}>Fijar para comparar</button>}
              {comparison&&<button onClick={()=>pin("")}>Soltar ficha</button>}
              <button onClick={()=>{select("");pin("");}}>Ocultar detalle</button></div>
            {[selected,comparison?.key!==selected?.key?comparison:undefined].map(r=>r&&<Details item={r} key={r.key} model={model} settings={settings}
              change={change} see={see} resolve={resolve} loading={loading} refresh={()=>reload(n=>n+1)} open={()=>{guard();onClose();props.open(r);}}/>)}
          </div>}
        </div>
      </>}
      {!chatting&&<small className="wc-foot">Datos visibles para tu perfil · Hora de Cartagena · Las vistas, favoritos y reglas personales se guardan en este navegador. Abre el módulo de origen para confirmar cambios.</small>}
    </div>
  </dialog>;
}
