import React, { useEffect, useMemo, useState } from "react";
import { canAccessModule, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type {
  CotizacionGuardadaRecord,
  CuentaCobroFacilitador,
  FacilitadorConPila,
  OrdenLogisticaRecord,
} from "../types/enterprise";
import { bogotaDate, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { CuentasCobroService } from "../services/cuentasCobroService";
import {
  type FacilitatorScorecard,
  FacilitatorScoreService,
  type FacilitatorScoreLogEntry,
} from "../services/facilitatorScoreService";

interface OperationalHealthSummaryProps {
  role: AppRole;
  facilitators: FacilitadorConPila[];
  events: LudicaCalendarEvent[];
  orders: OrdenLogisticaRecord[];
  quotes: CotizacionGuardadaRecord[];
  onOpenPerson: (person: FacilitadorConPila) => void;
  onOpenEvent: (eventId: string) => void;
  onOpenQuote: (quote: CotizacionGuardadaRecord) => void;
  onOpenBilling: () => void;
  onOpenLogistics: () => void;
  onOpenPila: () => void;
  onOpenUsers?: () => void;
}

interface HealthIssue {
  id: string;
  severity: "critical" | "warning";
  category:
    | "Queja / Hallazgo"
    | "PILA / Riesgo"
    | "Archivo faltante"
    | "Proceso a medias"
    | "Ejecución atrasada"
    | "Cobro devuelto"
    | "Logística";
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
}

export const OperationalHealthSummary: React.FC<OperationalHealthSummaryProps> = ({
  role,
  facilitators,
  events,
  orders,
  quotes,
  onOpenPerson,
  onOpenEvent,
  onOpenQuote,
  onOpenBilling,
  onOpenLogistics,
  onOpenPila,
  onOpenUsers,
}) => {
  const [scoreLogs, setScoreLogs] = useState<FacilitatorScoreLogEntry[]>([]);
  const [bills, setBills] = useState<CuentaCobroFacilitador[]>([]);
  const [scores, setScores] = useState<FacilitatorScorecard[]>([]);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let alive = true;
    const refreshScores = () => {
      void FacilitatorScoreService.getAllScoreHistory()
        .then((rows) => { if (alive) setScoreLogs(rows); })
        .catch(() => {});
      void FacilitatorScoreService.getScores()
        .then((rows) => { if (alive) setScores(rows); })
        .catch(() => { if (alive) setScores([]); });
    };
    refreshScores();
    window.addEventListener("siggy_facilitator_scores_updated", refreshScores);
    void CuentasCobroService.getCuentasCobro()
      .then((rows) => { if (alive) setBills(rows); })
      .catch(() => {});
    return () => { alive = false; window.removeEventListener("siggy_facilitator_scores_updated", refreshScores); };
  }, []);

  const issues = useMemo<HealthIssue[]>(() => {
    const todayStr = bogotaDate();
    const list: HealthIssue[] = [];
    const facById = new Map(facilitators.map((f) => [f.id, f]));

    // 1. Quejas de clientes y hallazgos negativos recientes
    const negativeLogs = scoreLogs
      .filter((l) => l.puntos < 0)
      .slice(0, 6);
    for (const log of negativeLogs) {
      const person = facById.get(log.facilitador_id);
      if (!person) continue;
      const isComplaint =
        log.categoria === "SATISFACCION_CLIENTE" ||
        log.tipo === "NO_CONFORMIDAD";
      list.push({
        id: `log-${log.id}`,
        severity: isComplaint || log.puntos <= -10 ? "critical" : "warning",
        category: "Queja / Hallazgo",
        title: `${person.nombre_completo} (${log.puntos} pts)`,
        detail: `${log.motivo} · ${log.creado_en.slice(0, 10)}`,
        actionLabel: "Ver ficha →",
        onAction: () => onOpenPerson(person),
      });
    }

    // 2. Facilitadores bloqueados por PILA con servicios próximos o en observación (< 60 pts)
    for (const f of facilitators) {
      const card = scores.find(row => row.facilitatorId === f.id);
      const nameLow = (f.nombre_completo || "").trim().toLowerCase();
      const upcoming = events.filter((ev) => {
        if (ev.status === "cancelled") return false;
        const d = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
        if (d && d < todayStr) return false;
        return (
          ev.facilitador_id === f.id ||
          ev.assigned_worker_id === f.id ||
          (f.user_id && ev.assigned_worker_id === f.user_id) ||
          (nameLow && (ev.assigned_worker_name || "").trim().toLowerCase() === nameLow)
        );
      });
      if (!f.verificado_por_operaciones && upcoming.length > 0) {
        list.push({
          id: `pila-risk-${f.id}`,
          severity: "critical",
          category: "PILA / Riesgo",
          title: `${f.nombre_completo} · PILA bloqueada con ${upcoming.length} servicio(s) próximo(s)`,
          detail: `Debe habilitarse antes de campo.${card ? ` Puntuación ${card.score}/100 (${card.levelLabel}).` : ""}`,
          actionLabel: "Revisar ficha →",
          onAction: () => onOpenPerson(f),
        });
      } else if (card && card.score < 60) {
        list.push({
          id: `low-score-${f.id}`,
          severity: "warning",
          category: "PILA / Riesgo",
          title: `${f.nombre_completo} en observación (${card.score}/100)`,
          detail: "Acumula pendientes de cumplimiento o hallazgos negativos.",
          actionLabel: "Ver detalle →",
          onAction: () => onOpenPerson(f),
        });
      }
    }

    // 3. Actividades con fecha pasada sin cerrar ejecución
    if (canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO")) {
      const overdue = events.filter((ev) => {
        if (ev.status === "cancelled" || ev.status === "completed") return false;
        const d = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
        return Boolean(d && d < todayStr);
      });
      for (const ev of overdue.slice(0, 4)) {
        list.push({
          id: `overdue-${ev.id}`,
          severity: "critical",
          category: "Ejecución atrasada",
          title: `${ev.title} · ${ev.company_name_snapshot}`,
          detail: `Programada para ${ev.start_time ? bogotaDate(new Date(ev.start_time)) : "—"} (${ev.assigned_worker_name || "sin responsable"}) y aún sin cerrar.`,
          actionLabel: "Abrir en Agenda →",
          onAction: () => onOpenEvent(ev.id),
        });
      }
    }

    // 4. Cuentas de cobro devueltas o rechazadas
    if (canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
      const returned = bills.filter(
        (b) =>
          b.estado === "DEVUELTA" ||
          b.estado === "REQUIERE_DETALLES" ||
          b.estado === "RECHAZADA",
      );
      if (returned.length > 0) {
        list.push({
          id: "returned-bills",
          severity: "warning",
          category: "Cobro devuelto",
          title: `${returned.length} cuenta(s) de cobro devuelta(s) o con observaciones`,
          detail: `${returned[0].facilitador_nombre} (${returned[0].periodo_mes_anio})${returned.length > 1 ? ` y ${returned.length - 1} más` : ""}.`,
          actionLabel: "Ir a Cobros →",
          onAction: onOpenBilling,
        });
      }
    }

    // 5. Despachos de logística pendientes
    if (canAccessModule(role, "LOGISTICA_TRANSPORTE")) {
      const pendingOrders = orders.filter((o) => o.estado_logistica !== "ENTREGADO_EN_PLANTA");
      if (pendingOrders.length > 0) {
        list.push({
          id: "pending-logistics",
          severity: "warning",
          category: "Logística",
          title: `${pendingOrders.length} despacho(s) pendiente(s) de entrega`,
          detail: `${pendingOrders[0].empresa_destino} · ${pendingOrders[0].municipio_destino} (${pendingOrders[0].estado_logistica}).`,
          actionLabel: "Ver Logística →",
          onAction: onOpenLogistics,
        });
      }
    }

    // 6. Archivos y soportes sin cargar (PILA, actas/fotos de campo, PDF de cobro)
    if (canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
      const facWithoutPilaFile = facilitators.filter((f) => !f.soporte_pago_url);
      if (facWithoutPilaFile.length > 0) {
        list.push({
          id: "missing-pila-files",
          severity: "warning",
          category: "Archivo faltante",
          title: `${facWithoutPilaFile.length} facilitador(es) sin archivo soporte de PILA`,
          detail: `${facWithoutPilaFile[0].nombre_completo}${facWithoutPilaFile.length > 1 ? ` y ${facWithoutPilaFile.length - 1} más` : ""} no tienen PDF/imagen de planilla cargada.`,
          actionLabel: "Cargar en PILA →",
          onAction: onOpenPila,
        });
      }
      const billsMissingPdf = bills.filter(
        (b) => b.estado !== "BORRADOR" && !b.soporte_cuenta_cobro_url,
      );
      if (billsMissingPdf.length > 0) {
        list.push({
          id: "missing-bill-pdf",
          severity: "warning",
          category: "Archivo faltante",
          title: `${billsMissingPdf.length} cuenta(s) de cobro sin soporte PDF`,
          detail: `${billsMissingPdf[0].facilitador_nombre} (${billsMissingPdf[0].periodo_mes_anio}) sin documento PDF adjunto.`,
          actionLabel: "Revisar cobros →",
          onAction: onOpenBilling,
        });
      }
    }
    if (canAccessModule(role, "COTIZADOR_TRI_PANEL")) {
      const quotesMissingEvidence = quotes.filter(
        (q) =>
          (q.estado === "DESPACHADO" || q.estado === "EJECUTADO_AUDITADO") &&
          (!q.acta_asistencia_url || !q.fotos_campo_urls?.length),
      );
      if (quotesMissingEvidence.length > 0) {
        list.push({
          id: "missing-field-evidence",
          severity: "warning",
          category: "Archivo faltante",
          title: `${quotesMissingEvidence.length} servicio(s) sin acta firmada o fotos de campo`,
          detail: `${quotesMissingEvidence[0].codigo_consecutivo} · ${quotesMissingEvidence[0].empresa_nombre}.`,
          actionLabel: "Abrir servicio →",
          onAction: () => onOpenQuote(quotesMissingEvidence[0]),
        });
      }
    }

    // 7. Procesos dejados a medias en Administración / Comercial
    if (canAccessModule(role, "COTIZADOR_TRI_PANEL")) {
      const draftQuotes = quotes.filter((q) => q.estado === "BORRADOR_IA");
      if (draftQuotes.length > 0) {
        list.push({
          id: "half-done-quotes",
          severity: "warning",
          category: "Proceso a medias",
          title: `${draftQuotes.length} cotización(es) dejada(s) en borrador sin enviar`,
          detail: `${draftQuotes[0].codigo_consecutivo} · ${draftQuotes[0].empresa_nombre || "Empresa pendiente"} (${draftQuotes[0].tematica?.slice(0, 32) || "Sin temática"}).`,
          actionLabel: "Retomar borrador →",
          onAction: () => onOpenQuote(draftQuotes[0]),
        });
      }
    }
    if (canAccessModule(role, "USUARIOS_ACCESOS") && onOpenUsers) {
      const unlinkedFacs = facilitators.filter((f) => !f.user_id);
      if (unlinkedFacs.length > 0) {
        list.push({
          id: "half-done-users",
          severity: "warning",
          category: "Proceso a medias",
          title: `${unlinkedFacs.length} ficha(s) de facilitador sin cuenta de acceso vinculada`,
          detail: `${unlinkedFacs[0].nombre_completo}${unlinkedFacs.length > 1 ? ` y ${unlinkedFacs.length - 1} más` : ""} faltan por vincular en Usuarios y accesos.`,
          actionLabel: "Completar en Usuarios →",
          onAction: onOpenUsers,
        });
      }
    }

    return list.sort((a, b) => (a.severity === "critical" && b.severity !== "critical" ? -1 : a.severity !== "critical" && b.severity === "critical" ? 1 : 0));
  }, [role, facilitators, events, orders, quotes, scoreLogs, bills, scores, onOpenPerson, onOpenEvent, onOpenQuote, onOpenBilling, onOpenLogistics, onOpenPila, onOpenUsers]);

  const criticalCount = issues.filter((i) => i.severity === "critical").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  if (issues.length === 0) {
    return (
      <section className="module-container" style={{ paddingBottom: 0 }}>
        <div
          className="work-panel"
          style={{
            margin: 0,
            padding: "11px 16px",
            borderLeft: "4px solid #0f766e",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 600, color: "#0f766e" }}>
            Operación al día · Sin quejas abiertas, bloqueos críticos ni ejecuciones atrasadas.
          </span>
        </div>
      </section>
    );
  }

  const visibleIssues = expanded ? issues : issues.slice(0, 4);

  return (
    <section
      className="module-container"
      aria-label="Resumen de quejas, novedades y bloqueos operativos"
      style={{ paddingBottom: 0 }}
    >
      <div
        className="work-panel"
        style={{
          margin: 0,
          borderLeft: `4px solid ${criticalCount > 0 ? "#dc2626" : "#d97706"}`,
        }}
      >
        <div className="panel-body" style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <span className="panel-step-badge">RADAR DE NOVEDADES Y QUEJAS</span>
              <h3 style={{ margin: "4px 0 0", fontSize: 15 }}>
                Resumen de lo que requiere atención hoy
              </h3>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {criticalCount > 0 && (
                <span style={{ fontSize: 11.5, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "rgba(220, 38, 38, 0.12)", color: "#b91c1c" }}>
                  {criticalCount} crítico{criticalCount === 1 ? "" : "s"}
                </span>
              )}
              {warningCount > 0 && (
                <span style={{ fontSize: 11.5, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "rgba(245, 158, 11, 0.14)", color: "#b45309" }}>
                  {warningCount} en revisión
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gap: 7 }}>
            {visibleIssues.map((item) => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                  padding: "9px 12px",
                  borderRadius: 9,
                  border: `1px solid ${item.severity === "critical" ? "rgba(220, 38, 38, 0.28)" : "rgba(217, 119, 6, 0.28)"}`,
                  background: item.severity === "critical" ? "rgba(220, 38, 38, 0.045)" : "rgba(245, 158, 11, 0.055)",
                }}
              >
                <div style={{ minWidth: 0, flex: "1 1 280px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        textTransform: "uppercase",
                        padding: "2px 7px",
                        borderRadius: 999,
                        background: item.severity === "critical" ? "#dc2626" : "#d97706",
                        color: "#fff",
                      }}
                    >
                      {item.category}
                    </span>
                    <strong style={{ fontSize: 12.5 }}>{item.title}</strong>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-secondary, #475569)", marginTop: 2 }}>
                    {item.detail}
                  </div>
                </div>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ fontSize: 11.5, padding: "4px 10px", whiteSpace: "nowrap" }}
                  onClick={item.onAction}
                >
                  {item.actionLabel}
                </button>
              </div>
            ))}
          </div>

          {issues.length > 4 && (
            <div>
              <button
                type="button"
                className="action-btn-outline"
                style={{ fontSize: 11.5, padding: "4px 10px" }}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? "Mostrar menos" : `Ver todas las novedades (${issues.length})`}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
