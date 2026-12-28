import React,{useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {WorkspaceIcon} from "./WorkspaceIcon";
const Inbox=React.lazy(()=>import("./ArlInbox").then(m=>({default:m.ArlInbox})));

export function openOrderReception(){
  window.dispatchEvent(new Event("siggy-open-reception"));
}
export function OrderReception(){
  const dialog=useRef<HTMLDialogElement>(null);
  const [active,setActive]=useState(false);
  const [writing,setWriting]=useState(false);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const open=()=>setActive(true);
    window.addEventListener("siggy-open-reception",open);
    return ()=>window.removeEventListener("siggy-open-reception",open);
  },[]);
  useEffect(()=>{if(active)dialog.current?.showModal()},[active]);
  function close(){
    if(busy || (writing&&!window.confirm("¿Cerrar sin enviar? Las órdenes nuevas conservan su borrador en esta pestaña. Las correcciones de supervisión se descartarán.")))return;
    dialog.current?.close();setWriting(false);setActive(false);
  }
  return <>
    <button type="button" className="nav-tab-btn" aria-haspopup="dialog" onClick={openOrderReception}>
      <WorkspaceIcon name="inbox"/><span>Recepción de órdenes</span>
    </button>
    {active&&createPortal(<dialog ref={dialog} aria-labelledby="reception-title" onCancel={e=>{e.preventDefault();close()}}
      style={{width:"min(1120px,96vw)",maxHeight:"90dvh",border:"1px solid #8eaabb",borderRadius:14,padding:"clamp(14px,2vw,26px)",color:"var(--ink-primary)",background:"var(--surface-card,white)"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}>
        <h2 id="reception-title">Recepción de órdenes</h2>
        <button type="button" className="action-btn-outline" disabled={busy} onClick={close}>Cerrar</button>
      </div>
      <p>Registra la orden una sola vez y elige Lúdica o Técnica. Otra persona autorizada revisa los datos y la envía a esa línea.</p>
      <p>Las cotizaciones aprobadas llegan directamente a la línea elegida en el cotizador.</p>
      <React.Suspense fallback={<p role="status">Consultando órdenes…</p>}>
        <Inbox central onEditing={setWriting} onSaving={setBusy}/>
      </React.Suspense>
    </dialog>,document.body)}
  </>;
}
