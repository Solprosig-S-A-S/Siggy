import React, { useEffect, useMemo, useState } from "react";
import type {
  CotizacionGuardadaRecord,
  CuentaCobroFacilitador,
  DispositivoTecnologico,
  FacilitadorConPila,
} from "../types/enterprise";
import { bogotaDate, bogotaTime, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { hasCoordinates } from "../../supabase/functions/_shared/location.ts";
import { InventarioTechService } from "../services/inventarioTechService";
import { CuentasCobroService } from "../services/cuentasCobroService";
import {
  computeFacilitatorScorecard,
  FacilitatorScoreService,
  type FacilitatorScoreLogEntry,
  type ScoreEventCategory,
  type ScoreEventType,
} from "../services/facilitatorScoreService";
import { formatCOPCurrency } from "../lib/supabase";

interface PersonWorkloadModalProps {
  person: FacilitadorConPila | null;
  onClose: () => void;
  events: LudicaCalendarEvent[];
  quotes: CotizacionGuardadaRecord[];
  canSeeFinancials: boolean;
  canEvaluate?: boolean;
  actorId?: string | null;
  actorName?: string | null;
  onOpenEvent: (eventId: string) => void;
  onOpenTechnical?: (workspaceId: string, assignmentId: string) => void;
  onOpenQuote?: (quote: CotizacionGuardadaRecord) => void;
  onOpenPila?: () => void;
  onOpenBilling?: () => void;
  onOpenUsers?: () => void;
}

interface FlowCheckItem {
  id: string;
  label: string;
  status: "ok" | "warning" | "missing";
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
}

const EVENT_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente de confirmar",
  confirmed: "Confirmada",
  scheduled: "Programada",
  in_progress: "En ruta",
  on_site: "En sitio",
  completed: "Completada",
  cancelled: "Cancelada",
};

export const PersonWorkloadModal: React.FC<PersonWorkloadModalProps> = ({
  person,
  onClose,
  events,
  quotes,
  canSeeFinancials,
  canEvaluate = false,
  actorId,
  actorName,
  onOpenEvent,
  onOpenTechnical,
  onOpenQuote,
  onOpenPila,
  onOpenBilling,
  onOpenUsers,
}) => {
  const [devices, setDevices] = useState<DispositivoTecnologico[]>([]);
  const [bills, setBills] = useState<CuentaCobroFacilitador[]>([]);
  const [scoreLog, setScoreLog] = useState<FacilitatorScoreLogEntry[]>([]);
  const [activeTab, setActiveTab] = useState<"OPERACION" | "PUNTUACION">("OPERACION");
  const [showEvalForm, setShowEvalForm] = useState(false);
  const [evalType, setEvalType] = useState<ScoreEventType>("POSITIVO");
  const [evalCategory, setEvalCategory] = useState<ScoreEventCategory>("EJECUCION");
  const [evalPoints, setEvalPoints] = useState<number>(5);
  const [evalReason, setEvalReason] = useState<string>("");
  const [savingEval, setSavingEval] = useState(false);
  const [evalError, setEvalError] = useState("");

  useEffect(() => {
    if (!person) return;
    let alive = true;
    const nameLow = (person.nombre_completo || "").trim().toLowerCase();

    void InventarioTechService.getInventarioTecnologico()
      .then((rows) => {
        if (!alive) return;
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

    void CuentasCobroService.getCuentasCobro()
      .then((rows) => {
        if (!alive) return;
        setBills(
          rows.filter(
            (c) =>
              c.facilitador_id === person.id ||
              (nameLow && (c.facilitador_nombre || "").trim().toLowerCase() === nameLow),
          ),
        );
      })
      .catch(() => {});

    void FacilitatorScoreService.getScoreHistory(person.id)
      .then((rows) => {
        if (alive) setScoreLog(rows);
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

  const todayStr = bogotaDate();
  const currentPeriod = todayStr.slice(0, 7);

  const { personEvents, upcomingEvents, overdueEvents, technicalEvents, ludicaEvents, personQuotes } = useMemo(() => {
    if (!person) {
      return {
        personEvents: [] as LudicaCalendarEvent[],
        upcomingEvents: [] as LudicaCalendarEvent[],
        overdueEvents: [] as LudicaCalendarEvent[],
        technicalEvents: [] as LudicaCalendarEvent[],
        ludicaEvents: [] as LudicaCalendarEvent[],
        personQuotes: [] as CotizacionGuardadaRecord[],
      };
    }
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
    const overdue = evs.filter((ev) => {
      const d = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
      return Boolean(d && d < todayStr && ev.status !== "completed");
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
      overdueEvents: overdue,
      technicalEvents: tech,
      ludicaEvents: ludica,
      personQuotes: qs,
    };
  }, [person, events, quotes, todayStr]);

  const flowChecks = useMemo<FlowCheckItem[]>(() => {
    if (!person) return [];
    const items: FlowCheckItem[] = [];

    // 1. Cuenta vinculada (Web + App móvil)
    if (person.user_id) {
      items.push({
        id: "account",
        label: "Cuenta de acceso y app móvil",
        status: "ok",
        detail: "Cuenta vinculada para sincronizar agenda, evidencias y cobros.",
      });
    } else {
      items.push({
        id: "account",
        label: "Cuenta de acceso sin vincular",
        status: "missing",
        detail: "No tiene usuario vinculado: no puede ver visitas ni radicar soportes desde la app móvil.",
        actionLabel: onOpenUsers ? "Vincular en Usuarios ↗" : undefined,
        onAction: onOpenUsers,
      });
    }

    // 2. Seguridad social PILA del período vigente
    const hasPlanilla = Boolean(
      person.numero_planilla_pila &&
        !person.numero_planilla_pila.toUpperCase().startsWith("PENDIENTE"),
    );
    const hasSoporte = Boolean(person.soporte_pago_url);
    const isCurrentPeriod = person.pila_periodo === currentPeriod;
    if (person.verificado_por_operaciones && isCurrentPeriod && hasPlanilla) {
      items.push({
        id: "pila",
        label: `PILA ${currentPeriod} habilitada`,
        status: "ok",
        detail: `Planilla ${person.numero_planilla_pila}${person.arl_afiliada ? ` · ${person.arl_afiliada}` : ""}.`,
      });
    } else {
      const missingParts: string[] = [];
      if (!isCurrentPeriod) missingParts.push(`período ${currentPeriod} sin registrar`);
      if (!hasPlanilla) missingParts.push("número de planilla");
      if (!hasSoporte) missingParts.push("soporte de pago");
      if (!person.verificado_por_operaciones) missingParts.push("verificación de Operaciones");
      items.push({
        id: "pila",
        label: `PILA ${currentPeriod} incompleta o bloqueada`,
        status: upcomingEvents.length > 0 ? "missing" : "warning",
        detail: `Falta: ${missingParts.join(", ")}.${upcomingEvents.length > 0 ? ` Tiene ${upcomingEvents.length} servicio(s) próximo(s).` : ""}`,
        actionLabel: onOpenPila ? "Gestionar PILA ↗" : undefined,
        onAction: onOpenPila,
      });
    }

    // 3. Ficha bancaria, tributaria y seguridad social
    const missingProfile: string[] = [];
    if (!person.banco_nombre) missingProfile.push("Banco");
    if (!person.numero_cuenta_bancaria) missingProfile.push("Número de cuenta");
    if (!person.rut_numero) missingProfile.push("RUT");
    if (!person.eps_nombre && !person.eps_afiliada) missingProfile.push("EPS");
    if (!person.arl_nombre && !person.arl_afiliada) missingProfile.push("ARL");
    if (!person.afp_nombre) missingProfile.push("AFP");
    if (!person.tarifa_hora || person.tarifa_hora <= 0) missingProfile.push("Tarifa/hora");

    if (missingProfile.length === 0) {
      items.push({
        id: "profile",
        label: "Ficha bancaria, tributaria y legal",
        status: "ok",
        detail: `${person.banco_nombre} · RUT ${person.rut_numero} · EPS/ARL/AFP completos.`,
      });
    } else {
      items.push({
        id: "profile",
        label: "Ficha bancaria o legal incompleta",
        status: "warning",
        detail: `Falta diligenciar: ${missingProfile.join(", ")}.`,
        actionLabel: onOpenUsers ? "Completar en Usuarios ↗" : undefined,
        onAction: onOpenUsers,
      });
    }

    // 4. Ejecuciones atrasadas o actividades sin GPS/sin confirmar
    const noGpsCount = upcomingEvents.filter((ev) => !hasCoordinates(ev)).length;
    const pendingConfirmCount = upcomingEvents.filter((ev) => ev.status === "pending").length;
    if (overdueEvents.length > 0) {
      items.push({
        id: "overdue",
        label: `${overdueEvents.length} actividad(es) pasada(s) sin cerrar`,
        status: "missing",
        detail: `Última sin cierre: ${overdueEvents[0].title} (${overdueEvents[0].start_time ? bogotaDate(new Date(overdueEvents[0].start_time)) : "sin fecha"}).`,
        actionLabel: "Abrir actividad ↗",
        onAction: () => onOpenEvent(overdueEvents[0].id),
      });
    } else if (noGpsCount > 0 || pendingConfirmCount > 0) {
      const notes: string[] = [];
      if (pendingConfirmCount > 0) notes.push(`${pendingConfirmCount} sin confirmar`);
      if (noGpsCount > 0) notes.push(`${noGpsCount} sin punto GPS en mapa`);
      items.push({
        id: "agenda-gaps",
        label: "Agenda con datos por completar",
        status: "warning",
        detail: notes.join(" · "),
        actionLabel: upcomingEvents[0] ? "Revisar en Agenda ↗" : undefined,
        onAction: upcomingEvents[0] ? () => onOpenEvent(upcomingEvents[0].id) : undefined,
      });
    } else if (personEvents.length > 0) {
      items.push({
        id: "agenda-ok",
        label: "Agenda al día",
        status: "ok",
        detail: `${upcomingEvents.length} próxima(s) confirmadas con ubicación.`,
      });
    }

    // 5. Cuentas de cobro del mes
    const returnedBills = bills.filter(
      (b) =>
        b.estado === "DEVUELTA" ||
        b.estado === "REQUIERE_DETALLES" ||
        b.estado === "RECHAZADA",
    );
    const pendingBills = bills.filter(
      (b) => b.estado === "RADICADA" || b.estado === "EN_REVISION",
    );
    const completedThisMonth = personEvents.filter(
      (ev) =>
        ev.status === "completed" &&
        ev.start_time &&
        bogotaDate(new Date(ev.start_time)).slice(0, 7) === currentPeriod,
    ).length;
    const hasCurrentPeriodBill = bills.some((b) => b.periodo_mes_anio === currentPeriod);

    if (returnedBills.length > 0) {
      items.push({
        id: "billing-returned",
        label: `${returnedBills.length} cuenta(s) de cobro devuelta(s)`,
        status: "missing",
        detail: "Requiere corrección de soportes u observaciones antes de pago.",
        actionLabel: onOpenBilling ? "Ver cobros ↗" : undefined,
        onAction: onOpenBilling,
      });
    } else if (pendingBills.length > 0) {
      items.push({
        id: "billing-pending",
        label: `${pendingBills.length} cuenta(s) de cobro por aprobar`,
        status: "warning",
        detail: "Pendiente de revisión y aprobación en Operaciones.",
        actionLabel: onOpenBilling ? "Revisar cobros ↗" : undefined,
        onAction: onOpenBilling,
      });
    } else if (completedThisMonth > 0 && !hasCurrentPeriodBill) {
      items.push({
        id: "billing-unbilled",
        label: `Sin cuenta de cobro radicada (${currentPeriod})`,
        status: "warning",
        detail: `Tiene ${completedThisMonth} actividad(es) completada(s) este mes sin radicar cobro.`,
        actionLabel: onOpenBilling ? "Ir a Cuentas de Cobro ↗" : undefined,
        onAction: onOpenBilling,
      });
    } else {
      items.push({
        id: "billing-ok",
        label: "Cuentas de cobro",
        status: "ok",
        detail: bills.length > 0 ? `${bills.length} cuenta(s) registrada(s) sin devoluciones.` : "Sin cobros pendientes por gestionar.",
      });
    }

    // 6. Archivos y soportes sin cargar (actas, fotos de campo, PDF de cobro o PILA)
    const missingFiles: string[] = [];
    if (!person.soporte_pago_url) missingFiles.push("soporte PDF/imagen de PILA");
    const billsWithoutPdf = bills.filter(
      (b) => b.estado !== "BORRADOR" && !b.soporte_cuenta_cobro_url,
    );
    if (billsWithoutPdf.length > 0) {
      missingFiles.push(`${billsWithoutPdf.length} PDF de cuenta de cobro`);
    }
    const quotesMissingEvidence = personQuotes.filter(
      (q) =>
        (q.estado === "DESPACHADO" || q.estado === "EJECUTADO_AUDITADO") &&
        (!q.acta_asistencia_url || !q.fotos_campo_urls?.length),
    );
    if (quotesMissingEvidence.length > 0) {
      missingFiles.push(`${quotesMissingEvidence.length} acta/foto de campo`);
    }
    if (missingFiles.length > 0) {
      items.push({
        id: "missing-files",
        label: "Archivos o soportes sin cargar",
        status: "warning",
        detail: `Pendiente subir: ${missingFiles.join(", ")}.`,
        actionLabel: onOpenPila ? "Gestionar soportes ↗" : undefined,
        onAction: onOpenPila,
      });
    }

    return items;
  }, [person, currentPeriod, upcomingEvents, overdueEvents, personEvents, personQuotes, bills, onOpenUsers, onOpenPila, onOpenBilling, onOpenEvent]);

  const scorecard = useMemo(
    () => (person ? computeFacilitatorScorecard(person, events, bills, scoreLog) : null),
    [person, events, bills, scoreLog],
  );

  useEffect(() => {
    if (!person || !scorecard || !canEvaluate) return;
    if (person.puntuacion_actual === scorecard.score && person.nivel_desempeno === scorecard.level) return;
    void FacilitatorScoreService.persistScoreSnapshot(person.id, scorecard.score, scorecard.level);
  }, [person?.id, scorecard?.score, scorecard?.level, canEvaluate]);

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!person || !evalReason.trim() || savingEval) return;
    setSavingEval(true);
    setEvalError("");
    try {
      const signedPoints =
        evalType === "INCUMPLIMIENTO" || evalType === "NO_CONFORMIDAD"
          ? -Math.abs(evalPoints)
          : evalType === "POSITIVO" || evalType === "SATISFACCION"
            ? Math.abs(evalPoints)
            : evalPoints;
      const saved = await FacilitatorScoreService.addScoreEvent({
        facilitador_id: person.id,
        tipo: evalType,
        categoria: evalCategory,
        puntos: signedPoints,
        motivo: evalReason.trim(),
        registrado_por: actorId ?? null,
        registrado_por_nombre: actorName ?? "Dirección / Operaciones",
      });
      const nextLog = [saved, ...scoreLog];
      setScoreLog(nextLog);
      const nextCard = computeFacilitatorScorecard(person, events, bills, nextLog);
      await FacilitatorScoreService.persistScoreSnapshot(person.id, nextCard.score, nextCard.level);
      setEvalReason("");
      setShowEvalForm(false);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : "No se pudo guardar el registro.");
    } finally {
      setSavingEval(false);
    }
  };

  if (!person || !scorecard) return null;

  const missingCount = flowChecks.filter((c) => c.status === "missing").length;
  const warningCount = flowChecks.filter((c) => c.status === "warning").length;

  const paymentParts: string[] = [];
  if (person.tarifa_hora > 0) paymentParts.push(`Tarifa ${formatCOPCurrency(person.tarifa_hora)}/h`);
  if (person.banco_nombre) {
    paymentParts.push(
      `${person.banco_nombre}${person.tipo_cuenta_bancaria ? ` (${person.tipo_cuenta_bancaria})` : ""}${person.numero_cuenta_bancaria ? ` ${person.numero_cuenta_bancaria}` : ""}`,
    );
  }
  if (person.rut_numero) paymentParts.push(`RUT ${person.rut_numero}`);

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
        style={{ maxWidth: 780, width: "95vw", maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header" style={{ flexShrink: 0 }}>
          <div>
            <span className="panel-step-badge">FICHA OPERATIVA · EQUIPO</span>
            <h3 style={{ margin: "4px 0 2px", fontSize: 17 }}>{person.nombre_completo}</h3>
            <div className="text-muted" style={{ fontSize: 12 }}>
              CC {person.documento_identidad || "—"} · {person.especialidad || "Sin especialidad"}
              {person.telefono ? ` · ${person.telefono}` : ""}
              {person.email ? ` · ${person.email}` : ""}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: "3px 9px",
                borderRadius: 999,
                background: `${scorecard.levelColor}18`,
                color: scorecard.levelColor,
              }}
            >
              {scorecard.score}/100 · {scorecard.levelLabel}
            </span>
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

        <div
          role="tablist"
          aria-label="Secciones de la ficha del facilitador"
          style={{
            display: "flex",
            gap: 8,
            padding: "10px 18px",
            borderBottom: "1px solid var(--border-hairline)",
            background: "var(--bg-surface-subtle)",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "OPERACION"}
            className={activeTab === "OPERACION" ? "action-btn-primary" : "action-btn-outline"}
            style={{ fontSize: 12, padding: "6px 12px" }}
            onClick={() => setActiveTab("OPERACION")}
          >
            Resumen, flujo y pendientes
            {missingCount + warningCount > 0 ? ` (${missingCount + warningCount})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "PUNTUACION"}
            className={activeTab === "PUNTUACION" ? "action-btn-primary" : "action-btn-outline"}
            style={{ fontSize: 12, padding: "6px 12px" }}
            onClick={() => setActiveTab("PUNTUACION")}
          >
            Puntuación, quejas e historial ({scorecard.score}/100)
          </button>
        </div>

        <div className="panel-body" style={{ overflowY: "auto", display: "grid", gap: 16 }}>
          {activeTab === "PUNTUACION" && (
          <div
            style={{
              padding: "14px 16px",
              borderRadius: 12,
              border: `1px solid ${scorecard.levelColor}33`,
              background: `${scorecard.levelColor}0a`,
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)" }}>
                  Puntuación de desempeño SIGGY
                </div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 2 }}>
                  <strong style={{ fontSize: 28, color: scorecard.levelColor, fontVariantNumeric: "tabular-nums" }}>
                    {scorecard.score}
                    <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.7 }}>/100</span>
                  </strong>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      padding: "2px 9px",
                      borderRadius: 999,
                      background: scorecard.levelColor,
                      color: "#fff",
                    }}
                  >
                    {scorecard.levelLabel}
                  </span>
                </div>
              </div>
              {canEvaluate && (
                <button
                  type="button"
                  className="action-btn-primary"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                  onClick={() => setShowEvalForm((v) => !v)}
                >
                  {showEvalForm ? "Cancelar registro" : "+ Registrar mérito o hallazgo"}
                </button>
              )}
            </div>

            <div style={{ height: 7, borderRadius: 999, background: "rgba(15, 23, 42, 0.1)", overflow: "hidden" }}>
              <div
                style={{
                  width: `${scorecard.score}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: scorecard.levelColor,
                  transition: "width 0.3s ease",
                }}
              />
            </div>

            {showEvalForm && canEvaluate && (
              <form
                onSubmit={(e) => void handleSaveEvaluation(e)}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--bg-surface, #fff)",
                  border: "1px solid var(--border-hairline)",
                  display: "grid",
                  gap: 10,
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Tipo de registro</span>
                    <select
                      className="input-clean"
                      value={evalType === "NO_CONFORMIDAD" && evalCategory === "SATISFACCION_CLIENTE" ? "QUEJA_CLIENTE" : evalType}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === "QUEJA_CLIENTE") {
                          setEvalType("NO_CONFORMIDAD");
                          setEvalCategory("SATISFACCION_CLIENTE");
                          setEvalPoints(15);
                          return;
                        }
                        const next = raw as ScoreEventType;
                        setEvalType(next);
                        if (next === "INCUMPLIMIENTO" || next === "NO_CONFORMIDAD") {
                          setEvalPoints(10);
                        } else {
                          setEvalPoints(5);
                        }
                      }}
                    >
                      <option value="POSITIVO">Mérito / Logro (+)</option>
                      <option value="SATISFACCION">Buena evaluación cliente (+)</option>
                      <option value="QUEJA_CLIENTE">Queja de cliente (-15 pts)</option>
                      <option value="INCUMPLIMIENTO">Incumplimiento / No hecho (-)</option>
                      <option value="NO_CONFORMIDAD">Hallazgo / Mal ejecutado (-)</option>
                      <option value="AJUSTE_DIRECCION">Ajuste de Dirección (+/-)</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Área</span>
                    <select
                      className="input-clean"
                      value={evalCategory}
                      onChange={(e) => setEvalCategory(e.target.value as ScoreEventCategory)}
                    >
                      <option value="EJECUCION">Ejecución en campo</option>
                      <option value="EVIDENCIAS">Actas y entregables</option>
                      <option value="PILA">Seguridad social (PILA)</option>
                      <option value="COBRO">Cuentas de cobro</option>
                      <option value="SATISFACCION_CLIENTE">Satisfacción cliente</option>
                      <option value="GESTION">Gestión / Puntualidad</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Puntos</span>
                    <input
                      type="number"
                      className="input-clean"
                      min={evalType === "AJUSTE_DIRECCION" ? -30 : 1}
                      max={30}
                      required
                      value={evalPoints}
                      onChange={(e) => setEvalPoints(Number(e.target.value) || 0)}
                    />
                  </label>
                </div>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                  <span>Motivo específico (queda grabado en el historial)</span>
                  <input
                    type="text"
                    className="input-clean"
                    required
                    minLength={3}
                    maxLength={500}
                    placeholder="Ej. Entregó informe antes del plazo / No cargó acta firmada de la visita"
                    value={evalReason}
                    onChange={(e) => setEvalReason(e.target.value)}
                  />
                </label>
                {evalError && <p role="alert" style={{ margin: 0, fontSize: 12, color: "#b91c1c" }}>{evalError}</p>}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button type="button" className="action-btn-outline" onClick={() => setShowEvalForm(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className="action-btn-primary" disabled={savingEval || evalReason.trim().length < 3}>
                    {savingEval ? "Grabando..." : "Grabar en historial"}
                  </button>
                </div>
              </form>
            )}

            <details style={{ fontSize: 12 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--ink-secondary)" }}>
                Ver cómo se calcula esta puntuación ({scorecard.breakdown.length} factores)
              </summary>
              <div style={{ display: "grid", gap: 5, marginTop: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--ink-secondary)" }}>
                  <span>Base inicial operativa</span>
                  <strong>+{scorecard.basePoints}</strong>
                </div>
                {scorecard.breakdown.map((b, idx) => (
                  <div key={idx} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11.5 }}>
                    <span>
                      <strong>{b.label}</strong> — <span className="text-muted">{b.detail}</span>
                    </span>
                    <strong style={{ color: b.points > 0 ? "#0f766e" : "#b91c1c", whiteSpace: "nowrap" }}>
                      {b.points > 0 ? `+${b.points}` : b.points}
                    </strong>
                  </div>
                ))}
              </div>
            </details>

            {scoreLog.length > 0 && (
              <div style={{ borderTop: "1px solid var(--border-hairline)", paddingTop: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-secondary)", marginBottom: 6 }}>
                  Historial grabado de crecimiento y hallazgos ({scoreLog.length})
                </div>
                <div style={{ display: "grid", gap: 5, maxHeight: 150, overflowY: "auto" }}>
                  {scoreLog.slice(0, 12).map((row) => (
                    <div
                      key={row.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 11.5,
                        padding: "5px 8px",
                        borderRadius: 7,
                        background: "var(--bg-surface, #fff)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      <div>
                        <strong>{row.motivo}</strong>
                        <div className="text-muted" style={{ fontSize: 10.5 }}>
                          {row.creado_en.slice(0, 10)} · {row.categoria}
                          {row.registrado_por_nombre ? ` · por ${row.registrado_por_nombre}` : ""}
                        </div>
                      </div>
                      <strong
                        style={{
                          color: row.puntos >= 0 ? "#0f766e" : "#b91c1c",
                          fontVariantNumeric: "tabular-nums",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {row.puntos >= 0 ? `+${row.puntos}` : row.puntos} pts
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          )}

          {activeTab === "OPERACION" && (
          <>
          {/* KPIs */}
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

          {/* Checklist de pasos del flujo (qué falta / qué ya se cumplió) */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              <h4 style={{ margin: 0, fontSize: 13.5 }}>
                Estado del flujo y pasos pendientes
              </h4>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: missingCount > 0 ? "#b91c1c" : warningCount > 0 ? "#b45309" : "#0f766e" }}>
                {missingCount > 0
                  ? `${missingCount} paso(s) crítico(s) sin completar`
                  : warningCount > 0
                    ? `${warningCount} punto(s) por revisar`
                    : "Todo el flujo al día"}
              </span>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {flowChecks.map((item) => {
                const borderColor =
                  item.status === "missing"
                    ? "rgba(220, 38, 38, 0.32)"
                    : item.status === "warning"
                      ? "rgba(217, 119, 6, 0.35)"
                      : "rgba(15, 118, 110, 0.22)";
                const bg =
                  item.status === "missing"
                    ? "rgba(220, 38, 38, 0.06)"
                    : item.status === "warning"
                      ? "rgba(245, 158, 11, 0.08)"
                      : "rgba(15, 118, 110, 0.045)";
                const badgeColor =
                  item.status === "missing"
                    ? "#b91c1c"
                    : item.status === "warning"
                      ? "#b45309"
                      : "#0f766e";
                const badgeText =
                  item.status === "missing"
                    ? "FALTA"
                    : item.status === "warning"
                      ? "REVISAR"
                      : "OK";
                return (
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
                      border: `1px solid ${borderColor}`,
                      background: bg,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: "1 1 260px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            letterSpacing: "0.04em",
                            padding: "2px 6px",
                            borderRadius: 999,
                            background: badgeColor,
                            color: "#fff",
                          }}
                        >
                          {badgeText}
                        </span>
                        <strong style={{ fontSize: 12.5 }}>{item.label}</strong>
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-secondary, #475569)", marginTop: 3 }}>
                        {item.detail}
                      </div>
                    </div>
                    {item.actionLabel && item.onAction && (
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ fontSize: 11.5, padding: "4px 10px", whiteSpace: "nowrap" }}
                        onClick={() => {
                          onClose();
                          item.onAction!();
                        }}
                      >
                        {item.actionLabel}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Agenda asignada con indicadores específicos por actividad */}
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
                {personEvents.slice(0, 8).map((ev) => {
                  const evDate = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
                  const isOverdue = Boolean(evDate && evDate < todayStr && ev.status !== "completed");
                  const missingGps = !hasCoordinates(ev);
                  return (
                    <div
                      key={ev.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                        padding: "10px 12px",
                        borderRadius: 8,
                        border: `1px solid ${isOverdue ? "rgba(220, 38, 38, 0.35)" : "var(--border-hairline)"}`,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: "1 1 260px" }}>
                        <strong style={{ fontSize: 13 }}>{ev.title}</strong>
                        <div className="text-muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                          {ev.company_name_snapshot} ·{" "}
                          {ev.start_time ? `${evDate} ${bogotaTime(ev.start_time)}` : "Sin fecha"} ·{" "}
                          {ev.technical_workspace_id ? "Línea B (Técnica)" : "Línea A (Lúdica)"}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 5 }}>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 600,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: "var(--bg-surface-subtle)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            {EVENT_STATUS_LABELS[ev.status] || ev.status}
                          </span>
                          {isOverdue && (
                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: "rgba(220, 38, 38, 0.12)", color: "#b91c1c" }}>
                              Sin cerrar ejecución
                            </span>
                          )}
                          {missingGps && (
                            <span style={{ fontSize: 10.5, fontWeight: 600, padding: "2px 7px", borderRadius: 999, background: "rgba(245, 158, 11, 0.14)", color: "#b45309" }}>
                              Falta punto GPS
                            </span>
                          )}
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
                  );
                })}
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

          {/* Datos financieros/pago limpios */}
          {canSeeFinancials && paymentParts.length > 0 && (
            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)", fontSize: 12 }}>
              <strong>Datos de liquidación:</strong> {paymentParts.join(" · ")}
            </div>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
};
