import React, { useEffect, useState } from "react";
import { personalOperationalTasks } from "../lib/personalOperationalTasks";
import type { CuentaCobroFacilitador, FacilitadorConPila } from "../types/enterprise";
import { bogotaDate, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { CuentasCobroService } from "../services/cuentasCobroService";

interface Props {
  identityId: string;
  facilitatorId?: string | null;
  facilitators: FacilitadorConPila[];
  events: LudicaCalendarEvent[];
  onOpenEvent: (event: LudicaCalendarEvent) => void;
  onOpenBilling?: (billId: string) => void;
  onOpenPila?: () => void;
}

export function OperationalHealthSummary({
  identityId, facilitatorId, facilitators, events, onOpenEvent, onOpenBilling, onOpenPila,
}: Props) {
  const showBills = Boolean(onOpenBilling);
  const [bills, setBills] = useState<CuentaCobroFacilitador[]>([]);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!showBills) return;
    let active = true;
    void CuentasCobroService.getCuentasCobro(facilitatorId || identityId)
      .then(rows => { if (active) setBills(rows); })
      .catch(() => { if (active) setBills([]); });
    return () => { active = false; };
  }, [showBills, facilitatorId, identityId]);

  const tasks = personalOperationalTasks({ id: identityId, facilitatorId }, events, facilitators, bills, Date.now());
  const items = tasks.overdue.map(event => ({
    id: event.id, category: "Ejecución atrasada",
    title: event.title,
    detail: "Programada para el " + bogotaDate(new Date(event.start_time)) + " · " + event.company_name_snapshot,
    actionLabel: event.technical_workspace_id ? "Abrir asignación" : "Abrir actividad",
    onAction: () => onOpenEvent(event),
  }));
  if (tasks.missingPila && onOpenPila) {
    items.push({
      id: "pila-personal", category: "Seguridad social", title: "Carga tu soporte de pago",
      detail: "Tu ficha todavía no tiene un soporte de seguridad social adjunto.",
      actionLabel: "Cargar soporte", onAction: onOpenPila,
    });
  }
  if (tasks.billsToCorrect.length && onOpenBilling) {
    items.push({
      id: "cobros-personales", category: "Cobros", title: "Corrige tus cuentas de cobro",
      detail: "Cuentas devueltas o con detalles por completar · " + tasks.billsToCorrect.length,
      actionLabel: "Abrir cuenta por corregir", onAction: () => onOpenBilling(tasks.billsToCorrect[0].id),
    });
  }
  if (items.length === 0) return null;

  return <section className="module-container" aria-labelledby="personal-operational-tasks">
    <div className="work-panel">
      <div className="panel-body">
        <h3 id="personal-operational-tasks">Mis tareas por atender</h3>
        {(expanded ? items : items.slice(0, 4)).map(item => (
          <div key={item.id} className="surface-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "9px 12px", marginBottom: 7 }}>
            <div>
              <small>{item.category} · </small><strong>{item.title}</strong>
              <div className="text-muted">{item.detail}</div>
            </div>
            <button type="button" className="action-btn-outline" onClick={item.onAction}>{item.actionLabel}</button>
          </div>
        ))}
        {items.length > 4 && <button type="button" className="action-btn-outline" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? "Mostrar menos" : "Ver todas mis tareas (" + items.length + ")"}
        </button>}
      </div>
    </div>
  </section>;
}
