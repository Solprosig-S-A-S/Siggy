import { TechnicalBillingApproval } from "./TechnicalReviewControls";
import { canReviewTechnicalItem } from "../../../supabase/functions/_shared/technicalReviewRouting.ts";
import { TechnicalSupportReview } from "./TechnicalSupportReview";
import { TechnicalSatisfaction } from "./TechnicalSatisfaction";
import {
  exportTechnicalReport,
  exportTechnicalCompliance,
  exportTechnicalDocumentOfficial,
  exportTechnicalPdtCronogramaGps003,
  exportTechnicalActivityManagementGps011,
  exportTechnicalFinancialControlGps009,
} from "../../services/technicalExportService";
import { calculateGpsFor009FinancialControl } from "../../services/technicalOfficialFormats";
import React, { useState } from "react";
import { TechnicalExportMenu } from "./TechnicalExportMenu";
import { TechnicalClientReviewLink } from "./TechnicalClientReviewLink";
import { TechnicalOperationalRecordView } from "./TechnicalOperationalRecordEditor";
import { formatCOPCurrency } from "../../lib/supabase";
import { resolveStoredFileUrl } from "../../services/fileUploadService";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  canReviewTechnical,
  technicalAlerts,
  technicalClosureBlockers,
  technicalConsultantEconomics,
  technicalMonthlyBalance,
  technicalOrderControl,
  technicalAssignmentOrder,
  technicalSummary,
  technicalAllocationHours,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalDirectoryPerson,
  TechnicalWorkspace,
} from "../../services/technicalWorkflowService";
import {
  Gps003And011PdtHeaderWorkbench,
  Gps009BudgetGeneratorBar,
  Gps009PeriodInlineRow,
  Gps009QuickAssignmentBar,
  GpsAssignmentInlineActions,
  GpsDocumentsLauncherBar,
  GpsExecutionQuickApproveRow,
  GpsPdtActivityInlineCard,
} from "./TechnicalFormatWorkbenches";
import {
  emptyTechnicalItem,
  TECHNICAL_LABELS as labels,
  TECHNICAL_SECTIONS,
} from "./forms/formModel";
import type {
  TechnicalFormKind,
  TechnicalSection,
} from "./forms/formModel";
export function TechnicalEmpty({ children }: { children: React.ReactNode }) {
  return (
    <div className="technical-empty">
      <span aria-hidden="true">◇</span>
      <p>{children}</p>
    </div>
  );
}
export function TechnicalStatus({ value }: { value: string }) {
  return (
    <span className={`technical-status is-${value}`}>
      {labels[value] || value}
    </span>
  );
}
const money = (value: number | null) =>
  value === null ? "Por registrar" : formatCOPCurrency(value);
function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="technical-detail">
      <dt>{label}</dt>
      <dd>{children === "" || children == null ? "Sin registrar" : children}</dd>
    </div>
  );
}
interface Props {
  filterText?: string;
  filterMonth?: string;
  data: TechnicalWorkspace;
  people?: TechnicalDirectoryPerson[];
  section: TechnicalSection;
  actor: TechnicalActor;
  busy: boolean;
  onEdit: (kind: TechnicalFormKind, item: Record<string, unknown>) => void;
  onCommand: (command: TechnicalCommand) => Promise<void>;
  onReview: (
    type: "execution" | "document" | "close" | "activity",
    id: string,
  ) => void;
  onSection: (section: TechnicalSection) => void;
  onOpenCalendar?: (id: string) => void;
  clientReviewsEnabled?: boolean;
  reviewRevision?: number;
  focusAssignment?: { id: string; request: string };
}
function ContributionEditor({
  data,
  reportId,
  actor,
  onCommand,
  busy,
}: Pick<Props, "data" | "actor" | "onCommand" | "busy"> & {
  reportId: string;
}) {
  const report = data.reports.find((item) => item.id === reportId)!;
  const people = report.contributors.filter(
    (person) =>
      person.facilitatorId === actor.facilitatorId || data.assignments.some(a => a.facilitatorId === person.facilitatorId && a.userId === actor.id),
  );
  const [personId, setPersonId] = useState(people[0]?.facilitatorId || ""),
    [text, setText] = useState(people[0]?.text || ""),
    [error, setError] = useState("");
  const save = async (submitted: boolean) => {
    setError("");
    try {
      await onCommand({
        type: "contribution",
        id: reportId,
        facilitatorId: personId,
        text,
        submitted,
      });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar el aporte.",
      );
    }
  };
  if (!people.length) return null;
  return (
    <div className="technical-contribution">
      <label>
        Aporte de
        <select
          value={personId}
          onChange={(event) => {
            setPersonId(event.target.value);
            setText(
              people.find(
                (person) => person.facilitatorId === event.target.value,
              )?.text || "",
            );
          }}
        >
          {people.map((person) => (
            <option key={person.facilitatorId} value={person.facilitatorId}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Trabajo realizado, resultados y obstáculos
        <textarea
          rows={4}
          value={text}
          maxLength={10000}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="technical-actions">
        <button
          type="button"
          disabled={busy || !personId}
          onClick={() => void save(false)}
        >
          Guardar avance
        </button>
        <button
          type="button"
          disabled={busy || !personId || !text.trim()}
          onClick={() => void save(true)}
        >
          Presentar aporte
        </button>
      </div>
      {error && (
        <p role="alert" className="technical-error">
          {error}
        </p>
      )}
    </div>
  );
}
const EMPTY_PEOPLE: TechnicalDirectoryPerson[] = [];
export function TechnicalSections({
  data,
  people = EMPTY_PEOPLE,
  filterText = "",
  filterMonth = "",
  section,
  actor,
  busy,
  onEdit,
  onCommand,
  onReview,
  onSection,
  onOpenCalendar,
  clientReviewsEnabled = false,
  reviewRevision,
  focusAssignment,
}: Props) {
  const manage = canManageTechnical(actor) && data.state !== "closed",
    review = canReviewTechnical(actor, data) && data.state !== "closed",
    finance = canManageTechnicalFinance(actor),
    summary = technicalSummary(data);
  const edit = (kind: TechnicalFormKind, item: object) =>
    onEdit(kind, item as Record<string, unknown>);
  const activityName = (id: string | null) =>
    data.activities.find((item) => item.id === id)?.title ||
    "Sin actividad relacionada";
  const editButton = (
    kind: TechnicalFormKind,
    item: object,
    allowed = manage,
  ) =>
    allowed && (
      <button type="button" disabled={busy} onClick={() => edit(kind, item)}>
        Abrir / modificar
      </button>
    );
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es");
  const matches = (value: unknown, month: string) =>
    (!filterText ||
      normalize(JSON.stringify(value) || "").includes(normalize(filterText))) &&
    (!filterMonth || month === filterMonth);
  const activityMonth = (id: string | null | undefined) =>
    data.activities.find((item) => item.id === id)?.month || "";
  const visibleOrders = data.orders.filter((item) =>
    matches(
      item,
      filterMonth &&
        item.startDate.slice(0, 7) <= filterMonth &&
        item.endDate.slice(0, 7) >= filterMonth
        ? filterMonth
        : "",
    ),
  );
  const visiblePeriods = data.periods.filter((item) =>
    matches(item, item.month),
  );
  const visibleActivities = data.activities.filter((item) =>
    matches(item, item.month),
  );
  const visibleAssignments = data.assignments.filter((item) =>
    matches(
      { ...item, activity: activityName(item.activityId) },
      activityMonth(item.activityId),
    ),
  );
  const visibleExecutions = data.executions.filter((item) =>
    matches(
      {
        ...item,
        consultor: data.assignments.find(
          (person) => person.id === item.assignmentId,
        )?.personName,
      },
      item.date.slice(0, 7),
    ),
  );
  const visibleDocuments = data.documents.filter((item) =>
    matches(item, activityMonth(item.activityId) || item.period.slice(0, 7)),
  );
  const visibleIssues = data.issues.filter((item) =>
    matches(item, item.dueDate.slice(0, 7) || activityMonth(item.activityId)),
  );
  const visibleReports = data.reports.filter((item) =>
    matches(
      item,
      filterMonth &&
        item.from.slice(0, 7) <= filterMonth &&
        item.to.slice(0, 7) >= filterMonth
        ? filterMonth
        : "",
    ),
  );
  const visibleFinance = data.finance.filter((item) =>
    matches(item, item.month),
  );
  const visibleHistory = data.history.filter((item) =>
    matches(
      item,
      new Date(Date.parse(item.at) - 5 * 3600000).toISOString().slice(0, 7),
    ),
  );
  const Empty = ({ children }: { children: React.ReactNode }) => (
    <TechnicalEmpty>
      {filterText || filterMonth
        ? "No hay registros que coincidan con los filtros de esta sección."
        : children}
    </TechnicalEmpty>
  );
  if (section === "overview")
    return (
      <>
        <div className="technical-metrics">
          <div>
            <small>Horas planificadas</small>
            <strong>{summary.plannedHours.toLocaleString("es-CO")}</strong>
          </div>
          <div>
            <small>Horas reales reportadas</small>
            <strong>{summary.actualHours.toLocaleString("es-CO")}</strong>
          </div>
          <div>
            <small>Horas aceptadas por el director</small>
            <strong>{summary.recognizedHours.toLocaleString("es-CO")}</strong>
          </div>
          <div>
            <small>Actividades sin asignar</small>
            <strong>{summary.unassigned}</strong>
          </div>
        </div>
        {(summary.plannedHours > 0 || summary.actualHours > 0) && (
          <figure className="technical-hours-chart">
            <figcaption>Comparación de horas registradas</figcaption>
            {[
              ["Planificadas", summary.plannedHours],
              ["Reales reportadas", summary.actualHours],
              ["Aceptadas por dirección", summary.recognizedHours],
            ].map(([label, value]) => (
              <label key={label}>
                <span>{label}</span>
                <progress
                  max={Math.max(
                    summary.plannedHours,
                    summary.actualHours,
                    summary.recognizedHours,
                    1,
                  )}
                  value={Number(value)}
                />
                <strong>{value} h</strong>
              </label>
            ))}
            <small>
              El avance técnico se verifica por actividad y entregable; esta
              comparación no lo sustituye.
            </small>
          </figure>
        )}
        {canManageTechnical(actor) && (
          <section className="technical-surface">
            <h3>Resumen económico de la operación</h3>
            <div className="technical-metrics">
              <div>
                <small>Valor autorizado en órdenes</small>
                <strong>{money(summary.authorizedOrderValue)}</strong>
              </div>
              <div>
                <small>Comprometido a consultores</small>
                <strong>{money(summary.committed)}</strong>
              </div>
              <div>
                <small>Devengado aprobado (por pagar)</small>
                <strong>{money(summary.recognizedPay)}</strong>
              </div>
              <div>
                <small>Pagado a consultores</small>
                <strong>{money(summary.consultantPaid)}</strong>
              </div>
              <div>
                <small>Pendiente por pagar (aprobado)</small>
                <strong>{money(summary.consultantPendingPay)}</strong>
              </div>
              <div>
                <small>Facturado al cliente / ARL</small>
                <strong>{money(summary.invoicedToClient)}</strong>
              </div>
            </div>
          </section>
        )}
        <div className="technical-overview-grid">
          <section className="technical-surface">
            <h3>Alcance y condiciones</h3>
            {data.core.sourceTechnical?.operatingAmount !== undefined && <Detail label="Recurso operativo de la cotización aprobada">{money(data.core.sourceTechnical.operatingAmount)}</Detail>}
            {data.core.sourceTechnical?.operatingItems?.length ? <details>
              <summary>Partidas del presupuesto aprobado</summary>
              <ul>{data.core.sourceTechnical.operatingItems.map((item, index) => <li key={index}>
                <strong>{item.description}</strong> · {item.quantity} × {money(item.unitCost)} · {money(item.quantity * item.unitCost)}
                {[item.category, item.level, item.group, item.shift].filter(Boolean).length > 0 && <div>{[item.category, item.level, item.group, item.shift].filter(Boolean).join(" · ")}</div>}
              </li>)}</ul>
            </details> : null}
            {data.core.sourceTechnical && (
              <details>
                <summary>Referencia de la propuesta aprobada</summary>
                <p className="technical-prose">
                  {data.core.sourceTechnical.objective}
                </p>
                <p className="technical-prose">
                  {data.core.sourceTechnical.methodology}
                </p>
                <h4>Requisitos de la propuesta</h4>
                <ul>
                  {data.core.sourceTechnical.requirements.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
                </ul>
                <h4>Entregables explícitos en origen</h4>
                {data.core.sourceTechnical.deliverables.length ? (
                  <ul>
                    {data.core.sourceTechnical.deliverables.map(
                      (text, index) => (
                        <li key={index}>{text}</li>
                      ),
                    )}
                  </ul>
                ) : (
                  <p className="technical-muted">
                    La propuesta no registra una lista separada de entregables.
                    Confírmala al planear.
                  </p>
                )}
              </details>
            )}
            <p className="technical-prose">
              {data.core.scope || "El alcance está pendiente de registrar."}
            </p>
            <dl>
              <Detail label="Origen">
                {labels[data.core.origin]}
                {data.core.quoteReference
                  ? ` · ${data.core.quoteReference}`
                  : ""}
              </Detail>
              <Detail label="ARL / convenio">{data.core.arl}</Detail>
              <Detail label="Vigencia">
                {data.core.startDate} → {data.core.endDate}
              </Detail>
              <Detail label="Tratamiento">{labels[data.core.kind]}</Detail>
              <Detail label="Contacto">{data.core.contactEmail}</Detail>
            </dl>
            {editButton("details", data.core)}
            {manage && data.state === "planning" && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onCommand({ type: "activate" }).catch(() => {})
                }
              >
                Activar proyecto
              </button>
            )}
          </section>
          <section className="technical-surface">
            <h3>Requiere atención</h3>
            {technicalAlerts(data).length ? (
              technicalAlerts(data).map((alert) => (
                <button
                  type="button"
                  className="technical-alert"
                  key={`${alert.section}-${alert.id}`}
                  data-tone={alert.tone}
                  onClick={() => onSection(alert.section as TechnicalSection)}
                >
                  {alert.title}
                  <span>Revisar →</span>
                </button>
              ))
            ) : (
              <p className="technical-muted">
                No hay alertas calculadas para los registros actuales.
              </p>
            )}
            <p className="technical-muted">
              Cada alerta usa el plazo de entrega de la visita o del compromiso.
            </p>
          </section>
        </div>
        <section className="technical-surface">
          <header>
            <div>
              <small>RUTA OPERATIVA EN VIVO · QUÉ HACER EN ESTE PROYECTO</small>
              <h3>Guía paso a paso del proyecto (haz clic en cada etapa para abrirla)</h3>
            </div>
          </header>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 12,
              marginTop: 10,
            }}
          >
            {[
              {
                key: "orders" as TechnicalSection,
                step: "01",
                format: "Orden / Contrato",
                done: data.orders.length > 0,
                badge:
                  data.orders.length > 0
                    ? `${data.orders.length} orden(es)`
                    : "Pendiente",
                howTo:
                  "Registra el número de orden ARL o contrato, sus horas autorizadas, valor facturado/h y tope de pago/h al consultor.",
              },
              {
                key: "budget" as TechnicalSection,
                step: "02",
                format: "GPS-FOR-009",
                done: data.periods.length > 0,
                badge:
                  data.periods.length > 0
                    ? `${data.periods.length} mes(es)`
                    : "Por generar",
                howTo:
                  "Ingresa el Valor Antes de IVA y meses, y pulsa «Generar / actualizar los meses del proyecto (GPS-FOR-009)» para distribuir Mes Operativo e Imprevisto 10%.",
              },
              {
                key: "plan" as TechnicalSection,
                step: "03",
                format: "GPS-FOR-003 / 011",
                done: data.activities.length > 0,
                badge:
                  data.activities.length > 0
                    ? `${data.activities.length} act. (${summary.plannedHours}h)`
                    : "Por cargar",
                howTo:
                  "Diligencia el ÍTEM A: Información Previa y carga en 1 clic los 28 ítems de GPS-FOR-003 (187h) o las 5 acciones de GPS-FOR-011 (20h).",
              },
              {
                key: "assignments" as TechnicalSection,
                step: "04",
                format: "GPS-FOR-009",
                done: data.assignments.filter((a) => a.status !== "cancelled").length > 0,
                badge:
                  data.assignments.filter((a) => a.status !== "cancelled").length > 0
                    ? `${data.assignments.filter((a) => a.status !== "cancelled").length} asig.`
                    : "Por asignar",
                howTo:
                  "Asigna o reasigna consultor con sus horas y tarifa en 1 clic (desde aquí o desde cada tarjeta del PDT), o agenda visita con mapa.",
              },
              {
                key: "execution" as TechnicalSection,
                step: "05",
                format: "Control de Horas",
                done: data.executions.length > 0,
                badge:
                  data.executions.length > 0
                    ? `${summary.recognizedHours || summary.actualHours}h rep.`
                    : "Sin reportes",
                howTo:
                  "El consultor registra horas ejecutadas desde su asignación y el Director las aprueba aquí en 1 clic («Aprobar horas en 1 clic»).",
              },
              {
                key: "documents" as TechnicalSection,
                step: "06",
                format: "GPS-FOR-001 / 004",
                done: data.documents.length > 0,
                badge:
                  data.documents.length > 0
                    ? `${data.documents.length} doc(s)`
                    : "Sin actas",
                howTo:
                  "Crea y exporta el Acta de Servicios (GPS-FOR-001), Reporte Semanal In Situ (GPS-FOR-004) o Gestión de Actividades (GPS-FOR-011).",
              },
              {
                key: "issues" as TechnicalSection,
                step: "07",
                format: "Hallazgos / Riesgos",
                done: data.issues.length > 0,
                badge:
                  data.issues.length > 0
                    ? `${data.issues.length} seg.`
                    : "Opcional",
                howTo:
                  "Registra compromisos del cliente o de SOLPROSIG, problemas actuales y riesgos con responsable, criticidad y plazo.",
              },
              {
                key: "reports" as TechnicalSection,
                step: "08",
                format: "GPS-FOR-005",
                done: data.reports.length > 0,
                badge:
                  data.reports.length > 0
                    ? `${data.reports.length} informe(s)`
                    : "Por consolidar",
                howTo:
                  "Consolida el corte semanal, mensual o final con aportes de consultores, causas de atraso y exporta el Informe de Avance GPS-FOR-005.",
              },
              {
                key: "finance" as TechnicalSection,
                step: "09",
                format: "Pagos y Facturas",
                done: data.finance.length > 0,
                badge:
                  data.finance.length > 0
                    ? `${data.finance.length} mov.`
                    : "Al liquidar",
                howTo:
                  "Dirección u Operaciones registra los pagos a consultores (según devengado aprobado) y las facturas emitidas al cliente o ARL.",
              },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSection(item.key)}
                style={{
                  textAlign: "left",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  padding: 14,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    width: "100%",
                    gap: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "var(--technical-accent)",
                    }}
                  >
                    PASO {item.step} · {item.format}
                  </span>
                  <span
                    className={`technical-status is-${item.done ? "approved" : "pending"}`}
                  >
                    {item.badge}
                  </span>
                </div>
                <strong style={{ fontSize: 13.5 }}>
                  {TECHNICAL_SECTIONS.find((s) => s.id === item.key)?.title}
                </strong>
                <span
                  style={{
                    fontSize: 11.5,
                    color: "var(--ink-secondary, #647586)",
                    lineHeight: 1.5,
                  }}
                >
                  {item.howTo}
                </span>
              </button>
            ))}
          </div>
        </section>
      </>
    );
  if (section === "orders")
    return visibleOrders.length ? (
      <div className="technical-card-list">
        {visibleOrders.map((order) => (
          <article key={order.id} className="technical-surface">
            <header>
              <div>
                <small>{order.arl}</small>
                <h3>{order.reference}</h3>
              </div>
              <TechnicalStatus value={order.status} />
            </header>
            <dl>
              <Detail label="Vigencia">
                {order.startDate} → {order.endDate}
              </Detail>
              <Detail label="Horas autorizadas">
                {order.authorizedHours ?? "Por registrar"}
              </Detail>
              {(() => {
                const control = technicalOrderControl(data, order);
                return <><Detail label="Programa / tipo">{order.serviceType}</Detail><Detail label="Estado en la ARL">{order.externalStatus}</Detail>
                  <Detail label="Horas planificadas">{String(control.planned)}</Detail><Detail label="Horas asignadas">{String(control.assigned)}</Detail>
                  <Detail label="Horas ejecutadas">{String(control.actual)}</Detail><Detail label="Horas reconocidas">{String(control.recognized)}</Detail>
                  <Detail label="Horas autorizadas menos ejecutadas">{control.remaining ?? "Pendiente"}</Detail>
                  <Detail label="Soportes pendientes de revisión">{String(control.pendingReview)}</Detail></>;
              })()}
              <Detail label="Nivel de la orden">{order.level}</Detail>
              <Detail label="Valor autorizado / hora">
                {money(order.authorizedHourlyValue)}
              </Detail>
              <Detail label="Valor total autorizado">
                {order.authorizedHours !== null &&
                order.authorizedHourlyValue !== null
                  ? money(order.authorizedHours * order.authorizedHourlyValue)
                  : "Pendiente"}
              </Detail>
              <Detail label="Máximo de pago / hora">
                {money(order.paymentCeiling)}
              </Detail>
              <Detail label="Costo comprometido consultores">
                {money(
                  data.assignments
                    .filter((item) =>
                      data.activities.some(
                        (act) =>
                          act.id === item.activityId &&
                          act.orderId === order.id,
                      ),
                    )
                    .reduce(
                      (sum, item) =>
                        sum +
                        technicalAllocationHours(data, item) *
                          (item.hourlyPay ?? 0),
                      0,
                    ),
                )}
              </Detail>
              <Detail label="Costo reconocido aprobado">
                {money(
                  data.executions
                    .filter(
                      (exec) =>
                        exec.review === "approved" &&
                        exec.outcome !== "cancelled",
                    )
                    .reduce((sum, exec) => {
                      const assign = data.assignments.find(
                        (item) => item.id === exec.assignmentId,
                      );
                      const act = data.activities.find(
                        (item) => item.id === assign?.activityId,
                      );
                      if (!assign || act?.orderId !== order.id) return sum;
                      return (
                        sum +
                        (exec.recognizedHours ?? 0) * (assign.hourlyPay ?? 0)
                      );
                    }, 0),
                )}
              </Detail>
              {finance && data.finance.filter(f => f.type === "client_invoice" && f.orderId === order.id).map(f => <Detail key={f.id} label={"Factura " + f.reference}>{money(f.amount)} · {labels[f.status]}</Detail>)}
              <Detail label="Contacto">{order.contact}</Detail>
            </dl>
            <p className="technical-prose">{order.notes}</p>
            {order.reason && (
              <p className="technical-muted">Motivo: {order.reason}</p>
            )}
            {order.status === "provisional" && review && (
              <button type="button" className="action-btn-outline" disabled={busy}
                onClick={() => edit("order", { ...order, reference: "", status: "active", reason: "" })}>
                Registrar orden en firme
              </button>
            )}
            {editButton("order", order)}
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Registra las órdenes reales que respaldan el proyecto. Una orden puede
        distribuirse en varios meses.
      </Empty>
    );
  if (section === "budget") {
    return (
      <>
        {canManageTechnical(actor) && (
          <Gps009BudgetGeneratorBar
            data={data}
            actor={actor}
            busy={busy}
            onCommand={onCommand}
          />
        )}
        <div className="technical-metrics">
          <div>
            <small>Recurso autorizado</small>
            <strong>
              {summary.hasBudget ? money(summary.resource) : "Pendiente"}
            </strong>
          </div>
          <div>
            <small>Asignaciones previstas</small>
            <strong>{money(summary.committed)}</strong>
            {summary.missingRates > 0 && (
              <small>{summary.missingRates} tarifa(s) pendiente(s)</small>
            )}
          </div>
          <div>
            <small>Fijos previstos</small>
            <strong>{money(summary.fixed)}</strong>
          </div>
          <div>
            <small>Reserva registrada (Imprevisto)</small>
            <strong>{money(summary.reserve)}</strong>
          </div>
        </div>
        {visiblePeriods.length ? (
          <div className="technical-card-list">
            {[...visiblePeriods]
              .sort((a, b) => a.month.localeCompare(b.month))
              .map((period) => (
                <Gps009PeriodInlineRow
                  key={period.id}
                  period={period}
                  data={data}
                  manage={manage}
                  finance={finance}
                  busy={busy}
                  onCommand={onCommand}
                  onEditModal={() => edit("period", period)}
                />
              ))}
          </div>
        ) : (
          <Empty>
            Usa el botón superior «Generar / actualizar los meses del proyecto»
            con el modelo GPS-FOR-009 o añade un período manualmente.
          </Empty>
        )}
      </>
    );
  }
  if (section === "plan") {
    return (
      <>
        {review && clientReviewsEnabled && data.activities.length > 0 && <section className="technical-surface"><h3>Revisión del cliente · Gestión de actividades (011)</h3><TechnicalClientReviewLink workspaceId={data.core.id} documentId={data.core.id} sourceKind="activities" recipientEmail={data.core.contactEmail} disabled={busy} /></section>}
        <Gps003And011PdtHeaderWorkbench
          actor={actor}
          data={data}
          people={people}
          manage={manage}
          busy={busy}
          onCommand={onCommand}
        />
        {visibleActivities.length ? (
          <div className="technical-card-list">
            {[...visibleActivities]
              .sort((a, b) => a.month.localeCompare(b.month))
              .map((activity) => (
                <GpsPdtActivityInlineCard
                  key={activity.id}
                  activity={activity}
                  data={data}
                  people={people}
                  manage={manage}
                  review={review}
                  busy={busy}
                  onCommand={onCommand}
                  onEditModal={() => edit("activity", activity)}
                  onReviewActivity={() => onReview("activity", activity.id)}
                />
              ))}
          </div>
        ) : (
          <Empty>
            Diligencia la información previa y registra las actividades reales del proyecto: requisito, hallazgo, acción, procesos participantes, horas, entregable y fechas. Puedes asignar el consultor al crear cada actividad.
          </Empty>
        )}
      </>
    );
  }
  if (section === "assignments")
    return (
      <>
        <TechnicalSatisfaction key={`${data.core.id}/${focusAssignment?.request ?? ""}`} data={data}
          internal={canManageTechnical(actor)} focusAssignment={focusAssignment?.id} />
        <Gps009QuickAssignmentBar
          data={data}
          people={people}
          manage={manage}
          busy={busy}
          onCommand={onCommand}
          onOpenModal={onEdit}
        />
        {visibleAssignments.length ? (
          <div className="technical-card-list">
            {visibleAssignments.map((assignment) => (
              <article key={assignment.id} className="technical-surface">
                <header>
                  <div>
                    <small>{activityName(assignment.activityId)}</small>
                    <h3>{assignment.personName}</h3>
                  </div>
                  <TechnicalStatus value={assignment.status} />
                </header>
                <dl>
                  <Detail label="Horas asignadas">{assignment.hours}</Detail>
                  {canManageTechnical(actor) && (() => {
                    const order = technicalAssignmentOrder(data, assignment);
                    if (order?.status === "active") return <Detail label="Orden en firme">{order.reference}</Detail>;
                    if (order?.status === "provisional") return <Detail label="Orden provisional">{order.reference}</Detail>;
                    if (!order && (data.core.origin === "arl" || data.core.origin === "provisional")) return <Detail label="Orden">Pendiente de registrar</Detail>;
                    return null;
                  })()}
                  {canManageTechnical(actor) && (
                    <>
                      <Detail label="Pago pactado / hora">
                        {money(assignment.hourlyPay)}
                      </Detail>
                      <Detail label="Total previsto">
                        {assignment.hourlyPay === null
                          ? "Pendiente"
                          : money(assignment.hours * assignment.hourlyPay)}
                      </Detail>
                      <Detail label="Horas reconocidas">
                        {data.executions
                          .filter(
                            (exec) =>
                              exec.assignmentId === assignment.id &&
                              exec.review === "approved" &&
                              exec.outcome !== "cancelled",
                          )
                          .reduce(
                            (sum, exec) => sum + (exec.recognizedHours ?? 0),
                            0,
                          )}
                      </Detail>
                      <Detail label="Devengado aprobado">
                        {assignment.hourlyPay === null
                          ? "Pendiente"
                          : money(
                              data.executions
                                .filter(
                                  (exec) =>
                                    exec.assignmentId === assignment.id &&
                                    exec.review === "approved" &&
                                    exec.outcome !== "cancelled",
                                )
                                .reduce(
                                  (sum, exec) =>
                                    sum +
                                    (exec.recognizedHours ?? 0) *
                                      (assignment.hourlyPay ?? 0),
                                  0,
                                ),
                            )}
                      </Detail>
                      <Detail label="Pagado en finanzas">
                        {money(
                          data.finance
                            .filter(
                              (mov) =>
                                mov.type === "consultant_payment" &&
                                mov.status === "paid" &&
                                mov.assignmentId === assignment.id,
                            )
                            .reduce((sum, mov) => sum + mov.amount, 0),
                        )}
                      </Detail>
                    </>
                  )}
                  <Detail label="Inicio (Bogotá)">
                    {assignment.start
                      ? new Date(assignment.start).toLocaleString("es-CO", {
                          timeZone: "America/Bogota",
                        })
                      : "Sin agendar"}
                  </Detail>
                  <Detail label="Fin (Bogotá)">
                    {assignment.end
                      ? new Date(assignment.end).toLocaleString("es-CO", {
                          timeZone: "America/Bogota",
                        })
                      : "Sin agendar"}
                  </Detail>
                  <Detail label="Ubicación">
                    {assignment.location?.label ||
                      assignment.location?.municipality}
                  </Detail>
                </dl>
                <p>{assignment.notes}</p>
                {assignment.reason && <p>Motivo: {assignment.reason}</p>}
                <div className="technical-actions">
                  {editButton("assignment", assignment)}
                  {assignment.start && onOpenCalendar && (
                    <button
                      type="button"
                      onClick={() => onOpenCalendar(assignment.id)}
                    >
                      Ver en agenda →
                    </button>
                  )}
                  {assignment.location && (
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${assignment.location.latitude}&mlon=${assignment.location.longitude}#map=17/${assignment.location.latitude}/${assignment.location.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir ubicación ↗
                    </a>
                  )}
                </div>
                <GpsAssignmentInlineActions
                  assignment={assignment}
                  data={data}
                  people={people}
                  actor={actor}
                  manage={manage}
                  busy={busy}
                  onCommand={onCommand}
                  onOpenModal={onEdit}
                />
              </article>
            ))}
          </div>
        ) : (
          <Empty>
            Usa la barra superior de asignación rápida para asignar un consultor
            con sus horas y tarifa en 1 clic.
          </Empty>
        )}
      </>
    );
  if (section === "execution")
    return visibleExecutions.length ? (
      <div className="technical-card-list">
        {visibleExecutions.map((execution) => (
          <article key={execution.id} className="technical-surface">
            <header>
              <div>
                <small>
                  {execution.date} · {labels[execution.outcome]} ·{" "}
                  {activityName(
                    data.assignments.find(
                      (item) => item.id === execution.assignmentId,
                    )?.activityId ?? null,
                  )}
                </small>
                <h3>
                  {
                    data.assignments.find(
                      (item) => item.id === execution.assignmentId,
                    )?.personName
                  }
                </h3>
              </div>
              <TechnicalStatus value={execution.review} />
            </header>
            <dl>
              <Detail label="Horas reales">{execution.actualHours}</Detail>
              <Detail label="Avance reportado">
                {execution.reportedProgress === null ||
                execution.reportedProgress === undefined
                  ? "Sin porcentaje reportado"
                  : `${execution.reportedProgress}%`}
              </Detail>
              <Detail label="Horas reconocidas">
                {execution.recognizedHours ?? "Pendientes de revisión"}
              </Detail>
              {canManageTechnical(actor) && (
                <Detail label="Valor reconocido a pagar">
                  {(() => {
                    const assign = data.assignments.find(
                      (item) => item.id === execution.assignmentId,
                    );
                    if (
                      execution.review !== "approved" ||
                      execution.recognizedHours === null ||
                      assign?.hourlyPay == null
                    )
                      return "Pendiente de aprobación o tarifa";
                    return money(execution.recognizedHours * assign.hourlyPay);
                  })()}
                </Detail>
              )}
            </dl>
            <p className="technical-prose">{execution.result}</p>
            <p className="technical-prose">{execution.justification}</p>
            {execution.reviewNotes && (
              <p className="technical-review-note">
                Revisión: {execution.reviewNotes}
              </p>
            )}
            <div className="technical-actions">
              {editButton(
                "execution",
                execution,
                (manage || execution.authorId === actor.id) &&
                  execution.review !== "approved" &&
                  data.state !== "closed",
              )}
              {data.state !== "closed" && canReviewTechnicalItem(actor, data, execution) && execution.review === "pending" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReview("execution", execution.id)}
                >
                  Revisar resultado
                </button>
              )}
            </div>
            {clientReviewsEnabled && canManageTechnical(actor) && actor.reviewSettings?.billing &&
              execution.review === "approved" && Number(execution.recognizedHours) > 0 && <TechnicalBillingApproval
                key={execution.id + "/" + reviewRevision} workspaceId={data.core.id} executionId={execution.id} />}
            <GpsExecutionQuickApproveRow
              execution={execution}
              data={data}
              actor={actor}
              review={data.state !== "closed" && canReviewTechnicalItem(actor, data, execution)}
              busy={busy}
              onCommand={onCommand}
              onOpenModal={onEdit}
            />
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Registra lo realizado, sus horas reales y las diferencias frente al
        plan. La aceptación queda a cargo del director.
      </Empty>
    );
  if (section === "documents")
    return (
      <>
        {data.state !== "closed" && (
          <GpsDocumentsLauncherBar
            onSection={onSection}
            data={data}
            actor={actor}
            busy={busy}
            onOpenModal={onEdit}
          />
        )}
        {visibleDocuments.length ? (
          <div className="technical-card-list">
            {visibleDocuments.map((document) => (
          <article key={document.id} className="technical-surface">
            <header>
              <div>
                <small>
                  {labels[document.type]} · v{document.version} ·{" "}
                  {document.period}
                </small>
                <h3>{document.title}</h3>
              </div>
              <TechnicalStatus value={document.status} />
            </header>
            <p className="technical-muted">
              {activityName(document.activityId)}
              {document.dueDate ? ` · Plazo: ${document.dueDate}` : ""}
            </p>
            {document.officialTemplatePending ? (
              <p className="technical-notice">
                Formato oficial pendiente. Se conserva el contenido de trabajo;
                la aprobación final está bloqueada.
              </p>
            ) : (
              <p>
                Formato registrado: {document.templateName || "Sin identificar"}
              </p>
            )}
            {(document.type === "visit_record" || document.type === "weekly_report") && <TechnicalOperationalRecordView kind={document.type} data={data} values={document.recordData} rows={document.recordRows} />}
            {manage && document.status === "approved" && ["clientCommitments","companyCommitments","risks","commitments"].flatMap(key =>
              (document.recordRows?.[key] || []).map((row,i) => {
                if (!row.description) return null;
                const sourceRow = key + "/" + i;
                const tracked = data.issues.find(issue => issue.sourceDocumentId === document.id && issue.sourceRow === sourceRow);
                return <button type="button" key={sourceRow} onClick={() => tracked ? onSection("issues") : edit("issue", {
                  ...emptyTechnicalItem("issue", data, actor), sourceDocumentId: document.id, sourceRow, activityId: document.activityId,
                  title: String(row.description).slice(0,200), description: row.description, owner: row.owner || "", dueDate: row.dueDate || "",
                  type: key === "risks" ? "risk" : "commitment", responsibleParty: key === "clientCommitments" ? "client" : "solprosig",
                  immediateAction: row.solution || ""
                })}>{tracked ? "Ver seguimiento" : "Abrir seguimiento"} · {row.description}</button>;
              }))}
            <p className="technical-prose">{document.summary}</p>
            <p className="technical-prose">{document.results}</p>
            <p className="technical-prose">{document.commitments}</p>
            <div className="technical-actions">
              {document.attachments.map((file, index) => (
                <button
                  key={`${file.url}-${index}`}
                  type="button"
                  onClick={() => {
                    const tab = window.open("about:blank", "_blank");
                    void resolveStoredFileUrl(file.url)
                      .then((url) => {
                        if (tab) {
                          tab.opener = null;
                          tab.location.href = url;
                        }
                      })
                      .catch((error) => {
                        tab?.close();
                        window.alert(
                          error instanceof Error
                            ? error.message
                            : "No se pudo abrir el archivo.",
                        );
                      });
                  }}
                >
                  {file.name} ↗
                </button>
              ))}
            </div>
            {canReviewTechnicalItem(actor, data, document) && clientReviewsEnabled && document.status !== "draft" && (
              <TechnicalSupportReview key={document.status + JSON.stringify(document.attachments)}
                workspaceId={data.core.id} document={document} readOnly={data.state === "closed" || document.status !== "submitted"} />
            )}
            {document.reviewNotes && (
              <p className="technical-review-note">
                Revisión: {document.reviewNotes}
              </p>
            )}
            <div className="technical-actions">
              {document.type !== "arl_attachment" && <TechnicalExportMenu
                label={`Exportar formato oficial (${(document.templateName || "GPS-FOR-001").split("·")[0].trim()})`}
                onExport={(format) => exportTechnicalDocumentOfficial(data, document, format)}
              />}
              {review && document.status === "approved" && !document.officialTemplatePending && (
                clientReviewsEnabled ? <TechnicalClientReviewLink workspaceId={data.core.id} documentId={document.id} recipientEmail={data.core.contactEmail} disabled={busy} />
                : <small className="technical-muted">Sincroniza el proyecto para compartir una revisión con el cliente.</small>
              )}
              {editButton(
                "document",
                document,
                (manage || document.authorId === actor.id) &&
                  document.status !== "approved" &&
                  data.state !== "closed",
              )}
              {data.state !== "closed" && canReviewTechnicalItem(actor, data, document) && document.status === "submitted" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReview("document", document.id)}
                >
                  Revisar documento
                </button>
              )}
              {manage && document.status === "approved" && (
                <button
                  type="button"
                  onClick={() =>
                    edit("document", {
                      ...document,
                      previousVersionId: document.id,
                      id: crypto.randomUUID(),
                      status: "draft",
                      reviewerId: null,
                      reviewNotes: "",
                      version: document.version + 1,
                      title: `${document.title} · revisión`,
                    })
                  }
                >
                  Crear nueva versión
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Registra Actas de Servicios (GPS-FOR-001 V004), Reportes Semanales In
        Situ (GPS-FOR-004 V003), Gestión de Actividades (GPS-FOR-011 V002) o
        Soportes de Cronograma PDT (GPS-FOR-003 V003).
      </Empty>
    )}
    </>
    );
  if (section === "issues")
    return visibleIssues.length ? (
      <div className="technical-card-list">
        {visibleIssues.map((issue) => (
          <article key={issue.id} className="technical-surface">
            <header>
              <div>
                <small>
                  {labels[issue.type]} ·{" "}
                  {issue.responsibleParty === "client"
                    ? "Responsabilidad del cliente"
                    : issue.responsibleParty === "solprosig"
                      ? "SOLPROSIG"
                      : "Otro"}
                </small>
                <h3>{issue.title}</h3>
              </div>
              <TechnicalStatus value={issue.status} />
            </header>
            <dl>
              <Detail label="Responsable">{issue.owner}</Detail>
              <Detail label="Plazo">{issue.dueDate}</Detail>
              <Detail label="Criticidad">
                {{ low: "Baja", medium: "Media", high: "Alta" }[issue.severity]}
              </Detail>
            </dl>
            <p className="technical-prose">{issue.description}</p>
            <p className="technical-prose">{issue.immediateAction}</p>
            <p className="technical-prose">{issue.resolution}</p>
            {editButton("issue", issue)}
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Registra compromisos, riesgos y observaciones, con responsable y plazo.
        Puedes dejar una observación sin actividad del PDT.
      </Empty>
    );
  if (section === "reports")
    return visibleReports.length ? (
      <div className="technical-report-list">
        {visibleReports.map((report) => (
          <article key={report.id} className="technical-surface">
            <header>
              <div>
                <small>
                  {labels[report.cadence]} · {report.from} → {report.to}
                </small>
                <h3>{report.title}</h3>
              </div>
              <TechnicalStatus value={report.status} />
            </header>
            <p className="technical-prose">{report.scope}</p>
            <p className="technical-prose">{report.results}</p>
            <p className="technical-prose">{report.obstacles}</p>
            <TechnicalOperationalRecordView kind="progress_report" data={data} values={report.reportData} rows={report.reportRows} />
            <TechnicalExportMenu label={report.cadence === "final" ? "Exportar informe final gerencial" : "Exportar informe de avance (GPS-FOR-005)"} onExport={(format) => exportTechnicalReport(data, report, format)} />
            <h4>Aportes del período</h4>
            {report.contributors.length ? (
              report.contributors.map((person) => (
                <details
                  key={person.facilitatorId}
                  className="technical-person-contribution"
                >
                  <summary>
                    {person.name} ·{" "}
                    {person.submitted ? "Presentado" : "Pendiente"}
                  </summary>
                  <p className="technical-prose">
                    {person.text || "Aún no hay contenido."}
                  </p>
                </details>
              ))
            ) : (
              <p className="technical-muted">
                Selecciona los aportantes de este corte.
              </p>
            )}
            {report.status === "draft" &&
              data.state !== "closed" &&
              report.contributors.length > 0 && (
                <ContributionEditor
                  key={report.id}
                  data={data}
                  reportId={report.id}
                  actor={actor}
                  busy={busy}
                  onCommand={onCommand}
                />
              )}
            <div className="technical-actions">
              {editButton(
                "report",
                report,
                manage && report.status !== "approved",
              )}
              {review && report.status !== "approved" && (
                <button
                  type="button"
                  disabled={
                    busy ||
                    !report.contributors.length ||
                    report.contributors.some((person) => !person.submitted)
                  }
                  onClick={() =>
                    void onCommand({
                      type: "approve_report",
                      id: report.id,
                    }).catch(() => {})
                  }
                >
                  Finalizar con revisión del director
                </button>
              )}
            </div>
            {review && report.status === "approved" && (clientReviewsEnabled
              ? <TechnicalClientReviewLink workspaceId={data.core.id} documentId={report.id} sourceKind="report" recipientEmail={data.core.contactEmail} disabled={busy} />
              : <small>Sincroniza el proyecto para compartir el informe aprobado.</small>)}
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Crea el corte y selecciona sus aportantes. El cierre del informe se
        habilita al recibirlos y requiere al director.
      </Empty>
    );
  if (section === "finance") {
    const balance = technicalMonthlyBalance(data);
    const hasResult = balance.length > 0 && balance.every(r => r.operatingResult !== null);
    const operatingResult = balance.reduce((sum,r) => sum + (r.operatingResult ?? 0),0);
    return (
      <>
        <div className="technical-metrics">
          <div>
            <small>Recurso operativo autorizado</small>
            <strong>
              {summary.hasBudget ? money(summary.resource) : "Pendiente"}
            </strong>
          </div>
          <div>
            <small>Devengado aprobado consultores</small>
            <strong>{money(summary.recognizedPay)}</strong>
          </div>
          <div>
            <small>Pagado a consultores</small>
            <strong>{money(summary.consultantPaid)}</strong>
          </div>
          <div>
            <small>Pendiente por pagar (aprobado)</small>
            <strong>{money(summary.consultantPendingPay)}</strong>
          </div>
          {summary.unallocatedConsultantPayments > 0 && <div>
            <small>Pagos históricos por vincular a un consultor</small>
            <strong>{money(summary.unallocatedConsultantPayments)}</strong>
          </div>}
          <div>
            <small>Gastos operativos pagados</small>
            <strong>{money(summary.operatingExpenses)}</strong>
          </div>
          <div>
            <small>Facturado al cliente / ARL</small>
            <strong>{money(summary.invoicedToClient)}</strong>
          </div>
          <div>
            <small>Adicionales recibidos</small>
            <strong>{money(summary.additional)}</strong>
          </div>
          <div>
            <small>Saldo de recurso registrado</small>
            <strong>
              {summary.hasBudget ? money(summary.balance) : "Pendiente"}
            </strong>
          </div>
        </div>
        <p className="technical-muted">
          El saldo operativo no representa utilidad comercial. Las asignaciones
          previstas y los gastos/pagos realizados se muestran por separado para
          evitar sumarlos dos veces.
        </p>
        {finance && (
          <div className="technical-actions" style={{ marginBottom: 12 }}>
            <TechnicalExportMenu label="Exportar Control Financiero (GPS-FOR-009 V002)" onExport={(format) => exportTechnicalFinancialControlGps009(data, undefined, format)} />
            <button
              type="button"
              onClick={() => exportTechnicalCompliance(data)}
            >
              Exportar CSV de Cumplimiento y Horas
            </button>
          </div>
        )}
        {finance && <section className="technical-surface">
          <h3>Liquidación por mes</h3>
          <div className="technical-table-scroll"><table className="technical-matrix-table">
            <thead><tr>{["Mes", "Recurso autorizado", "Adicionales recibidos", "Gastos y pagos", "Saldo del mes", "Saldo acumulado", "Facturas cobradas", "Resultado operativo"].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{balance.map(row => <tr key={row.month}><td>{row.month}</td>{[row.resource, row.additional, row.expenses, row.balance, row.cumulative, row.collected, row.operatingResult].map((v,i) => <td key={i}>{money(v)}</td>)}</tr>)}</tbody>
          </table></div>
          <p><strong>{hasResult ? (operatingResult < 0 ? "Pérdida operativa registrada: " : "Resultado operativo registrado: ") + money(operatingResult) : "Resultado operativo pendiente de bases netas o tarifas"}</strong></p>
          <p>El resultado usa las facturas sin impuestos, los gastos netos y los honorarios por horas reconocidas. Los recursos adicionales cuentan como ingreso cuando se facturan.</p>
          <p>Resultado de caja por facturas cobradas menos gastos y pagos registrados: <strong>{money(summary.collectedFromClient - summary.expenses)}</strong></p>
        </section>}
        {technicalConsultantEconomics(data).length > 0 && (
          <section className="technical-surface">
            <h3>Liquidación económica por consultor</h3>
            <div className="technical-card-list">
              {technicalConsultantEconomics(data).map((row) => (
                <article key={row.facilitatorId} className="technical-surface">
                  <header>
                    <div>
                      <small>
                        {row.assignmentsCount} asignación(es) · Tarifas:{" "}
                        {row.rates.length
                          ? row.rates.map((r) => money(r)).join(" / ")
                          : "Pendiente"}
                      </small>
                      <h4>{row.personName}</h4>
                    </div>
                  </header>
                  <dl>
                    <Detail label="Horas asignadas">{row.assignedHours}</Detail>
                    <Detail label="Horas reales">{row.actualHours}</Detail>
                    <Detail label="Horas reconocidas">
                      {row.recognizedHours}
                    </Detail>
                    <Detail label="Total previsto">
                      {money(row.plannedPay)}
                    </Detail>
                    <Detail label="Devengado aprobado">
                      {money(row.recognizedPay)}
                    </Detail>
                    <Detail label="Pagado">{money(row.paidAmount)}</Detail>
                    <Detail label="Pendiente por pagar (aprobado)">
                      {money(row.pendingRecognizedPay)}
                    </Detail>
                  </dl>
                </article>
              ))}
            </div>
          </section>
        )}
        {visibleFinance.length ? (
          <div className="technical-card-list">
            {visibleFinance.map((item) => (
              <article key={item.id} className="technical-surface">
                <header>
                  <div>
                    <small>
                      {labels[item.type]} · {item.month}
                    </small>
                    <h3>{item.reference}</h3>
                  </div>
                  <TechnicalStatus value={item.status} />
                </header>
                <strong className="technical-money">
                  {money(item.amount)}
                </strong>
                <p>{item.date}</p>
                <p className="technical-prose">{item.notes}</p>
                {editButton("finance", item, manage && finance)}
              </article>
            ))}
          </div>
        ) : (
          <Empty>
            Registra movimientos con sus referencias reales. Las cuentas del
            consultor y las facturas al cliente son conceptos separados.
          </Empty>
        )}
        <section className="technical-surface">
          <h3>Revisión de cierre</h3>
          {technicalClosureBlockers(data).length ? (
            <ul>
              {technicalClosureBlockers(data).map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : (
            <p>
              No hay pendientes detectados en los registros actuales. El
              director debe revisar y justificar la liquidación.
            </p>
          )}
          {data.state === "closed" ? (
            <p className="technical-prose">{data.closureNotes}</p>
          ) : (
            review && (
              <button
                type="button"
                disabled={busy || technicalClosureBlockers(data).length > 0}
                onClick={() => onReview("close", data.core.id)}
              >
                Registrar liquidación y cerrar
              </button>
            )
          )}
        </section>
      </>
    );
  }
  return visibleHistory.length ? (
    <ol className="technical-history">
      {[...visibleHistory].reverse().map((item) => (
        <li key={item.id}>
          <time>
            {new Date(item.at).toLocaleString("es-CO", {
              timeZone: "America/Bogota",
            })}
          </time>
          <strong>{item.actor}</strong>
          <span>
            {(
              {
                create: "Creación del servicio/proyecto",
                details: "Actualización de datos",
                order: "Registro o cambio de orden",
                order_formalized: "Orden formalizada",
                period: "Presupuesto mensual",
                activity: "Planeación de actividad",
                assignment: "Asignación / cambio de consultor",
                execution: "Reporte de ejecución",
                review_execution: "Revisión de ejecución",
                document: "Documento de trabajo",
                review_document: "Revisión documental",
                issue: "Seguimiento",
                report: "Corte de informe",
                contribution: "Aporte individual",
                approve_report: "Informe revisado",
                review_activity: "Verificación de avance técnico",
                calendar_change: "Reprogramación en agenda",
                finance: "Movimiento económico",
                project_data: "Datos operativos del proyecto",
                activate: "Activación del proyecto",
                close: "Liquidación y cierre",
              } as Record<string, string>
            )[item.action] || item.action}
          </span>
          <small>{item.detail || item.itemId}</small>
        </li>
      ))}
    </ol>
  ) : (
    <Empty>El historial se registra con cada operación.</Empty>
  );
}
