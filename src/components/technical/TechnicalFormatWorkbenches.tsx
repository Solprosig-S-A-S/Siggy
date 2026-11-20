import type { TechnicalDiagnosticRow } from "../../../supabase/functions/_shared/technicalProjectData";
import type { TechnicalPlanningStep } from "../../services/technicalWorkflowService";
import React, { useEffect, useState } from "react";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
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
import type { TechnicalFormKind } from "./forms/formModel";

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

  return (
    <article className="technical-surface">
      <header>
        <div>
          <small>Período mensual · Control GPS-FOR-009</small>
          <h3>{period.month}</h3>
        </div>
        <span
          className={`technical-status is-${period.approved ? "approved" : "draft"}`}
        >
          {period.approved ? "Autorizado" : "Borrador"}
        </span>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 10,
          marginBottom: 10,
        }}
      >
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
        <label>
          <span>Notas del período</span>
          <input
            type="text"
            disabled={busy || !canEditRow}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
      </div>

      <dl>
        <div className="technical-detail">
          <dt>Asignado a consultores</dt>
          <dd>
            {money(planned)} ({plannedHoursMonth} h)
          </dd>
        </div>
        <div className="technical-detail">
          <dt>Horas EJE / Horas Pend.</dt>
          <dd>
            {executedHoursMonth} h ejec. /{" "}
            {Math.max(0, plannedHoursMonth - executedHoursMonth)} h pend.
          </dd>
        </div>
        <div className="technical-detail">
          <dt>Valor devengado aprobado</dt>
          <dd>{money(recognizedPayMonth)}</dd>
        </div>
        <div className="technical-detail">
          <dt>Recurso sin usar (planificado)</dt>
          <dd>{numAuth === null ? "Pendiente" : money(numAuth - totalCommitted)}</dd>
        </div>
        <div className="technical-detail">
          <dt>Recurso sin usar (ejecutado)</dt>
          <dd>
            {numAuth === null
              ? "Pendiente"
              : money(numAuth - recognizedPayMonth - numFix)}
          </dd>
        </div>
      </dl>

      {canEditRow && (
        <div className="technical-actions" style={{ marginTop: 8 }}>
          {finance && (
            <label className="technical-check">
              <input
                type="checkbox"
                checked={approved}
                disabled={busy}
                onChange={(e) => setApproved(e.target.checked)}
              />
              Autorizado por Dirección / Operaciones
            </label>
          )}
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy}
            onClick={() => void saveInline()}
          >
            Guardar mes en línea
          </button>
          <button type="button" disabled={busy} onClick={onEditModal}>
            Formulario completo
          </button>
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
    viaticoTransporteQty * 90000 +
    viaticoAlimentacionQty * 55000 +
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

      <div className="technical-kpi-strip">
        <div>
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
          <small>Utilidad ({model.utilidadPct}%)</small>
          <strong>{money(model.valorUtilidad)}</strong>
        </div>
        <div>
          <small>Gasto Admin ({model.gastoAdminPct}%)</small>
          <strong>{money(model.valorGastoAdmin)}</strong>
        </div>
        <div>
          <small>Recurso Intervención (Máx.)</small>
          <strong>{money(model.recursoIntervencion)}</strong>
        </div>
        <div>
          <small>Imprevisto ({model.imprevistoPct}%)</small>
          <strong>{money(model.valorImprevisto)}</strong>
        </div>
        <div>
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
          <small>Valor Máx. Hora / Con Imprev.</small>
          <strong>
            {money(model.valorMaximoHora)}/h ·{" "}
            {money(model.valorHoraPromedioConImprevisto)}/h
          </strong>
        </div>
      </div>

      <div
        className="technical-actions"
        style={{ marginTop: 10, flexWrap: "wrap" }}
      >
        {manage && (
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy}
            onClick={() => void generateAllMonths()}
          >
            Generar / actualizar los {Math.min(projectMonths.length, numeroMeses)}{" "}
            mes(es) del proyecto con este cálculo (GPS-FOR-009)
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowSheetsPanel((prev) => !prev)}
        >
          {showSheetsPanel
            ? "Ocultar Sábanas GPS-FOR-009"
            : "Ver Sábanas GPS-FOR-009 (Matriz Consultor × Mes · Tarifas por Perfil · Oferta y Viáticos)"}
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
                <div className="technical-inline-grid">
                  <label>
                    <span>Transporte ($90.000 c/u)</span>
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
                    <span>Alimentación ($55.000/día)</span>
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
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 10,
            marginBottom: 12,
          }}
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
        <dl>
          <div className="technical-detail">
            <dt>Requisito / Proceso</dt>
            <dd>{activity.requirement || "Sin registrar"}</dd>
          </div>
          <div className="technical-detail">
            <dt>Hallazgo / Comentario</dt>
            <dd>{activity.finding || activity.description || "Sin registrar"}</dd>
          </div>
          <div className="technical-detail">
            <dt>Acción del PDT</dt>
            <dd>{activity.action || "Sin registrar"}</dd>
          </div>
          <div className="technical-detail">
            <dt>Entregable tarea</dt>
            <dd>{activity.deliverables || "Sin registrar"}</dd>
          </div>
          <div className="technical-detail">
            <dt>Fecha entrega</dt>
            <dd>{activity.dueDate || "Sin registrar"}</dd>
          </div>
          <div className="technical-detail">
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
          style={{ marginTop: 10, display: "grid", gap: 8 }}
        >
          <strong>Asignación rápida de consultor en esta actividad:</strong>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: 8,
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
              <span>Horas asignadas</span>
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
                ? "Actualizar / Reasignar consultor"
                : "+ Asignar consultor"}
            </button>
          </div>
        </div>
      )}

      <div
        className="technical-actions"
        style={{ marginTop: 10, flexWrap: "wrap", alignItems: "center" }}
      >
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
        {review && (
          <>
            <input
              type="number"
              min={0}
              max={100}
              style={{ width: 76 }}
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
              Verificar {quickPct}% en 1 clic
            </button>
            <button type="button" disabled={busy} onClick={onReviewActivity}>
              Revisión con nota
            </button>
          </>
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
  const [quickOpen, setQuickOpen] = useState(false);
  const [qTitle, setQTitle] = useState("");
  const [qMonth, setQMonth] = useState(defaultMonth);
  const [qHours, setQHours] = useState("");
  const [qReq, setQReq] = useState("");
  const [qAction, setQAction] = useState("");
  const [qDeliv, setQDeliv] = useState("");
  const [qOrderId, setQOrderId] = useState("");
  const [qDue, setQDue] = useState(data.core.endDate || "");
  const [qConsultant, setQConsultant] = useState("");
  const [qRate, setQRate] = useState("");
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
          category: "reunion_coordinacion",
          title: qTitle.trim(),
          description: qAction.trim(),
          month: qMonth,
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
        if (person) {
          const rawRate = qRate.trim() === "" ? null : Number(qRate);

          steps.push({
            type: "assignment",
            item: {
              id: crypto.randomUUID(),
              activityId: actId,
              facilitatorId: person.id,
              personName: person.name,
              userId: person.userId || null,
              hours: hrs,
              hourlyPay: rawRate,
              start: "",
              end: "",
              location: null,
              notes: `Asignado al crear actividad ${qTitle.trim()}`,
              status: "planned",
              reason: "",
              requiredDocumentType: "visit_record",
              documentDueDate: qDue,
            },
          });
        }
      }
      await onCommand({ type: "planning_batch", steps });
      setQTitle("");
      setQReq("");
      setQAction("");
      setQDeliv("");
      setNotice("Actividad creada (y consultor asignado si se seleccionó).");
    } catch (ex) {
      setErr(
        ex instanceof Error ? ex.message : "No se pudo crear la actividad.",
      );
    }
  };

  return (
    <section className="technical-surface" style={{ marginBottom: 14 }}>
      <header>
        <div>
          <small>
            CRONOGRAMA PDT (GPS-FOR-003 V003) · GESTIÓN DE ACTIVIDADES
            (GPS-FOR-011 V002)
          </small>
          <h3>
            PROG: {progHours} h · EJE: {ejeHours} h · PENDIENTES: {pendHours} h ·
            Cumplimiento: {pctCumplimiento}%
          </h3>
        </div>
        <div className="technical-actions">
          <TechnicalExportMenu label="Exportar Cronograma (GPS-FOR-003)" onExport={(format) => exportTechnicalPdtCronogramaGps003(data, format)} />
          <TechnicalExportMenu label="Exportar Gestión Actividades (GPS-FOR-011)" onExport={(format) => exportTechnicalActivityManagementGps011(data, format)} />
        </div>
      </header>

      {manage && (
        <div className="technical-actions" style={{ marginTop: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy}
            onClick={() => setQuickOpen((prev) => !prev)}
          >
            {quickOpen
              ? "Ocultar creación rápida"
              : "+ Crear actividad y asignar consultor en 1 paso"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowPreviaPanel((prev) => !prev)}
          >
            {showPreviaPanel
              ? "Ocultar ÍTEM A: Información Previa"
              : "ÍTEM A: Información Previa (Hoja 1 · GPS-FOR-003)"}
          </button>
        </div>
      )}

      {showPreviaPanel && (
        <div
          className="technical-surface"
          style={{
            marginTop: 12,
            padding: 12,
            display: "grid",
            gap: 10,
          }}
        >
          <div>
            <small>
              HOJA 1 «INFORMACIÓN PREVIA» · GPS-FOR-003 V003 (VIG. 14/02/2026)
            </small>
            <h4 style={{ margin: "4px 0" }}>
              ÍTEMS A: Última Auditoría Interna · Última Auditoría Externa · Accidentalidad
            </h4>
            <div className="technical-inline-grid">{Object.entries(priorNoteFields).map(([key,label]) => <label key={key}>{label}<input type={key === "preparedDate" ? "date" : "text"} maxLength={3000} value={priorNotes[key] || ""} onChange={e => setPriorNotes({...priorNotes,[key]:e.target.value})} /></label>)}</div>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 10,
            }}
          >
            <div style={{ display: "grid", gap: 6 }}>
              <strong>1. Última Auditoría Interna</strong>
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

            <div style={{ display: "grid", gap: 6 }}>
              <strong>2. Última Auditoría Externa</strong>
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

            <div style={{ display: "grid", gap: 6 }}>
              <strong>3. Accidentalidad</strong>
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
          <fieldset className="technical-record-table"><legend>Hallazgos adicionales del diagnóstico</legend>
            {diagnosticRows.map((row,i) => <div className="technical-inline-grid" key={i}>{Object.entries({criterion:"Criterio",review:"Revisión",finding:"Comentario o hallazgo",action:"Acción",notes:"Observaciones"}).map(([key,label]) =>
              <label key={key}>{label}<textarea rows={2} maxLength={3000} value={row[key as keyof TechnicalDiagnosticRow]} disabled={!manage || busy} onChange={e => setDiagnosticRows(diagnosticRows.map((r,j) => i === j ? {...r,[key]:e.target.value} : r))} /></label>)}
              {manage && <button type="button" onClick={() => setDiagnosticRows(diagnosticRows.filter((_,j) => j !== i))}>Quitar fila</button>}</div>)}
            {manage && <button type="button" disabled={busy || diagnosticRows.length >= 100} onClick={() => setDiagnosticRows([...diagnosticRows,{criterion:"",review:"",finding:"",action:"",notes:""}])}>Añadir hallazgo</button>}
          </fieldset>
          {manage && (
            <div className="technical-actions">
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
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
            gap: 10,
            marginTop: 12,
            paddingTop: 12,
            borderTop: "1px solid var(--border-subtle, #cbd5e1)",
          }}
        >
          <label style={{ gridColumn: "1 / -1" }}>
            <span>Autocompletar desde plantilla oficial (opcional)</span>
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
          <label>
            <span>Actividad<TechnicalRequiredMark /></span>
            <input
              required
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              placeholder="Ej. Diagnóstico Integral SGI"
            />
          </label>
          <label>
            <span>Mes (AAAA-MM)<TechnicalRequiredMark /></span>
            <input
              required
              type="month"
              value={qMonth}
              onChange={(e) => setQMonth(e.target.value)}
            />
          </label>
          <label><span>Orden que respalda la actividad</span>
            <select value={qOrderId} onChange={e => setQOrderId(e.target.value)}>
              <option value="">Sin orden vinculada</option>
              {data.orders.filter(o => o.status === "active" || o.status === "provisional").map(o => <option key={o.id} value={o.id}>{o.reference} · {o.arl}</option>)}
            </select>
          </label>
          <label>
            <span>Horas PROG<TechnicalRequiredMark /></span>
            <input
              required
              type="number"
              min={0.5}
              step="any"
              value={qHours}
              onChange={(e) => setQHours(e.target.value)}
            />
          </label>
          <label>
            <span>Fecha entrega</span>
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
          <label>
            <span>Asignar consultor de una vez (opcional)</span>
            <select
              value={qConsultant}
              onChange={(e) => {
                setQConsultant(e.target.value);
                const found = consultants.find((c) => c.id === e.target.value);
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
          <div className="technical-actions" style={{ alignSelf: "end" }}>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={busy || !qTitle.trim()}
            >
              Guardar actividad {qConsultant ? "+ asignación" : ""}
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
      <header>
        <div>
          <small>GPS-FOR-009 · DISTRIBUCIÓN MENSUAL Y TARIFA CONSULTOR</small>
          <h3>Asignación rápida de consultor (sin pasos intermedios)</h3>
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
      {selectedOrder && <p>Orden {selectedOrder.reference} · {selectedOrder.contact} · {selectedOrder.notes} · Máximo por hora: {money(selectedOrder.paymentCeiling)}</p>}
      {remaining !== null && <p>Recurso disponible del mes: {money(remaining)}{Number(hourlyPay) > 0 && " · Horas disponibles a la tarifa indicada: " + (Math.floor(Math.max(0,remaining) / Number(hourlyPay) * 100) / 100)}</p>}
      <form
        onSubmit={submitQuickAssign}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 10,
          marginTop: 10,
        }}
      >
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
        <label>
          <span>Indicaciones / Actividad</span>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Acompañamiento semanal"
          />
        </label>
        <div className="technical-actions" style={{ alignSelf: "end" }}>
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
      attachments: [
        {
          name: `${code}_Generado_SIGGY.html`,
          url: `/_siggy/files/official/${code.toLowerCase()}-${crypto.randomUUID()}.html`,
        },
      ],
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
    <div style={{ marginTop: 10 }}>
      <div className="technical-actions" style={{ flexWrap: "wrap" }}>
        {manage && assignment.status !== "cancelled" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditOpen((prev) => !prev)}
          >
            {editOpen
              ? "Ocultar edición rápida"
              : "Editar horas / tarifa / cambiar consultor"}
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
            marginTop: 8,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
            gap: 8,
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
    String(execution.recognizedHours ?? execution.actualHours),
  );
  const [notes, setNotes] = useState(
    execution.reviewNotes || "",
  );
  const [err, setErr] = useState("");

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
      attachments: [
        {
          name: `${code}_Generado_SIGGY.html`,
          url: `/_siggy/files/official/${code.toLowerCase()}-${crypto.randomUUID()}.html`,
        },
      ],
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
            marginTop: 8,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 8,
            alignItems: "end",
          }}
        >
          <label>
            <span>Horas reconocidas (Aprobación rápida)<TechnicalRequiredMark /></span>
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
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div className="technical-actions">
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy || !notes.trim()}
              onClick={() =>
                void onCommand({
                  type: "review_execution",
                  id: execution.id,
                  approved: true,
                  recognizedHours: Math.max(0, Number(recHours) || 0),
                  notes,
                }).catch((e) =>
                  setErr(e instanceof Error ? e.message : "Error al aprobar"),
                )
              }
            >
              Aprobar horas en 1 clic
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
  onSection: (section: "plan" | "reports") => void;
}) {
  const launch = (type: TechnicalDocument["type"], label: string) => {
    const tpl = buildOfficialDocumentTemplateContent(type);
    const firstAssign =
      data.assignments.find((a) => a.facilitatorId === actor.facilitatorId) ||
      data.assignments[0];
    const firstAct =
      data.activities.find((a) => a.id === firstAssign?.activityId) ||
      data.activities[0];
    onOpenModal("document", {
      id: crypto.randomUUID(),
      assignmentId: null,
      activityId: null,
      executionId: null,
      type,
      title: `${label} — ${data.core.company}`,
      period: firstAct?.month || today().slice(0, 7),
      summary: "",
      results: "",
      commitments: "",
      attachments: [
        {
          name: `${tpl.templateName.split("·")[0].trim()}_Generado_SIGGY.html`,
          url: `/_siggy/files/official/${tpl.templateName.split("·")[0].trim().toLowerCase()}-${crypto.randomUUID()}.html`,
        },
      ],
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
      <header>
        <div>
          <small>SERVICIOS Y SEGUIMIENTO DEL PROYECTO</small>
          <h3>Registrar el servicio prestado o el seguimiento semanal</h3>
        </div>
      </header>
      <div
        className="technical-actions"
        style={{ marginTop: 10, flexWrap: "wrap" }}
      >
        <button
          type="button"
          className="action-btn-primary"
          disabled={busy}
          onClick={() => launch("visit_record", "Acta de Servicios GPS-FOR-001")}
        >
          + Registrar servicio / reunión (001)
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            launch("weekly_report", "Reporte Semanal In Situ GPS-FOR-004")
          }
        >
          + Registrar seguimiento semanal (004)
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSection("plan")}
        >
          Ver actividades y cronograma del proyecto →
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSection("reports")}
        >
          Ver avance del proyecto →
        </button>
      </div>
    </section>
  );
}

export function TechnicalBoardGuidedAssistant({
  people,
  incomingCount,
  firstIncomingLabel,
  projectsCount,
  firstProjectLabel,
  busy,
  onReceiveFirstQuote,
  onOpenFirstProject,
  onCreateNewProject,
}: {
  people: TechnicalDirectoryPerson[];
  incomingCount: number;
  firstIncomingLabel?: string;
  projectsCount: number;
  firstProjectLabel?: string;
  busy: boolean;
  onReceiveFirstQuote?: () => void;
  onOpenFirstProject?: () => void;
  onCreateNewProject: () => void;
}) {
  const activeConsultants = people.filter(
    (p) => p.role === "consultant" && p.active,
  );
  const withRate = activeConsultants.filter((p) => (p.hourlyRate ?? 0) > 0);

  return (
    <section
      className="technical-surface"
      style={{
        marginBottom: 16,
        borderLeft: "4px solid var(--technical-accent)",
        background: "var(--technical-soft)",
      }}
    >
      <header>
        <div>
          <small>ASISTENTE INTERACTIVO DE INICIO · LÍNEA B TÉCNICA</small>
          <h3>
            {incomingCount > 0
              ? `Tienes ${incomingCount} propuesta(s) comercial(es) aprobada(s) lista(s) para iniciar operación`
              : projectsCount === 0
                ? "Empieza creando tu primer proyecto o servicio técnico guiado"
                : `Tienes ${projectsCount} proyecto(s) activo(s) · ${activeConsultants.length} consultor(es) disponible(s)`}
          </h3>
        </div>
        <span className="technical-status is-approved">
          {withRate.length}/{activeConsultants.length} consultores con tarifa
        </span>
      </header>
      <p className="technical-muted" style={{ margin: "6px 0 12px" }}>
        {incomingCount > 0
          ? "Paso recomendado: Recibe la propuesta aprobada del Cotizador para que SIGGY cree automáticamente el expediente con cliente, NIT, alcance y horas, y te lleve al asistente paso a paso del proyecto."
          : projectsCount === 0
            ? "Paso recomendado: Crea un nuevo proyecto (por Orden ARL, Cotización o Provisional). Una vez abierto, el asistente superior te guiará por los 8 pasos oficiales (GPS-FOR-009 → 003/011 → Asignación → Ejecución → Actas 001/004 → Informe 005)."
            : "Selecciona una acción rápida para iniciar un proyecto nuevo o continuar exactamente en el paso pendiente de tu proyecto actual:"}
      </p>
      <div className="technical-actions" style={{ flexWrap: "wrap" }}>
        {incomingCount > 0 && onReceiveFirstQuote && (
          <button
            type="button"
            className="action-btn-primary"
            disabled={busy}
            onClick={onReceiveFirstQuote}
          >
            1. Recibir propuesta aprobada ({firstIncomingLabel}) →
          </button>
        )}
        <button
          type="button"
          className={incomingCount === 0 ? "action-btn-primary" : undefined}
          disabled={busy}
          onClick={onCreateNewProject}
        >
          + Crear proyecto o servicio nuevo (Orden ARL / Provisional)
        </button>
        {projectsCount > 0 && onOpenFirstProject && (
          <button type="button" disabled={busy} onClick={onOpenFirstProject}>
            Continuar proyecto «{firstProjectLabel}» →
          </button>
        )}
      </div>
    </section>
  );
}

export function TechnicalProjectGuidedStepper({
  data,
  currentSection,
  busy,
  onSelectSection,
  onOpenModal,
}: {
  data: TechnicalWorkspace;
  currentSection: string;
  busy: boolean;
  onSelectSection: (section: any) => void;
  onOpenModal: (kind: TechnicalFormKind) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const summary = technicalSummary(data);
  const activeActs = data.activities.filter((a) => a.status !== "cancelled");
  const activeAssigns = data.assignments.filter((a) => a.status !== "cancelled");
  const approvedExecs = data.executions.filter(
    (e) => e.review === "approved" && e.outcome !== "cancelled",
  );
  const pendingExecs = data.executions.filter((e) => e.review === "pending");

  const steps = [
    {
      num: 1,
      id: "orders",
      shortTitle: "1. Orden ARL",
      format: "Contrato / Orden",
      done: data.orders.length > 0 || data.core.origin === "quotation",
      badge:
        data.orders.length > 0
          ? `${data.orders.length} orden(es)`
          : data.core.origin === "quotation"
            ? "Por cotización"
            : "Pendiente",
      whatToDo:
        "Registra la orden de servicio ARL o contrato con sus horas autorizadas, valor facturado/h y tope de pago/h al consultor.",
      inSectionHint:
        "Estás en Órdenes ARL: Pulsa «+ Añadir registro» (o el botón de abajo) para registrar el número de orden, horas autorizadas y tope de tarifa/hora.",
      directModal: "order" as TechnicalFormKind | null,
      directLabel: "+ Registrar orden ahora",
    },
    {
      num: 2,
      id: "budget",
      shortTitle: "2. Presupuesto",
      format: "GPS-FOR-009",
      done:
        data.periods.length > 0 &&
        data.periods.some((p) => (p.authorizedAmount ?? 0) > 0),
      badge:
        data.periods.length > 0 ? `${data.periods.length} mes(es)` : "Pendiente",
      whatToDo:
        "Calcula la distribución financiera GPS-FOR-009 (Valor Antes de IVA, Retención 11,8%, Utilidad, Gasto Admin, Imprevisto 10%) y genera los meses del contrato en 1 clic.",
      inSectionHint:
        "Estás en Presupuesto mensual: Verifica el Valor Antes de IVA en la tarjeta superior y pulsa el botón azul «Generar / actualizar los meses del proyecto con este cálculo (GPS-FOR-009)».",
      directModal: null,
      directLabel: "Ir a generar presupuesto GPS-FOR-009 →",
    },
    {
      num: 3,
      id: "plan",
      shortTitle: "3. Cronograma PDT",
      format: "GPS-FOR-003 / 011",
      done: activeActs.length > 0,
      badge:
        activeActs.length > 0
          ? `${activeActs.length} act. (${summary.plannedHours}h)`
          : "Pendiente",
      whatToDo:
        "Diligencia la información previa y registra el plan del proyecto: requisitos, hallazgos, acciones, procesos, horas, entregables y fechas.",
      inSectionHint:
        "Diligencia los datos del PDT y añade las actividades acordadas para este proyecto. Cada actividad alimenta la asignación, la ejecución y el seguimiento.",
      directModal: null,
      directLabel: "Diligenciar plan de trabajo →",
    },
    {
      num: 4,
      id: "assignments",
      shortTitle: "4. Asignaciones",
      format: "GPS-FOR-009",
      done: activeAssigns.length > 0 && summary.unassigned === 0,
      badge:
        activeAssigns.length > 0
          ? `${activeAssigns.length} asig. (${summary.unassigned} sin asig.)`
          : "Pendiente",
      whatToDo:
        "Asigna un consultor activo con sus horas y tarifa/hora a las actividades del PDT (o reasigna en 1 clic si cambió el profesional).",
      inSectionHint:
        "Estás en Asignaciones: Usa la barra «Asignación rápida de consultor» de abajo para elegir actividad, consultor, horas y tarifa, y pulsa «+ Asignar consultor».",
      directModal: null,
      directLabel: "Ir a asignar consultores →",
    },
    {
      num: 5,
      id: "execution",
      shortTitle: "5. Ejecución",
      format: "Horas EJE",
      done: approvedExecs.length > 0 && pendingExecs.length === 0,
      badge:
        approvedExecs.length > 0
          ? `${summary.recognizedHours}h aprob.`
          : pendingExecs.length > 0
            ? `${pendingExecs.length} por aprobar`
            : "Pendiente",
      whatToDo:
        pendingExecs.length > 0
          ? `Tienes ${pendingExecs.length} ejecución(es) reportada(s) pendiente(s) de aprobación del Director.`
          : "Registra las horas reales trabajadas por el consultor desde su tarjeta de asignación y apruébalas en 1 clic como Director.",
      inSectionHint:
        pendingExecs.length > 0
          ? "Estás en Ejecución: Revisa las horas reconocidas en la tarjeta de abajo y pulsa «Aprobar horas en 1 clic»."
          : "Para registrar horas trabajadas, ve a «04 · Asignaciones» y pulsa «+ Registrar ejecución» en la tarjeta del consultor, o haz clic en el botón de abajo.",
      directModal: "execution" as TechnicalFormKind | null,
      directLabel:
        pendingExecs.length > 0
          ? "Ir a aprobar horas en 1 clic →"
          : "+ Registrar ejecución ahora",
    },
    {
      num: 6,
      id: "documents",
      shortTitle: "6. Actas / Reportes",
      format: "GPS-FOR-001 / 004",
      done: data.documents.some((d) => d.type === "visit_record" || d.type === "weekly_report"),
      badge:
        data.documents.length > 0
          ? `${data.documents.length} doc(s)`
          : "Pendiente",
      whatToDo:
        "Registra los datos del servicio: responsable, asistentes, actividades desarrolladas, resultados y compromisos. Para el seguimiento semanal, diligencia las actividades, horas, evidencias y atrasos.",
      inSectionHint:
        "Diligencia el servicio o el seguimiento semanal del proyecto en sus campos y tablas. Los archivos se obtienen de estos datos cuando se necesitan.",
      directModal: null,
      directLabel: "Registrar servicio o seguimiento →",
    },
    {
      num: 7,
      id: "reports",
      shortTitle: "7. Informe Avance",
      format: "GPS-FOR-005",
      done: data.reports.length > 0,
      badge:
        data.reports.length > 0
          ? `${data.reports.length} informe(s)`
          : "Pendiente",
      whatToDo:
        "Consolida el Informe de Avance Proyecto (GPS-FOR-005 V003) del corte con aportes de consultores, causas de atraso y expórtalo.",
      inSectionHint:
        "Estás en Informes: Pulsa «+ Consolidar Informe GPS-FOR-005» para crear el corte del período y luego descárgalo con «Exportar Informe de Avance (GPS-FOR-005 V003)».",
      directModal: "report" as TechnicalFormKind | null,
      directLabel: "+ Crear Informe de Avance GPS-FOR-005",
    },
    {
      num: 8,
      id: "finance",
      shortTitle: "8. Pagos y Cierre",
      format: "GPS-FOR-009",
      done: data.finance.length > 0 || data.state === "closed",
      badge:
        data.finance.length > 0
          ? `${data.finance.length} mov.`
          : "Al liquidar",
      whatToDo:
        "Verifica la Matriz Consultor × Mes y Recurso Sin Usar, y registra pagos a consultores (según devengado aprobado) y facturas al cliente.",
      inSectionHint:
        "Estás en Facturación y pagos: Pulsa «+ Registrar movimiento financiero» para asentar el pago al consultor o la factura emitida al cliente/ARL.",
      directModal: "finance" as TechnicalFormKind | null,
      directLabel: "+ Registrar pago o factura",
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const recommendedStep =
    steps.find((s) => !s.done) || steps[steps.length - 1];
  const focusedStep =
    steps.find((s) => s.id === currentSection) || recommendedStep;
  const currentIdx = steps.findIndex((s) => s.id === focusedStep.id);
  const prevStep = currentIdx > 0 ? steps[currentIdx - 1] : null;
  const nextStep =
    currentIdx < steps.length - 1 ? steps[currentIdx + 1] : null;

  return (
    <section
      className="technical-surface"
      aria-label="Asistente guiado paso a paso del proyecto"
      style={{
        marginBottom: 18,
        borderLeft: "4px solid var(--technical-accent)",
        padding: "14px 18px",
      }}
    >
      <header style={{ alignItems: "center" }}>
        <div>
          <small>
            GUÍA INTERACTIVA DEL PROYECTO · {completedCount} DE {steps.length}{" "}
            ETAPAS COMPLETADAS
          </small>
          <h3 style={{ margin: "2px 0 0", fontSize: 15 }}>
            Siguiente paso recomendado: Paso {recommendedStep.num} (
            {recommendedStep.shortTitle} · {recommendedStep.format})
          </h3>
        </div>
        <div className="technical-actions">
          {currentSection !== recommendedStep.id && (
            <button
              type="button"
              className="action-btn-primary"
              disabled={busy}
              onClick={() => onSelectSection(recommendedStep.id)}
            >
              Ir al paso recomendado ({recommendedStep.shortTitle}) →
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
          >
            {collapsed ? "Mostrar asistente paso a paso" : "Compactar guía"}
          </button>
        </div>
      </header>

      {!collapsed && (
        <>
          <div
            role="navigation"
            aria-label="Etapas del proyecto técnico"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))",
              gap: 6,
              margin: "12px 0",
            }}
          >
            {steps.map((s) => {
              const isCurrentTab = currentSection === s.id;
              const isRecommended = recommendedStep.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSection(s.id)}
                  style={{
                    textAlign: "left",
                    padding: "8px 10px",
                    borderColor: isCurrentTab
                      ? "var(--technical-accent)"
                      : isRecommended
                        ? "#b48641"
                        : undefined,
                    background: isCurrentTab
                      ? "var(--technical-soft)"
                      : s.done
                        ? "#eef7f3"
                        : undefined,
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: s.done
                        ? "#2c6854"
                        : isRecommended
                          ? "#855e26"
                          : "var(--technical-accent)",
                    }}
                  >
                    {s.done ? "✓ LISTO" : isRecommended ? "● SIGUIENTE" : `PASO ${s.num}`} ·{" "}
                    {s.format}
                  </span>
                  <strong style={{ fontSize: 12 }}>{s.shortTitle}</strong>
                  <small style={{ fontSize: 10.5, opacity: 0.85 }}>
                    {s.badge}
                  </small>
                </button>
              );
            })}
          </div>

          <div
            style={{
              padding: "10px 14px",
              borderRadius: 8,
              background: "var(--technical-soft)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: "1 1 360px" }}>
              <strong style={{ fontSize: 13 }}>
                {currentSection === focusedStep.id
                  ? `Estás en ${focusedStep.shortTitle} (${focusedStep.format}):`
                  : `Qué hacer en ${recommendedStep.shortTitle} (${recommendedStep.format}):`}
              </strong>
              <p style={{ margin: "3px 0 0", fontSize: 12.5 }}>
                {currentSection === focusedStep.id
                  ? focusedStep.inSectionHint
                  : recommendedStep.whatToDo}
              </p>
            </div>
            <div className="technical-actions">
              {prevStep && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectSection(prevStep.id)}
                >
                  ← {prevStep.shortTitle}
                </button>
              )}
              {currentSection !== recommendedStep.id ? (
                <button
                  type="button"
                  className="action-btn-primary"
                  disabled={busy}
                  onClick={() => onSelectSection(recommendedStep.id)}
                >
                  Hacer este paso ahora ({recommendedStep.shortTitle}) →
                </button>
              ) : (
                focusedStep.directModal && (
                  <button
                    type="button"
                    className="action-btn-primary"
                    disabled={busy}
                    onClick={() => onOpenModal(focusedStep.directModal!)}
                  >
                    {focusedStep.directLabel}
                  </button>
                )
              )}
              {nextStep && (
                <button
                  type="button"
                  className={
                    currentSection === focusedStep.id && focusedStep.done
                      ? "action-btn-primary"
                      : undefined
                  }
                  disabled={busy}
                  onClick={() => onSelectSection(nextStep.id)}
                >
                  Siguiente: {nextStep.shortTitle} →
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
