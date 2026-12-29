import { experienceMinutes } from "../../lib/activityDuration";
import type { TechnicalPlanningStep } from "../../services/technicalWorkflowService";
import React, { useEffect, useMemo, useState } from "react";
import { appStorage } from "../../lib/accountStorage";
import { BANCO_RAG_SEED } from "../../data/catalogSeed";
import { ZONAS_TRANSPORTE_SEED, type DinamicaRagItem, type ZonaTransporte } from "../../types/enterprise";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import { CoordinateLocationPicker } from "../CoordinateLocationPicker";
import { hasCoordinates } from "../../../supabase/functions/_shared/location";
import { TechnicalExportMenu } from "./TechnicalExportMenu";
import { TechnicalPriorInformationEditor } from "./TechnicalPriorInformationEditor";
import { Gps009OfferEditor } from "./Gps009OfferEditor";
import { getBrief, money as moneyWithCents } from "../ServiceClients";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { formatCOPCurrency, isLiveSupabaseConfigured } from "../../lib/supabase";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  technicalAllocationHours,
  technicalSummary,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalActivity,
  TechnicalActor,
  TechnicalAssignment,
  TechnicalCommand,
  TechnicalDirectoryPerson,
  TechnicalDocument,
  TechnicalExecution,
  TechnicalPeriod,
  TechnicalWorkspace,
} from "../../services/technicalWorkflowService";
import {
  buildOfficialDocumentTemplateContent,
  calculateGpsFor009FinancialControl,
  authorizedBudget,
  gps009Months,
  gps009Inputs,
  gps009Distribution, gps009Share, travelBudget, firstActivityFromQuote,
  type AuthorizedBudget,
  calculateGpsFor009ProfileTariff,
  defaultTemplateForDocumentType,
  GPS_FOR_003_PDT_TEMPLATES,
  GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS,

} from "../../services/technicalOfficialFormats";
import {
  exportTechnicalActivityManagementGps011,
  exportTechnicalFinancialControlGps009,
  exportTechnicalPdtCronogramaGps003,
} from "../../services/technicalExportService";
import { today, TECHNICAL_LABELS } from "./forms/formModel";
import type { TechnicalFormKind } from "./forms/formModel";

const money = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "Por registrar"
    : formatCOPCurrency(value);

export function Gps009PeriodInlineRow({
  period,
  data,
  manage,
  finance,
  busy,
  onCommand,
  onEditModal,
}: {
  period: TechnicalPeriod;
  data: TechnicalWorkspace;
  manage: boolean;
  finance: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  onEditModal: () => void;
}) {
  const [authorizedAmount, setAuthorizedAmount] = useState<string>(
    period.authorizedAmount === null ? "" : String(period.authorizedAmount),
  );
  const [reserveAmount, setReserveAmount] = useState<string>(
    String(period.reserveAmount || 0),
  );
  const [fixedCosts, setFixedCosts] = useState<string>(
    String(period.fixedCosts || 0),
  );
  const [approved, setApproved] = useState<boolean>(period.approved);
  const [notes, setNotes] = useState<string>(period.notes || "");
  const [rowErr, setRowErr] = useState<string>("");

  const assignments = data.assignments.filter((item) =>
    data.activities.some(
      (activity) =>
        activity.id === item.activityId && activity.month === period.month,
    ),
  );
  const planned = assignments.reduce(
    (sum, item) =>
      sum + technicalAllocationHours(data, item) * (item.hourlyPay ?? 0),
    0,
  );
  const plannedHoursMonth = assignments.reduce(
    (sum, item) => sum + technicalAllocationHours(data, item),
    0,
  );
  const executedHoursMonth = assignments.reduce((sum, item) => {
    const execs = data.executions.filter(
      (ex) => ex.assignmentId === item.id && ex.outcome !== "cancelled" && ex.review !== "returned",
    );
    return (
      sum +
      execs.reduce(
        (s, ex) =>
          s +
          ex.actualHours,
        0,
      )
    );
  }, 0);
  const recognizedPayMonth = assignments.reduce((sum, item) => {
    const execs = data.executions.filter(
      (ex) =>
        ex.assignmentId === item.id &&
        ex.review === "approved" &&
        ex.outcome !== "cancelled",
    );
    return (
      sum +
      execs.reduce(
        (s, ex) => s + (ex.recognizedHours ?? 0) * (item.hourlyPay ?? 0),
        0,
      )
    );
  }, 0);
  const numAuth =
    authorizedAmount.trim() === "" ? null : Number(authorizedAmount);
  const numRes = Number(reserveAmount) || 0;
  const numFix = Number(fixedCosts) || 0;
  const totalCommitted = planned + numFix + numRes;
  const canEditRow = manage && (!period.approved || finance);

  const saveInline = async () => {
    setRowErr("");
    try {
      await onCommand({
        type: "period",
        item: {
          ...period,
          authorizedAmount: numAuth,
          reserveAmount: numRes,
          fixedCosts: numFix,
          approved: finance ? approved : period.approved,
          notes,
        },
      });
    } catch (e) {
      setRowErr(e instanceof Error ? e.message : "No se pudo guardar el mes.");
    }
  };

  const plannedRemaining = numAuth === null ? null : numAuth - totalCommitted;
  const executedRemaining =
    numAuth === null ? null : numAuth - recognizedPayMonth - numFix - numRes;
  const committedPct =
    numAuth && numAuth > 0
      ? Math.min(100, Math.round((totalCommitted / numAuth) * 100))
      : 0;

  return (
    <article className="technical-surface technical-period-card">
      <header className="technical-period-header">
        <div>
          <small>Período mensual · Control GPS-FOR-009</small>
          <h3>{period.month}</h3>
        </div>
        <div className="technical-period-header-meta">
          {numAuth !== null && numAuth > 0 && (
            <span className="technical-period-usage">
              {committedPct}% comprometido
            </span>
          )}
          <span
            className={`technical-status is-${period.approved ? "approved" : "draft"}`}
          >
            {period.approved ? "Autorizado" : "Borrador"}
          </span>
        </div>
      </header>

      {numAuth !== null && numAuth > 0 && (
        <div
          className="technical-period-progress"
          title={`Comprometido ${money(totalCommitted)} de ${money(numAuth)} (${committedPct}%)`}
        >
          <div
            className={`technical-period-progress-fill${
              plannedRemaining !== null && plannedRemaining < 0
                ? " is-over"
                : ""
            }`}
            style={{ width: `${committedPct}%` }}
          />
        </div>
      )}

      <div className="technical-period-inputs">
        <div className="technical-period-inputs-row">
          <label>
            <span>Recurso del mes (COP)</span>
            <input
              type="number"
              min={0}
              disabled={busy || !canEditRow}
              value={authorizedAmount}
              onChange={(e) => setAuthorizedAmount(e.target.value)}
            />
          </label>
          <label>
            <span>Reserva Imprevisto (COP)</span>
            <input
              type="number"
              min={0}
              disabled={busy || !canEditRow}
              value={reserveAmount}
              onChange={(e) => setReserveAmount(e.target.value)}
            />
          </label>
          <label>
            <span>Costos fijos / otros (COP)</span>
            <input
              type="number"
              min={0}
              disabled={busy || !canEditRow || !!period.expenseLines}
              value={fixedCosts}
              onChange={(e) => setFixedCosts(e.target.value)}
            />
            {period.expenseLines && <small>Modifica las partidas en Presupuesto y cobros.</small>}
          </label>
        </div>
        <label className="technical-period-notes-field">
          <span>Notas del período</span>
          <input
            type="text"
            disabled={busy || !canEditRow}
            value={notes}
            placeholder="Observaciones del presupuesto o ajustes del mes..."
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
      </div>

      <div className="technical-period-kpis">
        <div className="technical-period-kpi">
          <small>Asignado a consultores</small>
          <strong>{money(planned)}</strong>
          <span className="technical-kpi-sub">{plannedHoursMonth} h planificadas</span>
        </div>
        <div className="technical-period-kpi">
          <small>Horas ejec. / pend.</small>
          <strong>
            {executedHoursMonth} h / {Math.max(0, plannedHoursMonth - executedHoursMonth)} h
          </strong>
          <span className="technical-kpi-sub">Ejecutadas vs. pendientes</span>
        </div>
        <div className="technical-period-kpi">
          <small>Devengado aprobado</small>
          <strong>{money(recognizedPayMonth)}</strong>
          <span className="technical-kpi-sub">Reconocido en revisión</span>
        </div>
        <div
          className={`technical-period-kpi${
            plannedRemaining !== null
              ? plannedRemaining < 0
                ? " is-danger"
                : " is-positive"
              : ""
          }`}
        >
          <small>Disponible (planificado)</small>
          <strong>
            {plannedRemaining === null ? "Pendiente" : money(plannedRemaining)}
          </strong>
          <span className="technical-kpi-sub">Tras reserva, fijos y asign.</span>
        </div>
        <div
          className={`technical-period-kpi${
            executedRemaining !== null
              ? executedRemaining < 0
                ? " is-danger"
                : " is-positive"
              : ""
          }`}
        >
          <small>Disponible (ejecutado)</small>
          <strong>
            {executedRemaining === null ? "Pendiente" : money(executedRemaining)}
          </strong>
          <span className="technical-kpi-sub">Tras reserva, fijos y honorarios aprobados</span>
        </div>
      </div>

      {canEditRow && (
        <div className="technical-period-footer">
          <div>
            {finance && (
              <label className="technical-check technical-check-pill">
                <input
                  type="checkbox"
                  checked={approved}
                  disabled={busy}
                  onChange={(e) => setApproved(e.target.checked)}
                />
                Autorizado por Dirección / Operaciones
              </label>
            )}
          </div>
          <div className="technical-period-footer-actions">
            <button type="button" disabled={busy} onClick={onEditModal}>
              Formulario completo
            </button>
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy}
              onClick={() => void saveInline()}
            >
              Guardar mes en línea
            </button>
          </div>
        </div>
      )}
      {rowErr && (
        <p role="alert" className="technical-error">
          {rowErr}
        </p>
      )}
    </article>
  );
}

type ControlProps = {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  exportOnly?: boolean;
};

export function Gps009BudgetGeneratorBar(props: ControlProps) {
  const { actor, data } = props;
  if (!canManageTechnicalFinance(actor)) {
    return props.exportOnly ? null : (
      <section className="technical-surface">
        <h3>Alcance y oferta del proyecto</h3>
        <Gps009OfferEditor key={data.core.id} {...props} />
      </section>
    );
  }
  return <BudgetSource key={[actor.id, actor.role, data.core.id].join(":")} {...props} />;
}

function BudgetSource(props: ControlProps) {
  const { data } = props;
  const [pass, setPass] = useState<AuthorizedBudget | null>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const connected = technicalSimulation || isLiveSupabaseConfigured();
  useEffect(() => {
    let active = true;
    const reload = () => {
      setPass(undefined);
      setError("");
      setRevision((current) => current + 1);
    };
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail === data.core.id) reload();
    };
    window.addEventListener("siggy:brief-approved", changed);
    if (!connected) setPass(null);
    else getBrief("", data.core.id).then(authorizedBudget).then((result) => {
      if (active) setPass(result);
    }).catch((e) => {
      if (active) setError(e instanceof Error ? e.message : "No se pudo consultar el pase comercial.");
    });
    return () => {
      active = false;
      window.removeEventListener("siggy:brief-approved", changed);
    };
  }, [connected, data.core.id, revision]);

  if (error) return <div role="alert">{error} <button type="button" onClick={() => {
    setError("");
    setRevision((current) => current + 1);
  }}>Reintentar consulta del 009</button></div>;
  if (pass === undefined) return <p role="status">Consultando el pase comercial para el 009…</p>;
  if (props.exportOnly) return (
    <TechnicalExportMenu label="Exportar Control Financiero (GPS-FOR-009 V002)"
      onExport={(format) => exportTechnicalFinancialControlGps009(data, undefined, format, pass)} />
  );
  return <BudgetEditor {...props} pass={pass} />;
}

function BudgetEditor({ data, actor, busy, onCommand, pass }: ControlProps & { pass: AuthorizedBudget | null }) {
  const summary = technicalSummary(data);
  const projectMonths = gps009Months(data.core);
  const initial = gps009Inputs(data, summary, pass);
  const [draft, setDraft] = useState(initial);
  const update = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));
  const control = gps009Inputs(data, summary, pass, draft);
  const { valorAntesIva, aplicaIva19, retencionPct, utilidadPct, gastoAdminPct, imprevistoPct,
    numeroMeses, horasMesOperativa, horasAdministrativasMes: horasAdminMes, suveniresComisiones } = control;
  const quotedVat = data.projectData?.quotationPricing?.ivaPct;
  const [showSheetsPanel, setShowSheetsPanel] = useState<boolean>(false);
  const [activeSheetTab, setActiveSheetTab] = useState<
    "matrix" | "tariffs" | "offer_viaticos"
  >("matrix");
  const [customTariffBase, setCustomTariffBase] = useState<number>(58100);
  const [viaticoTransporteQty, setViaticoTransporteQty] = useState<number>(0);
  const [viaticoAlimentacionQty, setViaticoAlimentacionQty] = useState<number>(0);
  const [viaticoTrasladoHrs, setViaticoTrasladoHrs] = useState<number>(0);
  const [viaticoHospedajeNights, setViaticoHospedajeNights] = useState<number>(0);
  const [travelMonth, setTravelMonth] = useState("");
  const [selectedZonaId, setSelectedZonaId] = useState<string>("");
  const zonasTransporte = useMemo<ZonaTransporte[]>(() => {
    try {
      const raw = appStorage.getItem("siggy_v45_zonas_transporte");
      if (raw) {
        const parsed = JSON.parse(raw) as ZonaTransporte[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return ZONAS_TRANSPORTE_SEED;
  }, [showSheetsPanel]);
  const selectedZona = zonasTransporte.find((z) => z.id === selectedZonaId) ?? null;
  const standardTravel = selectedZonaId === "gps009";
  const tarifaTransporteUnit = selectedZona
    ? Number(selectedZona.tarifa_base_transporte) + Number(selectedZona.peajes_estimados)
    : standardTravel ? 90000 : null;
  const tarifaAlimentacionUnit = selectedZona
    ? selectedZona.viaticos_alimentacion
    : standardTravel ? 55000 : null;
  const [travelRate, setTravelRate] = useState("");
  const [nightRate, setNightRate] = useState("");
  const [msg, setMsg] = useState<string>("");
  const [err, setErr] = useState<string>("");

  const savedControl = JSON.stringify(data.projectData?.control);
  useEffect(() => {
    setDraft(gps009Inputs(data, technicalSummary(data), pass));
  }, [savedControl, pass]);

  const manage = canManageTechnical(actor) && data.state !== "closed";
  const model = calculateGpsFor009FinancialControl(control, pass, quotedVat);
  const monthlyHours = Number(horasMesOperativa.toFixed(4));
  const invalid = !Number.isInteger(numeroMeses) || numeroMeses < 1 || numeroMeses > projectMonths.length
    ? "Revisa el número de meses dentro de la vigencia del proyecto."
    : valorAntesIva <= 0 || horasMesOperativa <= 0
      ? "Completa la base del contrato y las horas operativas."
      : retencionPct < 0 || retencionPct > 100 || utilidadPct < 0 || gastoAdminPct < 0 ||
        utilidadPct + gastoAdminPct > 100 || imprevistoPct < 0 || imprevistoPct > 100
        ? "Revisa los porcentajes. La suma de utilidad y administración no puede superar el 100 %."
        : model.valorImprevisto + model.suveniresComisiones > model.recursoIntervencion + 0.00001
          ? "Los imprevistos y las comisiones superan el recurso disponible." : "";

  const travelPeriod = data.periods.find((p) => p.month === travelMonth) ?? data.periods[0];
  const customProfileCalc = calculateGpsFor009ProfileTariff(
    "PERSONALIZADO",
    customTariffBase,
    11.8,
    20,
    25,
  );
  const totalViaticosSimulado = travelBudget([
    { quantity: viaticoTransporteQty, rate: tarifaTransporteUnit },
    { quantity: viaticoAlimentacionQty, rate: tarifaAlimentacionUnit },
    { quantity: viaticoTrasladoHrs, rate: travelRate ? Number(travelRate) : null, fractional: true },
    { quantity: viaticoHospedajeNights, rate: nightRate ? Number(nightRate) : null },
  ]);

  // Build Cross-Tab Matrix: Consultor x Mes (PERIODO / GASTO) from GPS-FOR-009 client sheets (Cols C14-C24)
  const matrixMonths =
    data.periods.length > 0
      ? data.periods.map((p) => p.month)
      : projectMonths.slice(0, numeroMeses);
  const activeAssigns = data.assignments.filter(a => technicalAllocationHours(data,a) > 0);
  const consultantIds = Array.from(
    new Set(activeAssigns.map((a) => a.facilitatorId)),
  );
  const monthConsultantSpend = (monthKey: string, facilitatorId: string): number => {
    const monthAssigns = activeAssigns.filter(
      (a) =>
        a.facilitatorId === facilitatorId &&
        data.activities.some(
          (act) => act.id === a.activityId && act.month === monthKey,
        ),
    );
    return monthAssigns.reduce((sum,a) => sum + technicalAllocationHours(data,a) * (a.hourlyPay ?? 0), 0);
  };
  const monthTotalSpend = (monthKey: string): number =>
    consultantIds.reduce(
      (sum, name) => sum + monthConsultantSpend(monthKey, name),
      0,
    );
  const monthUnusedResource = (monthKey: string): number => {
    const periodObj = data.periods.find((p) => p.month === monthKey);
    const ceiling =
      periodObj?.authorizedAmount != null
        ? periodObj.authorizedAmount - periodObj.fixedCosts - periodObj.reserveAmount
        : data.periods.length ? 0 : gps009Share(model.disponible, matrixMonths.indexOf(monthKey), model.numeroMeses);
    return ceiling - monthTotalSpend(monthKey);
  };
  const totalUnusedResourceAllMonths = matrixMonths.reduce(
    (sum, mKey) => sum + monthUnusedResource(mKey),
    0,
  );
  const equivalentUnusedHours = model.valorMaximoHora > 0 ? Math.floor(Math.max(0, totalUnusedResourceAllMonths) / model.valorMaximoHora) : null;

  const distribution = invalid ? [] : gps009Distribution(data, model, technicalAllocationHours);
  const previewKey = JSON.stringify(distribution.map((row) => [row.month, row.previous, row.amount,
    row.existing?.reserveAmount, row.reserve, row.existing?.hourlyCeiling, row.ceiling]));
  const [confirmed, setConfirmed] = useState("");
  const replacesBudget = distribution.some((row) => row.existing?.approved &&
    (row.delta !== 0 || row.reserve !== row.existing.reserveAmount || row.ceiling !== row.existing.hourlyCeiling));
  const generateAllMonths = async () => {
    setErr("");
    setMsg("");
    try {
      if (invalid) throw new Error(invalid);
      const steps: TechnicalPlanningStep[] = [{ type: "project_data", field: "control", value: control }];
      const targetMonths = projectMonths.slice(0, numeroMeses);
      const outside = data.periods.filter((p) => p.approved && !targetMonths.includes(p.month));
      if (pass && outside.some((p) => (p.authorizedAmount ?? 0) > 0))
        throw new Error("Hay meses autorizados fuera del reparto. Inclúyelos o ajusta su presupuesto antes de redistribuir.");
      const issue = distribution.find((row) => row.issue)?.issue;
      if (issue) throw new Error(issue);
      if (replacesBudget && confirmed !== previewKey)
        throw new Error("Confirma los cambios sobre el presupuesto autorizado en la vista previa.");
      for (const row of [...distribution].sort((a, b) => a.delta - b.delta)) {
        steps.push({
          type: "period",
          item: {
            ...row.existing,
            id: row.existing?.id || crypto.randomUUID(),
            month: row.month,
            authorizedAmount: row.amount,
            hourlyCeiling: row.ceiling,
            reserveAmount: row.reserve,
            fixedCosts: row.fixed,
            approved: true,
            notes: row.existing?.notes || "Distribución GPS-FOR-009",
          },
        });
      }
      await onCommand({ type: "planning_batch", steps });
      setMsg(
        `Se distribuyó el presupuesto GPS-FOR-009 en ${targetMonths.length} mes(es) del proyecto.`,
      );
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : "No se pudieron generar los meses del proyecto.",
      );
    }
  };

  return (
    <section className="technical-surface" style={{ marginBottom: 14 }}>
      <header>
        <div>
          <small>
            CONTROL DEL PROYECTO · GPS-FOR-009
          </small>
          <h3>Control financiero y distribución del proyecto</h3>
        </div>
        <TechnicalExportMenu
          label="Exportar GPS-FOR-009"
          disabled={Boolean(invalid) || busy}
          onExport={(format) => exportTechnicalFinancialControlGps009(data, control, format, pass)}
        />
      </header>

      {pass ? (
        <div className="technical-notice" role="status">
          <strong>Pase autorizado · {moneyWithCents(pass.resource)} para {pass.hours} h de equipo</strong>
          <p>Base {moneyWithCents(pass.base)} · IVA {moneyWithCents(pass.vat)} · Retención {pass.withholding_unspecified ? "sin informar" : pass.withholding_pct+"%"}.
            {pass.full_net_handoff && " El recurso autorizado es el total sin IVA. La retención es informativa."}
            El reparto parte del recurso autorizado. Los descuentos comerciales ya están contemplados.</p>
        </div>
      ) : <p className="technical-notice">Sin ficha de recursos autorizada. Verifica los parámetros del 009 antes de distribuir el presupuesto.</p>}
      {invalid && <p role="alert">{invalid}</p>}
      {manage && <div className="technical-actions">
        <button type="button" disabled={busy || Boolean(invalid)} onClick={() => {
          setErr(""); setMsg("");
          void onCommand({ type: "project_data", field: "control", value: control })
            .then(() => setMsg("Datos de control financiero guardados en el proyecto."))
            .catch((e) => setErr(e instanceof Error ? e.message : "No se pudo guardar el control."));
        }}>Guardar datos del control financiero</button>
      </div>}

      <div className="technical-inline-grid">
        <label>
          <span>Valor Antes de IVA (COP)<TechnicalRequiredMark /></span>
          <input
            type="number"
            min={0}
            readOnly={!!pass}
            value={valorAntesIva}
            onChange={(e) => update({ valorAntesIva: Number(e.target.value) || 0 })}
          />
        </label>
        <label>
          <span>Número de meses<TechnicalRequiredMark /></span>
          <input
            type="number"
            min={1}
            max={projectMonths.length}
            value={numeroMeses}
            onChange={(e) =>
              update({ numeroMeses: Math.max(1, Number(e.target.value) || 1) })
            }
          />
        </label>
        <label>
          <span>Retención (%)</span>
          <input
            type="number"
            step="0.001"
            min={0}
            readOnly={!!pass}
            value={retencionPct}
            onChange={(e) => update({ retencionPct: Number(e.target.value) || 0 })}
          />
        </label>
        {!pass && <>
        <label>
          <span>Utilidad (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={utilidadPct}
            onChange={(e) => update({ utilidadPct: Number(e.target.value) || 0 })}
          />
        </label>
        <label>
          <span>Gasto Administrativo (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={gastoAdminPct}
            onChange={(e) => update({ gastoAdminPct: Number(e.target.value) || 0 })}
          />
        </label>
        </>}
        <label>
          <span>Imprevisto (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={imprevistoPct}
            onChange={(e) => update({ imprevistoPct: Number(e.target.value) || 0 })}
          />
        </label>
        <label>
          <span>Horas operativas / mes<TechnicalRequiredMark /></span>
          <input
            type="number"
            min={0}
            step="any"
            readOnly={!!pass}
            value={monthlyHours}
            onChange={(e) =>
              update({ horasMesOperativa: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
        <label>
          <span>Horas administrativas / mes</span>
          <input
            type="number"
            min={0}
            value={horasAdminMes}
            onChange={(e) =>
              update({ horasAdministrativasMes: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
        <label>
          <span>Suvenires / Comisiones</span>
          <input
            type="number"
            min={0}
            value={suveniresComisiones}
            onChange={(e) =>
              update({ suveniresComisiones: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
        {!pass && quotedVat == null ? <label className="technical-check" style={{ alignSelf: "end" }}>
          <input
            type="checkbox"
            checked={aplicaIva19}
            onChange={(e) => update({ aplicaIva19: e.target.checked })}
          />
          IVA 19% (Particular)
        </label> : <div>IVA de origen ({model.ivaPct}%)<br /><strong>{moneyWithCents(model.valorIva)}</strong></div>}
      </div>

      <div className="technical-kpi-strip technical-kpi-strip--4col">
        <div className="technical-kpi-card--highlight">
          <small>Valor total del contrato</small>
          <strong>{moneyWithCents(model.valorTotalContrato)}</strong>
        </div>
        <div>
          <small>Retención ({model.retencionPct}%)</small>
          <strong>{moneyWithCents(model.valorRetencion)}</strong>
        </div>
        <div>
          <small>Total IVA Retención</small>
          <strong>{moneyWithCents(model.totalIvaRetencion)}</strong>
        </div>
        {!pass && <>
        <div>
          <small>Gasto Admin ({model.gastoAdminPct}%)</small>
          <strong>{money(model.valorGastoAdmin)}</strong>
        </div>

        <div>
          <small>Utilidad ({model.utilidadPct}%)</small>
          <strong>{money(model.valorUtilidad)}</strong>
        </div>
        </>}
        <div className="technical-kpi-card--accent">
          <small>Recurso Intervención (Máx.)</small>
          <strong>{moneyWithCents(model.recursoIntervencion)}</strong>
        </div>
        <div>
          <small>Imprevisto ({model.imprevistoPct}%)</small>
          <strong>{moneyWithCents(model.valorImprevisto)}</strong>
        </div>
        <div className="technical-kpi-card--accent">
          <small>Disponible Neto ({model.numeroMeses}m)</small>
          <strong>{moneyWithCents(model.disponible)}</strong>
        </div>

        <div>
          <small>Promedio operativo mensual</small>
          <strong>{moneyWithCents(model.mesOperativo)}</strong>
        </div>
        <div>
          <small>Reserva mensual promedio</small>
          <strong>{moneyWithCents(model.imprevistoMes)}</strong>
        </div>
        <div>
          <small>Total Horas ({monthlyHours}h/m)</small>
          <strong>{model.totalHorasOperativas} h</strong>
        </div>
        <div>
          <small>Valor Máx. Hora</small>
          <strong>{money(model.valorMaximoHora)}/h</strong>
          <span className="technical-kpi-sub">
            Con imprevisto: {money(model.valorHoraPromedioConImprevisto)}/h
          </span>
        </div>
      </div>

      {distribution.length > 0 && (
        <div className="technical-distribution">
          <h4>Vista previa del reparto mensual</h4>
          <div className="technical-table-scroll" role="region" aria-label="Distribución mensual propuesta" tabIndex={0}>
            <table className="technical-matrix-table">
              <thead><tr>
                <th>Mes</th><th>Autorizado actual</th><th>Propuesta</th><th>Reserva</th>
                <th>Gastos fijos</th><th>Consultores</th><th>Saldo previsto</th><th>Tope por hora</th>
              </tr></thead>
              <tbody>{distribution.map((row) => (
                <tr key={row.month}>
                  <th scope="row">{row.month}</th>
                  <td>{moneyWithCents(row.previous)}</td><td>{moneyWithCents(row.amount)}</td>
                  <td>{moneyWithCents(row.reserve)}</td><td>{moneyWithCents(row.fixed)}</td>
                  <td>{moneyWithCents(row.committed)}</td><td>{moneyWithCents(row.available)}</td>
                  <td>{moneyWithCents(row.ceiling)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {distribution.map((row) => row.issue && <p key={row.month} className="technical-budget-warn">{row.issue}</p>)}
          {manage && replacesBudget && !distribution.some((row) => row.issue) &&
            <label className="technical-check">
              <input type="checkbox" checked={confirmed === previewKey}
                onChange={(e) => setConfirmed(e.target.checked ? previewKey : "")} />
              Confirmo los cambios de montos, reservas y topes de los meses ya autorizados.
            </label>}
        </div>
      )}
      <div className="technical-budget-footer">
        {manage && (
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy || Boolean(invalid)}
            onClick={() => void generateAllMonths()}
          >
            Generar / actualizar {Math.min(projectMonths.length, numeroMeses)}{" "}
            mes(es) con este cálculo (GPS-FOR-009)
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowSheetsPanel((prev) => !prev)}
          title="Matriz Consultor × Mes · Tarifas por Perfil · Oferta y Viáticos"
        >
          {showSheetsPanel
            ? "Ocultar Sábanas GPS-FOR-009"
            : "Ver Sábanas GPS-FOR-009"}
        </button>
      </div>

      {showSheetsPanel && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: "1px solid var(--technical-line)",
          }}
        >
          <div className="technical-subtabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeSheetTab === "matrix"}
              onClick={() => setActiveSheetTab("matrix")}
            >
              1. Matriz Consultor × Mes y Recurso Sin Usar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSheetTab === "tariffs"}
              onClick={() => setActiveSheetTab("tariffs")}
            >
              2. Tarifas por Perfil (Hoja TARIFAS)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSheetTab === "offer_viaticos"}
              onClick={() => setActiveSheetTab("offer_viaticos")}
            >
              3. Característica de la Oferta y Viáticos
            </button>
          </div>

          {activeSheetTab === "matrix" && (
            <div style={{ overflowX: "auto" }}>
              <table className="technical-matrix-table">
                <thead>
                  <tr>
                    <th>CONSULTOR / CONCEPTO</th>
                    {matrixMonths.map((mKey) => (
                      <th key={mKey}>{mKey}</th>
                    ))}
                    <th>ACUMULADO</th>
                  </tr>
                </thead>
                <tbody>
                  {consultantIds.length === 0 ? (
                    <tr>
                      <td
                        colSpan={matrixMonths.length + 2}
                        style={{ opacity: 0.75 }}
                      >
                        Aún no hay consultores asignados en los meses del proyecto.
                      </td>
                    </tr>
                  ) : (
                    consultantIds.map((name) => {
                      const rowTotal = matrixMonths.reduce(
                        (s, mKey) => s + monthConsultantSpend(mKey, name),
                        0,
                      );
                      return (
                        <tr key={name}>
                          <td style={{ fontWeight: 600 }}>{activeAssigns.find(a => a.facilitatorId === name)?.personName}</td>
                          {matrixMonths.map((mKey) => (
                            <td key={mKey}>
                              {money(monthConsultantSpend(mKey, name))}
                            </td>
                          ))}
                          <td style={{ fontWeight: 700 }}>{money(rowTotal)}</td>
                        </tr>
                      );
                    })
                  )}
                  <tr style={{ fontWeight: 700 }}>
                    <td>Total comprometido con consultores</td>
                    {matrixMonths.map((mKey) => (
                      <td key={mKey}>{money(monthTotalSpend(mKey))}</td>
                    ))}
                    <td>
                      {money(
                        matrixMonths.reduce(
                          (s, mKey) => s + monthTotalSpend(mKey),
                          0,
                        ),
                      )}
                    </td>
                  </tr>
                  <tr style={{ fontWeight: 700, color: "#0f766e" }}>
                    <td>Recurso libre después de reserva, fijos y asignaciones</td>
                    {matrixMonths.map((mKey) => (
                      <td key={mKey}>{moneyWithCents(monthUnusedResource(mKey))}</td>
                    ))}
                    <td>{moneyWithCents(totalUnusedResourceAllMonths)}</td>
                  </tr>
                  <tr style={{ fontWeight: 700 }}>
                    <td>TOTAL SIN USAR (Acumulado proyecto)</td>
                    <td colSpan={matrixMonths.length + 1}>
                      {moneyWithCents(totalUnusedResourceAllMonths)}
                    </td>
                  </tr>
                  <tr style={{ fontWeight: 700 }}>
                    <td>
                      Horas equivalentes al tope autorizado y horas pendientes del PDT
                    </td>
                    <td colSpan={matrixMonths.length + 1}>
                      {equivalentUnusedHours ?? "—"} h equivalentes al tope de {money(model.valorMaximoHora)}/h ·{" "}
                      {Math.max(
                        0,
                        summary.plannedHours -
                          (summary.actualHours),
                      )}{" "}
                      h pendientes físicas en PDT
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {activeSheetTab === "tariffs" && (
            <div style={{ overflowX: "auto" }}>
              <table className="technical-matrix-table">
                <thead>
                  <tr>
                    <th>PERFIL</th>
                    <th>VALOR ANTES DE IVA</th>
                    <th>RETENCIÓN (11,8%)</th>
                    <th>TOTAL IVA RETENCIÓN</th>
                    <th>UTILIDAD (20%)</th>
                    <th>GASTO ADMIN (25%)</th>
                    <th>RECURSO INTERVENCIÓN (TOPE HORA)</th>
                  </tr>
                </thead>
                <tbody>
                  {GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS.map((row) => (
                    <tr key={row.perfil}>
                      <td style={{ fontWeight: 600 }}>{row.perfil}</td>
                      <td>{money(row.valorAntesIva)}</td>
                      <td>{money(row.retencion)}</td>
                      <td>{money(row.totalIvaRetencion)}</td>
                      <td>{money(row.utilidad)}</td>
                      <td>{money(row.gastoAdministrativo)}</td>
                      <td style={{ fontWeight: 700 }}>
                        {money(row.recursoIntervencion)}/h
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td style={{ fontWeight: 700 }}>SIMULADOR TARIFA</td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        style={{ maxWidth: 120 }}
                        value={customTariffBase}
                        onChange={(e) =>
                          setCustomTariffBase(Number(e.target.value) || 0)
                        }
                      />
                    </td>
                    <td>{money(customProfileCalc.retencion)}</td>
                    <td>{money(customProfileCalc.totalIvaRetencion)}</td>
                    <td>{money(customProfileCalc.utilidad)}</td>
                    <td>{money(customProfileCalc.gastoAdministrativo)}</td>
                    <td style={{ fontWeight: 700 }}>
                      {money(customProfileCalc.recursoIntervencion)}/h
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {activeSheetTab === "offer_viaticos" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                gap: 14,
              }}
            >
              <Gps009OfferEditor key={data.core.id} data={data} actor={actor} busy={busy} onCommand={onCommand} />

              <div>
                <h4 style={{ margin: "0 0 8px" }}>
                  Calculadora de Transporte y Viáticos
                </h4>
                <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>
                  <span>Zona de transporte (Tarifario de Logística)</span>
                  <select
                    value={selectedZonaId}
                    onChange={(e) => {
                      const standard = e.target.value === "gps009";
                      setSelectedZonaId(e.target.value);
                      setTravelRate(standard ? "28200" : "");
                      setNightRate(standard ? "90000" : "");
                    }}
                  >
                    <option value="">Selecciona una zona para transporte o alimentación</option>
                    <option value="gps009">Referencia GPS-FOR-009 ($90.000 transporte · $55.000 alimentación)</option>
                    {zonasTransporte.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.codigo_zona} · {z.nombre_zona} ({formatCOPCurrency(z.tarifa_base_transporte + z.peajes_estimados)} transp.
                        {z.viaticos_alimentacion != null ? ` · ${moneyWithCents(z.viaticos_alimentacion)} alim.` : ""})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="technical-inline-grid">
                  <label>
                    <span>Transporte ({tarifaTransporteUnit == null ? "elige zona" : moneyWithCents(tarifaTransporteUnit) + " c/u"})</span>
                    <input
                      type="number"
                      min={0}
                      value={viaticoTransporteQty}
                      onChange={(e) =>
                        setViaticoTransporteQty(
                          Math.max(0, Number(e.target.value) || 0),
                        )
                      }
                    />
                  </label>
                  <label>
                    <span>Alimentación ({tarifaAlimentacionUnit == null ? "elige zona" : moneyWithCents(tarifaAlimentacionUnit) + "/día"})</span>
                    <input
                      type="number"
                      min={0}
                      value={viaticoAlimentacionQty}
                      onChange={(e) =>
                        setViaticoAlimentacionQty(
                          Math.max(0, Number(e.target.value) || 0),
                        )
                      }
                    />
                  </label>
                  <label>Horas de traslado
                    <input type="number" min={0} step="any" value={viaticoTrasladoHrs}
                      onChange={e => setViaticoTrasladoHrs(Number(e.target.value))} />
                  </label>
                  {viaticoTrasladoHrs > 0 && <label>Precio por hora de traslado (COP)
                    <input type="number" min={0} step="0.01" value={travelRate}
                      onChange={e => setTravelRate(e.target.value)} />
                  </label>}
                  <label>Noches de alojamiento
                    <input type="number" min={0} step={1} value={viaticoHospedajeNights}
                      onChange={e => setViaticoHospedajeNights(Number(e.target.value))} />
                  </label>
                  {viaticoHospedajeNights > 0 && <label>Precio por noche (COP)
                    <input type="number" min={0} step="0.01" value={nightRate}
                      onChange={e => setNightRate(e.target.value)} />
                  </label>}
                </div>
                <p role="status">
                  {totalViaticosSimulado === null ? "Revisa la zona, las cantidades y los precios de los gastos seleccionados."
                    : <>Total viáticos <strong>{moneyWithCents(totalViaticosSimulado)}</strong></>}
                </p>
                {manage && travelPeriod && totalViaticosSimulado !== null && totalViaticosSimulado > 0 && (
                  <div className="technical-actions" style={{ marginTop: 8 }}>
                    <label>
                      Mes de los viáticos
                      <select value={travelPeriod.month} onChange={(e) => setTravelMonth(e.target.value)}>
                        {data.periods.map((p) => <option key={p.id} value={p.month}>{p.month}</option>)}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const p0 = travelPeriod;
                        const previous = p0.expenseLines?.length ? p0.expenseLines : p0.fixedCosts
                          ? [{ label: "Costos registrados", quantity: 1, amount: p0.fixedCosts }] : [];
                        const label = "Viáticos GPS-FOR-009";
                        const expenses = [...previous.filter((line) => line.label !== label),
                          { label, quantity: 1, amount: totalViaticosSimulado }];
                        void onCommand({
                          type: "period",
                          item: {
                            ...p0,
                            expenseLines: expenses,
                            fixedCosts: Math.round(expenses.reduce((sum, line) => sum + line.quantity * line.amount, 0) * 100) / 100,
                            notes: `${p0.notes ? p0.notes + " | " : ""}Viáticos GPS-FOR-009: Transporte (${viaticoTransporteQty}), Alimentación (${viaticoAlimentacionQty}), Traslado (${viaticoTrasladoHrs}h), Hotel (${viaticoHospedajeNights}) = ${moneyWithCents(totalViaticosSimulado)}.`,
                          },
                        }).then(() =>
                          setMsg(
                            `Viáticos por ${moneyWithCents(totalViaticosSimulado)} aplicados al mes ${p0.month}.`,
                          ),
                        ).catch(e => setErr(e instanceof Error ? e.message : "Revisa el presupuesto disponible."));
                      }}
                    >
                      Actualizar la partida de viáticos de {travelPeriod.month}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {msg && <p className="technical-notice">{msg}</p>}
      {err && (
        <p role="alert" className="technical-error">
          {err}
        </p>
      )}
    </section>
  );
}

export function GpsPdtActivityInlineCard({
  activity,
  data,
  people,
  manage,
  review,
  busy,
  onCommand,
  onEditModal,
  onReviewActivity,
}: {
  activity: TechnicalActivity;
  data: TechnicalWorkspace;
  people: TechnicalDirectoryPerson[];
  manage: boolean;
  review: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  onEditModal: () => void;
  onReviewActivity: () => void;
}) {
  const [editingInline, setEditingInline] = useState(false);
  const [title, setTitle] = useState(activity.title);
  const [month, setMonth] = useState(activity.month);
  const [plannedHours, setPlannedHours] = useState(String(activity.plannedHours));
  const [requirement, setRequirement] = useState(activity.requirement);
  const [finding, setFinding] = useState(activity.finding);
  const [action, setAction] = useState(activity.action);
  const [deliverables, setDeliverables] = useState(activity.deliverables);
  const [dueDate, setDueDate] = useState(activity.dueDate);

  const consultants = people.filter(
    (p) => p.role === "consultant" && p.active,
  );
  const activeAssignments = data.assignments.filter(
    (a) => a.activityId === activity.id && a.status !== "cancelled",
  );
  const [selectedConsultantId, setSelectedConsultantId] = useState(
    activeAssignments[0]?.facilitatorId || "",
  );
  const [assignHours, setAssignHours] = useState(
    String(activeAssignments[0]?.hours ?? activity.plannedHours),
  );
  const [assignRate, setAssignRate] = useState<string>(() => {
    if (activeAssignments[0]?.hourlyPay != null)
      return String(activeAssignments[0].hourlyPay);
    const c = consultants.find((p) => p.id === selectedConsultantId);
    return c?.hourlyRate != null ? String(c.hourlyRate) : "";
  });
  const [quickPct, setQuickPct] = useState<string>(
    String(activity.verifiedProgress ?? ""),
  );
  const [rowErr, setRowErr] = useState("");
  const [rowOk, setRowOk] = useState("");

  const assignIds = new Set(
    data.assignments
      .filter((a) => a.activityId === activity.id)
      .map((a) => a.id),
  );
  const executedHours = data.executions
    .filter((e) => assignIds.has(e.assignmentId) && e.outcome !== "cancelled" && e.review !== "returned")
    .reduce((s, e) => s + e.actualHours, 0);

  const saveActivityInline = async () => {
    setRowErr("");
    setRowOk("");
    try {
      await onCommand({
        type: "activity",
        item: {
          ...activity,
          title: title.trim() || activity.title,
          month,
          plannedHours: Math.max(0, Number(plannedHours) || 0),
          requirement,
          finding,
          action,
          deliverables,
          dueDate,
        },
      });
      setEditingInline(false);
      setRowOk("Actividad actualizada.");
    } catch (e) {
      setRowErr(
        e instanceof Error ? e.message : "No se pudo actualizar la actividad.",
      );
    }
  };

  const quickAssignOrReassign = async () => {
    setRowErr("");
    setRowOk("");
    const person = consultants.find((p) => p.id === selectedConsultantId);
    if (!person) {
      setRowErr("Selecciona un consultor activo.");
      return;
    }
    const hrs = Number(assignHours);
    const rate = assignRate.trim() === "" ? null : Number(assignRate);
    try {
      const steps: TechnicalPlanningStep[] = [];
      const currentAssign = activeAssignments[0];
      const otherAllocated = data.assignments
        .filter(
          (a) => a.activityId === activity.id && a.id !== currentAssign?.id,
        )
        .reduce((s, a) => s + technicalAllocationHours(data, a), 0);

      if (!currentAssign) {

        steps.push({
          type: "assignment",
          item: {
            id: crypto.randomUUID(),
            activityId: activity.id,
            facilitatorId: person.id,
            personName: person.name,
            userId: person.userId || null,
            hours: hrs,
            hourlyPay: rate,
            start: "",
            end: "",
            location: null,
            notes: `Asignado desde PDT (${activity.title})`,
            status: "planned",
            reason: "",
            requiredDocumentType: "visit_record",
            documentDueDate: activity.dueDate || "",
          },
        });
        await onCommand({ type: "planning_batch", steps });
        setRowOk(`Consultor ${person.name} asignado (${hrs} h).`);
      } else if (currentAssign.facilitatorId === person.id) {

        steps.push({
          type: "assignment",
          item: {
            ...currentAssign,
            hours: hrs,
            hourlyPay: rate,
          },
        });
        await onCommand({ type: "planning_batch", steps });
        setRowOk(`Asignación de ${person.name} actualizada.`);
      } else {
        const hasHistory = data.executions.some(
          (e) => e.assignmentId === currentAssign.id,
        ) || data.finance.some(f => f.type === "consultant_payment" && f.status !== "cancelled" && f.assignmentId === currentAssign.id);
        if (!hasHistory && !currentAssign.start) {

          steps.push({
            type: "assignment",
            item: {
              ...currentAssign,
              facilitatorId: person.id,
              personName: person.name,
              userId: person.userId || null,
              hours: hrs,
              hourlyPay: rate,
            },
          });
          await onCommand({ type: "planning_batch", steps });
          setRowOk(`Consultor cambiado a ${person.name}.`);
        } else {
          const retainedApproved = data.executions
            .filter(
              (e) =>
                e.assignmentId === currentAssign.id && e.review === "approved",
            )
            .reduce((s, e) => s + (e.recognizedHours ?? 0), 0);
          const remainingWithoutExpand = Math.max(
            0,
            activity.plannedHours - otherAllocated - retainedApproved,
          );
          const nextHrs =
            hrs === currentAssign.hours && retainedApproved > 0
              ? remainingWithoutExpand
              : hrs;

          steps.push({
            type: "assignment",
            item: {
              ...currentAssign,
              status: "cancelled",
              reason: `Reasignado a ${person.name} desde PDT.`,
            },
          });
          steps.push({
            type: "assignment",
            item: {
              id: crypto.randomUUID(),
              activityId: activity.id,
              facilitatorId: person.id,
              personName: person.name,
              userId: person.userId || null,
              hours: nextHrs,
              hourlyPay: rate,
              start: "",
              end: "",
              location: null,
              notes: `Reasignado desde PDT (${activity.title})`,
              status: "planned",
              reason: "",
              requiredDocumentType:
                currentAssign.requiredDocumentType || "visit_record",
              documentDueDate: activity.dueDate || "",
            },
          });
          await onCommand({ type: "planning_batch", steps });
          setRowOk(`Actividad reasignada a ${person.name} (${nextHrs} h).`);
        }
      }
    } catch (e) {
      setRowErr(
        e instanceof Error ? e.message : "No se pudo asignar el consultor.",
      );
    }
  };

  return (
    <article className="technical-surface">
      <header>
        <div>
          <small>
            {activity.month} · {TECHNICAL_LABELS[activity.hourType]} ·{" "}
            {activity.billable ? "Facturable" : "No facturable"} · PROG:{" "}
            <strong>{activity.plannedHours} h</strong> · EJE:{" "}
            <strong>{executedHours} h</strong> · PEND:{" "}
            <strong>{Math.max(0, activity.plannedHours - executedHours)} h</strong>
          </small>
          <h3>{activity.title}</h3>
        </div>
        <span className={`technical-status is-${activity.status}`}>
          {TECHNICAL_LABELS[activity.status] || activity.status}
        </span>
      </header>

      {editingInline ? (
        <div
          className="technical-inline-grid"
          style={{ marginBottom: 14 }}
        >
          <label>
            <span>Actividad / Capítulo</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            <span>Mes (AAAA-MM)</span>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
          <label>
            <span>Horas planificadas (PROG)</span>
            <input
              type="number"
              min={0}
              step="any"
              value={plannedHours}
              onChange={(e) => setPlannedHours(e.target.value)}
            />
          </label>
          <label>
            <span>Fecha de entrega</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </label>
          <label style={{ gridColumn: "1 / -1" }}>
            <span>Requisito / Proceso participante (GPS-FOR-003 / 011)</span>
            <input
              value={requirement}
              onChange={(e) => setRequirement(e.target.value)}
            />
          </label>
          <label style={{ gridColumn: "1 / -1" }}>
            <span>Comentario / Hallazgo previo</span>
            <textarea
              rows={2}
              value={finding}
              onChange={(e) => setFinding(e.target.value)}
            />
          </label>
          <label style={{ gridColumn: "1 / -1" }}>
            <span>Acción acordada en el PDT</span>
            <textarea
              rows={2}
              value={action}
              onChange={(e) => setAction(e.target.value)}
            />
          </label>
          <label style={{ gridColumn: "1 / -1" }}>
            <span>Entregable requerido para reconocer horas</span>
            <input
              value={deliverables}
              onChange={(e) => setDeliverables(e.target.value)}
            />
          </label>
          <div className="technical-actions" style={{ gridColumn: "1 / -1" }}>
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy}
              onClick={() => void saveActivityInline()}
            >
              Guardar cambios de actividad
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingInline(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <dl
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
            margin: "12px 0",
          }}
        >
          <div
            className="technical-detail"
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border-subtle, #e5e7eb)",
              background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            }}
          >
            <dt>Requisito / Proceso</dt>
            <dd>{activity.requirement || "Sin registrar"}</dd>
          </div>
          <div
            className="technical-detail"
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border-subtle, #e5e7eb)",
              background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            }}
          >
            <dt>Hallazgo / Comentario</dt>
            <dd>{activity.finding || activity.description || "Sin registrar"}</dd>
          </div>
          <div
            className="technical-detail"
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border-subtle, #e5e7eb)",
              background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            }}
          >
            <dt>Acción del PDT</dt>
            <dd>{activity.action || "Sin registrar"}</dd>
          </div>
          <div
            className="technical-detail"
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border-subtle, #e5e7eb)",
              background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            }}
          >
            <dt>Entregable tarea</dt>
            <dd>{activity.deliverables || "Sin registrar"}</dd>
          </div>
          <div
            className="technical-detail"
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border-subtle, #e5e7eb)",
              background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            }}
          >
            <dt>Fecha de entrega</dt>
            <dd>{activity.dueDate || "Sin registrar"}</dd>
          </div>
          <div
            className="technical-detail"
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border-subtle, #e5e7eb)",
              background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            }}
          >
            <dt>Consultor(es) asignado(s)</dt>
            <dd>
              {activeAssignments.length
                ? activeAssignments
                    .map(
                      (a) =>
                        `${a.personName} (${a.hours}h · ${money(a.hourlyPay)}/h)`,
                    )
                    .join(" | ")
                : "Sin asignar"}
            </dd>
          </div>
        </dl>
      )}

      {manage && activity.status !== "cancelled" && (
        <div
          className="technical-notice"
          style={{ marginTop: 12, display: "grid", gap: 10, padding: "12px 14px" }}
        >
          <strong style={{ fontSize: 13 }}>Asignación rápida de consultor</strong>
          <div className="technical-quick-assignment">
            <label>
              <span>Consultor</span>
              <select
                value={selectedConsultantId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedConsultantId(id);
                  const found = consultants.find((p) => p.id === id);
                  setAssignRate(found?.hourlyRate == null ? "" : String(found.hourlyRate));
                }}
              >
                <option value="">Seleccionar consultor…</option>
                {consultants.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.level || "Consultor"} ·{" "}
                    {c.hourlyRate ? `${formatCOPCurrency(c.hourlyRate)}/h` : "Sin tarifa"})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Horas</span>
              <input
                type="number"
                min={0.5}
                step="any"
                value={assignHours}
                onChange={(e) => setAssignHours(e.target.value)}
              />
            </label>
            <label>
              <span>Valor hora (COP)</span>
              <input
                type="number"
                min={0}
                step="any"
                value={assignRate}
                onChange={(e) => setAssignRate(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy || !selectedConsultantId}
              onClick={() => void quickAssignOrReassign()}
            >
              {activeAssignments.length
                ? "Reasignar consultor"
                : "+ Asignar consultor"}
            </button>
          </div>
        </div>
      )}

      <div
        className="technical-actions"
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: "1px solid var(--border-subtle, #e5e7eb)",
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {manage && !editingInline && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingInline(true)}
            >
              Editar en línea
            </button>
          )}
          {manage && (
            <button type="button" disabled={busy} onClick={onEditModal}>
              Formulario completo
            </button>
          )}
        </div>
        {review && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="% avance"
              style={{ width: 96 }}
              value={quickPct}
              onChange={(e) => setQuickPct(e.target.value)}
              aria-label="Porcentaje de avance verificado"
            />
            <button
              type="button"
              disabled={busy || quickPct === "" || Number(quickPct) < 0 || Number(quickPct) > 100}
              onClick={() =>
                void onCommand({
                  type: "review_activity",
                  id: activity.id,
                  percentage: Number(quickPct),
                  notes: "Avance técnico verificado desde matriz PDT.",
                }).catch((e) =>
                  setRowErr(e instanceof Error ? e.message : "Error"),
                )
              }
            >
              {quickPct !== "" ? `Verificar ${quickPct}%` : "Verificar avance"}
            </button>
            <button type="button" disabled={busy} onClick={onReviewActivity}>
              Revisión con nota
            </button>
          </div>
        )}
      </div>
      {rowOk && <p className="technical-notice">{rowOk}</p>}
      {rowErr && (
        <p role="alert" className="technical-error">
          {rowErr}
        </p>
      )}
    </article>
  );
}

export function Gps003And011PdtHeaderWorkbench({
  data,
  people,
  manage,
  busy,
  onCommand,
}: {
  data: TechnicalWorkspace;
  people: TechnicalDirectoryPerson[];
  manage: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
}) {
  const defaultMonth = data.core.startDate.slice(0, 7) || today().slice(0, 7);
  const consultants = people.filter(
    (p) => p.role === "consultant" && p.active,
  );
  const firstQuoteActivity = firstActivityFromQuote(data);
  const [quickOpen, setQuickOpen] = useState(Boolean(firstQuoteActivity));
  const [qTitle, setQTitle] = useState(firstQuoteActivity?.task || "");
  const [qCategory, setQCategory] = useState<NonNullable<TechnicalActivity["category"]>>("reunion_coordinacion");
  const [qMonth, setQMonth] = useState(defaultMonth);
  const [qHours, setQHours] = useState(firstQuoteActivity?.hours ?? "");
  const [qReq, setQReq] = useState(firstQuoteActivity?.requirement ?? "");
  const [qAction, setQAction] = useState(firstQuoteActivity?.action ?? "");
  const [qDeliv, setQDeliv] = useState(firstQuoteActivity?.deliverables ?? "");
  const [qOrderId, setQOrderId] = useState("");
  const [qDue, setQDue] = useState(data.core.endDate || "");
  const [qConsultant, setQConsultant] = useState("");
  const [qRate, setQRate] = useState("");
  const [scheduleVisit, setScheduleVisit] = useState(false);
  const [visitDate, setVisitDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endOverride, setEndOverride] = useState("");
  const [visitLocation, setVisitLocation] = useState(data.core.sourceTechnical?.location ?? null);
  const ludicaCatalog = useMemo<DinamicaRagItem[]>(() => {
    try {
      const raw = appStorage.getItem("siggy_v45_banco_rag");
      if (raw) {
        const parsed = JSON.parse(raw) as DinamicaRagItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter((d) => d.linea === "LUDICA_VIVENCIAL");
        }
      }
    } catch {}
    return BANCO_RAG_SEED.filter((d) => d.linea === "LUDICA_VIVENCIAL");
  }, [quickOpen]);
  const [editingVisitLocation, setEditingVisitLocation] = useState(false);
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const durationMinutes = Math.floor(Number(qHours) * 60 + 1e-9);
  const endMinute = startHour * 60 + startMinute + durationMinutes;
  const suggestedEnd = startTime && durationMinutes > 0 && endMinute < 1440
    ? `${String(Math.floor(endMinute / 60)).padStart(2, "0")}:${String(endMinute % 60).padStart(2, "0")}`
    : "";
  const endTime = endOverride || suggestedEnd;
  const [showPreviaPanel, setShowPreviaPanel] = useState(false);
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  const summary = technicalSummary(data);
  const progHours = summary.plannedHours;
  const ejeHours = summary.actualHours;
  const pendHours = Math.max(0, progHours - ejeHours);
  const pctCumplimiento =
    progHours > 0 ? Math.round((ejeHours / progHours) * 100) : 0;

  const createQuickActivityAndAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setNotice("");
    try {
      const actId = crypto.randomUUID();
      const hrs = Number(qHours);
      const steps: TechnicalPlanningStep[] = [];
      steps.push({
        type: "activity",
        item: {
          id: actId,
          parentId: null,
          category: qCategory,
          scheduledDate: scheduleVisit ? visitDate : "",
          title: qTitle.trim(),
          description: qAction.trim(),
          month: scheduleVisit ? visitDate.slice(0, 7) : qMonth,
          orderId: qOrderId || null,
          requirement: qReq.trim(),
          finding: "",
          action: qAction.trim(),
          deliverables: qDeliv.trim(),
          requireApprovedDeliverable: Boolean(qDeliv.trim()),
          plannedHours: hrs,
          hourType: "operational",
          billable: true,
          dueDate: qDue,
          status: "planned",
          reason: "",
        },
      });
      if (qConsultant) {
        const person = consultants.find((c) => c.id === qConsultant);
        if (!person) throw new Error("Selecciona un consultor activo.");
        if (scheduleVisit && (!person.userId || !hasCoordinates(visitLocation)))
          throw new Error("Para agendar, selecciona un consultor con cuenta vinculada y un punto en el mapa.");
        steps.push({
          type: "assignment",
          item: {
            id: crypto.randomUUID(), activityId: actId, facilitatorId: person.id,
            personName: person.name, userId: person.userId || null, hours: hrs,
            hourlyPay: qRate.trim() === "" ? null : Number(qRate),
            start: scheduleVisit ? `${visitDate}T${startTime}:00-05:00` : "",
            end: scheduleVisit ? `${visitDate}T${endTime}:00-05:00` : "",
            location: scheduleVisit ? visitLocation : null,
            notes: "", status: "planned", reason: "",
            requiredDocumentType: "visit_record", documentDueDate: qDue,
          },
        });
      }
      await onCommand({ type: "planning_batch", steps });
      setQTitle("");
      setQReq("");
      setQAction("");
      setQDeliv("");
      setQHours("");
      setQConsultant("");
      setQRate("");
      setScheduleVisit(false);
      setVisitDate("");
      setStartTime("");
      setEndOverride("");
      setVisitLocation(data.core.sourceTechnical?.location ?? null);
      setEditingVisitLocation(false);
      setQuickOpen(false);
      setNotice(scheduleVisit ? "Actividad y visita guardadas con el consultor seleccionado." : qConsultant ? "Actividad y asignación guardadas." : "Actividad guardada.");
    } catch (ex) {
      setErr(
        ex instanceof Error ? ex.message : "No se pudo crear la actividad.",
      );
    }
  };

  return (
    <section className="technical-surface" style={{ marginBottom: 14 }}>
      <header style={{ alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <small>
            CRONOGRAMA PDT (GPS-FOR-003) · GESTIÓN DE ACTIVIDADES (GPS-FOR-011)
          </small>
          <h3 style={{ marginTop: 2 }}>Plan de trabajo y cronograma</h3>
        </div>
        {manage && (
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy}
            onClick={() => setQuickOpen((prev) => !prev)}
          >
            {quickOpen ? "Ocultar creación rápida" : "+ Crear actividad o visita"}
          </button>
        )}
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 10,
          marginTop: 12,
        }}
      >
        <div
          style={{
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid var(--border-subtle, #e5e7eb)",
            background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--ink-muted)", textTransform: "uppercase" }}>Programadas</div>
          <strong style={{ fontSize: 18 }}>{progHours} h</strong>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid var(--border-subtle, #e5e7eb)",
            background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--ink-muted)", textTransform: "uppercase" }}>Ejecutadas</div>
          <strong style={{ fontSize: 18 }}>{ejeHours} h</strong>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid var(--border-subtle, #e5e7eb)",
            background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--ink-muted)", textTransform: "uppercase" }}>Pendientes</div>
          <strong style={{ fontSize: 18 }}>{pendHours} h</strong>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid var(--border-subtle, #e5e7eb)",
            background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--ink-muted)", textTransform: "uppercase" }}>Cumplimiento</div>
          <strong style={{ fontSize: 18 }}>{pctCumplimiento}%</strong>
        </div>
      </div>

      <div
        className="technical-actions"
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: "1px solid var(--border-subtle, #e5e7eb)",
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
        }}
      >
        {manage && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowPreviaPanel((prev) => !prev)}
          >
            {showPreviaPanel
              ? "Ocultar información previa"
              : "Información previa (Hoja 1 · GPS-FOR-003)"}
          </button>
        )}
        <TechnicalExportMenu
          label="Exportar Cronograma (GPS-FOR-003)"
          onExport={(format) => exportTechnicalPdtCronogramaGps003(data, format)}
        />
        <TechnicalExportMenu
          label="Exportar Gestión Actividades (GPS-FOR-011)"
          onExport={(format) => exportTechnicalActivityManagementGps011(data, format)}
        />
      </div>

      {showPreviaPanel && (
        <TechnicalPriorInformationEditor data={data} editable={manage} busy={busy} onCommand={onCommand} />
      )}

      {manage && quickOpen && (
        <form
          onSubmit={createQuickActivityAndAssign}
          style={{
            display: "grid",
            gap: 14,
            marginTop: 14,
            paddingTop: 14,
            borderTop: "1px solid var(--technical-line)",
          }}
        >
          <div className="technical-subcard">
            <h5>1. Datos principales de la actividad</h5>
            {firstQuoteActivity && <p>Datos de la cotización. Revisa el alcance y los entregables antes de guardar.</p>}
            <div className="technical-inline-grid" style={{ margin: 0 }}>
              <label style={{ gridColumn: "span 2" }}>
                <span>Actividad<TechnicalRequiredMark /></span>
                <input
                  required
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder="Ej. Diagnóstico Integral SGI"
                />
              </label>
              <label>
                <span>Tipo en calendario</span>
                <select value={qCategory} onChange={e => setQCategory(e.target.value as typeof qCategory)}>
                  <option value="reunion_coordinacion">Coordinación y seguimiento</option>
                  <option value="capacitacion">Capacitación</option>
                  <option value="inspeccion">Inspección</option>
                  <option value="auditoria">Auditoría</option>
                </select>
              </label>
              {!scheduleVisit && (
                <label>
                  <span>Mes (AAAA-MM)<TechnicalRequiredMark /></span>
                  <input
                    required
                    type="month"
                    value={qMonth}
                    onChange={(e) => setQMonth(e.target.value)}
                  />
                </label>
              )}
              <label>
                <span>Horas programadas<TechnicalRequiredMark /></span>
                <input
                  required
                  type="number"
                  min={1 / 60}
                  step="any"
                  placeholder="Ej. 4"
                  value={qHours}
                  onChange={(e) => setQHours(e.target.value)}
                />
                {durationMinutes > 0 && <small>{durationMinutes} min programados</small>}
              </label>
            </div>
          </div>

          <div className="technical-subcard">
            <h5>2. Consultor y agenda (opcional)</h5>
            <div className="technical-inline-grid" style={{ margin: 0 }}>
              <label>
                <span>Consultor asignado</span>
                <select
                  value={qConsultant}
                  onChange={(e) => {
                    setQConsultant(e.target.value);
                    const found = consultants.find((c) => c.id === e.target.value);
                    if (!found?.userId) setScheduleVisit(false);
                    setQRate(found?.hourlyRate == null ? "" : String(found.hourlyRate));
                  }}
                >
                  <option value="">Dejar sin asignar por ahora</option>
                  {consultants.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (
                      {c.hourlyRate
                        ? `${formatCOPCurrency(c.hourlyRate)}/h`
                        : "Sin tarifa"}
                      )
                    </option>
                  ))}
                </select>
              </label>
              {qConsultant && (
                <label>
                  <span>Valor hora consultor (COP)</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={qRate}
                    onChange={(e) => setQRate(e.target.value)}
                  />
                </label>
              )}
            </div>
            {qConsultant && (
              consultants.some(person => person.id === qConsultant && person.userId) ? (
                <label className="technical-check" style={{ marginTop: 4 }}>
                  <input type="checkbox" checked={scheduleVisit} onChange={e => setScheduleVisit(e.target.checked)} />
                  Agendar de una vez en el calendario del consultor
                </label>
              ) : (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-muted)" }}>
                  Este consultor puede recibir horas. Vincula su cuenta en Usuarios y accesos para agendar visitas.
                </p>
              )
            )}
            {scheduleVisit && (
              <div className="technical-inline-grid" style={{ margin: "4px 0 0" }}>
                <label>
                  <span>Fecha de visita</span>
                  <input type="date" required min={data.core.startDate > today() ? data.core.startDate : today()} max={data.core.endDate} value={visitDate} onChange={e => setVisitDate(e.target.value)} />
                </label>
                <label>
                  <span>Inicio (Cartagena)</span>
                  <input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} />
                </label>
                <label>
                  <span>Fin (Cartagena)</span>
                  <input type="time" required value={endTime} onChange={e => setEndOverride(e.target.value)} />
                </label>
                <div style={{ gridColumn: "1 / -1" }}>
                  {hasCoordinates(visitLocation) && (
                    <div className="technical-actions">
                      <span>Lugar de visita: {visitLocation.label || visitLocation.municipality || `${visitLocation.latitude}, ${visitLocation.longitude}`}</span>
                      <button type="button" onClick={() => setEditingVisitLocation(value => !value)}>
                        {editingVisitLocation ? "Cerrar mapa" : "Cambiar ubicación"}
                      </button>
                    </div>
                  )}
                  {(editingVisitLocation || !hasCoordinates(visitLocation)) && (
                    <CoordinateLocationPicker focusCartagena value={visitLocation} onChange={setVisitLocation} />
                  )}
                </div>
              </div>
            )}
          </div>

          <details className="technical-subcard" open={firstQuoteActivity ? true : undefined}>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13.5, color: "var(--technical-ink)" }}>
              3. Detalles del plan de trabajo y plantillas (opcional)
            </summary>
            <div className="technical-inline-grid" style={{ margin: "6px 0 0" }}>
              <label style={{ gridColumn: "1 / -1" }}>
                <span>Autocompletar desde plantilla oficial</span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const tpl = GPS_FOR_003_PDT_TEMPLATES[Number(e.target.value)];
                    if (!tpl) return;
                    setQTitle(tpl.title);
                    setQReq(`${tpl.chapter} · ${tpl.requirement} (${tpl.process})`);
                    setQAction(tpl.action);
                    setQDeliv(tpl.deliverables);
                    setQHours(String(tpl.suggestedHours));
                    setEndOverride("");
                  }}
                >
                  <option value="">Seleccionar capítulo GPS-FOR-003 o fase GPS-FOR-011…</option>
                  {GPS_FOR_003_PDT_TEMPLATES.map((tpl, i) => (
                    <option key={i} value={i}>
                      {tpl.chapter} — {tpl.title} ({tpl.suggestedHours}h)
                    </option>
                  ))}
                </select>
              </label>
              {ludicaCatalog.length > 0 && (
                <label style={{ gridColumn: "1 / -1" }}>
                  <span>Importar experiencia del Banco Lúdico (Línea A · proyectos mixtos)</span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const exp = ludicaCatalog.find((d) => d.id === e.target.value);
                      if (!exp) return;
                      const mins = experienceMinutes(exp);
                      setQTitle(exp.titulo);
                      setQHours(mins === null ? "" : String(mins / 60));
                      setEndOverride("");
                      setQCategory("capacitacion");
                      setQReq(`Línea A · ${exp.tematica_sst || exp.tematica || "Jornada lúdica SST"}`);
                      setQAction(
                        [exp.objetivo_pedagogico, exp.descripcion_metodologica]
                          .filter(Boolean)
                          .join(" — ")
                          .slice(0, 600),
                      );
                      if (!qDeliv.trim()) {
                        setQDeliv("Listado de asistencia y registro fotográfico de jornada lúdica");
                      }
                    }}
                  >
                    <option value="">Seleccionar dinámica del Banco Lúdico (opcional)…</option>
                    {ludicaCatalog.map((exp) => (
                      <option key={exp.id} value={exp.id}>
                        {exp.codigo_dinamica ? `${exp.codigo_dinamica} · ` : ""}
                        {exp.titulo} ({experienceMinutes(exp) === null ? "Duración por definir" : experienceMinutes(exp) + " min"})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span>Orden que respalda la actividad</span>
                <select value={qOrderId} onChange={e => setQOrderId(e.target.value)}>
                  <option value="">Sin orden vinculada</option>
                  {data.orders.filter(o => o.status === "active" || o.status === "provisional").map(o => <option key={o.id} value={o.id}>{o.reference} · {o.arl}</option>)}
                </select>
              </label>
              <label>
                <span>Fecha de entrega</span>
                <input
                  type="date"
                  value={qDue}
                  onChange={(e) => setQDue(e.target.value)}
                />
              </label>
              <label>
                <span>Requisito / Proceso participante</span>
                <textarea rows={3}
                  value={qReq}
                  onChange={(e) => setQReq(e.target.value)}
                  placeholder="Ej. Todos los procesos / 4.1 Contexto"
                />
              </label>
              <label>
                <span>Entregable requerido para reconocer horas</span>
                <textarea rows={3}
                  value={qDeliv}
                  onChange={(e) => setQDeliv(e.target.value)}
                  placeholder="Ej. Informe de diagnóstico y PDT"
                />
              </label>
              <label style={{ gridColumn: "1 / -1" }}>
                <span>Acción acordada</span>
                <textarea rows={3}
                  value={qAction}
                  onChange={(e) => setQAction(e.target.value)}
                  placeholder="Descripción clara de la acción a ejecutar"
                />
              </label>
            </div>
          </details>

          <div
            className="technical-actions"
            style={{
              justifyContent: "flex-end",
              paddingTop: 10,
              borderTop: "1px solid var(--technical-line)",
            }}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => setQuickOpen(false)}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={busy || !qTitle.trim()}
            >
              {scheduleVisit ? "Guardar actividad y agendar visita" : qConsultant ? "Guardar actividad y asignar" : "Guardar actividad"}
            </button>
          </div>
        </form>
      )}
      {notice && <p className="technical-notice">{notice}</p>}
      {err && (
        <p role="alert" className="technical-error">
          {err}
        </p>
      )}
    </section>
  );
}

export function Gps009QuickAssignmentBar({
  data,
  people,
  manage,
  busy,
  onCommand,
  onOpenModal,
}: {
  data: TechnicalWorkspace;
  people: TechnicalDirectoryPerson[];
  manage: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  onOpenModal: (kind: TechnicalFormKind, item: Record<string, unknown>) => void;
}) {
  const leafActivities = data.activities.filter(
    (a) =>
      a.status !== "cancelled" &&
      !data.activities.some((child) => child.parentId === a.id),
  );
  const consultants = people.filter(
    (p) => p.role === "consultant" && p.active,
  );
  const [activityId, setActivityId] = useState(leafActivities[0]?.id || "");
  const [facilitatorId, setFacilitatorId] = useState("");
  const [hours, setHours] = useState(
    String(leafActivities[0]?.plannedHours ?? ""),
  );
  const [hourlyPay, setHourlyPay] = useState<string>(() => {
    const c = consultants.find(p => p.id === facilitatorId);
    return c?.hourlyRate != null ? String(c.hourlyRate) : "";
  });
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const selectedActivity = leafActivities.find(a => a.id === activityId);
  const selectedOrder = data.orders.find(o => o.id === selectedActivity?.orderId);
  const period = data.periods.find(p => p.approved && p.month === selectedActivity?.month);
  const monthIds = new Set(data.activities.filter(a => a.month === selectedActivity?.month).map(a => a.id));
  const committed = data.assignments.filter(a => monthIds.has(a.activityId)).reduce((sum,a) => sum + technicalAllocationHours(data,a) * (a.hourlyPay ?? 0),0);
  const remaining = period?.authorizedAmount != null ? period.authorizedAmount - period.fixedCosts - period.reserveAmount - committed : null;
  if (!manage) return null;

  const submitQuickAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const person = consultants.find((c) => c.id === facilitatorId);
    const act = leafActivities.find((a) => a.id === activityId);
    if (!person || !act) {
      setErr("Selecciona una actividad activa del PDT y un consultor.");
      return;
    }
    const hrs = Number(hours);
    const rate = hourlyPay.trim() === "" ? null : Number(hourlyPay);
    try {

      await onCommand({
        type: "assignment",
        item: {
          id: crypto.randomUUID(),
          activityId: act.id,
          facilitatorId: person.id,
          personName: person.name,
          userId: person.userId || null,
          hours: hrs,
          hourlyPay: rate,
          start: "",
          end: "",
          location: null,
          notes: notes.trim() || `Asignación directa (${act.month})`,
          status: "planned",
          reason: "",
          requiredDocumentType: "visit_record",
          documentDueDate: act.dueDate || "",
        },
      });
      setNotes("");
      setMsg(
        `Asignado ${person.name} a «${act.title}» (${hrs} h · ${formatCOPCurrency(rate || 0)}/h).`,
      );
    } catch (ex) {
      setErr(
        ex instanceof Error ? ex.message : "No se pudo crear la asignación.",
      );
    }
  };

  return (
    <section className="technical-surface" style={{ marginBottom: 14 }}>
      <header style={{ alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <small>GPS-FOR-009 · DISTRIBUCIÓN MENSUAL Y TARIFA CONSULTOR</small>
          <h3 style={{ marginTop: 2 }}>Asignación rápida de consultor</h3>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenModal("assignment", {
              id: crypto.randomUUID(),
              activityId: activityId || leafActivities[0]?.id || "",
              facilitatorId,
              personName:
                consultants.find((c) => c.id === facilitatorId)?.name || "",
              userId:
                consultants.find((c) => c.id === facilitatorId)?.userId || null,
              hours: Number(hours) || 0,
              hourlyPay: hourlyPay === "" ? null : Number(hourlyPay),
              start: "",
              end: "",
              location: null,
              notes: "",
              status: "planned",
              reason: "",
              requiredDocumentType: "visit_record",
              documentDueDate: "",
            })
          }
        >
          Programar visita con fecha y mapa →
        </button>
      </header>

      {(selectedOrder || remaining !== null) && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            marginTop: 10,
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid var(--technical-line)",
            background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            fontSize: 12.5,
            color: "var(--ink-secondary)",
          }}
        >
          {selectedOrder && (
            <span>
              <strong>Orden {selectedOrder.reference}</strong>
              {selectedOrder.contact ? ` · ${selectedOrder.contact}` : ""}
              {selectedOrder.notes ? ` · ${selectedOrder.notes}` : ""} · Máx/hora:{" "}
              <strong>{money(selectedOrder.paymentCeiling)}</strong>
            </span>
          )}
          {remaining !== null && (
            <span>
              · Recurso disponible del mes: <strong>{money(remaining)}</strong>
              {Number(hourlyPay) > 0 &&
                ` · Horas disponibles: ${Math.floor((Math.max(0, remaining) / Number(hourlyPay)) * 100) / 100} h`}
            </span>
          )}
        </div>
      )}

      <form
        onSubmit={submitQuickAssign}
        style={{
          display: "grid",
          gap: 12,
          marginTop: 12,
        }}
      >
        <div className="technical-inline-grid" style={{ margin: 0 }}>
          <label>
            <span>Actividad del PDT<TechnicalRequiredMark /></span>
            <select
              required
              value={activityId}
              onChange={(e) => {
                setActivityId(e.target.value);
                const found = leafActivities.find((a) => a.id === e.target.value);
                if (found) setHours(String(found.plannedHours));
              }}
            >
              <option value="">Seleccionar actividad…</option>
              {leafActivities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.month} · {a.title} ({a.plannedHours}h)
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Consultor<TechnicalRequiredMark /></span>
            <select
              required
              value={facilitatorId}
              onChange={(e) => {
                setFacilitatorId(e.target.value);
                const found = consultants.find((c) => c.id === e.target.value);
                setHourlyPay(found?.hourlyRate == null ? "" : String(found.hourlyRate));
              }}
            >
              <option value="">Seleccionar consultor…</option>
              {consultants.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (
                  {c.hourlyRate
                    ? `${formatCOPCurrency(c.hourlyRate)}/h`
                    : "Sin tarifa"}
                  )
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Horas asignadas<TechnicalRequiredMark /></span>
            <input
              required
              type="number"
              min={0.5}
              step="any"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          <label>
            <span>Valor hora pactado (COP)</span>
            <input
              type="number"
              min={0}
              step="any"
              value={hourlyPay}
              onChange={(e) => setHourlyPay(e.target.value)}
            />
          </label>
        </div>

        <div className="technical-quick-assign-actions">
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--ink-secondary)" }}>
            <span>Indicaciones / Actividad</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Acompañamiento semanal"
            />
          </label>
          <button
            type="submit"
            className="action-btn-primary"
            disabled={busy || !activityId || !facilitatorId}
          >
            + Asignar consultor
          </button>
        </div>
      </form>
      {msg && <p className="technical-notice">{msg}</p>}
      {err && (
        <p role="alert" className="technical-error">
          {err}
        </p>
      )}
    </section>
  );
}

export function GpsAssignmentInlineActions({
  assignment,
  data,
  people,
  actor,
  manage,
  busy,
  onCommand,
  onOpenModal,
}: {
  assignment: TechnicalAssignment;
  data: TechnicalWorkspace;
  people: TechnicalDirectoryPerson[];
  actor: TechnicalActor;
  manage: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  onOpenModal: (kind: TechnicalFormKind, item: Record<string, unknown>) => void;
}) {
  const consultants = people.filter(
    (p) => p.role === "consultant" && p.active,
  );
  const [editOpen, setEditOpen] = useState(false);
  const [newPersonId, setNewPersonId] = useState(assignment.facilitatorId);
  const [hours, setHours] = useState(String(assignment.hours));
  const [hourlyPay, setHourlyPay] = useState(
    assignment.hourlyPay === null ? "" : String(assignment.hourlyPay),
  );
  const [notes, setNotes] = useState(assignment.notes || "");
  const [err, setErr] = useState("");

  const hasHistory = data.executions.some(
    (e) => e.assignmentId === assignment.id,
  ) || data.finance.some(f => f.type === "consultant_payment" && f.status !== "cancelled" && f.assignmentId === assignment.id);
  const canLogWork =
    (manage || assignment.facilitatorId === actor.facilitatorId) &&
    assignment.status !== "cancelled" &&
    data.state !== "closed";

  const saveOrReassign = async () => {
    setErr("");
    try {
      const steps: TechnicalPlanningStep[] = [];
      const person = consultants.find((c) => c.id === newPersonId);
      const act = data.activities.find((a) => a.id === assignment.activityId);
      const rawHrs = Number(hours);
      const nextRate = hourlyPay.trim() === "" ? null : Number(hourlyPay);
      const otherAllocated = data.assignments
        .filter(
          (a) =>
            a.activityId === assignment.activityId && a.id !== assignment.id,
        )
        .reduce((s, a) => s + technicalAllocationHours(data, a), 0);

      if (newPersonId !== assignment.facilitatorId && person) {
        if (!hasHistory && !assignment.start) {

          steps.push({
            type: "assignment",
            item: {
              ...assignment,
              facilitatorId: person.id,
              personName: person.name,
              userId: person.userId || null,
              hours: rawHrs,
              hourlyPay: nextRate,
              notes,
            },
          });
        } else {
          const retainedApproved = data.executions
            .filter(
              (e) =>
                e.assignmentId === assignment.id && e.review === "approved",
            )
            .reduce((s, e) => s + (e.recognizedHours ?? 0), 0);
          const remainingWithoutExpand = Math.max(
            0,
            (act?.plannedHours ?? rawHrs) - otherAllocated - retainedApproved,
          );
          const nextHrs =
            rawHrs === assignment.hours && retainedApproved > 0
              ? remainingWithoutExpand
              : rawHrs;

          steps.push({
            type: "assignment",
            item: {
              ...assignment,
              status: "cancelled",
              reason: `Reasignado a ${person.name}`,
            },
          });
          steps.push({
            type: "assignment",
            item: {
              ...assignment,
              id: crypto.randomUUID(),
              facilitatorId: person.id,
              personName: person.name,
              userId: person.userId || null,
              hours: nextHrs,
              hourlyPay: nextRate,
              start: "",
              end: "",
              location: null,
              notes,
              status: "planned",
              reason: "",
            },
          });
        }
      } else {

        steps.push({
          type: "assignment",
          item: {
            ...assignment,
            hours: rawHrs,
            hourlyPay: nextRate,
            notes,
          },
        });
      }
      await onCommand({ type: "planning_batch", steps });
      setEditOpen(false);
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : "No se pudo actualizar la asignación.",
      );
    }
  };

  const openPrefilledDoc = (type: TechnicalDocument["type"]) => {
    const tpl = buildOfficialDocumentTemplateContent(type);
    const act = data.activities.find((a) => a.id === assignment.activityId);
    onOpenModal("document", {
      id: crypto.randomUUID(),
      assignmentId: assignment.id,
      activityId: assignment.activityId,
      executionId: null,
      type,
      title: `${tpl.templateName.split("·")[1]?.trim() || "Documento"} — ${act?.title || assignment.personName}`,
      period: act?.month || today().slice(0, 7),
      summary: tpl.summary,
      results: tpl.results,
      commitments: tpl.commitments,
      attachments: [],
      templateName: tpl.templateName,
      officialTemplatePending: false,
      dueDate: assignment.documentDueDate || act?.dueDate || data.core.endDate || today(),
      authorId: actor.id,
      status: "draft",
      reviewerId: null,
      reviewNotes: "",
      version: 1,
    });
  };

  const defaultExecDate = (() => {
    const t = today();
    if (assignment.start) {
      const sched = new Date(Date.parse(assignment.start) - 5 * 3600000)
        .toISOString()
        .slice(0, 10);
      if (sched <= t && sched >= data.core.startDate && sched <= data.core.endDate)
        return sched;
    }
    if (t < data.core.startDate) return data.core.startDate;
    if (t > data.core.endDate) return data.core.endDate;
    return t;
  })();

  return (
    <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--technical-line)" }}>
      <div className="technical-actions" style={{ flexWrap: "wrap", gap: 8 }}>
        {manage && assignment.status !== "cancelled" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditOpen((prev) => !prev)}
          >
            {editOpen ? "Ocultar edición rápida" : "Editar asignación"}
          </button>
        )}
        {canLogWork && (
          <>
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy}
              onClick={() =>
                onOpenModal("execution", {
                  id: crypto.randomUUID(),
                  assignmentId: assignment.id,
                  date: defaultExecDate,
                  actualHours: assignment.hours,
                  reportedProgress: 100,
                  result: "",
                  justification: "",
                  outcome: "completed",
                  authorId: actor.id,
                  review: "pending",
                  recognizedHours: null,
                  reviewNotes: "",
                  reviewerId: null,
                })
              }
            >
              + Registrar ejecución ({assignment.hours}h)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => openPrefilledDoc("visit_record")}
            >
              + Acta GPS-FOR-001
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => openPrefilledDoc("weekly_report")}
            >
              + Reporte Semanal GPS-FOR-004
            </button>
          </>
        )}
      </div>

      {editOpen && (
        <div
          className="technical-notice"
          style={{
            marginTop: 10,
            padding: 12,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <label>
            <span>Consultor asignado</span>
            <select
              value={newPersonId}
              onChange={(e) => {
                setNewPersonId(e.target.value);
                const found = consultants.find((c) => c.id === e.target.value);
                setHourlyPay(found?.hourlyRate == null ? "" : String(found.hourlyRate));
              }}
            >
              {consultants.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Horas asignadas</span>
            <input
              type="number"
              min={0.5}
              step="any"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          <label>
            <span>Pago pactado / hora (COP)</span>
            <input
              type="number"
              min={0}
              step="any"
              value={hourlyPay}
              onChange={(e) => setHourlyPay(e.target.value)}
            />
          </label>
          <label>
            <span>Notas</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div className="technical-actions">
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy}
              onClick={() => void saveOrReassign()}
            >
              Guardar cambio
            </button>
          </div>
          {err && (
            <p
              role="alert"
              className="technical-error"
              style={{ gridColumn: "1 / -1" }}
            >
              {err}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function GpsExecutionQuickApproveRow({
  execution,
  data,
  actor,
  review,
  busy,
  onCommand,
  onOpenModal,
}: {
  execution: TechnicalExecution;
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  review: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  onOpenModal: (kind: TechnicalFormKind, item: Record<string, unknown>) => void;
}) {
  const [recHours, setRecHours] = useState(
    execution.recognizedHours == null ? "" : String(execution.recognizedHours),
  );
  const [notes, setNotes] = useState(
    execution.reviewNotes || "",
  );
  const [err, setErr] = useState("");
  const amount = recHours.trim() ? Number(recHours) : NaN;
  const canApprove = Number.isFinite(amount) && amount >= 0 && (execution.outcome !== "cancelled" || amount === 0);

  const assign = data.assignments.find((a) => a.id === execution.assignmentId);
  const act = data.activities.find((a) => a.id === assign?.activityId);

  const openDocFromExecution = (type: TechnicalDocument["type"]) => {
    const tpl = buildOfficialDocumentTemplateContent(type);
    onOpenModal("document", {
      id: crypto.randomUUID(),
      assignmentId: execution.assignmentId,
      activityId: assign?.activityId || null,
      executionId: execution.id,
      type,
      title: `${defaultTemplateForDocumentType(type).split("·")[0].trim()} · ${act?.title || assign?.personName || execution.date}`,
      period: execution.date.slice(0, 7),
      summary: `${tpl.summary}\n• Fecha ejecución: ${execution.date} (${execution.actualHours} h)`,
      results: `${execution.result}\n\n${tpl.results}`,
      commitments: tpl.commitments,
      attachments: [],
      templateName: tpl.templateName,
      officialTemplatePending: false,
      dueDate: execution.date,
      authorId: actor.id,
      status: "draft",
      reviewerId: null,
      reviewNotes: "",
      version: 1,
    });
  };

  return (
    <div style={{ marginTop: 10 }}>
      <div className="technical-actions" style={{ flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => openDocFromExecution("visit_record")}
        >
          + Generar Acta de Servicios (GPS-FOR-001) de esta ejecución
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => openDocFromExecution("weekly_report")}
        >
          + Generar Reporte Semanal (GPS-FOR-004)
        </button>
      </div>
      {review && execution.review === "pending" && (
        <div
          className="technical-notice"
          style={{
            marginTop: 10,
            padding: 12,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <label>
            <span>Horas reconocidas<TechnicalRequiredMark /></span>
            <input
              type="number"
              min={0}
              step="any"
              value={recHours}
              onChange={(e) => setRecHours(e.target.value)}
            />
          </label>
          <label style={{ gridColumn: "span 2" }}>
            <span>Nota de revisión del director<TechnicalRequiredMark /></span>
            <input
              value={notes}
              maxLength={10000}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div className="technical-actions">
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy || !canApprove || !notes.trim()}
              onClick={() => {
                if (busy || !canApprove || !notes.trim()) return;
                setErr("");
                void onCommand({
                  type: "review_execution",
                  id: execution.id,
                  approved: true,
                  recognizedHours: amount,
                  notes,
                }).catch((e) =>
                  setErr(e instanceof Error ? e.message : "Error al aprobar"),
                );
              }}
            >
              Aprobar horas registradas
            </button>
          </div>
          {err && (
            <p
              role="alert"
              className="technical-error"
              style={{ gridColumn: "1 / -1" }}
            >
              {err}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function GpsDocumentsLauncherBar({
  data,
  actor,
  busy,
  onOpenModal,
  onSection,
}: {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  busy: boolean;
  onOpenModal: (kind: TechnicalFormKind, item: Record<string, unknown>) => void;
  onSection: (section: "plan" | "reports" | "execution") => void;
}) {
  const launch = (type: TechnicalDocument["type"], label: string) => {
    const tpl = buildOfficialDocumentTemplateContent(type);
    const activeAssignments = data.assignments.filter((a) => a.status !== "cancelled");
    const firstAssign =
      activeAssignments.find((a) => a.facilitatorId === actor.facilitatorId) ||
      activeAssignments[0] ||
      null;
    const firstAct =
      data.activities.find((a) => a.id === firstAssign?.activityId && a.status !== "cancelled") ||
      data.activities.find((a) => a.status !== "cancelled") ||
      null;
    const latestExec =
      data.executions
        .filter((e) => !firstAssign || e.assignmentId === firstAssign.id)
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))[0] ||
      data.executions[0] ||
      null;
    const openCommitments = data.issues
      .filter((i) => i.status !== "closed" && i.title?.trim())
      .map((i) => `• ${i.title.trim()}${i.owner ? ` (${i.owner})` : ""}`)
      .join("\n");
    onOpenModal("document", {
      id: crypto.randomUUID(),
      assignmentId: firstAssign?.id ?? null,
      activityId: firstAct?.id ?? null,
      executionId: latestExec?.id ?? null,
      type,
      title: `${label} — ${data.core.company}${firstAct ? ` (${firstAct.title})` : ""}`,
      period: firstAct?.month || today().slice(0, 7),
      summary: firstAct?.action || firstAct?.description || "",
      results: latestExec?.result || "",
      commitments: openCommitments,
      attachments: [],
      templateName: tpl.templateName,
      officialTemplatePending: false,
      dueDate: firstAct?.dueDate || today(),
      authorId: actor.id,
      status: "draft",
      reviewerId: null,
      reviewNotes: "",
      version: 1,
    });
  };

  return (
    <section className="technical-surface" style={{ marginBottom: 14 }}>
      <header style={{ alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <small>REGISTRO DE EVIDENCIAS Y REPORTES</small>
          <h3 style={{ marginTop: 2 }}>¿Qué deseas registrar en este proyecto?</h3>
        </div>
      </header>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 12,
          marginTop: 12,
        }}
      >
        <div className="technical-subcard">
          <h5>Acta de servicio o reunión (GPS-FOR-001)</h5>
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-secondary)" }}>
            Registra una visita, reunión en sitio, asistentes, temas tratados y compromisos acordados.
          </p>
          <div>
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy}
              onClick={() => launch("visit_record", "Acta de Servicios GPS-FOR-001")}
            >
              + Registrar acta (001)
            </button>
          </div>
        </div>
        <div className="technical-subcard">
          <h5>Reporte semanal in situ (GPS-FOR-004)</h5>
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-secondary)" }}>
            Consolida los avances de la semana, horas ejecutadas, actividades cubiertas y alertas.
          </p>
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                launch("weekly_report", "Reporte Semanal In Situ GPS-FOR-004")
              }
            >
              + Registrar reporte semanal (004)
            </button>
          </div>
        </div>
      </div>
      <div
        className="technical-actions"
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: "1px solid var(--technical-line)",
          justifyContent: "space-between",
        }}
      >
        <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
          Accesos relacionados:
        </span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" disabled={busy} onClick={() => onSection("execution")}>
            ← Volver a Ejecución
          </button>
          <button type="button" disabled={busy} onClick={() => onSection("plan")}>
            Plan de trabajo (003/011) →
          </button>
          <button type="button" disabled={busy} onClick={() => onSection("reports")}>
            Avance del proyecto (005) →
          </button>
        </div>
      </div>
    </section>
  );
}
