import type {Dispatch,Follow,Item,Area} from "./workCenter";
import type {FieldControl} from "./fieldReview";
import type {Change,SettlementSource} from "./serviceSettlement";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import { companies } from "../components/ServiceClients";
import { loadSchedulingRequests } from "./schedulingRequestService";
import { CuentasCobroService } from "./cuentasCobroService";
import { loadTechnicalWorkspaces, type TechnicalListQuery } from "./technicalWorkflowService";
import { type Supplement, type Inquiry,type Relationship, emptySupplement, availableAreas, type WorkSource } from "./workCenter";

async function readPages<T>(rpc:string,guard:()=>void){
  const db=getSupabaseClient();
  if(!db)throw new Error("Sin conexión");
  const rows:T[]=[];
  for(let i=0;;i+=500){
    guard();
    const {data,error}=await db.rpc(rpc).range(i,i+499);
    guard();
    if(error||!Array.isArray(data))throw new Error("No disponible");
    rows.push(...data);
    if(data.length<500)return rows;
  }
}
export async function recordMovement(quote:string,revision:number,change:Change){
  const guard=captureAccountGuard(),db=getSupabaseClient();
  if(!db)throw new Error("Conecta SIGGY para registrar el movimiento.");
  const {data,error}=await db.rpc("record_service_movement",{p_quote:quote,p_version:revision,p_change:change});
  guard();
  if(error||data!==revision+1)throw new Error(error?.code==="P0001"?error.message:"No se confirmó el movimiento. Actualiza y revisa el historial antes de repetirlo.");
}
export async function logContact(item:Item,stage:Follow["stage"],note:string,due:string){
  const guard=captureAccountGuard(),db=getSupabaseClient();
  if(!db||!item.history||!item.code)throw new Error("Se necesita una propuesta sincronizada y con código único.");
  const version=item.history[0]?.revision??0;
  const {data,error}=await db.rpc("add_commercial_followup",{
    p_code:item.code,p_version:version,p_note:note,p_stage:stage,p_due:due||null,
  });
  guard();
  if(error||data!==version+1)throw new Error("No se confirmó el cambio. Actualiza las fuentes y revisa la última gestión.");
}
export async function resolveMessage(m:Inquiry){
  const guard=captureAccountGuard(),db=getSupabaseClient();
  if(!db)throw new Error("Conecta SIGGY para actualizar la solicitud.");
  const {data,error}=await db.rpc("resolve_customer_inquiry",{p_id:m.id,p_resolved:!m.resolved_at});
  guard();
  if(error||data!==true)throw new Error("La solicitud cambió o no se pudo guardar. Actualiza antes de continuar.");
}
export async function loadSupplement(identity:WorkSource["identity"],active:()=>boolean,home?:Set<Area>){
  const guard=captureAccountGuard(), check=()=>{guard();if(!active())throw new Error("Vista cerrada");};
  const allowed=availableAreas(identity.role);
  const result:Supplement={...emptySupplement};
  const warnings:string[]=[];
  const tasks:Promise<void>[]=[];
  const read=(name:string,run:()=>Promise<void>)=>tasks.push(run().catch(()=>{warnings.push(name+" sin confirmar");}));
  if(!isLiveSupabaseConfigured())warnings.push("Sin conexión configurada. Solo datos locales");
  const operations=identity.role==="gerencia_general"||identity.role==="admin_operaciones";
  if(operations)read("Conciliación de campo",async()=>{result.field=await readPages<FieldControl>("field_control",check);});
  if(operations&&!home)read("Cierres de servicio",async()=>{result.settlements=await readPages<SettlementSource>("service_settlements",check);});
  if(allowed.includes("quote")){
    read("Seguimiento comercial",async()=>{result.contacts=await readPages<Follow>("commercial_activity",check);});
    if(!home||home.has("quote")||operations){
      read("Aceptaciones",async()=>{result.dispatch=await readPages<Dispatch>("commercial_dispatch_state",check);});
      read("Solicitudes de agenda",async()=>{const response=await loadSchedulingRequests();if(response.error)throw new Error();result.backlog=response.orders;});
    }
    if(!home){
      read("Directorio",async()=>{result.directory=await companies();});
      read("Pagadores y usuarias",async()=>{result.links=await readPages<Relationship>("service_work_links",check);});
    }
  }
  if(allowed.includes("bill")&&(!home||home.has("bill")))read("Cuentas",async()=>{
    const own=identity.role==="facilitador_externo";
    result.bills=await CuentasCobroService.getCuentasCobro(own?identity.facilitatorId||identity.id:undefined,true);
  });
  if(allowed.includes("message"))read("Solicitudes de clientes",async()=>{result.messages=await readPages<Inquiry>("list_customer_inquiries",check);});
  if(allowed.includes("project")&&(!home||home.has("project")))read("Proyectos",async()=>{
    let cursor:TechnicalListQuery["cursor"];
    const projects=new Map<string,Supplement["projects"][number]>();
    const seen=new Set<string>();
    do {
      check();
      const page=await loadTechnicalWorkspaces(false,{pageSize:50,cursor});
      check();
      if(page.warning||page.source!=="cloud")warnings.push("Técnica con información local o pendiente");
      for(const row of page.records)if(!projects.has(row.data.core.id))projects.set(row.data.core.id,row.data);
      cursor=page.nextCursor;
      if(cursor&&seen.has(JSON.stringify(cursor)))throw new Error();
      seen.add(JSON.stringify(cursor));
    }while(cursor);
    result.projects=[...projects.values()];
  });
  await Promise.all(tasks);
  check();
  result.partial=warnings.length>0;
  return {result,warnings:[...new Set(warnings)]};
}
