import React, { useEffect, useMemo, useState } from "react";
import type {
  CotizacionGuardadaRecord,
  DispositivoTecnologico,
  FacilitadorConPila,
} from "../types/enterprise";
import { bogotaDate, bogotaTime, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { InventarioTechService } from "../services/inventarioTechService";
import { formatCOPCurrency } from "../lib/supabase";

interface PersonWorkloadModalProps {
  person: FacilitadorConPila | null;
  onClose: () => void;
  events: LudicaCalendarEvent[];
  quotes: CotizacionGuardadaRecord[];
  canSeeFinancials: boolean;
  onOpenEvent: (eventId: string) => void;
  onOpenTechnical?: (workspaceId: string, assignmentId: string) => void;
  onOpenQuote?: (quote: CotizacionGuardadaRecord) => void;
  onOpenPila?: () => void;
}

export const PersonWorkloadModal: React.FC<PersonWorkloadModalProps> = ({
  person,
  onClose,
  events,
  quotes,
  canSeeFinancials,
  onOpenEvent,
  onOpenTechnical,
  onOpenQuote,
  onOpenPila,
}) => {
  const [devices, setDevices] = useState<DispositivoTecnologico[]>([]);

  useEffect(() => {
    if (!person) return;
    let alive = true;
    void InventarioTechService.getInventarioTecnologico()
      .then((rows) => {
        if (!alive) return;
        const nameLow = (person.nombre_completo || "").trim().toLowerCase();
        setDevices(
          rows.filter(
            (d) =>
              d.estado_operativo !== "DISPONIBLE" &&
              (d.custodio_actual_id === person.id ||
                (nameLow && (d.custodio_actual_nombre || "").trim().toLowerCase() === nameLow)),
          ),
        );
      })
      .catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [person, onClose]);

  const { personEvents, upcomingEvents, technicalEvents, ludicaEvents, personQuotes } = useMemo(() => {
    if (!person) {
      return {
        personEvents: [] as LudicaCalendarEvent[],
        upcomingEvents: [] as LudicaCalendarEvent[],
        technicalEvents: [] as LudicaCalendarEvent[],
        ludicaEvents: [] as LudicaCalendarEvent[],
        personQuotes: [] as CotizacionGuardadaRecord[],
      };
    }
    const todayStr = bogotaDate();
    const nameLow = (person.nombre_completo || "").trim().toLowerCase();
    const evs = events
      .filter((ev) => {
        if (ev.status === "cancelled") return false;
        return (
          ev.facilitador_id === person.id ||
          ev.assigned_worker_id === person.id ||
          (person.user_id && ev.assigned_worker_id === person.user_id) ||
          (nameLow && (ev.assigned_worker_name || "").trim().toLowerCase() === nameLow)
        );
      })
      .sort((a, b) => (a.start_time || "").localeCompare(b.start_time || ""));

    const upcoming = evs.filter((ev) => {
      const d = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
      return !d || d >= todayStr;
    });
    const tech = evs.filter((ev) => Boolean(ev.technical_workspace_id));
    const ludica = evs.filter((ev) => !ev.technical_workspace_id);

    const qs = quotes.filter(
      (q) =>
        q.facilitador_id === person.id ||
        (nameLow && (q.facilitador_nombre || "").trim().toLowerCase() === nameLow),
    );

    return {
      personEvents: evs,
      upcomingEvents: upcoming,
      technicalEvents: tech,
      ludicaEvents: ludica,
      personQuotes: qs,
    };
  }, [person, events, quotes]);

  if (!person) return null;

  return (
    <div
      className="modal-backdrop-clean"
      role="dialog"
      aria-modal="true"
      aria-label={`Resumen operativo de ${person.nombre_completo}`}
      onClick={onClose}
    >
      <div
        className="modal-surface-clean"
        style={{ maxWidth: 720, width: "95vw", maxHeight: "86vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">FICHA OPERATIVA · EQUIPO</span>
            <h3 style={{ margin: "4px 0 2px", fontSize: 17 }}>{person.nombre_completo}</h3>
            <div className="text-muted" style={{ fontSize: 12 }}>
              CC {person.documento_identidad || "—"} · {person.especialidad || "Sin especialidad"}
              {person.telefono ? ` · ${person.telefono}` : ""}
              {person.email ? ` · ${person.email}` : ""}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              className="status-pill"
              data-tone={person.verificado_por_operaciones ? "safe" : "danger"}
            >
              {person.verificado_por_operaciones ? "PILA Habilitado" : "PILA Bloqueado"}
            </span>
            <button type="button" className="action-btn-outline" onClick={onClose}>
              Cerrar
            </button>
          </div>
        </div>

        <div className="panel-body" style={{ overflowY: "auto", display: "grid", gap: 16 }}>
          {/* Resumen KPI de la persona */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: 10 }}>
            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)" }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Próximos servicios</div>
              <strong style={{ fontSize: 20 }}>{upcomingEvents.length}</strong>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)" }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Línea A · Lúdica</div>
              <strong style={{ fontSize: 20 }}>{ludicaEvents.length}</strong>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)" }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Línea B · Técnica</div>
              <strong style={{ fontSize: 20 }}>{technicalEvents.length}</strong>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)" }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Equipos en custodia</div>
              <strong style={{ fontSize: 20 }}>{devices.length}</strong>
            </div>
          </div>

          {/* Alerta PILA si está bloqueado y tiene agenda */}
          {!person.verificado_por_operaciones && upcomingEvents.length > 0 && (
            <div style={{ padding: "10px 14px", borderRadius: 10, background: "rgba(220, 38, 38, 0.08)", border: "1px solid rgba(220, 38, 38, 0.25)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, color: "#991b1b", fontWeight: 600 }}>
                Tiene {upcomingEvents.length} servicio(s) próximo(s) pero su PILA ({person.pila_periodo || "sin período"}) está bloqueada.
              </span>
              {onOpenPila && (
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => {
                    onClose();
                    onOpenPila();
                  }}
                >
                  Revisar PILA ↗
                </button>
              )}
            </div>
          )}

          {/* Agenda asignada */}
          <div>
            <h4 style={{ margin: "0 0 8px", fontSize: 13.5 }}>
              Actividades en Agenda ({personEvents.length})
            </h4>
            {personEvents.length === 0 ? (
              <p className="text-muted" style={{ fontSize: 12.5, margin: 0 }}>
                Sin actividades agendadas actualmente.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {personEvents.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                      padding: "9px 12px",
                      borderRadius: 8,
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 13 }}>{ev.title}</strong>
                      <div className="text-muted" style={{ fontSize: 11.5 }}>
                        {ev.company_name_snapshot} ·{" "}
                        {ev.start_time ? `${bogotaDate(new Date(ev.start_time))} ${bogotaTime(ev.start_time)}` : "Sin fecha"} ·{" "}
                        {ev.technical_workspace_id ? "Línea B (Técnica)" : "Línea A (Lúdica)"}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ fontSize: 11.5, padding: "4px 9px" }}
                        onClick={() => {
                          onClose();
                          onOpenEvent(ev.id);
                        }}
                      >
                        Ver en Agenda →
                      </button>
                      {ev.technical_workspace_id && ev.technical_assignment_id && onOpenTechnical && (
                        <button
                          type="button"
                          className="action-btn-outline"
                          style={{ fontSize: 11.5, padding: "4px 9px" }}
                          onClick={() => {
                            onClose();
                            onOpenTechnical(ev.technical_workspace_id!, ev.technical_assignment_id!);
                          }}
                        >
                          Ver en Técnica →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Equipos en custodia */}
          {devices.length > 0 && (
            <div>
              <h4 style={{ margin: "0 0 8px", fontSize: 13.5 }}>
                Equipos tecnológicos en custodia ({devices.length})
              </h4>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {devices.map((d) => (
                  <span
                    key={d.id}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border-hairline)",
                      fontSize: 12,
                      background: "var(--bg-surface-subtle)",
                    }}
                  >
                    <strong>{d.codigo_activo}</strong> · {d.nombre_dispositivo} ({d.nivel_bateria_pct}% bat.)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Cotizaciones asignadas */}
          {personQuotes.length > 0 && onOpenQuote && (
            <div>
              <h4 style={{ margin: "0 0 8px", fontSize: 13.5 }}>
                Propuestas vinculadas ({personQuotes.length})
              </h4>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {personQuotes.slice(0, 6).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="action-btn-outline"
                    style={{ fontSize: 11.5, padding: "5px 10px" }}
                    onClick={() => {
                      onClose();
                      onOpenQuote(q);
                    }}
                  >
                    {q.codigo_consecutivo} · {q.empresa_nombre} ↗
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Datos financieros/pago si el rol tiene permiso */}
          {canSeeFinancials && (person.tarifa_hora > 0 || person.banco_nombre || person.rut_numero) && (
            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)", fontSize: 12 }}>
              <strong>Datos de liquidación:</strong>{" "}
              {person.tarifa_hora > 0 && <span>Tarifa {formatCOPCurrency(person.tarifa_hora)}/h · </span>}
              {person.banco_nombre && <span>{person.banco_nombre} ({person.tipo_cuenta_bancaria || "Cuenta"}) {person.numero_cuenta_bancaria || ""} · </span>}
              {person.rut_numero && <span>RUT {person.rut_numero}</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
