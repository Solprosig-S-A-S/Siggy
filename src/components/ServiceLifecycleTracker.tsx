import React, { useMemo, useState } from "react";
import { canAccessModule, canUseLine, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type { ActiveModule } from "../lib/moduleNavigation";
import type {
  CotizacionGuardadaRecord,
  OrdenLogisticaRecord,
  PaqueteAuditoriaSuraRecord,
} from "../types/enterprise";
import type { BandejaCorreoOperacionesRecord } from "../services/supabaseRepository";
import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";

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

type StageKey = "COTIZADA" | "DESPACHADA" | "AGENDADA" | "EJECUTADA" | "AUDITADA";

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
}

const STAGE_FILTER_OPTIONS: Array<{ id: "ALL" | StageKey; label: string }> = [
  { id: "ALL", label: "Todos" },
  { id: "COTIZADA", label: "En cotización" },
  { id: "DESPACHADA", label: "Enviados" },
  { id: "AGENDADA", label: "Agendados" },
  { id: "EJECUTADA", label: "Ejecutados" },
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

  const trackedServices = useMemo<TrackedService[]>(() => {
    const dispatchByCode = new Map<string, BandejaCorreoOperacionesRecord>();
    for (const item of dispatches) {
      if (item.consecutivo_cotizacion) dispatchByCode.set(item.consecutivo_cotizacion, item);
    }

    const eventsByCode = new Map<string, LudicaCalendarEvent[]>();
    const eventsByQuoteId = new Map<string, LudicaCalendarEvent[]>();
    for (const ev of events) {
      if (ev.status === "cancelled") continue;
      if (ev.consecutivo_siggy) {
        const list = eventsByCode.get(ev.consecutivo_siggy) || [];
        list.push(ev);
        eventsByCode.set(ev.consecutivo_siggy, list);
      }
      if (ev.cotizacion_id) {
        const list = eventsByQuoteId.get(ev.cotizacion_id) || [];
        list.push(ev);
        eventsByQuoteId.set(ev.cotizacion_id, list);
      }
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
        const linkedEvents = [
          ...(eventsByCode.get(code) || []),
          ...(eventsByQuoteId.get(quote.id) || []),
        ];
        const logistics = orderByCode.get(code);
        const audit = auditByCode.get(code);

        const isAuditada = Boolean(audit) || quote.estado === "EJECUTADO_AUDITADO";
        const isEjecutada =
          isAuditada ||
          linkedEvents.some((ev) => ev.status === "completed") ||
          Boolean(quote.acta_asistencia_url) ||
          Boolean(quote.fotos_campo_urls && quote.fotos_campo_urls.length > 0);
        const isAgendada = isEjecutada || linkedEvents.length > 0;
        const isAccepted = dispatch?.estado_aprobacion_cliente === "APROBADO_POR_CLIENTE";
        const isDespachada =
          isAgendada ||
          Boolean(dispatch) ||
          quote.estado === "DESPACHADO" ||
          quote.estado === "APROBADO_LIDER";

        const rawStages: Array<{ key: StageKey; label: string; done: boolean }> = [
          { key: "COTIZADA", label: "Cotizada", done: true },
          { key: "DESPACHADA", label: isAccepted ? "Aceptada" : "Enviada", done: isDespachada },
          { key: "AGENDADA", label: "Agendada", done: isAgendada },
          { key: "EJECUTADA", label: "Ejecutada", done: isEjecutada },
          { key: "AUDITADA", label: "Auditada", done: isAuditada },
        ];

        const firstPendingIndex = rawStages.findIndex((s) => !s.done);
        const currentIndex = firstPendingIndex === -1 ? rawStages.length - 1 : firstPendingIndex;

        const stages: StageInfo[] = rawStages.map((s, idx) => ({
          ...s,
          current: idx === currentIndex,
        }));

        const completedCount = rawStages.filter((s) => s.done).length;
        const isTechnical = quote.linea_operativa === "TECNICA_HIGIENE";

        let nextActionLabel = "Abrir cotización";
        let nextModule: ActiveModule = "COTIZADOR_TRI_PANEL";

        if (!isDespachada) {
          nextActionLabel = "Revisar y enviar";
          nextModule = "COTIZADOR_TRI_PANEL";
        } else if (!isAgendada) {
          nextActionLabel = isTechnical ? "Abrir Línea B" : "Programar en agenda";
          nextModule = isTechnical && canAccessModule(role, "TECNICA_CONSULTORIA_SST")
            ? "TECNICA_CONSULTORIA_SST"
            : "LUDICA_ESTUDIO_PEDAGOGICO";
        } else if (!isEjecutada) {
          nextActionLabel = "Ver en agenda";
          nextModule = "LUDICA_ESTUDIO_PEDAGOGICO";
        } else if (!isAuditada && canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
          nextActionLabel = "Auditar cierre";
          nextModule = "OPERACIONES_PILA_AUDITORIA";
        }

        const logisticsDone = logistics?.estado_logistica === "ENTREGADO_EN_PLANTA";
        const logisticsLabel = logistics
          ? logisticsDone
            ? "Logística entregada"
            : "Logística en curso"
          : null;

        const primaryEvent = linkedEvents[0] ?? null;
        const techEvent = linkedEvents.find((ev) => ev.technical_workspace_id) ?? null;

        return {
          quote,
          stages,
          completedCount,
          nextActionLabel,
          nextModule,
          logisticsLabel,
          logisticsDone,
          isAccepted,
          linkedEventId: primaryEvent?.id ?? null,
          linkedTechnicalWorkspaceId: techEvent?.technical_workspace_id ?? null,
          linkedTechnicalAssignmentId: techEvent?.technical_assignment_id ?? null,
        };
      });
  }, [role, quotes, dispatches, events, orders, auditPackages]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trackedServices.filter((item) => {
      if (stageFilter !== "ALL") {
        const activeStage = item.stages.find((s) => s.current)?.key;
        if (stageFilter === "AUDITADA") {
          if (item.completedCount < 5) return false;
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
              if (stageKey === "COTIZADA" || stageKey === "DESPACHADA") {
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
                      {quote.linea_operativa === "TECNICA_HIGIENE" ? "Línea B · Técnica" : "Línea A · Lúdica"}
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
                  <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => openTarget(nextModule)}
                  >
                    {nextActionLabel}
                  </button>
                </div>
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
