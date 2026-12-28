import React,{useState} from "react";
import "../styles/order-board.css";

export interface OperatorOrder {
  id:string; origin:string; reference:string; company:string; title:string;
  summary:string; render:()=>React.ReactNode;
}
export function OrderBoard({orders,actions,preferred,loading=false}:{
  orders:OperatorOrder[]; actions:React.ReactNode; preferred?:string; loading?:boolean;
}){
  const [filter,search]=useState("");
  const [selected,select]=useState(preferred);
  const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const matches=orders.filter(o=>normalize([o.origin,o.reference,o.company,o.title].join(" ")).includes(normalize(filter.trim())));
  const order=matches.find(o=>o.id===selected)??matches[0];
  return <section className="operator-orders" aria-label="Órdenes y asignaciones">
    <header><h2>Órdenes y asignaciones</h2>{actions}</header>
    <div className="operator-grid">
      <div><h3>Selecciona una orden</h3>
        <input type="search" aria-label="Buscar orden" placeholder="Empresa, número o servicio" value={filter} onChange={e=>search(e.target.value)}/>
        <div className="operator-list">{matches.map(o=><button type="button" key={o.id} onClick={()=>select(o.id)} aria-pressed={order?.id===o.id}>
          <small>{o.origin} · {o.reference}</small><strong>{o.company}</strong><span>{o.title}</span>
        </button>)}</div>
        {!matches.length&&<p>{loading?"Consultando…":filter?"Sin coincidencias.":"Sin órdenes disponibles."}</p>}
      </div>
      <div key={order?.id}><h3>Actividades y equipo</h3>
        {order?<><strong>{order.reference} · {order.company}</strong><p>{order.summary}</p>{order.render()}</>:
          <p>Las órdenes se registran en Recepción de órdenes, en el menú superior. Selecciona una recibida para añadir actividades y asignar el equipo.</p>}
      </div>
    </div>
  </section>;
}
