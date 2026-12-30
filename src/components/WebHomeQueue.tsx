import { WorkspaceIcon } from "./WorkspaceIcon";
import React, { useEffect, useState } from "react";
import { canAccessModule, canManageCalendarCategory, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type { TechnicalNotification } from "../services/technicalWorkflowService";
import type { ActiveModule } from "../lib/moduleNavigation";
import type { FacilitadorConPila, OrdenLogisticaRecord } from "../types/enterprise";

type HomeSection = "PILA_OCR" | "CUENTAS_COBRO";
export type HomeSectionRequest = { section: HomeSection; eventId?: string; billId?: string };
interface Props {
  role: AppRole;
  identityId: string;
  facilitatorId?: string | null;
  facilitators: FacilitadorConPila[];
  orders: OrdenLogisticaRecord[];
  enterpriseLoaded: boolean;
  onOpen: (module: ActiveModule, section?: HomeSection, notification?: TechnicalNotification, billId?: string) => void;
}
type Counts = { scheduling?: number; billing?: number; firstBillId?: string; technical?: number; firstTechnical?: TechnicalNotification };

export function WebHomeQueue({ role, identityId, facilitatorId, facilitators, orders, enterpriseLoaded, onOpen }: Props) {
  const external = role === "facilitador_externo";
  const operations = canAccessModule(role, "OPERACIONES_PILA_AUDITORIA");
  const technical = canAccessModule(role, "TECNICA_CONSULTORIA_SST");
  const [remote, setRemote] = useState<{ counts: Counts; failure: boolean } | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const tasks: Array<Promise<Counts>> = [];
    if (!external) tasks.push(import("../services/schedulingRequestService").then(async ({ loadSchedulingRequests }) => {
      const result = await loadSchedulingRequests();
      if (result.error) throw new Error(result.error);
      return { scheduling: result.orders.filter(row => canManageCalendarCategory(role, row.category)).length };
    }));
    if (operations || external) tasks.push(import("../services/cuentasCobroService").then(async ({ CuentasCobroService }) => {
      const claims = await CuentasCobroService.getCuentasCobro(external ? facilitatorId || identityId : undefined);
      const statuses = external ? ["DEVUELTA", "REQUIERE_DETALLES"] : ["RADICADA", "EN_REVISION"];
      const pending = claims.filter(row => statuses.includes(row.estado));
      return { billing: pending.length, firstBillId: pending[0]?.id };
    }));
    if (technical) tasks.push(import("../services/technicalWorkflowService").then(async ({ loadTechnicalNotifications }) => {
      const { notifications } = await loadTechnicalNotifications();
      const deliverables = notifications.filter(row => !row.read_at && /document|deliver|report|entregable|support/.test(row.kind));
      return { technical: deliverables.length, firstTechnical: deliverables[0] };
    }));
    void Promise.allSettled(tasks).then(outcomes => {
      if (!active) return;
      const counts = Object.assign({}, ...outcomes.flatMap(item => item.status === "fulfilled" ? [item.value] : [])) as Counts;
      setRemote({ counts, failure: outcomes.some(item => item.status === "rejected") });
    });
    return () => { active = false; };
  }, [external, operations, technical, role, identityId, facilitatorId, revision]);

  const cards: Array<{ label: string; count?: number; module: ActiveModule; section?: HomeSection; notification?: TechnicalNotification; billId?: string }> = [];
  if (!external) cards.push({ label: "Solicitudes por agendar", count: remote?.counts.scheduling, module: "LUDICA_ESTUDIO_PEDAGOGICO" });
  if (operations || external) {
    const pila = external ? facilitators.filter(person => person.id === facilitatorId || person.user_id === identityId) : facilitators;
    cards.push({ label: external ? "Soportes de seguridad social por actualizar o validar" : "Soportes de seguridad social por revisar",
      count: enterpriseLoaded ? pila.filter(person => external ? person.bloqueado_para_servicio || !person.verificado_por_operaciones
        : Boolean(person.soporte_pago_url && !person.verificado_por_operaciones)).length : undefined,
      module: external ? "FACILITADOR_PORTAL" : "OPERACIONES_PILA_AUDITORIA", section: "PILA_OCR" });
    cards.push({ label: external ? "Cuentas por corregir" : "Cuentas por revisar", count: remote?.counts.billing,
      module: external ? "FACILITADOR_PORTAL" : "OPERACIONES_PILA_AUDITORIA", section: "CUENTAS_COBRO", billId: remote?.counts.firstBillId });
  }
  if (technical) cards.push({ label: "Avisos de entregables por leer", count: remote?.counts.technical,
    module: "TECNICA_CONSULTORIA_SST", notification: remote?.counts.firstTechnical });
  if (canAccessModule(role, "LOGISTICA_TRANSPORTE")) cards.push({
    label: "Despachos por completar", count: enterpriseLoaded ? orders.filter(order => order.estado_logistica !== "ENTREGADO_EN_PLANTA").length : undefined,
    module: "LOGISTICA_TRANSPORTE",
  });

  return <section className="home-work-queue" aria-label="Pendientes de tu perfil">
    <header><h2>Pendientes de tu perfil</h2>
      <button type="button" className="action-btn-outline" disabled={!remote} onClick={() => { setRemote(null); setRevision(value => value + 1); }}><WorkspaceIcon name="refresh"/>Actualizar</button>
    </header>
    <div className="home-work-queue-grid">{cards.map(card => <button key={card.label} data-pending={card.count != null && card.count > 0} type="button" onClick={() => onOpen(card.module, card.section, card.notification, card.billId)}>
      <span className="queue-icon"><WorkspaceIcon name={card.section==="PILA_OCR"?"proof":card.section==="CUENTAS_COBRO"?"page":
        card.module==="LOGISTICA_TRANSPORTE"?"package":card.module==="TECNICA_CONSULTORIA_SST"?"bell":"calendar"}/></span>
      <span className="queue-label">{card.label}</span>
      <strong>{card.count ?? (remote ? "Sin datos" : "…")}</strong>
    </button>)}</div>
    {remote?.failure && <p role="status">Algunos pendientes todavía no se pudieron consultar.</p>}
  </section>;
}
