import React, { useEffect, useMemo, useState } from "react";
import { canAccessModule, canUseLine, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type { ActiveModule } from "../lib/moduleNavigation";
import type {
  CotizacionGuardadaRecord,
  OrdenLogisticaRecord,
  PaqueteAuditoriaSuraRecord,
} from "../types/enterprise";
import type { BandejaCorreoOperacionesRecord } from "../services/supabaseRepository";
import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { bogotaDate, bogotaTime } from "../services/ludicaCalendarService";
import { linkedServiceVisits, serviceVisitProgress } from "../lib/serviceProgress";
import { loadSchedulingRequests } from "../services/schedulingRequestService";
import { ServiceWarehouseAndBilling } from "./ServiceWarehouseAndBilling";
import { QuotationAcceptances } from "./QuotationAcceptances";

interface Props {
  role: AppRole;
  quotes: CotizacionGuardadaRecord[];
  dispatches: BandejaCorreoOperacionesRecord[];
  events: LudicaCalendarEvent[];
  orders: OrdenLogisticaRecord[];
  auditPackages: PaqueteAuditoriaSuraRecord[];
  onOpenQuote: (quote: CotizacionGuardadaRecord) => void;
  onNavigateModule: (module: ActiveModule) => void;
  onOpenEvent?: (eventId: string | null, requestCode?: string) => void;
  onOpenTechnicalQuote?: (quoteId: string, workspaceId?: string | null, assignmentId?: string | null) => void;
  onOpenLogistics?: (quoteId: string) => void;
}

type StageKey = "COTIZADA" | "DESPACHADA" | "ACEPTADA" | "AGENDADA" | "EJECUTADA" | "AUDITADA";

interface StageInfo {
  key: StageKey;
  label: string;
  done: boolean;
  current: boolean;
}

interface TrackedService {
  quote: CotizacionGuardadaRecord;
  stages: StageInfo[];
  completedCount: number;
  nextActionLabel: string;
  nextModule: ActiveModule;
  logisticsLabel: string | null;
  logisticsDone: boolean;
  isAccepted: boolean;
  linkedEventId: string | null;
  linkedTechnicalWorkspaceId: string | null;
  linkedTechnicalAssignmentId: string | null;
  visits: LudicaCalendarEvent[];
  pendingReason: string;
  nextOwner: string;
}

const STAGE_FILTER_OPTIONS: Array<{ id: "ALL" | StageKey; label: string }> = [
  { id: "ALL", label: "Todos" },
  { id: "DESPACHADA", label: "Por enviar" },
  { id: "ACEPTADA", label: "Por aceptar" },
  { id: "AGENDADA", label: "Por agendar" },
  { id: "EJECUTADA", label: "Por ejecutar" },
  { id: "AUDITADA", label: "Auditados" },
];

export function ServiceLifecycleTracker({
  role,
  quotes,
  dispatches,
  events,
  orders,
  auditPackages,
  onOpenQuote,
  onNavigateModule,
  onOpenEvent,
  onOpenTechnicalQuote,
  onOpenLogistics,
}: Props) {
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<"ALL" | StageKey>("ALL");
  const [expanded, setExpanded] = useState(false);
  const [openServiceId, setOpenServiceId] = useState<string | null>(null);
  const [acceptedCodes, setAcceptedCodes] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadSchedulingRequests().then(result => {
        if (active && !result.error) {
          setAcceptedCodes(new Set(result.orders.filter(row => row.technicalPlanning || (row.quoteId && row.id === "backlog-" + row.consecutivo_siggy)).map(row => row.consecutivo_siggy)));
        }
      }).catch(() => {});
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, []);

  const trackedServices = useMemo<TrackedService[]>(() => {
    const dispatchByCode = new Map<string, BandejaCorreoOperacionesRecord>();
    for (const item of dispatches) {
      if (item.consecutivo_cotizacion) dispatchByCode.set(item.consecutivo_cotizacion, item);
    }

    const orderByCode = new Map<string, OrdenLogisticaRecord>();
    for (const ord of orders) {
      if (ord.cotizacion_codigo) orderByCode.set(ord.cotizacion_codigo, ord);
    }

    const auditByCode = new Map<string, PaqueteAuditoriaSuraRecord>();
    for (const pkg of auditPackages) {
      if (pkg.consecutivo) auditByCode.set(pkg.consecutivo, pkg);
    }

    return quotes
      .filter((q) => canUseLine(role, q.linea_operativa))
      .map((quote) => {
        const code = quote.codigo_consecutivo;
        const dispatch = dispatchByCode.get(code);
        const linkedEvents = linkedServiceVisits(events, quote.id, code);
        const logistics = orderByCode.get(code);
        const audit = auditByCode.get(code);

        const isAuditada = Boolean(audit) || quote.estado === "EJECUTADO_AUDITADO";
        const progress = serviceVisitProgress(linkedEvents, isAuditada);
        const isEjecutada = progress.executed;
        const isAgendada = isEjecutada || linkedEvents.length > 0;
        const isAccepted = acceptedCodes.has(code) ||
          (quote.canal === "PARTICULAR" && dispatch?.estado_aprobacion_cliente === "APROBADO_POR_CLIENTE");
        const isDespachada =
          isAgendada ||
          Boolean(dispatch) || isAccepted ||
          quote.estado === "DESPACHADO";

        const rawStages: Array<{ key: StageKey; label: string; done: boolean }> = [
          { key: "COTIZADA", label: "Cotizada", done: true },
          { key: "DESPACHADA", label: "Enviada", done: isDespachada },
          { key: "ACEPTADA", label: isAccepted ? "Aceptada" : isAgendada ? "Por verificar" : "Aceptación", done: isAccepted },
          { key: "AGENDADA", label: "Agendada", done: isAgendada },
          { key: "EJECUTADA", label: "Ejecutada", done: isEjecutada },
          { key: "AUDITADA", label: "Auditada", done: isAuditada },
        ];

        const firstPendingIndex = rawStages.findIndex((s) => !s.done && !(s.key === "ACEPTADA" && isAgendada));
        const currentIndex = firstPendingIndex === -1 ? rawStages.length - 1 : firstPendingIndex;

        const stages: StageInfo[] = rawStages.map((s, idx) => ({
          ...s,
          current: idx === currentIndex,
        }));

        const completedCount = rawStages.filter((s) => s.done).length;
        const isTechnical = quote.linea_operativa !== "LUDICA_VIVENCIAL";

        let nextActionLabel = "Abrir cotización";
        let nextModule: ActiveModule = "COTIZADOR_TRI_PANEL";
        let nextOwner = "Coordinación de la línea";
        let pendingReason = "Revisa el presupuesto y la versión que se va a enviar.";

        if (!isDespachada) {
          nextActionLabel = "Revisar y enviar";
          nextModule = "COTIZADOR_TRI_PANEL";
        } else if (!isAccepted && !isAgendada) {
          nextActionLabel = "Revisar aceptación";
          nextOwner = quote.canal === "ARL_SURA" ? "Cliente y ARL" : "Cliente";
          pendingReason = "La aceptación completa todavía no está confirmada en el expediente.";
        } else if (!isAgendada) {
          nextActionLabel = isTechnical ? "Abrir Línea B" : "Programar en agenda";
          pendingReason = "Falta confirmar la asignación, el horario y la ubicación de la visita.";
          nextModule = isTechnical && canAccessModule(role, "TECNICA_CONSULTORIA_SST")
            ? "TECNICA_CONSULTORIA_SST"
            : "LUDICA_ESTUDIO_PEDAGOGICO";
        } else if (!isEjecutada) {
          nextActionLabel = "Abrir visita pendiente";
          nextModule = progress.next?.technical_workspace_id && canAccessModule(role, "TECNICA_CONSULTORIA_SST")
            ? "TECNICA_CONSULTORIA_SST" : "LUDICA_ESTUDIO_PEDAGOGICO";
          nextOwner = progress.next?.assigned_worker_name || "Coordinación de la línea";
          pendingReason = `${progress.completed} de ${linkedEvents.length} visitas completadas.`;
        } else if (!isAuditada) {
          nextActionLabel = "Auditar cierre";
          nextModule = "OPERACIONES_PILA_AUDITORIA";
          nextOwner = "Operaciones";
          pendingReason = "Las visitas están completas. Falta la revisión del cierre.";
        } else {
          nextOwner = "Operaciones";
          pendingReason = "El cierre figura auditado. Consulta la trazabilidad de cobros del expediente.";
        }

        const logisticsDone = logistics?.estado_logistica === "ENTREGADO_EN_PLANTA";
        const logisticsLabel = logistics
          ? logisticsDone
            ? "Logística entregada"
            : "Logística en curso"
          : null;

        const primaryEvent = progress.next;
        const techEvent = primaryEvent?.technical_workspace_id ? primaryEvent : linkedEvents.find(ev => ev.technical_workspace_id);

        return {
          quote,
          stages,
          completedCount,
          nextActionLabel,
          nextModule,
          logisticsLabel,
          logisticsDone,
          isAccepted,
          visits: linkedEvents,
          nextOwner,
          pendingReason,
          linkedEventId: primaryEvent?.id ?? null,
          linkedTechnicalWorkspaceId: techEvent?.technical_workspace_id ?? null,
          linkedTechnicalAssignmentId: techEvent?.technical_assignment_id ?? null,
        };
      });
  }, [role, quotes, dispatches, events, orders, auditPackages, acceptedCodes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trackedServices.filter((item) => {
      if (stageFilter !== "ALL") {
        const activeStage = item.stages.find((s) => s.current)?.key;
        if (stageFilter === "AUDITADA") {
          if (!item.stages.find(stage => stage.key === "AUDITADA")?.done) return false;
        } else if (activeStage !== stageFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        item.quote.codigo_consecutivo.toLowerCase().includes(q) ||
        item.quote.empresa_nombre.toLowerCase().includes(q) ||
        item.quote.tematica.toLowerCase().includes(q) ||
        (item.quote.municipio_destino || "").toLowerCase().includes(q)
      );
    });
  }, [trackedServices, query, stageFilter]);

  if (trackedServices.length === 0) return null;

  const visibleRows = expanded ? filtered : filtered.slice(0, 5);

  return (
    <section className="service-lifecycle-panel" aria-label="Trazabilidad de servicios">
      <header className="service-lifecycle-header">
        <div>
          <h2>Seguimiento de servicios</h2>
          <p>Estado de punta a punta desde la cotización hasta la auditoría de cierre.</p>
        </div>
        <div className="service-lifecycle-controls">
          <input
            type="search"
            className="input-clean"
            placeholder="Buscar consecutivo, empresa o temática..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar servicio en seguimiento"
          />
        </div>
      </header>

      <div className="service-lifecycle-filters" role="group" aria-label="Filtrar por etapa">
        {STAGE_FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className="interactive-chip"
            data-active={stageFilter === opt.id}
            onClick={() => setStageFilter(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {visibleRows.length === 0 ? (
        <p className="service-lifecycle-empty">No hay servicios que coincidan con este filtro.</p>
      ) : (
        <ul className="service-lifecycle-list">
          {visibleRows.map((item) => {
            const {
              quote,
              stages,
              nextActionLabel,
              nextModule,
              logisticsLabel,
              logisticsDone,
              linkedEventId,
              linkedTechnicalWorkspaceId,
              linkedTechnicalAssignmentId,
            } = item;
            const openTarget = (targetModule: ActiveModule) => {
              if (targetModule === "COTIZADOR_TRI_PANEL") {
                onOpenQuote(quote);
              } else if (targetModule === "LUDICA_ESTUDIO_PEDAGOGICO" && onOpenEvent) {
                onOpenEvent(linkedEventId, linkedEventId ? undefined : quote.codigo_consecutivo);
              } else if (targetModule === "TECNICA_CONSULTORIA_SST" && onOpenTechnicalQuote) {
                onOpenTechnicalQuote(quote.id, linkedTechnicalWorkspaceId, linkedTechnicalAssignmentId);
              } else if (targetModule === "LOGISTICA_TRANSPORTE" && onOpenLogistics) {
                onOpenLogistics(quote.id);
              } else {
                onNavigateModule(targetModule);
              }
            };
            const openStage = (stageKey: StageKey) => {
              if (stageKey === "COTIZADA" || stageKey === "DESPACHADA" || stageKey === "ACEPTADA") {
                onOpenQuote(quote);
              } else if (stageKey === "AGENDADA" || stageKey === "EJECUTADA") {
                if (linkedEventId && onOpenEvent) {
                  onOpenEvent(linkedEventId);
                } else if (quote.linea_operativa === "TECNICA_HIGIENE" && canAccessModule(role, "TECNICA_CONSULTORIA_SST")) {
                  openTarget("TECNICA_CONSULTORIA_SST");
                } else {
                  openTarget("LUDICA_ESTUDIO_PEDAGOGICO");
                }
              } else if (stageKey === "AUDITADA" && canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
                onNavigateModule("OPERACIONES_PILA_AUDITORIA");
              }
            };
            return (
              <li key={quote.id} className="service-lifecycle-row">
                <div className="service-lifecycle-meta">
                  <div className="service-lifecycle-title">
                    <button
                      type="button"
                      className="service-lifecycle-code"
                      onClick={() => onOpenQuote(quote)}
                      title="Abrir en el cotizador"
                    >
                      {quote.codigo_consecutivo}
                    </button>
                    <strong>{quote.empresa_nombre}</strong>
                    <span className="service-lifecycle-line">
                      {quote.linea_operativa === "MIXTA" ? "Mixta · Recibe Técnica" : quote.linea_operativa === "TECNICA_HIGIENE" ? "Línea B · Técnica" : "Línea A · Lúdica"}
                    </span>
                    {logisticsLabel && (
                      onOpenLogistics && canAccessModule(role, "LOGISTICA_TRANSPORTE") ? (
                        <button
                          type="button"
                          className="service-lifecycle-logistics"
                          data-done={logisticsDone ? "true" : "false"}
                          style={{ cursor: "pointer", border: "none" }}
                          title="Abrir logística de este servicio"
                          onClick={() => onOpenLogistics(quote.id)}
                        >
                          {logisticsLabel} ↗
                        </button>
                      ) : (
                        <span
                          className="service-lifecycle-logistics"
                          data-done={logisticsDone ? "true" : "false"}
                        >
                          {logisticsLabel}
                        </span>
                      )
                    )}
                  </div>
                  <p className="service-lifecycle-topic">
                    {quote.tematica} · {quote.municipio_destino || "Sin municipio"}
                  </p>
                </div>

                <ol className="service-lifecycle-stepper" aria-label={`Etapas de ${quote.codigo_consecutivo}`}>
                  {stages.map((stage) => (
                    <li
                      key={stage.key}
                      data-done={stage.done ? "true" : "false"}
                      data-current={stage.current ? "true" : "false"}
                    >
                      <button
                        type="button"
                        onClick={() => openStage(stage.key)}
                        title={`Ir a ${stage.label.toLowerCase()} de ${quote.codigo_consecutivo}`}
                        style={{
                          all: "unset",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          cursor: "pointer",
                        }}
                      >
                        <span className="service-lifecycle-dot" aria-hidden="true" />
                        <span>{stage.label}</span>
                      </button>
                    </li>
                  ))}
                </ol>

                <div className="service-lifecycle-actions">
                  <p><strong>{item.nextOwner}</strong> · {item.pendingReason}</p>
                  <button type="button" className="action-btn-outline" aria-expanded={openServiceId === quote.id}
                    onClick={() => setOpenServiceId(openServiceId === quote.id ? null : quote.id)}>
                    {openServiceId === quote.id ? "Cerrar expediente" : "Ver expediente"}
                  </button>
                  <button
                    type="button"
                    className="action-btn-outline"
                    disabled={!canAccessModule(role, nextModule)}
                    onClick={() => openTarget(nextModule)}
                  >
                    {nextActionLabel}
                  </button>
                </div>
                {openServiceId === quote.id && <div className="surface-card panel-body" style={{ gridColumn: "1 / -1" }}>
                  <h3>Expediente de {quote.codigo_consecutivo}</h3>
                  <p>{item.isAccepted ? "Aceptación confirmada" : "Aceptación por verificar"} · {logisticsLabel || "Sin despacho vinculado"}</p>
                  <p>Soportes de campo · {quote.acta_asistencia_url ? "Acta registrada" : "Acta pendiente"} · {quote.fotos_campo_urls?.length || 0} foto(s)</p>
                  {canAccessModule(role, "OPERACIONES_PILA_AUDITORIA") && stages.find(stage => stage.key === "DESPACHADA")?.done &&
                    <QuotationAcceptances key={quote.id} code={quote.codigo_consecutivo} requiresArl={quote.canal === "ARL_SURA"} />}
                  {item.visits.length ? <ul>{item.visits.map(visit => <li key={visit.id}>
                    <strong>{visit.title}</strong> · {bogotaDate(new Date(visit.start_time))} · {bogotaTime(visit.start_time)}–{bogotaTime(visit.end_time)} · {visit.assigned_worker_name || "Responsable pendiente"}
                    {visit.technical_workspace_id && canAccessModule(role, "TECNICA_CONSULTORIA_SST")
                      ? <button type="button" className="action-btn-outline" onClick={() => onOpenTechnicalQuote?.(quote.id, visit.technical_workspace_id, visit.technical_assignment_id)}>Abrir en Técnica</button>
                      : canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO") &&
                        <button type="button" className="action-btn-outline" onClick={() => onOpenEvent?.(visit.id)}>Abrir en Agenda</button>}
                  </li>)}</ul> : <p>Sin visitas vinculadas.</p>}
                  {canAccessModule(role, "OPERACIONES_PILA_AUDITORIA") &&
                    <ServiceWarehouseAndBilling key={quote.id} quoteId={quote.id} code={quote.codigo_consecutivo} visits={item.visits} />}
                </div>}
              </li>
            );
          })}
        </ul>
      )}

      {filtered.length > 5 && (
        <div className="service-lifecycle-footer">
          <button
            type="button"
            className="action-btn-outline"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Mostrar menos" : `Ver los ${filtered.length} servicios`}
          </button>
        </div>
      )}
    </section>
  );
}
