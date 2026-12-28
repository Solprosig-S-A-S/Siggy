import React,{useRef,useState} from "react";
import {cop,localDay,type Item} from "../services/workCenter";
import {settlementRows,type Change,type Settlement} from "../services/serviceSettlement";
import {ServiceAudit} from "./ServiceAudit";
import {SettlementComparison} from "./SettlementComparison";
import {recovery} from "../services/operationalLinks";
import {recordMovement} from "../services/workCenterSources";

const format=(amount:number|null)=>amount===null?"—":cop(amount);
export function ServiceClosings({quotes,see}:{quotes:Item[];see:(q:Item)=>void}){
  const [filter,setFilter]=useState("all");
  const [query,search]=useState("");
  const all=quotes.filter(q=>q.settlement);
  if(!all.length)return null;
  const matching=all.filter(q=>{
    const s=q.settlement!;
    return (filter==="all"||(filter==="pending"?s.profit===null:filter==="loss"?s.profit!=null&&s.profit<0:s.profit!=null))
      && [q.title,q.code,q.subtitle].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  const providers=new Map<string,{paid:number;returned:number;pending:number;count:number}>();
  for(const q of matching){
    const c=q.settlement?.comparison;
    if(!c?.provider||!c.revision)continue;
    const key=(c.line==="LUDICA_VIVENCIAL"?"Lúdica":"Técnica")+" · "+c.provider.trim().toUpperCase();
    const row=providers.get(key)??{count:0,paid:0,returned:0,pending:0};
    row.count++;
    for(const v of Object.values(recovery(c.items))){
      row.paid+=v.paid;row.returned+=v.returned;row.pending+=v.pending;
    }
    providers.set(key,row);
  }
  return <section className="wc-card wc-closings">
    <h3>Cierre por servicio</h3>
    <p>Acumulado de cada cotización aceptada, desde su inicio. Abre un servicio para revisar las diferencias o registrar un movimiento.</p>
    <div className="wc-actions">
      <input type="search" aria-label="Buscar cierre" placeholder="Empresa, servicio o código" value={query} onChange={e=>search(e.target.value)}/>
      <select aria-label="Estado del cierre" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">Todos los cierres</option><option value="pending">Pendientes</option>
        <option value="done">Conciliados</option><option value="loss">Con pérdida</option>
      </select>
      <small>{matching.length} de {all.length} servicios</small>
    </div>
    {providers.size>0&&<details className="op-links"><summary>Transporte y hospedaje por línea y ARL</summary>
      {[...providers].map(([key,v])=><p key={key}><b>{key}</b> · {v.count} servicios · Pagado {cop(v.paid)} · Devuelto {cop(v.returned)} · Por recuperar {cop(v.pending)} · Neto {cop(v.paid-v.returned)}</p>)}
    </details>}
    <table><thead><tr><th>Servicio</th><th>Aceptado</th><th>Facturado</th><th>Cobrado</th><th>Pagado</th><th>Utilidad operativa</th><th>Estado</th></tr></thead>
      <tbody>{matching.map(q=>{
        const s=q.settlement!;
        return <tr key={q.id}><td><button onClick={()=>see(q)}>{q.code} · {q.title}</button><br/>{q.subtitle}</td>
          <td>{cop(q.amount)}</td><td>{cop(s.invoiced)}</td><td>{cop(s.collected)}</td><td>{cop(s.paid)}</td>
          <td>{format(s.profit)}</td><td>{s.blockers.length?s.blockers.length+" pendientes":"Conciliado"}</td></tr>;
      })}</tbody>
    </table>
    {!matching.length&&<p>Sin coincidencias.</p>}
  </section>;
}

export function ServiceSettlement({id,data:s,refresh,loading}:{id:string;data:Settlement;refresh:()=>void;loading:boolean}){
  const [action,choose]=useState<Change["action"]>("invoice");
  const [saving,wait]=useState(false);
  const [error,warn]=useState("");
  const [notice,tell]=useState("");
  const [entry,select]=useState("");
  const amountInput=useRef<HTMLInputElement>(null);
  const submitting=useRef(false);
  const creating=action==="invoice"||action==="expense";
  const cancel=action==="cancel";
  const options=s.active.filter(m=>cancel||m.paid<m.amount);
  const selected=options.find(m=>String(m.entry)===entry);
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(submitting.current||loading)return;
    const form=e.currentTarget,fields=new FormData(form);
    const reference=String(fields.get("reference")).trim();
    const change:Change={action,reference,day:String(fields.get("day"))};
    warn("");tell("");
    if(!reference||(!creating&&!selected)){warn("Revisa el documento y la referencia.");return;}
    if(!cancel)change.amount=Number(fields.get("amount"));
    if(creating){
      change.net=Number(fields.get("net"));
      if(change.net>change.amount!){warn("El neto supera el valor bruto.");return;}
      if(s.documents.some(d=>d.kind===(action==="invoice"?"Factura":"Gasto")&&d.reference.trim().toLowerCase()===reference.toLowerCase())){
        warn("La referencia ya está registrada. Revisa los movimientos del servicio.");return;
      }
    }else change.entry=selected!.entry;
    if(cancel&&!window.confirm("¿Anular "+selected!.reference+" y excluir todos sus abonos del cierre? El historial se conservará."))return;
    submitting.current=true;wait(true);
    try{
      await recordMovement(id,s.revision,change);
      form.reset();select("");tell("Movimiento registrado. Consulta el historial actualizado.");refresh();
    }catch(err){warn(err instanceof Error?err.message:"No se pudo confirmar el movimiento.");}
    finally{wait(false);submitting.current=false;}
  }
  return <section className="wc-settlement">
    <SettlementComparison s={s} id={id} refresh={refresh}/>
    <h4>Cierre del servicio · {s.profit==null?"Pendiente":"Conciliado"}</h4>
    <div className="wc-close-values">
      {settlementRows(s).map(([name,amount])=><div key={name}><small>{name}</small><b>{format(amount)}</b></div>)}
      <div><small>Margen operativo</small><b>{s.margin==null?"—":s.margin.toLocaleString("es-CO")+" %"}</b></div>
    </div>
    <small>La caja resta los pagos de los cobros brutos. La utilidad resta de la facturación neta los gastos netos, honorarios, transporte y otros viáticos registrados. Los valores son parciales mientras haya pendientes.</small>
    {s.checks.map(({title,issues})=><details key={title} open>
      <summary>{title} · {issues.length} por revisar</summary>
      <ul>{issues.map(b=><li key={b}>{b}</li>)}</ul>
    </details>)}
    <ServiceAudit key={id+":"+s.revision+":"+s.comparison?.revision} id={id}/>
    <details><summary>Facturas y gastos ({s.documents.length})</summary>
      {s.documents.map((d,i)=><p key={i}><b>{d.kind} · {d.reference}</b><br/>{d.origin} · {cop(d.amount)} · Saldo {cop(d.amount-d.paid)}</p>)}
    </details>
    <details><summary>Registrar factura, gasto o abono</summary>
      <p>Registra aquí solo conceptos que falten en Técnica y en las cuentas de cobro. Las facturas y gastos comienzan pendientes. Para registrar un pago total o parcial, selecciona el documento e indica el comprobante. SIGGY no realiza transferencias.</p>
      <form onSubmit={submit}>
        <fieldset disabled={loading||saving}>
          <label>Movimiento<select aria-label="Movimiento" value={action} onChange={e=>{choose(e.target.value as Change["action"]);select("");warn("");tell("");}}>
            <option value="invoice">Factura al cliente</option><option value="expense">Gasto adicional</option>
            <option value="payment">Cobro o pago total o parcial</option><option value="cancel">Anular documento</option>
          </select></label>
          <div key={action}>
            {!creating&&<label>Documento complementario<select aria-label="Documento complementario" required value={entry} onChange={e=>{
              select(e.target.value);
              if(amountInput.current)amountInput.current.value="";
              const proof=e.target.form?.elements.namedItem("reference") as HTMLInputElement|null;
              if(proof)proof.value="";
            }}>
              <option value="">{options.length?"Selecciona el documento":"Sin documentos disponibles"}</option>
              {options.map(m=><option key={m.entry} value={m.entry}>{m.kind==="invoice"?"Factura":"Gasto"} · {m.reference} · Saldo {cop(m.amount-m.paid)}</option>)}
            </select></label>}
            <label>Fecha del movimiento<input type="date" name="day" min={selected?.day} max={localDay()} defaultValue={localDay()} required/></label>
            <label>{cancel?"Motivo de anulación":creating?"Referencia del documento":"Comprobante del abono"}<input name="reference" required minLength={cancel?5:1} maxLength={creating?100:180}/></label>
            {!cancel&&<label>{creating?"Valor bruto COP":selected?.kind==="expense"?"Pago realizado COP":"Cobro recibido COP"}
              <input ref={amountInput} type="number" name="amount" step="0.01" min="0.01" max={selected?Number((selected.amount-selected.paid).toFixed(2)):undefined} required/></label>}
            {action==="payment"&&selected&&<button type="button" onClick={()=>{
              if(amountInput.current)amountInput.current.value=(selected.amount-selected.paid).toFixed(2);
            }}>Usar saldo completo</button>}
            {creating&&<label>Valor antes de impuestos COP<input type="number" name="net" step="0.01" min="0" required/></label>}
          </div>
          <button className="wc-main" disabled={saving||loading||(!creating&&!selected)}>{saving?"Guardando…":cancel?"Anular documento":"Guardar movimiento"}</button>
        </fieldset>
      </form>
      {error&&<p role="alert">{error}</p>}<div role="status">{notice}</div>
    </details>
    <details><summary>Historial complementario ({s.history.length})</summary>
      {s.history.map(m=><p key={m.revision}>{m.day} · {m.reference} · {m.cancelled?"Anulación · "+m.detail:m.revision===m.entry?"Registro · "+cop(m.amount):m.detail+" · Abonado en total "+cop(m.paid)}</p>)}
    </details>
  </section>;
}
