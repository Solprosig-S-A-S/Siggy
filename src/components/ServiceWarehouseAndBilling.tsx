import React, { useEffect, useState } from "react";
import type { CuentaCobroFacilitador, ItemCuentaCobro } from "../types/enterprise";
import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import type { PedidoBodegaRecord } from "../services/pedidosBodegaService";
import { getSupabaseClient } from "../lib/supabase";
import { billingTime } from "../lib/billingTime";

const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
type ServiceClaim = Pick<CuentaCobroFacilitador, "id" | "numero_consecutivo" | "estado" | "items">;

export function ServiceWarehouseAndBilling({ code, visits }: { code: string; visits: LudicaCalendarEvent[] }) {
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
      const responses = await Promise.all([base().eq("consecutivo_siggy", code), ...(ids.length ? [base().in("event_id", ids)] : [])]);
      if (responses.some(response => response.error)) return;
      if (active) setWarehouse([...new Map(responses.flatMap(response => response.data ?? [])
        .map(row => [row.id, row as PedidoBodegaRecord])).values()]);
    };
    const readClaims = async () => {
      const base = () => client.from("cuentas_cobro_facilitadores").select("id,numero_consecutivo,consecutivo,estado,detalles_actividades");
      const responses = await Promise.all([
        base().contains("detalles_actividades", [{ consecutivo_siggy: code }]),
        ...ids.map(id => base().contains("detalles_actividades", [{ evento_id: id }])),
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
