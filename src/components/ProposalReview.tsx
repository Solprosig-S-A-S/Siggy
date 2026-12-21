import React,{useState,useRef,useEffect} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import {parseProposalDocument,proposalFingerprint} from "../services/proposalDocumentService";
import {type Draft} from "../services/proposalStudio";
import {normalizeDocumentLayout} from "../../supabase/functions/_shared/documentLayout";

type Version={id:string;date:string;title:string;author:string;notes:{id:string;author:string;section:string;text:string;resolved:boolean}[]};
export function ProposalReview({draft,code,section,readOnly,apply}:{draft:Draft;code:string;section?:string;readOnly:boolean;apply:(patch:Partial<Draft>)=>void}){
  const [items,set]=useState<Version[]>([]),[message,status]=useState(""),[text,write]=useState("");
  const [active,select]=useState(""),[busy,wait]=useState(false);
  const [preview,show]=useState<Draft>();
  const source=proposalFingerprint(draft),latest=useRef(source),alive=useRef(true);
  latest.current=source;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const version=items.find(v=>v.id===active);
  async function request(action:string,id?:string){
    if(busy)return;
    const guard=captureAccountGuard();
    try{
      wait(true);status("");
      const client=getSupabaseClient();
      if(!client)throw Error("Conecta SIGGY a Supabase para usar la revisión compartida.");
      const {data,error}=await client.rpc("proposal_review",{p_code:code,p_action:action,p_id:id??null,
        p_text:action==="comment"?text.trim():null,p_section:section??"General"});
      guard();if(!alive.current)return;
      if(error)throw Error(error.code==="PGRST202"?"La revisión en equipo aún no está activada en el servidor.":error.message);
      if(action==="open"){
        if(source!==latest.current)throw Error("La propuesta cambió. Abre otra vez la versión.");
        const saved=parseProposalDocument(data);
        show(saved);return;
      }
      set(data);show(undefined);
      select((action!=="snapshot"&&data.some((v:Version)=>v.id===active)?active:data[0]?.id)??"");
      if(action==="comment")write("");
      status(data.length?"Historial actualizado.":"Aún no hay versiones compartidas.");
    }catch(e){if(alive.current)status((e as Error).message);}
    finally{if(alive.current)wait(false);}
  }
  return <><h3>Revisión en equipo</h3>
    <p>Se comparte una copia de la última propuesta metodológica guardada en el servidor. Guarda tus cambios antes de crear la copia. Evita importes y datos privados en comentarios.</p>
    <fieldset className="ps-fields" disabled={busy}>
      <div className="ps-row"><button type="button" onClick={()=>void request("list")}>Actualizar</button>
        <button type="button" disabled={readOnly} onClick={()=>void request("snapshot")}>Compartir versión guardada</button></div>
      {items.length>0&&<label>Versiones<select value={active} onChange={e=>{select(e.target.value);show(undefined);write("");}}>
        {items.map(v=><option key={v.id} value={v.id}>{new Date(v.date).toLocaleString("es-CO",{timeZone:"America/Bogota"})} · {v.author}</option>)}
      </select></label>}
      {version&&<>
        <strong>{version.title}</strong>
        <button type="button" onClick={()=>void request("open",version.id)}>Ver versión</button>
        {preview&&<><p>{preview.objective}</p><details><summary>Metodología y actividades</summary><p>{preview.methodology}</p>
          {preview.phases.map((p,i)=><p key={i}>{p.fase} · {p.descripcion_vivencial}</p>)}</details>
          <button type="button" disabled={readOnly} onClick={()=>{
            if(!window.confirm("¿Traer esta versión al editor y sustituir los textos, la duración y las imágenes actuales? Puedes deshacer el cambio."))return;
            const layout=normalizeDocumentLayout(preview.layout);
            layout.commercial=normalizeDocumentLayout(draft.layout).commercial;
            apply({...preview,layout});
          }}>Recuperar en el borrador</button></>}
        {version.notes.map(note=><article key={note.id}><strong>{note.author} · {note.section}</strong><p>{note.text}</p>
          {note.resolved?<small>Resuelto</small>:<button type="button" disabled={readOnly} onClick={()=>void request("resolve",note.id)}>Marcar resuelto</button>}</article>)}
        <label>Comentar en {section??"General"}<textarea rows={4} value={text} disabled={readOnly} onChange={e=>write(e.target.value)} maxLength={1600}/></label>
        <button type="button" disabled={readOnly||!text.trim()} onClick={()=>void request("comment",version.id)}>Enviar comentario</button>
      </>}
    </fieldset>
    <p role="status">{busy?"Consultando…":message}</p>
  </>;
}
