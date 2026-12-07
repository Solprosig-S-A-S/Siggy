import React, { useEffect, useMemo, useRef, useState } from "react";
import { canAccessModule, canUseLine, type AppRole } from "../../supabase/functions/_shared/accessControl.ts";
import type { ActiveModule } from "../lib/moduleNavigation";
import type {
  CotizacionGuardadaRecord,
  FacilitadorConPila,
  OrdenLogisticaRecord,
} from "../types/enterprise";
import { bogotaDate, type LudicaCalendarEvent } from "../services/ludicaCalendarService";

interface GlobalQuickSearchProps {
  open: boolean;
  onClose: () => void;
  role: AppRole;
  quotes: CotizacionGuardadaRecord[];
  events: LudicaCalendarEvent[];
  facilitators: FacilitadorConPila[];
  orders: OrdenLogisticaRecord[];
  onNavigateModule: (module: ActiveModule) => void;
  onOpenQuote: (quote: CotizacionGuardadaRecord) => void;
  onOpenEvent: (event: LudicaCalendarEvent) => void;
  onOpenPerson: (person: FacilitadorConPila) => void;
  onOpenLogistics: (order: OrdenLogisticaRecord) => void;
}

const MODULE_SHORTCUTS: Array<{ id: ActiveModule; label: string; group: string; keywords: string }> = [
  { id: "MAPA_PROCESOS", label: "Inicio y Mapa de Procesos", group: "Inicio", keywords: "inicio mapa resumen seguimiento" },
  { id: "COTIZADOR_TRI_PANEL", label: "Cotizador Tri-Panel", group: "Comercial", keywords: "cotizar propuesta pdf presupuesto" },
  { id: "BATCH_MASIVO_SURA", label: "Lotes Masivos ARL SURA", group: "Comercial", keywords: "batch csv masivo sura" },
  { id: "LUDICA_ESTUDIO_PEDAGOGICO", label: "Agenda y Línea A (Lúdica)", group: "Línea A", keywords: "calendario agenda ludica banco dinamicas" },
  { id: "TECNICA_CONSULTORIA_SST", label: "Línea B · Consultoría Técnica", group: "Línea B", keywords: "tecnica pdt gps-for-009 proyectos consultores" },
  { id: "OPERACIONES_PILA_AUDITORIA", label: "Operaciones, PILA y Cuentas de Cobro", group: "Operaciones", keywords: "pila auditoria cuentas cobro pagos facilitadores" },
  { id: "LOGISTICA_TRANSPORTE", label: "Logística, Despachos y Bodega", group: "Logística", keywords: "bodega despachos transporte tarifas sku carrito" },
  { id: "FACILITADOR_PORTAL", label: "Portal del Facilitador", group: "Campo", keywords: "portal facilitador actas evidencias" },
  { id: "DIRECCION_GOBERNANZA_RAG", label: "Gobernanza, IA e Inventario Tech", group: "Dirección", keywords: "rag ia inventario vr tablets custodia" },
  { id: "USUARIOS_ACCESOS", label: "Usuarios y Accesos", group: "Administración", keywords: "usuarios roles permisos fichas cuentas" },
];

export const GlobalQuickSearch: React.FC<GlobalQuickSearchProps> = ({
  open,
  onClose,
  role,
  quotes,
  events,
  facilitators,
  orders,
  onNavigateModule,
  onOpenQuote,
  onOpenEvent,
  onOpenPerson,
  onOpenLogistics,
}) => {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    const modules = MODULE_SHORTCUTS.filter(
      (m) =>
        canAccessModule(role, m.id) &&
        (!q ||
          m.label.toLowerCase().includes(q) ||
          m.group.toLowerCase().includes(q) ||
          m.keywords.includes(q)),
    ).slice(0, q ? 5 : 6);

    const people = facilitators
      .filter(
        (f) =>
          !q ||
          (f.nombre_completo || "").toLowerCase().includes(q) ||
          (f.documento_identidad || "").toLowerCase().includes(q) ||
          (f.especialidad || "").toLowerCase().includes(q) ||
          (f.email || "").toLowerCase().includes(q),
      )
      .slice(0, q ? 6 : 4);

    const matchedQuotes = canAccessModule(role, "COTIZADOR_TRI_PANEL")
      ? quotes
          .filter(
            (c) =>
              canUseLine(role, c.linea_operativa) &&
              (!q ||
                (c.codigo_consecutivo || "").toLowerCase().includes(q) ||
                (c.empresa_nombre || "").toLowerCase().includes(q) ||
                (c.tematica || "").toLowerCase().includes(q) ||
                (c.municipio_destino || "").toLowerCase().includes(q)),
          )
          .slice(0, q ? 6 : 4)
      : [];

    const matchedEvents = canAccessModule(role, "LUDICA_ESTUDIO_PEDAGOGICO")
      ? events
          .filter(
            (ev) =>
              ev.status !== "cancelled" &&
              (!q ||
                (ev.title || "").toLowerCase().includes(q) ||
                (ev.company_name_snapshot || "").toLowerCase().includes(q) ||
                (ev.assigned_worker_name || "").toLowerCase().includes(q) ||
                (ev.consecutivo_siggy || "").toLowerCase().includes(q)),
          )
          .slice(0, q ? 6 : 3)
      : [];

    const matchedOrders = canAccessModule(role, "LOGISTICA_TRANSPORTE")
      ? orders
          .filter(
            (o) =>
              !q ||
              (o.codigo_orden || "").toLowerCase().includes(q) ||
              (o.cotizacion_codigo || "").toLowerCase().includes(q) ||
              (o.empresa_destino || "").toLowerCase().includes(q) ||
              (o.municipio_destino || "").toLowerCase().includes(q),
          )
          .slice(0, q ? 5 : 0)
      : [];

    return { modules, people, matchedQuotes, matchedEvents, matchedOrders };
  }, [role, facilitators, quotes, events, orders, q]);

  if (!open) return null;

  const hasAny =
    results.modules.length +
      results.people.length +
      results.matchedQuotes.length +
      results.matchedEvents.length +
      results.matchedOrders.length >
    0;

  return (
    <div
      className="modal-backdrop-clean"
      role="dialog"
      aria-modal="true"
      aria-label="Búsqueda rápida en SIGGY"
      onClick={onClose}
    >
      <div
        className="modal-surface-clean"
        style={{ maxWidth: 680, width: "94vw", maxHeight: "82vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border-hairline, #e2e8f0)", display: "flex", alignItems: "center", gap: 10 }}>
          <input
            ref={inputRef}
            type="search"
            className="input-clean"
            style={{ flex: 1, fontSize: 14.5, padding: "10px 12px" }}
            placeholder="Buscar empresa, consecutivo, persona, actividad o módulo…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="action-btn-outline" onClick={onClose}>
            Esc
          </button>
        </div>

        <div style={{ overflowY: "auto", padding: "12px 18px 18px", display: "grid", gap: 16 }}>
          {!hasAny && (
            <p className="text-muted" style={{ textAlign: "center", padding: "20px 0", margin: 0 }}>
              No se encontraron resultados para «{query}».
            </p>
          )}

          {results.people.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)", marginBottom: 6 }}>
                Personas · Ver qué lleva cada facilitador / consultor
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {results.people.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="action-btn-outline"
                    style={{ justifyContent: "space-between", textAlign: "left", padding: "8px 12px", width: "100%" }}
                    onClick={() => {
                      onClose();
                      onOpenPerson(f);
                    }}
                  >
                    <span>
                      <strong>{f.nombre_completo}</strong>
                      <span className="text-muted" style={{ marginLeft: 8, fontSize: 12 }}>
                        {f.especialidad || "Sin especialidad"}
                      </span>
                    </span>
                    <span
                      className="status-pill"
                      data-tone={f.verificado_por_operaciones ? "safe" : "danger"}
                      style={{ fontSize: 10.5 }}
                    >
                      {f.verificado_por_operaciones ? "PILA OK" : "PILA Bloq."}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedQuotes.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)", marginBottom: 6 }}>
                Cotizaciones y propuestas
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {results.matchedQuotes.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="action-btn-outline"
                    style={{ justifyContent: "space-between", textAlign: "left", padding: "8px 12px", width: "100%" }}
                    onClick={() => {
                      onClose();
                      onOpenQuote(c);
                    }}
                  >
                    <span>
                      <strong className="mono-code">{c.codigo_consecutivo}</strong> · {c.empresa_nombre}
                      <span className="text-muted" style={{ marginLeft: 6, fontSize: 12 }}>
                        ({c.tematica?.slice(0, 36)})
                      </span>
                    </span>
                    <span style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                      {c.linea_operativa === "TECNICA_HIGIENE" ? "Línea B" : "Línea A"} ↗
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedEvents.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)", marginBottom: 6 }}>
                Agenda (Línea A y Línea B)
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {results.matchedEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className="action-btn-outline"
                    style={{ justifyContent: "space-between", textAlign: "left", padding: "8px 12px", width: "100%" }}
                    onClick={() => {
                      onClose();
                      onOpenEvent(ev);
                    }}
                  >
                    <span>
                      <strong>{ev.title}</strong> · {ev.company_name_snapshot}
                      <span className="text-muted" style={{ marginLeft: 6, fontSize: 12 }}>
                        {ev.assigned_worker_name || "Sin asignar"}
                      </span>
                    </span>
                    <span className="mono-code" style={{ fontSize: 11 }}>
                      {ev.start_time ? bogotaDate(new Date(ev.start_time)) : ""} ↗
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedOrders.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)", marginBottom: 6 }}>
                Despachos y Logística
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {results.matchedOrders.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="action-btn-outline"
                    style={{ justifyContent: "space-between", textAlign: "left", padding: "8px 12px", width: "100%" }}
                    onClick={() => {
                      onClose();
                      onOpenLogistics(o);
                    }}
                  >
                    <span>
                      <strong className="mono-code">{o.codigo_orden}</strong> · {o.empresa_destino} ({o.municipio_destino})
                    </span>
                    <span style={{ fontSize: 11 }}>{o.estado_logistica} ↗</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.modules.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)", marginBottom: 6 }}>
                Ir a módulo
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {results.modules.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="action-btn-outline"
                    style={{ fontSize: 12, padding: "6px 11px" }}
                    onClick={() => {
                      onClose();
                      onNavigateModule(m.id);
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
