import React,{useEffect,useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {ROLE_LABELS,type AppRole} from "../../supabase/functions/_shared/accessControl";
import {captureAccountGuard} from "../lib/accountStorage";

const staff:AppRole[]=["ludica_vivencial","tecnica_higiene","admin_operaciones"];
type Options={active:AppRole;roles:AppRole[]};
type Props={target:string;role:string;disabled:boolean;refresh:()=>Promise<void>};

export function StaffProfiles({target,role,disabled,refresh}:Props){
  const [open,setOpen]=useState(false);
  const [options,setOptions]=useState<Options>();
  const [draft,setDraft]=useState<AppRole[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const supported=staff.some(r=>r===role);
  useEffect(()=>{
    let live=true;
    setOptions(undefined);setMessage("");
    const client=getSupabaseClient();
    if(!open||!client||!supported)return;
    const guard=captureAccountGuard();
    void (async()=>{
      try {
        const {data,error}=await client.rpc("staff_profile_options",{p_target:target??null});
        if(!live)return;
        guard();
        if(error||!data)throw Error();
        if(data.active!==role){setMessage("Actualiza la lista o guarda el acceso principal primero.");return;}
        setOptions(data);setDraft(data.roles);
      }catch{if(live)setMessage("No se pudieron consultar los accesos. Vuelve a abrir esta sección.");}
    })();
    return ()=>{live=false;};
  },[open,target,role,supported]);

  async function apply(){
    if(!options||disabled||busy||!draft.length)return;
    setBusy(true);setMessage("");
    try {
      const client=getSupabaseClient();
      if(!client)throw Error();
      const {data,error}=await client.rpc("staff_profile_options",{
        p_target:target,p_expected:options.active,p_before:options.roles,p_roles:draft
      });
      if(error||!data){setMessage(error?.code==="P0001"?error.message:"No se pudo guardar. Actualiza y vuelve a intentarlo.");return;}
      setOptions(data);setDraft(data.roles);
      if(data.active!==role)await refresh();
      setMessage("Accesos guardados.");
    }catch{setMessage("Comprueba la conexión y vuelve a consultar los accesos.");}
    finally{setBusy(false);}
  }
  if(!supported)return null;
  const missingOperations=draft.length>1&&!draft.includes("admin_operaciones");
  return <div style={{display:"grid",gap:6,paddingBlock:6,whiteSpace:"normal"}}>
    <button type="button" className="action-btn-outline" aria-expanded={open}
      disabled={busy||disabled} onClick={()=>setOpen(!open)}>{open?"Ocultar accesos":"Editar accesos"}</button>
    {open&&options&&<fieldset disabled={busy||disabled} style={{display:"grid",gap:8}}>
      <legend>Accesos simultáneos</legend>
      {staff.map(r=><label key={r} style={{display:"flex",gap:6,alignItems:"center"}}>
        <input type="checkbox" style={{width:"auto"}} checked={draft.includes(r)}
          onChange={e=>setDraft(e.target.checked?[...draft,r]:draft.filter(v=>v!==r))}/>{ROLE_LABELS[r]}</label>)}
      <small>Operaciones coordina ambas líneas. Cada línea añade la edición de su catálogo.</small>
      {missingOperations&&<small>Para coordinar ambas líneas debes autorizar Operaciones.</small>}
      <button type="button" className="action-btn-primary" disabled={!draft.length||missingOperations}
        onClick={()=>void apply()}>Guardar accesos</button>
    </fieldset>}
    {message&&<small role="status">{message}</small>}
  </div>;
}
