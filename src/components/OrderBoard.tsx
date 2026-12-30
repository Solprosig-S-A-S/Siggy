import {OrderFocus} from "./OrderFocus";
﻿import React,{useState} from "react";
import {WorkspaceIcon} from "./WorkspaceIcon";
import {BoardCard,type Card} from "./OrderCard";
import {BoardData} from "./OrderWorkspace";
import "../styles/order-board.css";

export interface OperatorOrder {
  id:string; origin:string; reference:string; company:string; title:string;
  summary:string; render:()=>React.ReactNode;
}
function SelectedOrder({order}:{order:OperatorOrder}){
 const [card,set]=useState<Card>();
 return <BoardCard.Provider value={set}><BoardData.Provider value={card}>
   <OrderFocus source={order.origin} reference={order.reference} company={order.company}
     service={order.title} status={order.summary}/>{order.render()}
 </BoardData.Provider></BoardCard.Provider>
}
export function OrderBoard({orders,actions,preferred,loading=false}:{
  orders:OperatorOrder[]; actions:React.ReactNode; preferred?:string; loading?:boolean;
}){
  const [filter,search]=useState("");
  const [selected,select]=useState(preferred);
  const [wide,expand]=useState(false);
  const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const matches=orders.filter(o=>normalize([o.origin,o.reference,o.company,o.title].join(" ")).includes(normalize(filter.trim())));
  const order=matches.find(o=>o.id===selected)??matches[0];
  return <section className="operator-orders" aria-label="Órdenes y asignaciones">
    <header><h2><WorkspaceIcon name="tasks"/> Órdenes y asignaciones</h2>{actions}<button className="action-btn-outline" type="button" aria-expanded={!wide} onClick={()=>expand(!wide)}><WorkspaceIcon name={wide?"shrink":"expand"}/> {wide?"Mostrar órdenes":"Ampliar área"}</button></header>
    <div className={wide&&order?"operator-grid wide-order":"operator-grid"}>
      <div><h3>Selecciona una orden</h3>
        <input type="search" aria-label="Buscar orden" placeholder="Empresa, número o servicio" value={filter} onChange={e=>search(e.target.value)}/>
        <div className="operator-list">{matches.map(o=><button type="button" key={o.id} onClick={()=>select(o.id)} aria-pressed={order?.id===o.id}>
          <small>{o.origin} · {o.reference}</small><strong>{o.company}</strong><span>{o.title}</span>
        </button>)}</div>
        {!matches.length&&<p>{loading?"Consultando…":filter?"Sin coincidencias.":"Sin órdenes disponibles."}</p>}
      </div>
      <div key={order?.id}><h3>Actividades y equipo</h3>
        {order?<SelectedOrder order={order}/>:
          <p>Las órdenes se registran en Recepción de órdenes, en el menú superior. Selecciona una recibida para añadir actividades y asignar el equipo.</p>}
      </div>
    </div>
  </section>;
}
