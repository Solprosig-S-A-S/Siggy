import React, { useMemo, useState } from "react";
import { canAccessModule, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type { ActiveModule } from "../lib/moduleNavigation";
import type {
  CotizacionGuardadaRecord,
  FacilitadorConPila,
  OrdenLogisticaRecord,
} from "../types/enterprise";
import { bogotaDate, type LudicaCalendarEvent } from "../services/ludicaCalendarService";

interface OperationalAlertsPopoverProps {
  role: AppRole;
  facilitators: FacilitadorConPila[];
  events: LudicaCalendarEvent[];
  orders: OrdenLogisticaRecord[];
  quotes: CotizacionGuardadaRecord[];
  onOpenPila: () => void;
  onOpenLogistics: () => void;
  onOpenAgenda: (requestCode?: string) => void;
  onOpenPerson: (person: FacilitadorConPila) => void;
  onNavigateModule: (module: ActiveModule) => void;
}

export const OperationalAlertsPopover: React.FC<OperationalAlertsPopoverProps> = ({
  role,
  facilitators,
  events,
  orders,
  quotes,
  onOpenPila,
  onOpenLogistics,
  onOpenAgenda,
  onOpenPerson,
  onNavigateModule,
}) => {
  const [open, setOpen] = useState(false);

  const alerts = useMemo(() => {
    const todayStr = bogotaDate();
    const list: Array<{
      id: string;
      tone: "danger" | "warning" | "info";
      title: string;
      detail: string;
      action: () => void;
    }> = [];

    if (canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
      for (const f of facilitators) {
        if (f.verificado_por_operaciones) continue;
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
        if (upcoming.length > 0) {
          list.push({
            id: `pila-${f.id}`,
            tone: "danger",
            title: `${f.nombre_completo} · PILA bloqueada`,
            detail: `Tiene ${upcoming.length} servicio(s) próximo(s) en agenda.`,
            action: () => onOpenPerson(f),
          });
        }
      }
    }

    if (canAccessModule(role, "LOGISTICA_TRANSPORTE")) {
      const pendingOrders = orders.filter((o) => o.estado_logistica !== "ENTREGADO_EN_PLANTA");
      if (pendingOrders.length > 0) {
        list.push({
          id: "log-pending",
          tone: "warning",
          title: `${pendingOrders.length} despacho(s) de logística pendientes`,
          detail: `${pendingOrders[0].empresa_destino} (${pendingOrders[0].municipio_destino})${pendingOrders.length > 1 ? ` y ${pendingOrders.length - 1} más` : ""}`,
          action: onOpenLogistics,
        });
      }
    }

    if (canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO")) {
      const scheduledCodes = new Set(
        events.filter((e) => e.status !== "cancelled" && e.consecutivo_siggy).map((e) => e.consecutivo_siggy!),
      );
      const unscheduled = quotes.filter(
        (q) =>
          (q.estado === "DESPACHADO" || q.estado === "APROBADO_LIDER") &&
          !scheduledCodes.has(q.codigo_consecutivo),
      );
      if (unscheduled.length > 0) {
        list.push({
          id: "quotes-unscheduled",
          tone: "info",
          title: `${unscheduled.length} cotización(es) por programar`,
          detail: `${unscheduled[0].codigo_consecutivo} · ${unscheduled[0].empresa_nombre}`,
          action: () => onOpenAgenda(unscheduled[0].codigo_consecutivo),
        });
      }
    }

    if (canAccessModule(role, "COTIZADOR_TRI_PANEL")) {
      const drafts = quotes.filter((q) => q.estado === "BORRADOR_IA");
      if (drafts.length > 0) {
        list.push({
          id: "draft-quotes",
          tone: "warning",
          title: `${drafts.length} borrador(es) de cotización a medias`,
          detail: `${drafts[0].codigo_consecutivo} · ${drafts[0].empresa_nombre || "Sin empresa"}`,
          action: () => onNavigateModule("COTIZADOR_TRI_PANEL"),
        });
      }
    }

    if (canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
      const missingPilaFiles = facilitators.filter((f) => !f.soporte_pago_url);
      if (missingPilaFiles.length > 0) {
        list.push({
          id: "missing-pila-files",
          tone: "warning",
          title: `${missingPilaFiles.length} facilitador(es) sin soporte PILA cargado`,
          detail: `${missingPilaFiles[0].nombre_completo}${missingPilaFiles.length > 1 ? ` y ${missingPilaFiles.length - 1} más` : ""}`,
          action: onOpenPila,
        });
      }
    }

    if (canAccessModule(role, "USUARIOS_ACCESOS")) {
      const unlinked = facilitators.filter((f) => !f.user_id);
      if (unlinked.length > 0) {
        list.push({
          id: "unlinked-facs",
          tone: "info",
          title: `${unlinked.length} ficha(s) sin cuenta vinculada en Administración`,
          detail: `${unlinked[0].nombre_completo} pendiente de enlace en Usuarios y accesos.`,
          action: () => onNavigateModule("USUARIOS_ACCESOS"),
        });
      }
    }

    if (list.length === 0 && canAccessModule(role, "OPERACIONES_PILA_AUDITORIA")) {
      const blockedCount = facilitators.filter((f) => !f.verificado_por_operaciones).length;
      if (blockedCount > 0) {
        list.push({
          id: "pila-general",
          tone: "info",
          title: `${blockedCount} facilitador(es) sin PILA verificada`,
          detail: "Revisa y habilita planillas en Operaciones.",
          action: onOpenPila,
        });
      }
    }

    return list;
  }, [role, facilitators, events, orders, quotes, onOpenPila, onOpenLogistics, onOpenAgenda, onOpenPerson]);

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className="action-btn-outline"
        style={{
          fontSize: 12,
          padding: "5px 10px",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          whiteSpace: "nowrap",
        }}
        aria-expanded={open}
        aria-label={`Pendientes operativos (${alerts.length})`}
        onClick={() => setOpen((v) => !v)}
      >
        <span>Pendientes</span>
        {alerts.length > 0 && (
          <span
            style={{
              background: alerts.some((a) => a.tone === "danger") ? "#dc2626" : "#0f766e",
              color: "#fff",
              borderRadius: 999,
              fontSize: 10.5,
              fontWeight: 700,
              padding: "1px 6px",
              lineHeight: 1.4,
            }}
          >
            {alerts.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            style={{ position: "fixed", inset: 0, zIndex: 998 }}
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            style={{
              position: "absolute",
              right: 0,
              top: "calc(100% + 6px)",
              width: "min(360px, 90vw)",
              background: "var(--bg-surface, #fff)",
              border: "1px solid var(--border-hairline, #e2e8f0)",
              borderRadius: 12,
              boxShadow: "0 12px 30px rgba(15, 23, 42, 0.16)",
              zIndex: 999,
              padding: 12,
              display: "grid",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 6, borderBottom: "1px solid var(--border-hairline, #e2e8f0)" }}>
              <strong style={{ fontSize: 13 }}>Alertas y pendientes operativos</strong>
              <button type="button" className="action-btn-outline" style={{ fontSize: 11, padding: "2px 7px" }} onClick={() => setOpen(false)}>
                Cerrar
              </button>
            </div>
            {alerts.length === 0 ? (
              <p className="text-muted" style={{ fontSize: 12.5, margin: "8px 0" }}>
                Sin alertas operativas pendientes por ahora.
              </p>
            ) : (
              alerts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    a.action();
                  }}
                  style={{
                    textAlign: "left",
                    padding: "9px 11px",
                    borderRadius: 8,
                    border: "1px solid var(--border-hairline, #e2e8f0)",
                    borderLeft: `3px solid ${a.tone === "danger" ? "#dc2626" : a.tone === "warning" ? "#d97706" : "#0f766e"}`,
                    background: "var(--bg-surface-subtle, #f8fafc)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink-primary, #0f172a)" }}>{a.title}</div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-secondary, #475569)", marginTop: 2 }}>{a.detail}</div>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
