import { readPages } from "../services/readPages";
import {resolveStoredFileUrl} from "../services/fileUploadService";
import React, { useEffect, useState } from "react";
import type { CuentaCobroFacilitador, ItemCuentaCobro } from "../types/enterprise";
import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import type { PedidoBodegaRecord } from "../services/pedidosBodegaService";
import { getSupabaseClient } from "../lib/supabase";
import { billingTime } from "../lib/billingTime";

const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
type ServiceClaim = Pick<CuentaCobroFacilitador, "id" | "numero_consecutivo" | "estado" | "items">;

type Evidence={id:string;received_at:string;attendance:string;photos:string[];notes?:string};
function EvidenceHistory({quoteId}:{quoteId:string}){
 const [rows,set]=useState<Evidence[]>([]),[error,say]=useState("");
 useEffect(()=>{
  const db=getSupabaseClient();let active=true;
  if(!db)return;
  void readPages<Evidence>(()=>db.from("field_evidence_versions").select("id,received_at,attendance,photos,notes").eq("quote_id",quoteId).order("received_at",{ascending:false}).order("id"))
    .then(res=>{if(active){if(res.error)say("No se pudo consultar el historial de evidencias.");else set(res.data??[])}})
    .catch(()=>{if(active)say("No se pudo consultar el historial de evidencias.")});
  return ()=>{active=false};
 },[quoteId]);
 async function open(path:string){
  try{
    const url=await resolveStoredFileUrl(path);
    if(!url.startsWith("https://"))throw Error();
    const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.click();
  }catch{say("No se pudo abrir el soporte. Revisa la conexión y tus permisos.")}
 }
 return <>{error&&<p role="alert">{error}</p>}{rows.length>0&&<details>
  <summary>Evidencias de campo · {rows.length} entregas</summary>
  {rows.map(r=><div key={r.id}><p>{new Date(r.received_at).toLocaleString("es-CO",{timeZone:"America/Bogota"})} · {r.notes}</p>
    {[r.attendance,...r.photos].map((path,i)=><button type="button" key={i} onClick={()=>void open(path)}>{i?"Foto "+i:"Ver acta"}</button>)}</div>)}
 </details>}</>
}
export function ServiceWarehouseAndBilling({ quoteId,code, visits }: { quoteId:string;code: string; visits: LudicaCalendarEvent[] }) {
  const [warehouse, setWarehouse] = useState<PedidoBodegaRecord[]>();
  const [claims, setClaims] = useState<ServiceClaim[]>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();
    if (!client) { setLoading(false); return; }
    setLoading(true);
    setWarehouse(undefined);
    setClaims(undefined);
    const ids = visits.map(visit => visit.id);
    const readWarehouse = async () => {
      const base = () => client.from("pedidos_bodega_actividad")
        .select("id,numero_pedido,estado_pedido,total_items_planeados,total_items_despachados,total_items_devueltos")
        .order("creado_en", { ascending: false });
      const responses = await Promise.all([readPages<any>(()=>base().eq("consecutivo_siggy", code).order("id")), ...(ids.length ? [readPages<any>(()=>base().in("event_id", ids).order("id"))] : [])]);
      if (responses.some(response => response.error)) return;
      if (active) setWarehouse([...new Map(responses.flatMap(response => response.data ?? [])
        .map(row => [row.id, row as PedidoBodegaRecord])).values()]);
    };
    const readClaims = async () => {
      const base = () => client.from("cuentas_cobro_facilitadores").select("id,numero_consecutivo,consecutivo,estado,detalles_actividades");
      const responses = await Promise.all([
        readPages<any>(()=>base().contains("detalles_actividades", [{ consecutivo_siggy: code }]).order("id")),
        ...ids.map(id => readPages<any>(()=>base().contains("detalles_actividades", [{ evento_id: id }]).order("id"))),
      ]);
      if (responses.some(response => response.error)) return;
      if (active) setClaims([...new Map(responses.flatMap(response => response.data ?? []).map(row => [row.id, {
        id: row.id, numero_consecutivo: row.numero_consecutivo || row.consecutivo,
        estado: row.estado,
        items: (row.detalles_actividades as ItemCuentaCobro[]).filter(item =>
          item.consecutivo_siggy === code || Boolean(item.evento_id && ids.includes(item.evento_id))),
      }])).values()]);
    };
    void Promise.allSettled([readWarehouse(), readClaims()]).then(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [code, visits]);

  if (loading) return <p role="status">Consultando Bodega y cobros…</p>;
  return <>
    <EvidenceHistory quoteId={quoteId}/>
    <h4>Bodega</h4>
    {!warehouse ? <p>No fue posible consultar los pedidos.</p> : warehouse.length ? <ul>{warehouse.map(order => (
      <li key={order.id}>{order.numero_pedido} · {order.estado_pedido.replaceAll("_", " ")} · {order.total_items_planeados} previstos,
        {" "}{order.total_items_despachados} entregados y {order.total_items_devueltos} devueltos</li>
    ))}</ul> : <p>Sin pedidos vinculados.</p>}
    <h4>Cuentas de cobro</h4>
    {!claims ? <p>No fue posible consultar las cuentas.</p> : claims.length ? <ul>{claims.map(claim => (
      <li key={claim.id}>{claim.numero_consecutivo} · {claim.estado.replaceAll("_", " ")}
        <ul>{claim.items.map((item,index) => <li key={item.id||item.technical_execution_id||item.evento_id||index}>{item.actividad_titulo} · {billingTime(item)} · {money.format(item.tarifa_hora)}/hora · {money.format(item.subtotal)}</li>)}</ul>
      </li>
    ))}</ul> : <p>Sin cuentas vinculadas.</p>}
  </>;
}
