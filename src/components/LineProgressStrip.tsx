import React, { useMemo } from "react";
import { canAccessModule, canUseLine, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type { ActiveModule } from "../lib/moduleNavigation";
import type {
  CotizacionGuardadaRecord,
  FacilitadorConPila,
  OrdenLogisticaRecord,
} from "../types/enterprise";
import { bogotaDate, type LudicaCalendarEvent } from "../services/ludicaCalendarService";

interface LineProgressStripProps {
  role: AppRole;
  quotes: CotizacionGuardadaRecord[];
  events: LudicaCalendarEvent[];
  facilitators: FacilitadorConPila[];
  orders: OrdenLogisticaRecord[];
  onNavigateModule: (module: ActiveModule) => void;
  onOpenPerson: (person: FacilitadorConPila) => void;
}

export const LineProgressStrip: React.FC<LineProgressStripProps> = ({
  role,
  quotes,
  events,
  facilitators,
  orders,
  onNavigateModule,
  onOpenPerson,
}) => {
  const stats = useMemo(() => {
    const todayStr = bogotaDate();
    const activeEvents = events.filter((e) => e.status !== "cancelled");

    const quotesA = quotes.filter((q) => q.linea_operativa !== "TECNICA_HIGIENE");
    const quotesB = quotes.filter((q) => q.linea_operativa === "TECNICA_HIGIENE");

    const eventsA = activeEvents.filter((e) => !e.technical_workspace_id);
    const eventsB = activeEvents.filter((e) => Boolean(e.technical_workspace_id));

    const upcomingA = eventsA.filter((e) => (e.start_time ? bogotaDate(new Date(e.start_time)) >= todayStr : true));
    const upcomingB = eventsB.filter((e) => (e.start_time ? bogotaDate(new Date(e.start_time)) >= todayStr : true));

    const completedA = eventsA.filter((e) => e.status === "completed").length;
    const completedB = eventsB.filter((e) => e.status === "completed").length;

    const pendingOrders = orders.filter((o) => o.estado_logistica !== "ENTREGADO_EN_PLANTA").length;

    // Equipo con carga activa (servicios próximos o en curso)
    const activeTeam = facilitators
      .map((f) => {
        const nameLow = (f.nombre_completo || "").trim().toLowerCase();
        const upcomingCount = activeEvents.filter((e) => {
          const d = e.start_time ? bogotaDate(new Date(e.start_time)) : "";
          if (d && d < todayStr) return false;
          return (
            e.facilitador_id === f.id ||
            e.assigned_worker_id === f.id ||
            (f.user_id && e.assigned_worker_id === f.user_id) ||
            (nameLow && (e.assigned_worker_name || "").trim().toLowerCase() === nameLow)
          );
        }).length;
        return { person: f, upcomingCount };
      })
      .sort((a, b) => b.upcomingCount - a.upcomingCount)
      .slice(0, 8);

    return {
      lineaA: {
        quotes: quotesA.length,
        upcoming: upcomingA.length,
        completed: completedA,
      },
      lineaB: {
        quotes: quotesB.length,
        upcoming: upcomingB.length,
        completed: completedB,
      },
      pendingOrders,
      activeTeam,
    };
  }, [quotes, events, facilitators, orders]);

  const showA = canUseLine(role, "LUDICA_VIVENCIAL");
  const showB = canUseLine(role, "TECNICA_HIGIENE");

  if (!showA && !showB) return null;

  return (
    <section
      className="module-container"
      aria-label="Resumen por línea operativa y carga del equipo"
      style={{ paddingBottom: 0, display: "grid", gap: 12 }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 12,
        }}
      >
        {showA && (
          <article
            className="work-panel"
            style={{ margin: 0, borderTop: "3px solid #0f766e" }}
          >
            <div className="panel-body" style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <span className="panel-step-badge">LÍNEA A · LÚDICA VIVENCIAL</span>
                  <h3 style={{ margin: "4px 0 0", fontSize: 15 }}>Operación Lúdica Vivencial</h3>
                </div>
                {canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO") && (
                  <button
                    type="button"
                    className="action-btn-outline"
                    style={{ fontSize: 11.5, padding: "5px 10px" }}
                    onClick={() => onNavigateModule("LUDICA_ESTUDIO_PEDAGOGICO")}
                  >
                    Abrir Agenda →
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                  onClick={() => canAccessModule(role, "COTIZADOR_TRI_PANEL") && onNavigateModule("COTIZADOR_TRI_PANEL")}
                >
                  <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Cotizadas</span>
                  <strong style={{ fontSize: 18 }}>{stats.lineaA.quotes}</strong>
                </button>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                  onClick={() => canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO") && onNavigateModule("LUDICA_ESTUDIO_PEDAGOGICO")}
                >
                  <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Próximas</span>
                  <strong style={{ fontSize: 18, color: "#0f766e" }}>{stats.lineaA.upcoming}</strong>
                </button>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                  onClick={() => canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO") && onNavigateModule("LUDICA_ESTUDIO_PEDAGOGICO")}
                >
                  <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Completadas</span>
                  <strong style={{ fontSize: 18 }}>{stats.lineaA.completed}</strong>
                </button>
                {canAccessModule(role, "LOGISTICA_TRANSPORTE") && (
                  <button
                    type="button"
                    className="action-btn-outline"
                    style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                    onClick={() => onNavigateModule("LOGISTICA_TRANSPORTE")}
                  >
                    <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Despachos</span>
                    <strong style={{ fontSize: 18 }}>{stats.pendingOrders}</strong>
                  </button>
                )}
              </div>
            </div>
          </article>
        )}

        {showB && (
          <article
            className="work-panel"
            style={{ margin: 0, borderTop: "3px solid #8b6914" }}
          >
            <div className="panel-body" style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <span className="panel-step-badge">LÍNEA B · CONSULTORÍA TÉCNICA</span>
                  <h3 style={{ margin: "4px 0 0", fontSize: 15 }}>Operación Técnica y Consultoría</h3>
                </div>
                {canAccessModule(role, "TECNICA_CONSULTORIA_SST") && (
                  <button
                    type="button"
                    className="action-btn-outline"
                    style={{ fontSize: 11.5, padding: "5px 10px" }}
                    onClick={() => onNavigateModule("TECNICA_CONSULTORIA_SST")}
                  >
                    Abrir Técnica →
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                  onClick={() => canAccessModule(role, "COTIZADOR_TRI_PANEL") && onNavigateModule("COTIZADOR_TRI_PANEL")}
                >
                  <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Propuestas</span>
                  <strong style={{ fontSize: 18 }}>{stats.lineaB.quotes}</strong>
                </button>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                  onClick={() => canAccessModule(role, "TECNICA_CONSULTORIA_SST") && onNavigateModule("TECNICA_CONSULTORIA_SST")}
                >
                  <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Visitas próx.</span>
                  <strong style={{ fontSize: 18, color: "#8b6914" }}>{stats.lineaB.upcoming}</strong>
                </button>
                <button
                  type="button"
                  className="action-btn-outline"
                  style={{ flex: "1 1 90px", flexDirection: "column", alignItems: "flex-start", padding: "8px 10px" }}
                  onClick={() => canAccessModule(role, "TECNICA_CONSULTORIA_SST") && onNavigateModule("TECNICA_CONSULTORIA_SST")}
                >
                  <span style={{ fontSize: 10.5, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Ejecutadas</span>
                  <strong style={{ fontSize: 18 }}>{stats.lineaB.completed}</strong>
                </button>
              </div>
            </div>
          </article>
        )}
      </div>

      {stats.activeTeam.length > 0 && (
        <div
          className="work-panel"
          style={{ margin: 0, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-secondary)" }}>
            Carga del equipo (Línea A y B):
          </span>
          {stats.activeTeam.map(({ person, upcomingCount }) => (
            <button
              key={person.id}
              type="button"
              className="action-btn-outline"
              style={{
                fontSize: 12,
                padding: "4px 10px",
                borderRadius: 999,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                borderColor: !person.verificado_por_operaciones && upcomingCount > 0 ? "rgba(220, 38, 38, 0.45)" : undefined,
              }}
              onClick={() => onOpenPerson(person)}
              title="Ver agenda, proyectos, equipos y estado PILA de esta persona"
            >
              <span>{person.nombre_completo}</span>
              <strong style={{ fontSize: 11, color: !person.verificado_por_operaciones && upcomingCount > 0 ? "#b91c1c" : "#0f766e" }}>
                {upcomingCount}
              </strong>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
