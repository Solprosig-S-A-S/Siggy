import {hasLineAccess} from "../services/authService";
import React,{useEffect,useRef,useState} from "react";
import type {AuthenticatedIdentity} from "../services/authService";
import {passwordComposition,profileRequest,readPortrait,updateAccess,type ProfileFields,type ProfileSnapshot} from "../services/accountProfile";
import {getSupabaseClient} from "../lib/supabase";
import {emailError} from "../../supabase/functions/_shared/inputConstraints";
import {canSeeEconomics,hasPermission,ROLE_LABELS} from "../../supabase/functions/_shared/accessControl";
import {bogotaDate} from "../services/ludicaCalendarService";
import "../styles/accountProfile.css";

interface Props {
  identity:AuthenticatedIdentity;
  onSaved:(fields:ProfileFields)=>void;
  onSignOut:()=>Promise<void>;
  onClose:()=>void;
  onOpenTutorial:()=>void;
}
import {OptionManager} from "./SavedOptions";
const tabs=["Mi perfil","Mis listas","Correo y seguridad","Accesos"] as const;
const reason=(e:unknown)=>e instanceof Error?e.message:"No se pudo completar la operación.";

export function AccountProfile({identity,onClose,onSignOut,onSaved,onOpenTutorial}:Props){
  const modal=useRef<HTMLDialogElement>(null);
  const picker=useRef<HTMLInputElement>(null);
  const [page,show]=useState<typeof tabs[number]>("Mi perfil");
  const [snapshot,setSnapshot]=useState<ProfileSnapshot>();
  const [fields,edit]=useState<ProfileFields>();
  const [busy,wait]=useState(false);
  const [notice,say]=useState("");
  const [error,fail]=useState("");
  const [mode,choose]=useState<"email"|"password"|null>(null);
  const [pending,pendingEmail]=useState("");
  const [nextEmail,setEmail]=useState("");
  const [current,setCurrent]=useState("");
  const [nextPassword,setPassword]=useState("");
  const [repeat,setRepeat]=useState("");
  const [visible,reveal]=useState(false);
  const dirty=!!fields&&JSON.stringify(fields)!==JSON.stringify(snapshot?.fields);
  const credentials=!!(current||nextEmail||nextPassword||repeat);
  const resetAccess=()=>{setCurrent("");setEmail("");setPassword("");setRepeat("");reveal(false);choose(null);};
  const clear=()=>{say("");fail("");};
  function exit(action:()=>void){
    if(!busy&&(!(dirty||credentials)||window.confirm("¿Salir y descartar los cambios sin guardar?")))action();
  }
  function selectPage(tab:typeof tabs[number]){
    if(page===tab||busy)return;
    if(credentials&&!window.confirm("¿Descartar los datos de acceso que escribiste?"))return;
    resetAccess();clear();show(tab);
  }
  async function load(){
    if(dirty&&!window.confirm("¿Descartar tus cambios y cargar la versión del servidor?"))return;
    wait(true);clear();
    try{
      const data=await profileRequest(identity.id);
      setSnapshot(data);edit(data.fields);
    }catch(e){fail(reason(e));}
    finally{wait(false);}
  }
  useEffect(()=>{
    const dialog=modal.current!;
    dialog.showModal();
    void load();
    return ()=>dialog.close();
  },[]);
  useEffect(()=>{
    let alive=true;
    void getSupabaseClient()?.auth.getUser().then(({data})=>{
      if(alive&&data.user?.id===identity.id)pendingEmail(data.user.new_email||"");
    }).catch(()=>undefined);
    return ()=>{alive=false;};
  },[identity.id,identity.email]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  function change(key:keyof ProfileFields,value:string){
    clear();
    edit(prev=>prev?{...prev,[key]:value}:prev);
  }
  async function save(e:React.FormEvent){
    e.preventDefault();
    if(!fields||!snapshot||busy||!dirty)return;
    wait(true);clear();
    try{
      const saved=await profileRequest(identity.id,{...snapshot,fields});
      setSnapshot(saved);edit(saved.fields);onSaved(saved.fields);
      say("Perfil guardado.");
    }catch(err){fail(reason(err));}
    finally{wait(false);}
  }
  async function saveAccess(e:React.FormEvent){
    e.preventDefault();clear();
    if(busy||!mode)return;
    const email=nextEmail.trim().toLowerCase();
    if(mode==="email"){
      const problem=emailError(email,true);
      if(problem)return fail(problem);
      if(email===identity.email.toLowerCase())return fail("Escribe un correo diferente del actual.");
    }else{
      if(nextPassword.length<8||!passwordComposition(nextPassword))return fail("Usa al menos 8 caracteres con mayúsculas, minúsculas y números.");
      if(nextPassword!==repeat)return fail("Las contraseñas nuevas no coinciden.");
      if(nextPassword===current)return fail("Elige una contraseña diferente de la actual.");
    }
    wait(true);
    try{
      const user=await updateAccess(identity,current,mode==="email"?{email}:{password:nextPassword});
      if(mode==="email"){
        if(user.email?.toLowerCase()===email){pendingEmail("");say("Correo actualizado.");}
        else {
          pendingEmail(user.new_email||"");
          say("Revisa las dos bandejas de entrada y confirma los enlaces que recibas. Hasta entonces, usa tu correo actual.");
        }
      }else say("Contraseña actualizada.");
      resetAccess();
    }catch(err){setCurrent("");fail(reason(err));}
    finally{wait(false);}
  }
  const input=(key:keyof ProfileFields,label:string,maxLength:number,required=false,type="text",autoComplete="off")=>
    <label>{label}{required?" *":""}
      <input className="input-clean" type={type} required={required} maxLength={maxLength} autoComplete={autoComplete}
        min={type==="date"?"1900-01-01":undefined} max={type==="date"?bogotaDate():undefined}
        value={fields?.[key]??""} onChange={e=>change(key,e.target.value)}/>
    </label>;
  const pass=(label:string,value:string,setValue:(s:string)=>void,actual=false)=>
    <label>{label}<input className="input-clean" type={visible?"text":"password"} autoComplete={actual?"current-password":"new-password"}
      required minLength={actual?1:8} value={value} onChange={e=>setValue(e.target.value)}/></label>;
  const capabilities:[string,boolean][]=[
    ["Generar y editar propuestas",hasPermission(identity.role,"generate")],
    ["Revisar costos comerciales",canSeeEconomics(identity.role,"LUDICA_VIVENCIAL")],
    ["Editar catálogo de Lúdica",hasLineAccess(identity,"ludica_vivencial")||hasPermission(identity.role,"ludica_catalog")],
    ["Editar catálogo de Técnica",hasLineAccess(identity,"tecnica_higiene")||hasPermission(identity.role,"technical_catalog")],
    ["Verificar seguridad social",hasPermission(identity.role,"verify_pila")],
    ["Auditar la operación",hasPermission(identity.role,"audit")],
    ["Administrar usuarios",hasPermission(identity.role,"manage_users")],
  ];
  const name=fields?.displayName.trim()||identity.displayName;
  return <dialog className="account-profile" ref={modal} aria-labelledby="profile-name" onCancel={e=>{e.preventDefault();exit(onClose);}}>
    <div className="profile-heading">
      <div><small>Mi cuenta</small><h2>{page}</h2></div>
      <button type="button" aria-label="Cerrar Mi cuenta" className="action-btn-outline" disabled={busy} onClick={()=>exit(onClose)}>Cerrar</button>
    </div>
    <div className="profile-rail">
    <header>
      {fields?.portrait?<img src={fields.portrait} alt="Foto de perfil"/>:<span className="profile-monogram" aria-hidden="true">{name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span>}
      <div><small>{(identity.accesses??[identity.role]).map(r=>ROLE_LABELS[r]).join(" · ")}</small><h2 id="profile-name">{name}</h2><span>{identity.email}</span></div>
    </header>
    <nav aria-label="Secciones de Mi cuenta">{tabs.map(t=>
      <button key={t} type="button" disabled={busy} aria-pressed={page===t} onClick={()=>selectPage(t)}>{t}{t==="Mi perfil"&&dirty?" •":""}</button>)}</nav>
    </div>
    <div className="profile-scroll" key={page}>
      {page==="Mi perfil"&&(!fields?<p>{busy?"Cargando perfil…":"No se pudieron cargar tus datos."}</p>:
        <form id="personal-profile" onSubmit={save}>
          <fieldset disabled={busy}>
            <div className="profile-tools profile-photo">
              <input type="file" hidden ref={picker} accept="image/jpeg,image/png,image/webp" aria-label="Seleccionar foto" onChange={async e=>{
                const file=e.target.files?.[0];e.target.value="";
                if(!file)return;
                wait(true);clear();
                try{change("portrait",await readPortrait(file));}catch(err){fail(reason(err));}finally{wait(false);}
              }}/>
              <button type="button" className="action-btn-outline" onClick={()=>picker.current?.click()}>{fields.portrait?"Cambiar foto":"Añadir foto"}</button>
              {fields.portrait&&<button type="button" className="action-btn-outline" onClick={()=>change("portrait","")}>Quitar foto</button>}
              <small>Foto privada · JPG, PNG o WebP hasta 8 MB</small>
            </div>
            <div className="profile-columns">
            <div className="profile-panel">
            <h3>Datos de trabajo</h3>
            <div className="profile-grid">
              {input("displayName","Nombre visible",150,true,"text","name")}
              {input("phone","Teléfono",50,snapshot?.linked,"tel","tel")}
              {input("city","Municipio base",100,snapshot?.linked,"text","address-level2")}
              {input("position","Cargo u ocupación",100,false,"text","organization-title")}
              {snapshot?.linked&&input("specialty","Especialidad",150,true)}
            </div>
            <p>{snapshot?.linked?"El teléfono, municipio y especialidad también se guardan en tu ficha de facilitador. Tu nombre legal se conserva.":"Tu nombre visible y teléfono se comparten con el directorio operativo."} El cargo no cambia tus permisos.</p>
            </div>
            <div className="profile-panel">
            <h3>Información privada</h3>
            <div className="profile-grid">
              {input("birthday","Fecha de nacimiento",10,false,"date","bday")}
              {input("address","Dirección",220,false,"text","street-address")}
              {input("emergencyName","Contacto de emergencia",150)}
              {input("emergencyPhone","Teléfono de emergencia",50,false,"tel")}
              <label className="profile-wide">Sobre mí<textarea className="input-clean" rows={3} maxLength={600} value={fields.about} onChange={e=>change("about",e.target.value)}/></label>
            </div>
            <p>Solo tú puedes ver estos datos en SIGGY. Puedes borrarlos y volver a guardar.</p>
            </div>
            </div>
          </fieldset>
        </form>)}
      {page==="Mis listas"&&<OptionManager role={identity.role}/>}
      {page==="Correo y seguridad"&&<div className="profile-panel">
        <h3>Correo de acceso</h3><p>{identity.email}</p>
        {pending&&<p role="status">Cambio pendiente a <strong>{pending}</strong>. Revisa tu correo actual y el nuevo.</p>}
        {!mode&&<div className="profile-tools">
          <button type="button" className="action-btn-outline" onClick={()=>{clear();choose("email");}}>Cambiar correo</button>
          <button type="button" className="action-btn-outline" onClick={()=>{clear();choose("password");}}>Cambiar contraseña</button>
        </div>}
        {mode&&<form onSubmit={saveAccess}><fieldset disabled={busy}>
          <h3>{mode==="email"?"Cambiar correo":"Cambiar contraseña"}</h3>
          <input hidden readOnly value={identity.email} autoComplete="username"/>
          <div className="profile-grid">
            {pass("Contraseña actual",current,setCurrent,true)}
            {mode==="email"?<label>Nuevo correo<input type="email" className="input-clean" autoComplete="email" required maxLength={150} value={nextEmail} onChange={e=>setEmail(e.target.value)}/></label>:
              <>{pass("Nueva contraseña",nextPassword,setPassword)}{pass("Repetir nueva contraseña",repeat,setRepeat)}</>}
          </div>
          <p>{mode==="email"?"Recibirás enlaces de confirmación en ambos correos. Tu dirección de acceso cambiará después de confirmar.":"Usa al menos 8 caracteres con mayúsculas, minúsculas y números."}</p>
          <label className="profile-toggle"><input type="checkbox" checked={visible} onChange={e=>reveal(e.target.checked)}/> Mostrar contraseñas</label>
          <div className="profile-tools"><button type="submit" className="action-btn-primary">{busy?"Procesando…":mode==="email"?"Solicitar cambio":"Guardar contraseña"}</button>
            <button type="button" className="action-btn-outline" onClick={()=>{resetAccess();clear();}}>Cancelar</button></div>
        </fieldset></form>}
        {!mode&&<><hr/><h3>Otros dispositivos</h3><p>Cierra las demás sesiones de tu cuenta. Este dispositivo seguirá conectado.</p>
          <button type="button" className="action-btn-outline" disabled={busy} onClick={async ()=>{
            if(!confirm("¿Cerrar tus sesiones en los otros dispositivos?"))return;
            wait(true);clear();
            try{
              const result=await getSupabaseClient()?.auth.signOut({scope:"others"});
              if(!result||result.error)throw new Error();
              say("Se solicitó el cierre de las otras sesiones. Puede tardar en reflejarse.");
            }catch{fail("No se pudo solicitar el cierre. Inténtalo de nuevo.");}finally{wait(false);}
          }}>Cerrar otras sesiones</button></>}
      </div>}
      {page==="Accesos"&&<div className="profile-panel">
        <h3>Accesos de tu cuenta</h3>
        <p>{(identity.accesses??[identity.role]).map(r=>ROLE_LABELS[r]).join(" · ")}</p>
        <p>{identity.facilitatorId?"Ficha de facilitador vinculada. ":""}Dirección administra los permisos desde Usuarios.</p>
        <ul className="auth-permissions-list">{capabilities.map(([label,allowed])=>
          <li key={label} data-allowed={allowed}><span className="auth-perm-indicator">{allowed?"Autorizado":"Restringido"}</span>{label}</li>)}</ul>
        <button type="button" className="action-btn-outline" onClick={()=>exit(onOpenTutorial)}>Abrir tutorial</button>
      </div>}
    </div>
    <footer>
      {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
      <div className="profile-tools">
        <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>exit(()=>void onSignOut())}>Cerrar sesión</button>
        {page==="Mi perfil"&&<>
          {(!fields||error)&&<button type="button" className="action-btn-outline" disabled={busy} onClick={load}>Volver a cargar</button>}
          <button className="action-btn-primary" type="submit" form="personal-profile" disabled={busy||!dirty}>{busy&&dirty?"Procesando…":"Guardar cambios"}</button>
        </>}
      </div>
    </footer>
  </dialog>;
}
