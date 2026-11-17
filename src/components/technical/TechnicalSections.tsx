import {
  exportTechnicalReport,
  exportTechnicalCompliance,
} from "../../services/technicalExportService";
import React, { useState } from "react";
import { formatCOPCurrency } from "../../lib/supabase";
import { resolveStoredFileUrl } from "../../services/fileUploadService";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  canReviewTechnical,
  technicalAlerts,
  technicalClosureBlockers,
  technicalConsultantEconomics,
  technicalSummary,
  technicalAllocationHours,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalWorkspace,
} from "../../services/technicalWorkflowService";
import {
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
      <dd>{children || "Sin registrar"}</dd>
    </div>
  );
}
interface Props {
  filterText?: string;
  filterMonth?: string;
  data: TechnicalWorkspace;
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
      canManageTechnical(actor) || person.facilitatorId === actor.facilitatorId,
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
export function TechnicalSections({
  data,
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
              Las alertas usan los plazos registrados. No se presume un plazo de
              acta de 48 horas ni aprobación tácita del cliente.
            </p>
          </section>
        </div>
        <section className="technical-surface">
          <h3>Recorrido de la operación</h3>
          <div className="technical-process">
            {[
              "orders",
              "budget",
              "plan",
              "assignments",
              "execution",
              "documents",
              "reports",
              "finance",
            ].map((key, index) => (
              <button
                key={key}
                type="button"
                onClick={() => onSection(key as TechnicalSection)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                {TECHNICAL_SECTIONS.find((item) => item.id === key)?.title}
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
              <Detail label="Horas planificadas">
                {data.activities
                  .filter(
                    (item) =>
                      item.orderId === order.id && item.status !== "cancelled",
                  )
                  .reduce((sum, item) => sum + item.plannedHours, 0)}
              </Detail>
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
              <Detail label="Contacto">{order.contact}</Detail>
            </dl>
            <p className="technical-prose">{order.notes}</p>
            {order.reason && (
              <p className="technical-muted">Motivo: {order.reason}</p>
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
  if (section === "budget")
    return (
      <>
        <div className="technical-notice">
          Presupuesto operativo: los importes se registran explícitamente. Los
          porcentajes comerciales y de imprevistos de la reunión siguen
          pendientes de confirmar.
        </div>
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
            <small>Reserva registrada</small>
            <strong>{money(summary.reserve)}</strong>
          </div>
        </div>
        {visiblePeriods.length ? (
          <div className="technical-card-list">
            {[...visiblePeriods]
              .sort((a, b) => a.month.localeCompare(b.month))
              .map((period) => {
                const assignments = data.assignments.filter((item) =>
                    data.activities.some(
                      (activity) =>
                        activity.id === item.activityId &&
                        activity.month === period.month,
                    ),
                  ),
                  planned = assignments.reduce(
                    (sum, item) =>
                      sum +
                      technicalAllocationHours(data, item) *
                        (item.hourlyPay ?? 0),
                    0,
                  ),
                  total = planned + period.fixedCosts + period.reserveAmount;
                return (
                  <article key={period.id} className="technical-surface">
                    <header>
                      <h3>{period.month}</h3>
                      <TechnicalStatus
                        value={period.approved ? "approved" : "draft"}
                      />
                    </header>
                    <dl>
                      <Detail label="Recurso del mes">
                        {money(period.authorizedAmount)}
                      </Detail>
                      <Detail label="Asignaciones previstas">
                        {money(planned)}
                      </Detail>
                      <Detail label="Reserva">
                        {money(period.reserveAmount)}
                      </Detail>
                      <Detail label="Fijos">{money(period.fixedCosts)}</Detail>
                      <Detail label="Disponible sin comprometer">
                        {period.authorizedAmount === null
                          ? "Pendiente"
                          : money(period.authorizedAmount - total)}
                      </Detail>
                    </dl>
                    {period.authorizedAmount !== null &&
                      period.authorizedAmount > 0 && (
                        <>
                          <progress
                            aria-label={`Planeación del recurso de ${period.month}`}
                            max={period.authorizedAmount}
                            value={Math.min(total, period.authorizedAmount)}
                          />
                          <small>
                            {money(total)} previsto de{" "}
                            {money(period.authorizedAmount)}
                          </small>
                        </>
                      )}
                    <p className="technical-prose">{period.notes}</p>
                    {editButton(
                      "period",
                      period,
                      manage && (!period.approved || finance),
                    )}
                  </article>
                );
              })}
          </div>
        ) : (
          <Empty>
            Añade los períodos del proyecto y su recurso de intervención. Los
            importes vacíos se mantienen pendientes.
          </Empty>
        )}
      </>
    );
  if (section === "plan")
    return visibleActivities.length ? (
      <div className="technical-card-list">
        {[...visibleActivities]
          .sort((a, b) => a.month.localeCompare(b.month))
          .map((activity) => (
            <article key={activity.id} className="technical-surface">
              <header>
                <div>
                  <small>
                    {activity.parentId
                      ? `PDT · ${activityName(activity.parentId)} · `
                      : "Actividad general · "}
                    {activity.month} · {labels[activity.hourType]} ·{" "}
                    {activity.billable
                      ? "Facturable"
                      : "Seguimiento no facturable"}
                  </small>
                  <h3>{activity.title}</h3>
                </div>
                <TechnicalStatus value={activity.status} />
              </header>
              <p className="technical-prose">{activity.description}</p>
              <dl>
                <Detail label="Horas planificadas">
                  {activity.plannedHours}
                </Detail>
                <Detail label="Orden">
                  {
                    data.orders.find((item) => item.id === activity.orderId)
                      ?.reference
                  }
                </Detail>
                <Detail label="Requisito">{activity.requirement}</Detail>
                <Detail label="Hallazgo">{activity.finding}</Detail>
                <Detail label="Acción">{activity.action}</Detail>
                <Detail label="Entregables y aceptación">
                  {activity.deliverables}
                </Detail>
                <Detail label="Entrega">{activity.dueDate}</Detail>
              </dl>
              {activity.verifiedProgress !== null &&
              activity.verifiedProgress !== undefined ? (
                <div className="technical-activity-progress">
                  <span>
                    Avance técnico verificado por el director:{" "}
                    {activity.verifiedProgress}%
                  </span>
                  <progress
                    max={100}
                    value={activity.verifiedProgress}
                    aria-label={`Avance verificado de ${activity.title}`}
                  />
                  <p className="technical-muted">
                    {activity.progressReviewNotes}
                  </p>
                </div>
              ) : (
                <p className="technical-muted">
                  Avance técnico pendiente de verificación; no se calcula a
                  partir de horas de reloj.
                </p>
              )}
              {review && (
                <button
                  type="button"
                  onClick={() => onReview("activity", activity.id)}
                >
                  Verificar avance real
                </button>
              )}
              {activity.reason && <p>{activity.reason}</p>}
              {editButton("activity", activity)}
            </article>
          ))}
      </div>
    ) : (
      <Empty>
        Desglosa el alcance en actividades, meses y entregables. Los requisitos
        y hallazgos se registran desde el diagnóstico real.
      </Empty>
    );
  if (section === "assignments")
    return visibleAssignments.length ? (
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
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Asigna personas del directorio real. Cada visita puede tener horario y
        coordenadas, vinculados al calendario compartido.
      </Empty>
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
              {review && execution.review !== "approved" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReview("execution", execution.id)}
                >
                  Revisar resultado
                </button>
              )}
            </div>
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
    return visibleDocuments.length ? (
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
            {document.reviewNotes && (
              <p className="technical-review-note">
                Revisión: {document.reviewNotes}
              </p>
            )}
            <div className="technical-actions">
              {editButton(
                "document",
                document,
                (manage || document.authorId === actor.id) &&
                  document.status !== "approved" &&
                  data.state !== "closed",
              )}
              {review && document.status === "submitted" && (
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
        Relaciona actas, reportes semanales y entregables con su actividad.
        Puedes trabajar el contenido mientras llegan los formatos oficiales.
      </Empty>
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
            <button
              type="button"
              onClick={() => exportTechnicalReport(data, report)}
            >
              Exportar informe de trabajo
            </button>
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
            <small>
              El informe consolidado conserva los aportes. No se ha enviado al
              cliente automáticamente.
            </small>
          </article>
        ))}
      </div>
    ) : (
      <Empty>
        Crea el corte y selecciona sus aportantes. El cierre del informe se
        habilita al recibirlos y requiere al director.
      </Empty>
    );
  if (section === "finance")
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
                activate: "Activación del proyecto",
                close: "Liquidación y cierre",
              } as Record<string, string>
            )[item.action] || item.action}
          </span>
          <small>{item.itemId}</small>
        </li>
      ))}
    </ol>
  ) : (
    <Empty>El historial se registra con cada operación.</Empty>
  );
}
