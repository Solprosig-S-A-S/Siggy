import React,{useEffect,useState} from "react";
import {captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";
import {fallbackFormats,type ArlFormat} from "../services/arlFormats";
import {formats} from "../services/arlImport";

const blank:ArlFormat={name:"",base:"Otra ARL",mode:"both",labels:"",active:true,revision:1};
export function ArlFormatMenu({selected,choose,disabled}:{selected?:ArlFormat;choose:(f?:ArlFormat)=>boolean;disabled:boolean}){
  const [list,setList]=useState<ArlFormat[]>([]);
  const [edit,setEdit]=useState(blank);
  const [creating,setCreating]=useState(true);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [refresh,reload]=useState(0);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let active=true;
    const guard=captureAccountGuard();
    async function load(){
      const db=getSupabaseClient();
      if(!db)throw Error();
      const rows:ArlFormat[]=[];
      for(let start=0;active;start+=250){
        const {data,error}=await db.from("arl_formats").select("*").order("name").range(start,start+249);
        guard();
        if(error||!data)throw Error();
        rows.push(...data);
        if(data.length<250)break;
      }
      if(active){setList(rows);setReady(true);}
    }
    void load().catch(()=>{if(active){setReady(false);setNotice("No se pudo consultar el catálogo. Actualiza para volver a intentarlo.");}});
    return ()=>{active=false};
  },[refresh]);
  function start(f?:ArlFormat){
    setCreating(!f);setEdit(f||blank);setNotice("");
  }
  async function save(toggle=false){
    if(disabled||busy||!ready)return;
    const name=edit.name.trim().replace(/\s+/g," ");
    const labels=edit.labels.split("\n").map(v=>v.trim()).filter(Boolean);
    const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s*\*$/,"").toLowerCase();
    if(name.length<2||["otra arl","directa"].includes(fold(name))||(creating&&list.some(f=>fold(f.name)===fold(name)))){
      setNotice("Usa un nombre distinto o selecciona la ARL existente para restaurarla.");return;
    }
    if(labels.some(l=>!fold(l)||l.length>100)||new Set(labels.map(fold)).size!==labels.length){
      setNotice("Revisa los campos repetidos, vacíos o de más de 100 caracteres.");return;
    }
    const current=list.find(f=>f.name===name);
    if(toggle&&edit.active&&!window.confirm("¿Ocultar "+name+" en nuevas órdenes para todo el equipo? Se conserva el historial."))return;
    setBusy(true);
    try{
      const guard=captureAccountGuard();
      const db=getSupabaseClient();
      if(!db)throw Error("Sin conexión con SIGGY.");
      const changes=toggle?{active:!edit.active}:{mode:edit.mode,base:edit.base,documents:edit.documents?.trim()||"",labels:labels.join("\n")};
      const result=creating?await db.from("arl_formats").insert({name,...changes}).select().single():
        await db.from("arl_formats").update({...changes,revision:edit.revision+1}).eq("name",name).eq("revision",edit.revision).select().single();
      guard();
      if(result.error||!result.data)throw Error("No se guardó el formato. Actualiza el catálogo y revisa si ya existe o cambió.");
      const saved:ArlFormat=result.data;
      setList(rows=>[...rows.filter(f=>f.name!==name),saved].sort((a,b)=>a.name.localeCompare(b.name,"es")));
      window.dispatchEvent(new Event("siggy-formats-updated"));
      start(saved);
      const apply=saved.active&&(creating||selected?.name===name||!selected);
      const changed=apply?choose(saved):!saved.active&&selected?.name===current?.name?choose():true;
      setNotice(name+(saved.active?" guardada.":" oculta.")+(!changed?" La orden abierta conserva su formato anterior.":""));
    }catch(e){setNotice(e instanceof Error?e.message:"No se guardó la ARL.");}
    finally{setBusy(false);}
  }
  const active=list.filter(f=>f.active);
  const fixed=fallbackFormats.some(f=>f.name===edit.name)&&!creating;
  return <div className="arl-wide arl-formats">
    <label>ARL y formato de recepción<select disabled={busy||disabled||!ready} value={selected?.name||""}
      onChange={e=>choose(active.find(f=>f.name===e.target.value))}>
      <option value="">Otra ARL · texto, PDF o manual</option>
      {selected&&!active.some(f=>f.name===selected.name)&&<option value={selected.name}>{selected.name} · borrador</option>}
      {active.map(f=><option key={f.name}>{f.name}</option>)}
    </select></label>
    <details><summary>Gestionar ARL y formatos</summary>
      <div className="arl-controls">
        <label>Configurar<select disabled={busy||disabled} value={creating?"":edit.name} onChange={e=>start(list.find(f=>f.name===e.target.value))}>
          <option value="">+ Crear ARL</option>
          {list.map(f=><option key={f.name} value={f.name}>{f.name}{f.active?"":" · oculta"}</option>)}
        </select></label>
        <label>Nombre de la ARL<input disabled={!creating||busy||disabled} maxLength={150} value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/></label>
        <label>Formato base<select disabled={fixed||busy||disabled} value={edit.base} onChange={e=>setEdit({...edit,base:e.target.value as ArlFormat["base"]})}>
          <option value="Otra ARL">Propio</option>{formats.slice(0,3).map(f=><option key={f}>{f}</option>)}
        </select></label>
        <label>Recibir por<select disabled={busy||disabled} value={edit.mode} onChange={e=>setEdit({...edit,mode:e.target.value as ArlFormat["mode"]})}>
          <option value="both">PDF o texto</option><option value="pdf">PDF</option><option value="text">Texto pegado</option><option value="manual">Manual</option>
        </select></label>
      </div>
      <label>Documentos requeridos por defecto · uno por línea
        <textarea disabled={busy||disabled} rows={3} maxLength={500} placeholder="Solo los exigidos por este convenio" value={edit.documents||""} onChange={e=>setEdit({...edit,documents:e.target.value})}/>
      </label>
      <label>Campos adicionales, uno por línea. Usa * para recordar revisarlo si falta.
        <textarea disabled={busy||disabled} rows={3} maxLength={3000} placeholder={"Código de autorización *\nCentro de trabajo"} value={edit.labels} onChange={e=>setEdit({...edit,labels:e.target.value})}/>
      </label>
      <div className="arl-controls">
        <button type="button" disabled={busy||disabled||!ready} onClick={()=>void save()}>{creating?"Crear y usar ARL":"Guardar formato"}</button>
        {!creating&&<button type="button" disabled={busy||disabled||!ready} onClick={()=>void save(true)}>{edit.active?"Ocultar del menú":"Restaurar en el menú"}</button>}
        <button type="button" disabled={busy||disabled} onClick={()=>{start();reload(n=>n+1)}}>Actualizar catálogo</button>
      </div>
      <small>Los cambios se comparten con el equipo. Las órdenes registradas conservan sus campos.</small>
    </details>
    {notice&&<p role="status">{notice}</p>}
  </div>;
}
