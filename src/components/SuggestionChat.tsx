import React, {useEffect,useRef,useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import "../styles/pilot.css";

interface Conversation {
  inbox:boolean; ready:boolean; unread:number;
  threads:{peer:string; name:string; unread:number}[]|null;
  messages:{id:number; mine:boolean; kind:string; area:string; body:string; sent_at:string}[]|null;
}
const QUICK_REPLIES = [
  { label: "Corregido", text: "Corregido. Recarga la página para probarlo." },
  { label: "Añadido", text: "Añadido. Ya quedó disponible en SIGGY." },
  { label: "En revisión", text: "Recibido, ya lo estoy revisando." },
  { label: "¡Escríbeme!", text: "¡Escríbeme! Cuéntame un poco más de detalle o envíame captura." },
] as const;
export function SuggestionChat({area,hidden,openRequest}:{area:string;hidden:boolean;openRequest:number}){
  const [chat,setChat]=useState<Conversation>();
  const [open,toggle]=useState(false);
  const lastRequest=useRef(openRequest);
  useEffect(()=>{
    if(lastRequest.current!==openRequest) {
      lastRequest.current=openRequest;
      toggle(true);
    }
  },[openRequest]);
  const [peer,choose]=useState("");
  const [kind,setKind]=useState("Fallo");
  const [message,write]=useState("");
  const [notice,say]=useState("");
  const [sending,setSending]=useState(false);
  const sequence=useRef(0);
  const end=useRef<HTMLDivElement>(null);
  const visible=open&&!hidden;
  async function sync(body?:string){
    const seq=++sequence.current;
    if(body)setSending(true);
    try{
      const client=getSupabaseClient();
      if(!client)throw new Error();
      const {data,error}=await client.rpc("suggestion_chat",{
        p_peer:peer||null,p_body:body||null,p_area:area,p_kind:kind,p_read:visible&&document.hasFocus(),p_summary:!visible
      });
      if(seq!==sequence.current)return;
      if(error||!data)throw new Error();
      setChat(data);say(previous=>body || !previous.includes("envío") ? "" : previous);
      if(body)write("");
    }catch{if(seq===sequence.current)say(body?"No se confirmó el envío. Revisa la conversación antes de reintentar.":"No se pudo consultar el chat.");}
    finally{if(body)setSending(false);}
  }
  useEffect(()=>{
    if(sending)return;
    const refresh=()=>{if(document.visibilityState==="visible")void sync();};
    refresh();
    const timer=window.setInterval(refresh,visible?15000:90000);
    window.addEventListener("focus",refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[visible,peer,sending]);
  useEffect(()=>{end.current?.scrollIntoView({block:"nearest"});},[chat?.messages?.at(-1)?.id,visible]);
  if(hidden)return null;
  return <>
    <button type="button" className="feedback-launch" aria-expanded={open} title="Reportar un fallo o enviar una sugerencia" onClick={()=>toggle(!open)}>
      Sugerencias {chat?.unread ? <b aria-live="polite">{chat.unread}</b>:null}
    </button>
    {open&&<section className="feedback-chat" role="dialog" aria-label="Sugerencias y fallos" onKeyDown={e=>{if(e.key==="Escape")toggle(false);}}>
      <div className="plan-bar"><strong>{chat?.inbox?"Bandeja de desarrollo":"Sugerencias y fallos"}</strong>
        <button type="button" className="action-btn-outline" onClick={()=>toggle(false)}>Cerrar</button></div>
      {chat&&!chat.ready&&<p role="status">Tu reporte se guardará en SIGGY. La entrega queda pendiente hasta confirmar la cuenta de desarrollo.</p>}
      {chat?.inbox&&<select className="input-clean" aria-label="Conversación" disabled={sending} value={peer} onChange={e=>{
        if(message&&!confirm("¿Descartar el mensaje pendiente?"))return;
        write("");choose(e.target.value);setChat({...chat,messages:null});
      }}><option value="">Elegir conversación</option>{chat.threads?.map(t=><option value={t.peer} key={t.peer}>{t.name} · {t.unread} sin leer</option>)}</select>}
      <div className="feedback-log" role="log">{chat?.messages?.map(m=>
        <article key={m.id} data-own={m.mine}><small>{m.kind} · {m.area.replaceAll("_"," ")} · {new Date(m.sent_at).toLocaleString("es-CO",{timeZone:"America/Bogota"})}</small>
          <div>{m.body}</div></article>)}<div ref={end}/></div>
      {notice&&<p role="alert">{notice}</p>}
      {chat&&(!chat.inbox||peer)&&<form onSubmit={e=>{e.preventDefault();if(!sending&&message.trim())void sync(message.trim());}}>
        {chat.inbox&&<div className="feedback-quick" role="group" aria-label="Respuestas rápidas">
          {QUICK_REPLIES.map(item=><button key={item.label} type="button" className="action-btn-outline" disabled={sending}
            onClick={()=>void sync(item.text)}>{item.label}</button>)}
        </div>}
        {!chat.inbox&&<label>Tipo de reporte<select className="input-clean" value={kind} onChange={e=>setKind(e.target.value)}><option>Fallo</option><option>Sugerencia</option></select></label>}
        <label>{chat.inbox?"Nota breve":"Mensaje"}<textarea className="input-clean" required maxLength={3000} rows={chat.inbox?2:3} disabled={sending} value={message} onChange={e=>write(e.target.value)} placeholder={chat.inbox?"O escribe una nota rápida…":"¿Qué hiciste y qué ocurrió?"}/></label>
        {!chat.inbox&&<small>Se incluye la sección actual. Evita contraseñas y datos personales.</small>}
        <button type="submit" className="action-btn-primary" disabled={sending||!message.trim()}>{sending?"Guardando…":chat.ready?"Enviar":"Guardar reporte"}</button>
      </form>}
    </section>}
  </>;
}
