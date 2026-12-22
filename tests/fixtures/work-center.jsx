import React from "react";
import {createRoot} from "react-dom/client";
import WorkCenter from "../../src/components/WorkCenter";
import {InventoryLabel,InventoryReader} from "../../src/components/InventoryQr";
import {setAccountScope} from "../../src/lib/accountStorage";
import {localDay} from "../../src/services/workCenter";
import {App} from "../../src/App";
import {QuoteAcceptancePage} from "../../src/components/QuoteAcceptancePage";
import "../../src/styles/main.css";
import "../../src/styles/polish.css";
import "../../src/styles/modules.css";
import "../../src/styles/calendar.css";
import "../../src/styles/workflow-finish.css";
import "../../src/styles/access-control.css";
import "../../src/styles/site.css";
const root=createRoot(document.getElementById("root"));
const day=localDay();
const event={id:"ev",category:"capacitacion",facilitador_id:"a",assigned_worker_id:"one",title:"Capacitación ficticia",status:"scheduled",latitude:10.39,longitude:-75.51,
  start_time:day+"T13:00:00Z",end_time:day+"T15:00:00Z",company_name_snapshot:"Empresa ficticia",location_address:"Mamonal",cotizacion_id:"quote",consecutivo_siggy:"COT-001",
  inventory_items:[{item_name:"Ficha de prueba",quantity_planned:10}]};
const quote={id:"quote",codigo_consecutivo:"COT-001",tematica:"Prueba de propuesta",empresa_nombre:"Empresa ficticia",empresa_nit:"123.456",estado:"APROBADO_LIDER",
  linea_operativa:"TECNICA_HIGIENE",creado_en:day,total_propuesta:100000,costo_transporte:20000,contacto_email:"prueba@example.test"};
const person={id:"a",nombre_completo:"Facilitador de prueba",user_id:"one",linea_operativa:"TECNICA_HIGIENE",especialidad:"Formación",verificado_por_operaciones:true};
window.show=(role="gerencia_general")=>{
  setAccountScope("one",role);
  root.render(<WorkCenter key={role} identity={{id:"one",displayName:"Cuenta de prueba",role,facilitatorId:"a"}}
    people={[person,{...person,id:"b",user_id:"two",nombre_completo:"Otro perfil"}]} quotes={[quote]}
    events={[event,{...event,id:"ev2",title:"Servicio coincidente",assigned_worker_id:"two",facilitador_id:"b",co_workers:["one"]},{...event,id:"ev3",assigned_worker_id:"two",facilitador_id:"b",title:"Exclusivo de otra persona"}]}
    orders={[]} mail={[]} audits={[]} onClose={()=>root.render(null)} open={item=>window.opened=item.key}/>);
};
window.show();
window.shell=()=>{
  setAccountScope("one","gerencia_general");
  root.render(<App identity={{id:"one",email:"prueba@example.test",displayName:"Perfil de prueba",role:"gerencia_general",facilitatorId:null}} onSignOut={async()=>{}}/>);
};
window.review=()=>{
  setAccountScope(null);
  localStorage.setItem("siggy_v45_cloud_credentials",JSON.stringify({supabaseUrl:location.origin,supabaseAnonKey:"fixture"}));
  location.hash="aceptar-cotizacion="+"a".repeat(64);
  root.render(<QuoteAcceptancePage/>);
};
window.inventory=()=>root.render(<><InventoryLabel value="QR-PRUEBA"/><InventoryReader find={value=>value==="QR-PRUEBA"}/></>);
