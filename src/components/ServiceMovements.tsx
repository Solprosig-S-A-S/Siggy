import React, { useState } from "react";
import { technicalMovementOrderId, technicalMovementWarning } from "../services/technicalWorkflowService";
import type {
  TechnicalCommand,
  TechnicalFinance,
  TechnicalWorkspace,
} from "../services/technicalWorkflowService";
import { SheetDialog } from "./SheetDialog";
import { money } from "./ServiceClients";
import { sheetShortcut, useSheetDraft } from "./useSheetDraft";
import { technicalMonthlyBalance } from "../services/technicalWorkflowService";

const types = {
  expense: "Gasto",
  client_invoice: "Factura al cliente",
  consultant_payment: "Pago a consultor",
  additional_resource: "Recurso adicional",
};
type Props = {
  busy: boolean;
  data: TechnicalWorkspace;
  month: string;
  orderId: string;
  save: (command: TechnicalCommand) => Promise<boolean>;
};

export function ServiceMovements({ busy, data, month, orderId, save }: Props) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const initial={type:"expense" as TechnicalFinance["type"],reference:"",amount:"",date:"",net:"",assignment:"",notes:"",status:"pending"};
  const { draft, change, dirty, undo, redo, travel, warning }=useSheetDraft(
    "movement:"+data.core.id+":"+month+":"+orderId,initial,
    value=>value && Object.keys(initial).every(key=>typeof value[key as keyof typeof initial]==="string") &&
      Object.hasOwn(types,value.type) && ["pending","paid"].includes(value.status),
  );
  const {type}=draft;
  const bind=(key:Exclude<keyof typeof draft,"type">)=>({value:draft[key],
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>change({...draft,[key]:e.target.value})});
  const balance=technicalMonthlyBalance(data).find(r=>r.month===month)?.balance??0;
  const impact=type==="client_invoice" || draft.status!=="paid" ? 0 :
    Number(draft.amount)*(type==="additional_resource"?1:-1);
  const order = data.orders.find((o) => o.id === orderId);
  const orderNames = new Map(data.orders.map(o => [o.id, o.reference]));
  const movements = data.finance.filter((f) => f.month === month)
    .map(f => ({ ...f, orderId: technicalMovementOrderId(data, f), warning: technicalMovementWarning(data, f) }))
    .filter(f => !orderId || f.orderId === orderId);
  const billed = movements.filter((f) => f.type === "client_invoice" && f.status !== "cancelled");
  const outstanding = billed.filter((f) => f.status === "pending").reduce((sum, f) => sum + f.amount, 0);
  const inactiveOrders = new Set(data.orders.filter((row) =>
    row.status === "cancelled" || row.status === "withdrawn").map((row) => row.id));
  const assigned = data.assignments.filter((a) =>
    data.activities.some((act) => act.id === a.activityId && (!orderId || act.orderId === orderId) &&
      (!act.orderId || !inactiveOrders.has(act.orderId))),
  );
  const needsOrder = !order && data.orders.some((o) => o.status === "active");
  const isInvoice = type === "client_invoice";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const read = (key: string) => String(values.get(key) || "").trim();
    const amount = Number(read("amount"));
    const netAmount = read("net") ? Number(read("net")) : null;
    setError("");
    if (!read("date").startsWith(month + "-") || !(amount > 0) || (netAmount != null && netAmount > amount)) {
      setError("Revisa el mes del movimiento, el importe y el valor antes de impuestos.");
      return;
    }
    const item: TechnicalFinance = {
      id: crypto.randomUUID(),
      orderId: orderId || null,
      assignmentId: read("assignment") || null,
      date: read("date"),
      month,
      type,
      reference: read("reference"),
      amount,
      netAmount,
      status: read("status") === "paid" ? "paid" : "pending",
      notes: read("notes"),
    };
    if (await save({ type: "finance", item })) {
      form.reset();
      setCreating(false);
      change(initial,true);
    }
  }
  return (
    <details className="sheet-block" open>
      <summary>
        Movimientos de {order?.reference || "todo el proyecto"} · {month} · por cobrar {money(outstanding)}
      </summary>
      {movements.length > 0 && (
        <div
          className="sheet-scroll sheet-wide-rows"
          tabIndex={0}
          role="region"
          aria-label="Tabla de movimientos"
        >
          <table>
            <thead>
              <tr>
                <th>Referencia</th>
                <th>Fecha</th>
                <th>Orden</th>
                <th>Movimiento</th>
                <th>Importe</th>
                <th>Estado</th>
                <th>Soporte</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((f) => (
                <tr key={f.id}>
                  <td data-label="Referencia">{f.reference}</td>
                  <td data-label="Fecha">{f.date}</td>
                  <td data-label="Orden">
                    {f.orderId ? orderNames.get(f.orderId) : "Proyecto"}
                    {f.warning && <small>{f.warning}</small>}
                  </td>
                  <td data-label="Movimiento">{types[f.type]}</td>
                  <td data-label="Importe">{money(f.amount)}</td>
                  <td data-label="Estado">
                    {f.status === "pending" ? "Pendiente" : f.status === "paid" ? "Pagado" : "Anulado"}
                  </td>
                  <td data-label="Soporte">{f.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {needsOrder ? (
        <p>Elige una orden para registrar sus movimientos.</p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              setError("");
              setCreating(true);
            }}
          >
            + Movimiento
          </button>
          {dirty && <small>Borrador de movimiento en esta pestaña</small>}
          {creating && (
            <SheetDialog
              busy={busy}
              title={"Nuevo movimiento · " + month}
              showError
              onDismiss={() => setCreating(false)}
            >
              <div className="pm-bar">
                <button type="button" disabled={busy||!undo} onClick={()=>travel()}>Deshacer edición</button>
                <button type="button" disabled={busy||!redo} onClick={()=>travel(true)}>Rehacer edición</button>
                {dirty && <button type="button" disabled={busy} onClick={()=>{
                  if(window.confirm("¿Descartar el borrador de este movimiento?"))change(initial,true);
                }}>Descartar borrador de movimiento</button>}
              </div>
              {warning && <p role="alert">{warning}</p>}
              <form className="sheet-fields" onSubmit={submit} onKeyDown={e=>{if(!busy)sheetShortcut(e,travel);}}>
                <label>
                  Movimiento
                  <select value={type} onChange={(e) => change({...draft,type:e.target.value as TechnicalFinance["type"],assignment:"",net:""})}>
                    {Object.entries(types).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Referencia de pago o factura
                  <input required name="reference" maxLength={150} {...bind("reference")} />
                </label>
                <label>
                  Fecha del movimiento
                  <input required name="date" type="date" min={month + "-01"} {...bind("date")} />
                </label>
                <label>
                  Importe total
                  <input required name="amount" type="number" min="0.01" step="0.01" {...bind("amount")} />
                </label>
                {(isInvoice || type === "expense") && (
                  <label>
                    Antes de impuestos
                    <input name="net" type="number" min="0" step="0.01" {...bind("net")} />
                  </label>
                )}
                {type === "consultant_payment" && (
                  <label>
                    Asignación
                    <select required name="assignment" {...bind("assignment")}>
                      <option value="">Elegir consultor y actividad</option>
                      {assigned.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.personName} · {data.activities.find((t) => t.id === a.activityId)?.title} ·{" "}
                          {a.hours} h
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Estado
                  <select name="status" {...bind("status")}>
                    <option value="pending">Pendiente</option>
                    <option value="paid">{isInvoice ? "Cobrada" : "Pagado"}</option>
                  </select>
                </label>
                <label>
                  Soporte o motivo
                  <input name="notes" required {...bind("notes")} />
                </label>
                <strong role="status">Saldo mensual tras registrar · {money(balance+impact)}</strong>
                <button type="submit" disabled={busy}>Registrar movimiento</button>
              </form>
              {error && <p role="alert">{error}</p>}
            </SheetDialog>
          )}
        </>
      )}
    </details>
  );
}
