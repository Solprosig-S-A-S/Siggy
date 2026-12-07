import type { TechnicalDiagnosticRow } from "../../../supabase/functions/_shared/technicalProjectData";
import type { TechnicalPlanningStep } from "../../services/technicalWorkflowService";
import React, { useEffect, useMemo, useState } from "react";
import { appStorage } from "../../lib/accountStorage";
import { BANCO_RAG_SEED } from "../../data/catalogSeed";
import { ZONAS_TRANSPORTE_SEED, type DinamicaRagItem, type ZonaTransporte } from "../../types/enterprise";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import { CoordinateLocationPicker } from "../CoordinateLocationPicker";
import { hasCoordinates } from "../../../supabase/functions/_shared/location";
import { TechnicalExportMenu } from "./TechnicalExportMenu";
import { Gps009OfferEditor } from "./Gps009OfferEditor";
import { isGeneratedTechnicalAttachment } from "../../services/technicalDocumentFiles";
import { formatCOPCurrency } from "../../lib/supabase";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  canReviewTechnical,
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
  calculateGpsFor009ProfileTariff,
  defaultTemplateForDocumentType,
  GPS_FOR_003_PDT_TEMPLATES,
  GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS,

  projectPriorInformation,
} from "../../services/technicalOfficialFormats";
import {
  exportTechnicalActivityManagementGps011,
  exportTechnicalDocumentOfficial,
  exportTechnicalFinancialControlGps009,
  exportTechnicalPdtCronogramaGps003,
} from "../../services/technicalExportService";
import { today, TECHNICAL_LABELS } from "./forms/formModel";
import type { TechnicalFormKind, TechnicalSection } from "./forms/formModel";

const money = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "Por registrar"
    : formatCOPCurrency(value);

function enumerateProjectMonths(startDate: string, endDate: string): string[] {
  const start = /^\d{4}-\d{2}/.test(startDate)
    ? startDate.slice(0, 7)
    : today().slice(0, 7);
  const end =
    /^\d{4}-\d{2}/.test(endDate) && endDate.slice(0, 7) >= start
      ? endDate.slice(0, 7)
      : start;
  const [sy, sm] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const months: string[] = [];
  let y = sy;
  let m = sm;
  while ((y < ey || (y === ey && m <= em)) && months.length < 36) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months.length ? months : [start];
}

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
      (ex) => ex.assignmentId === item.id && ex.outcome !== "cancelled",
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
    numAuth === null ? null : numAuth - recognizedPayMonth - numFix;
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
              disabled={busy || !canEditRow}
              value={fixedCosts}
              onChange={(e) => setFixedCosts(e.target.value)}
            />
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
          <span className="technical-kpi-sub">Saldo real del período</span>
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

export function Gps009BudgetGeneratorBar({
  data,
  actor,
  busy,
  onCommand,
}: {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
}) {
  const summary = technicalSummary(data);
  const projectMonths = enumerateProjectMonths(
    data.core.startDate,
    data.core.endDate,
  );
  const defaultBase = data.projectData?.quotationPricing?.base ?? summary.authorizedOrderValue;
  const [valorAntesIva, setValorAntesIva] = useState<number>(defaultBase);
  const [aplicaIva19, setAplicaIva19] = useState<boolean>(
    data.projectData?.quotationPricing ? data.projectData.quotationPricing.ivaPct === 19 : !data.core.arl || data.core.arl.toLowerCase().includes("particular"),
  );
  const [retencionPct, setRetencionPct] = useState<number>(11.8);
  const [utilidadPct, setUtilidadPct] = useState<number>(20);
  const [gastoAdminPct, setGastoAdminPct] = useState<number>(20);
  const [imprevistoPct, setImprevistoPct] = useState<number>(10);
  const [numeroMeses, setNumeroMeses] = useState<number>(
    Math.max(1, projectMonths.length),
  );
  const [horasMesOperativa, setHorasMesOperativa] = useState<number>(
    Math.max(
      0,
      Math.round(
        (summary.authorizedHours || summary.plannedHours) /
          Math.max(1, projectMonths.length),
      ),
    ),
  );
  const [horasAdminMes, setHorasAdminMes] = useState<number>(0);
  const [suveniresComisiones, setSuveniresComisiones] = useState<number>(0);
  const [showSheetsPanel, setShowSheetsPanel] = useState<boolean>(false);
  const [activeSheetTab, setActiveSheetTab] = useState<
    "matrix" | "tariffs" | "offer_viaticos"
  >("matrix");
  const [customTariffBase, setCustomTariffBase] = useState<number>(58100);
  const [viaticoTransporteQty, setViaticoTransporteQty] = useState<number>(0);
  const [viaticoAlimentacionQty, setViaticoAlimentacionQty] = useState<number>(0);
  const [viaticoTrasladoHrs, setViaticoTrasladoHrs] = useState<number>(0);
  const [viaticoHospedajeNights, setViaticoHospedajeNights] = useState<number>(0);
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
  const tarifaTransporteUnit = selectedZona
    ? selectedZona.tarifa_base_transporte + selectedZona.peajes_estimados
    : 90000;
  const tarifaAlimentacionUnit =
    selectedZona && selectedZona.viaticos_alimentacion > 0
      ? selectedZona.viaticos_alimentacion
      : 55000;
  const [msg, setMsg] = useState<string>("");
  const [err, setErr] = useState<string>("");

  useEffect(() => {
    const saved = data.projectData?.control;
    if (!saved) return;
    setValorAntesIva(saved.valorAntesIva);
    setAplicaIva19(saved.aplicaIva19);
    setRetencionPct(saved.retencionPct ?? 11.8);
    setUtilidadPct(saved.utilidadPct ?? 20);
    setGastoAdminPct(saved.gastoAdminPct ?? 20);
    setImprevistoPct(saved.imprevistoPct ?? 10);
    setNumeroMeses(saved.numeroMeses);
    setHorasMesOperativa(saved.horasMesOperativa);
    setHorasAdminMes(saved.horasAdministrativasMes ?? 0);
    setSuveniresComisiones(saved.suveniresComisiones ?? 0);
  }, [data.core.id, JSON.stringify(data.projectData?.control)]);

  const finance = canManageTechnicalFinance(actor);
  const manage = canManageTechnical(actor) && data.state !== "closed";
  const model = calculateGpsFor009FinancialControl({
    valorAntesIva,
    aplicaIva19,
    retencionPct,
    utilidadPct,
    gastoAdminPct,
    imprevistoPct,
    numeroMeses,
    horasMesOperativa,
    horasAdministrativasMes: horasAdminMes,
    suveniresComisiones,
  });

  const customProfileCalc = calculateGpsFor009ProfileTariff(
    "PERSONALIZADO",
    customTariffBase,
    11.8,
    20,
    25,
  );
  const totalViaticosSimulado =
    viaticoTransporteQty * tarifaTransporteUnit +
    viaticoAlimentacionQty * tarifaAlimentacionUnit +
    viaticoTrasladoHrs * 28200 +
    viaticoHospedajeNights * 90000;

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
        : model.mesOperativo;
    return ceiling - monthTotalSpend(monthKey);
  };
  const totalUnusedResourceAllMonths = matrixMonths.reduce(
    (sum, mKey) => sum + monthUnusedResource(mKey),
    0,
  );
  const equivalentUnusedHours = model.valorMaximoHora > 0 ? Math.floor(totalUnusedResourceAllMonths / model.valorMaximoHora) : null;

  const generateAllMonths = async () => {
    setErr("");
    setMsg("");
    try {
      if (valorAntesIva <= 0 || horasMesOperativa <= 0) throw new Error("Diligencia el valor del contrato y las horas operativas del proyecto antes de distribuir su presupuesto.");
      if (numeroMeses > projectMonths.length) throw new Error("El número de meses supera la vigencia del proyecto. Revisa las fechas o la distribución.");
      const steps: TechnicalPlanningStep[] = [];
      if (finance) steps.push({ type: "project_data", field: "control", value: {
        valorAntesIva, aplicaIva19, retencionPct, utilidadPct, gastoAdminPct, imprevistoPct,
        numeroMeses, horasMesOperativa, horasAdministrativasMes: horasAdminMes, suveniresComisiones,
      } });
      const targetMonths = projectMonths.slice(0, numeroMeses);
      for (const [index, m] of targetMonths.entries()) {
        const share = (total: number) => Math.round(total * (index + 1) / numeroMeses) - Math.round(total * index / numeroMeses);
        const operating = share(model.disponible), reserve = share(model.valorImprevisto);
        const ceiling = Math.floor(operating / horasMesOperativa);
        const existing = data.periods.find((p) => p.month === m);
        const existingFixed = existing?.fixedCosts ?? 0;
        const plannedInMonth = data.assignments
          .filter((a) =>
            data.activities.some(
              (act) => act.id === a.activityId && act.month === m,
            ),
          )
          .reduce(
            (s, a) => s + technicalAllocationHours(data, a) * (a.hourlyPay ?? 0),
            0,
          );
        const minRequiredCeiling = Math.ceil(
          plannedInMonth + existingFixed + reserve,
        );
        if ((operating + reserve) < minRequiredCeiling) throw new Error(`El recurso calculado para ${m} no cubre sus compromisos. Ajusta y autoriza los datos del proyecto antes de distribuirlo.`);
        steps.push({
          type: "period",
          item: {
            id: existing?.id || crypto.randomUUID(),
            month: m,
            authorizedAmount: (operating + reserve),
            hourlyCeiling: ceiling,
            reserveAmount: reserve,
            fixedCosts: existingFixed,
            approved: finance ? true : Boolean(existing?.approved),
            notes: `GPS-FOR-009: Mes Operativo ${formatCOPCurrency(operating)} + Imprevisto Mes ${formatCOPCurrency(reserve)} (Máx/h: ${formatCOPCurrency(ceiling)}).`,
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

  if (!finance) return <section className="technical-surface"><h3>Alcance y oferta del proyecto</h3><Gps009OfferEditor key={data.core.id} data={data} actor={actor} busy={busy} onCommand={onCommand} /></section>;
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
          onExport={(format) =>
            exportTechnicalFinancialControlGps009(data, {
              valorAntesIva,
              numeroMeses,
              horasMesOperativa,
              horasAdministrativasMes: horasAdminMes,
              suveniresComisiones,
              aplicaIva19,
              retencionPct,
              utilidadPct,
              gastoAdminPct,
              imprevistoPct,
            }, format)
          }
        />
      </header>

      {manage && <div className="technical-actions">
        <button type="button" disabled={busy} onClick={() => {
          setErr(""); setMsg("");
          void onCommand({ type: "project_data", field: "control", value: { valorAntesIva, aplicaIva19, retencionPct, utilidadPct, gastoAdminPct, imprevistoPct, numeroMeses, horasMesOperativa, horasAdministrativasMes: horasAdminMes, suveniresComisiones } })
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
            value={valorAntesIva}
            onChange={(e) => setValorAntesIva(Number(e.target.value) || 0)}
          />
        </label>
        <label>
          <span>Número de meses<TechnicalRequiredMark /></span>
          <input
            type="number"
            min={1}
            max={36}
            value={numeroMeses}
            onChange={(e) =>
              setNumeroMeses(Math.max(1, Number(e.target.value) || 1))
            }
          />
        </label>
        <label>
          <span>Retención (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={retencionPct}
            onChange={(e) => setRetencionPct(Number(e.target.value) || 0)}
          />
        </label>
        <label>
          <span>Utilidad (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={utilidadPct}
            onChange={(e) => setUtilidadPct(Number(e.target.value) || 0)}
          />
        </label>
        <label>
          <span>Gasto Administrativo (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={gastoAdminPct}
            onChange={(e) => setGastoAdminPct(Number(e.target.value) || 0)}
          />
        </label>
        <label>
          <span>Imprevisto (%)</span>
          <input
            type="number"
            step="0.1"
            min={0}
            value={imprevistoPct}
            onChange={(e) => setImprevistoPct(Number(e.target.value) || 0)}
          />
        </label>
        <label>
          <span>Horas operativas / mes<TechnicalRequiredMark /></span>
          <input
            type="number"
            min={1}
            value={horasMesOperativa}
            onChange={(e) =>
              setHorasMesOperativa(Math.max(1, Number(e.target.value) || 1))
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
              setHorasAdminMes(Math.max(0, Number(e.target.value) || 0))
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
              setSuveniresComisiones(Math.max(0, Number(e.target.value) || 0))
            }
          />
        </label>
        <label className="technical-check" style={{ alignSelf: "end" }}>
          <input
            type="checkbox"
            checked={aplicaIva19}
            onChange={(e) => setAplicaIva19(e.target.checked)}
          />
          IVA 19% (Particular)
        </label>
      </div>

      <div className="technical-kpi-strip technical-kpi-strip--4col">
        <div className="technical-kpi-card--highlight">
          <small>Valor Total Contrato</small>
          <strong>{money(model.valorTotalContrato)}</strong>
        </div>
        <div>
          <small>Retención ({model.retencionPct}%)</small>
          <strong>{money(model.valorRetencion)}</strong>
        </div>
        <div>
          <small>Total IVA Retención</small>
          <strong>{money(model.totalIvaRetencion)}</strong>
        </div>
        <div>
          <small>Gasto Admin ({model.gastoAdminPct}%)</small>
          <strong>{money(model.valorGastoAdmin)}</strong>
        </div>

        <div>
          <small>Utilidad ({model.utilidadPct}%)</small>
          <strong>{money(model.valorUtilidad)}</strong>
        </div>
        <div className="technical-kpi-card--accent">
          <small>Recurso Intervención (Máx.)</small>
          <strong>{money(model.recursoIntervencion)}</strong>
        </div>
        <div>
          <small>Imprevisto ({model.imprevistoPct}%)</small>
          <strong>{money(model.valorImprevisto)}</strong>
        </div>
        <div className="technical-kpi-card--accent">
          <small>Disponible Neto ({model.numeroMeses}m)</small>
          <strong>{money(model.disponible)}</strong>
        </div>

        <div>
          <small>Mes Operativo</small>
          <strong>{money(model.mesOperativo)}</strong>
        </div>
        <div>
          <small>Imprevisto Mes</small>
          <strong>{money(model.imprevistoMes)}</strong>
        </div>
        <div>
          <small>Total Horas ({model.horasMesOperativa}h/m)</small>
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

      <div className="technical-budget-footer">
        {manage && (
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy}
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
                      <td key={mKey}>{money(monthUnusedResource(mKey))}</td>
                    ))}
                    <td>{money(totalUnusedResourceAllMonths)}</td>
                  </tr>
                  <tr style={{ fontWeight: 700 }}>
                    <td>TOTAL SIN USAR (Acumulado proyecto)</td>
                    <td colSpan={matrixMonths.length + 1}>
                      {money(totalUnusedResourceAllMonths)}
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
                    onChange={(e) => setSelectedZonaId(e.target.value)}
                  >
                    <option value="">Tarifa estándar GPS-FOR-009 ($90.000 transp. · $55.000 alim.)</option>
                    {zonasTransporte.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.codigo_zona} · {z.nombre_zona} ({formatCOPCurrency(z.tarifa_base_transporte + z.peajes_estimados)} transp.
                        {z.viaticos_alimentacion > 0 ? ` · ${formatCOPCurrency(z.viaticos_alimentacion)} alim.` : ""})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="technical-inline-grid">
                  <label>
                    <span>Transporte ({formatCOPCurrency(tarifaTransporteUnit)} c/u)</span>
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
                    <span>Alimentación ({formatCOPCurrency(tarifaAlimentacionUnit)}/día)</span>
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
                  <label>
                    <span>Horas traslado ($28.200/h)</span>
                    <input
                      type="number"
                      min={0}
                      value={viaticoTrasladoHrs}
                      onChange={(e) =>
                        setViaticoTrasladoHrs(
                          Math.max(0, Number(e.target.value) || 0),
                        )
                      }
                    />
                  </label>
                  <label>
                    <span>Hotel ($90.000/noche)</span>
                    <input
                      type="number"
                      min={0}
                      value={viaticoHospedajeNights}
                      onChange={(e) =>
                        setViaticoHospedajeNights(
                          Math.max(0, Number(e.target.value) || 0),
                        )
                      }
                    />
                  </label>
                </div>
                <p style={{ margin: "8px 0 0", fontSize: 12 }}>
                  Total Viáticos Calculado:{" "}
                  <strong>{money(totalViaticosSimulado)}</strong>
                </p>
                {manage && data.periods[0] && totalViaticosSimulado > 0 && (
                  <div className="technical-actions" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const p0 = data.periods[0];
                        void onCommand({
                          type: "period",
                          item: {
                            ...p0,
                            fixedCosts: totalViaticosSimulado,
                            notes: `${p0.notes ? p0.notes + " | " : ""}Viáticos GPS-FOR-009: Transporte (${viaticoTransporteQty}), Alimentación (${viaticoAlimentacionQty}), Traslado (${viaticoTrasladoHrs}h), Hotel (${viaticoHospedajeNights}) = ${formatCOPCurrency(totalViaticosSimulado)}.`,
                          },
                        }).then(() =>
                          setMsg(
                            `Viáticos por ${formatCOPCurrency(totalViaticosSimulado)} aplicados al mes ${p0.month}.`,
                          ),
                        ).catch(e => setErr(e instanceof Error ? e.message : "Revisa el presupuesto disponible."));
                      }}
                    >
                      Establecer los viáticos como costo fijo del mes {data.periods[0].month}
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
    .filter((e) => assignIds.has(e.assignmentId) && e.outcome !== "cancelled")
    .reduce((s, e) => s + (e.recognizedHours ?? e.actualHours), 0);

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
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(240px, 2fr) minmax(105px, 0.7fr) minmax(125px, 0.85fr) auto",
              gap: 10,
              alignItems: "end",
            }}
          >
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
              style={{ whiteSpace: "nowrap" }}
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
  actor,
  people,
  manage,
  busy,
  onCommand,
}: {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  people: TechnicalDirectoryPerson[];
  manage: boolean;
  busy: boolean;
  onCommand: (command: TechnicalCommand) => Promise<void>;
}) {
  const defaultMonth = data.core.startDate.slice(0, 7) || today().slice(0, 7);
  const consultants = people.filter(
    (p) => p.role === "consultant" && p.active,
  );
  const firstQuoteActivity = data.activities.length === 0 ? data.core.sourceTechnical : undefined;
  const [quickOpen, setQuickOpen] = useState(Boolean(firstQuoteActivity));
  const [qTitle, setQTitle] = useState(firstQuoteActivity?.title || "");
  const [qCategory, setQCategory] = useState<NonNullable<TechnicalActivity["category"]>>("reunion_coordinacion");
  const [qMonth, setQMonth] = useState(defaultMonth);
  const [qHours, setQHours] = useState(firstQuoteActivity?.hours ? String(firstQuoteActivity.hours) : "");
  const [qReq, setQReq] = useState("");
  const [qAction, setQAction] = useState("");
  const [qDeliv, setQDeliv] = useState("");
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
  const savedPrevia = projectPriorInformation(data);
  const [diagnosticRows, setDiagnosticRows] = useState<TechnicalDiagnosticRow[]>([]);
  const [priorNotes, setPriorNotes] = useState<Record<string,string>>({});
  const priorNoteFields = { internalNotes: "Observaciones de la auditoría interna", externalNotes: "Observaciones de la auditoría externa", accidentNotes: "Observaciones de accidentalidad", preparedBy: "Diligenciado por", preparedDate: "Fecha de diligenciamiento", expectedResult: "Resultado esperado" };
  const [previaAudInternaRev, setPreviaAudInternaRev] = useState(
    savedPrevia.state.audInternaRev,
  );
  const [previaAudInternaCom, setPreviaAudInternaCom] = useState(
    savedPrevia.state.audInternaCom,
  );
  const [previaAudInternaAcc, setPreviaAudInternaAcc] = useState(
    savedPrevia.state.audInternaAcc,
  );
  const [previaAudExternaRev, setPreviaAudExternaRev] = useState(
    savedPrevia.state.audExternaRev,
  );
  const [previaAudExternaCom, setPreviaAudExternaCom] = useState(
    savedPrevia.state.audExternaCom,
  );
  const [previaAudExternaAcc, setPreviaAudExternaAcc] = useState(
    savedPrevia.state.audExternaAcc,
  );
  const [previaAccidCentros, setPreviaAccidCentros] = useState(
    savedPrevia.state.accidCentros,
  );
  const [previaAccidEventos, setPreviaAccidEventos] = useState(
    savedPrevia.state.accidEventos,
  );
  const [previaAccidDetalle, setPreviaAccidDetalle] = useState(
    savedPrevia.state.accidDetalle,
  );
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const state = savedPrevia.state;
    const stored = data.projectData?.priorInformation;
    setDiagnosticRows(stored?.additionalRows || []);
    setPriorNotes(Object.fromEntries(Object.keys(priorNoteFields).map(key => [key, String(stored?.[key as keyof typeof stored] || "")])));
    setPreviaAudInternaRev(state.audInternaRev);
    setPreviaAudInternaCom(state.audInternaCom);
    setPreviaAudInternaAcc(state.audInternaAcc);
    setPreviaAudExternaRev(state.audExternaRev);
    setPreviaAudExternaCom(state.audExternaCom);
    setPreviaAudExternaAcc(state.audExternaAcc);
    setPreviaAccidCentros(state.accidCentros);
    setPreviaAccidEventos(state.accidEventos);
    setPreviaAccidDetalle(state.accidDetalle);
  }, [data.core.id, savedPrevia.doc?.id, savedPrevia.doc?.version, JSON.stringify(data.projectData?.priorInformation)]);

  const summary = technicalSummary(data);
  const progHours = summary.plannedHours;
  const ejeHours = summary.actualHours;
  const pendHours = Math.max(0, progHours - ejeHours);
  const pctCumplimiento =
    progHours > 0 ? Math.round((ejeHours / progHours) * 100) : 0;

  const saveInformacionPreviaGps003 = async () => {
    setErr("");
    setNotice("");
    try {
      const previaValues = {
        ...priorNotes,
        additionalRows: diagnosticRows,
        audInternaRev: previaAudInternaRev, audInternaCom: previaAudInternaCom, audInternaAcc: previaAudInternaAcc,
        audExternaRev: previaAudExternaRev, audExternaCom: previaAudExternaCom, audExternaAcc: previaAudExternaAcc,
        accidCentros: previaAccidCentros, accidEventos: previaAccidEventos, accidDetalle: previaAccidDetalle,
      };
      await onCommand({ type: "project_data", field: "priorInformation", value: previaValues });
      setNotice(
        "Información previa guardada en los datos del proyecto y vinculada a su PDT.",
      );
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : "No se pudo guardar el documento de Información Previa GPS-FOR-003.",
      );
    }
  };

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
        <div
          className="technical-surface"
          style={{
            marginTop: 14,
            padding: 16,
            display: "grid",
            gap: 16,
          }}
        >
          <div style={{ borderBottom: "1px solid var(--technical-line)", paddingBottom: 10 }}>
            <small>
              HOJA 1 «INFORMACIÓN PREVIA» · GPS-FOR-003 V003 (VIG. 14/02/2026)
            </small>
            <h4 style={{ margin: "4px 0 0", fontSize: 15 }}>
              Datos previos del diagnóstico y auditorías
            </h4>
          </div>

          <div className="technical-inline-grid">
            {Object.entries(priorNoteFields).map(([key, label]) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  type={key === "preparedDate" ? "date" : "text"}
                  maxLength={3000}
                  value={priorNotes[key] || ""}
                  onChange={(e) => setPriorNotes({ ...priorNotes, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 14,
            }}
          >
            <div className="technical-subcard">
              <h5>1. Última Auditoría Interna</h5>
              <label>
                <span>Revisión / Norma</span>
                <input
                  value={previaAudInternaRev}
                  onChange={(e) => setPreviaAudInternaRev(e.target.value)}
                />
              </label>
              <label>
                <span>Comentario (Observaciones y No conformidades)</span>
                <textarea
                  rows={2}
                  value={previaAudInternaCom}
                  onChange={(e) => setPreviaAudInternaCom(e.target.value)}
                />
              </label>
              <label>
                <span>Acciones de cuidado y observaciones</span>
                <textarea
                  rows={3}
                  value={previaAudInternaAcc}
                  onChange={(e) => setPreviaAudInternaAcc(e.target.value)}
                />
              </label>
            </div>

            <div className="technical-subcard">
              <h5>2. Última Auditoría Externa</h5>
              <label>
                <span>Revisión / Norma</span>
                <input
                  value={previaAudExternaRev}
                  onChange={(e) => setPreviaAudExternaRev(e.target.value)}
                />
              </label>
              <label>
                <span>Comentario (No conformidades mayores/menores)</span>
                <textarea
                  rows={2}
                  value={previaAudExternaCom}
                  onChange={(e) => setPreviaAudExternaCom(e.target.value)}
                />
              </label>
              <label>
                <span>Acciones de cuidado y observaciones</span>
                <textarea
                  rows={3}
                  value={previaAudExternaAcc}
                  onChange={(e) => setPreviaAudExternaAcc(e.target.value)}
                />
              </label>
            </div>

            <div className="technical-subcard">
              <h5>3. Accidentalidad</h5>
              <label>
                <span>Centros de trabajo</span>
                <input
                  value={previaAccidCentros}
                  onChange={(e) => setPreviaAccidCentros(e.target.value)}
                />
              </label>
              <label>
                <span>Eventos / Accidentes registrados</span>
                <textarea
                  rows={2}
                  value={previaAccidEventos}
                  onChange={(e) => setPreviaAccidEventos(e.target.value)}
                />
              </label>
              <label>
                <span>Detalle (Días perdidos, causas y medidas de intervención)</span>
                <textarea
                  rows={3}
                  value={previaAccidDetalle}
                  onChange={(e) => setPreviaAccidDetalle(e.target.value)}
                />
              </label>
            </div>
          </div>

          <fieldset className="technical-record-table">
            <legend>Hallazgos adicionales del diagnóstico</legend>
            {diagnosticRows.length === 0 && (
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-muted)" }}>
                Sin hallazgos adicionales registrados.
              </p>
            )}
            {diagnosticRows.map((row, i) => (
              <div className="technical-subcard" key={i}>
                <div className="technical-inline-grid" style={{ margin: 0 }}>
                  {Object.entries({
                    criterion: "Criterio",
                    review: "Revisión",
                    finding: "Comentario o hallazgo",
                    action: "Acción",
                    notes: "Observaciones",
                  }).map(([key, label]) => (
                    <label key={key}>
                      <span>{label}</span>
                      <textarea
                        rows={2}
                        maxLength={3000}
                        value={row[key as keyof TechnicalDiagnosticRow]}
                        disabled={!manage || busy}
                        onChange={(e) =>
                          setDiagnosticRows(
                            diagnosticRows.map((r, j) =>
                              i === j ? { ...r, [key]: e.target.value } : r,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
                {manage && (
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() =>
                        setDiagnosticRows(diagnosticRows.filter((_, j) => j !== i))
                      }
                    >
                      Quitar fila
                    </button>
                  </div>
                )}
              </div>
            ))}
            {manage && (
              <div>
                <button
                  type="button"
                  disabled={busy || diagnosticRows.length >= 100}
                  onClick={() =>
                    setDiagnosticRows([
                      ...diagnosticRows,
                      { criterion: "", review: "", finding: "", action: "", notes: "" },
                    ])
                  }
                >
                  + Añadir hallazgo
                </button>
              </div>
            )}
          </fieldset>

          {manage && (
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
                className="action-btn-primary"
                disabled={busy}
                onClick={() => void saveInformacionPreviaGps003()}
              >
                Guardar información previa del proyecto
              </button>
            </div>
          )}
        </div>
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
                  min={0.5}
                  step="any"
                  placeholder="Ej. 4"
                  value={qHours}
                  onChange={(e) => setQHours(e.target.value)}
                />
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
                    <CoordinateLocationPicker value={visitLocation} onChange={setVisitLocation} />
                  )}
                </div>
              </div>
            )}
          </div>

          <details className="technical-subcard">
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13.5, color: "var(--technical-ink)" }}>
              3. Detalles del plan de trabajo y plantillas (opcional)
            </summary>
            <div className="technical-inline-grid" style={{ margin: "6px 0 0" }}>
              <label style={{ gridColumn: "1 / -1" }}>
                <span>Autocompletar desde plantilla oficial</span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const tpl = GPS_FOR_003_PDT_TEMPLATES[Number(e.target.value)];
                    if (!tpl) return;
                    setQTitle(tpl.title);
                    setQReq(`${tpl.chapter} · ${tpl.requirement} (${tpl.process})`);
                    setQAction(tpl.action);
                    setQDeliv(tpl.deliverables);
                    setQHours(String(tpl.suggestedHours));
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
                      const mins = exp.duracion_sugerida_min ?? exp.duracion_minutos ?? 120;
                      const hrs = Math.max(0.5, Math.round((mins / 60) * 2) / 2);
                      setQTitle(exp.titulo);
                      setQHours(String(hrs));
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
                        {exp.titulo} ({Math.round(((exp.duracion_sugerida_min ?? exp.duracion_minutos ?? 120) / 60) * 10) / 10}h)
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
                <input
                  value={qReq}
                  onChange={(e) => setQReq(e.target.value)}
                  placeholder="Ej. Todos los procesos / 4.1 Contexto"
                />
              </label>
              <label>
                <span>Entregable requerido para reconocer horas</span>
                <input
                  value={qDeliv}
                  onChange={(e) => setQDeliv(e.target.value)}
                  placeholder="Ej. Informe de diagnóstico y PDT"
                />
              </label>
              <label style={{ gridColumn: "1 / -1" }}>
                <span>Acción acordada</span>
                <input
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

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(220px, 1fr) auto",
            gap: 12,
            alignItems: "end",
          }}
        >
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
            style={{ whiteSpace: "nowrap" }}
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
    const code = tpl.templateName.split("·")[0].trim();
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
    const code = tpl.templateName.split("·")[0].trim();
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
