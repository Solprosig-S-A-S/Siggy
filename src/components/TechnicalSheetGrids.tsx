import { DailyHistory } from "./DailyHistory";
import React, { lazy, Suspense, useMemo, useState } from "react";
import {
  technicalRecordSections,
  type TechnicalRecordSection,
} from "../../supabase/functions/_shared/technicalRecordData";
import { technicalReportSections } from "../../supabase/functions/_shared/technicalReportSections";
import { createPortal } from "react-dom";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  canReviewTechnical,
  technicalAllocationHours,
  technicalSummary,
  type TechnicalActivity,
  type TechnicalActor,
  type TechnicalCommand,
  type TechnicalDirectoryPerson,
  type TechnicalWorkspace,
} from "../services/technicalWorkflowService";
import {
  exportTechnicalActivityManagementGps011,
  exportTechnicalDocumentOfficial,
  exportTechnicalPdtCronogramaGps003,
  exportTechnicalReport,
} from "../services/technicalExportService";
import { defaultTemplateForDocumentType } from "../services/technicalOfficialFormats";
import { monthlyControlBreakdown, planHourIssues } from "../services/sheetCalculations";
import { emptyTechnicalItem, TECHNICAL_LABELS } from "./technical/forms/formModel";
import { money } from "./ServiceClients";
import { SheetDialog, SheetError } from "./SheetDialog";
import { sheetShortcut, useSheetDraft } from "./useSheetDraft";
import "../styles/technical-workflow.css";
import "./TechnicalSheetGrids.css";

const Form = lazy(() =>
  import("./technical/TechnicalRecordForm").then((m) => ({ default: m.TechnicalRecordForm })),
);
const Control = lazy(() =>
  import("./technical/TechnicalFormatWorkbenches").then((m) => ({ default: m.Gps009BudgetGeneratorBar })),
);

type Base = { data: TechnicalWorkspace; actor: TechnicalActor; busy: boolean };
type Editing = Base & {
  team: TechnicalDirectoryPerson[];
  save: (command: TechnicalCommand) => Promise<boolean>;
};
type OpenForm = { kind: "activity" | "document" | "report"; initial: Record<string, unknown> };
const hours = (value: number) => value.toLocaleString("es-CO", { maximumFractionDigits: 4 });
const percent = (done: number, expected: number) =>
  expected > 0 ? hours(Math.round((done / expected) * 10000) / 100) + " %" : "—";

function EntryWindow({
  entry,
  close,
  data,
  actor,
  team,
  save,
  busy,
}: Editing & { entry: OpenForm; close: () => void }) {
  const failure = React.useContext(SheetError);
  const existing =
    entry.kind === "document" ? data.documents : entry.kind === "report" ? data.reports : data.activities;
  const current = existing.find((row) => row.id === entry.initial.id);
  const [basis] = useState(() => JSON.stringify(current));
  return createPortal(
    <div className="technical-workspace sheet-record-window">
      <Suspense fallback={<p role="status">Abriendo registro…</p>}>
        <Form
          initial={entry.initial}
          kind={entry.kind}
          actor={actor}
          data={data}
          people={team}
          quotes={[]}
          draftScope={
            current
              ? String(entry.initial.id)
              : "sheet-" + String(entry.initial.type || entry.initial.from || "new")
          }
          onCancel={close}
          onSave={async (command) => {
            if (busy || data.state === "closed")
              throw new Error("Espera a que el proyecto esté disponible para editar.");
            if (basis !== JSON.stringify(current))
              throw new Error("Este registro cambió. Revisa la última versión antes de guardar.");
            if (!(await save(command)))
              throw new Error("No se pudo guardar el registro. Revisa el aviso del proyecto.");
            close();
          }}
        />
      </Suspense>
      {failure && (
        <p role="alert" className="grid-form-error">
          {failure}
        </p>
      )}
    </div>,
    document.body,
  );
}

const columns = [
  ["title", "Actividad", 200],
  ["requirement", "Requisito", 10000],
  ["finding", "Hallazgo", 10000],
  ["action", "Acción", 10000],
  ["plannedHours", "Horas plan", 20],
  ["processes", "Procesos", 3000],
  ["deliverables", "Entregable", 10000],
  ["recommendations", "Observaciones", 3000],
] as const;
type Field = (typeof columns)[number][0];
type Changes = Record<string, { basis: string; values: Partial<Record<Field, string>> }>;
const numberHours = (value: string) =>
  /^\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.trim().replace(",", ".")) : NaN;

// Excel wraps cells containing newlines or tab characters in double quotes.
function clipboardRows(text: string) {
  const rows: string[][] = [[]];
  let value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && quoted && text[i + 1] === '"') {
      value += '"';
      i++;
    } else if (c === '"' && (quoted || !value)) quoted = !quoted;
    else if (!quoted && (c === "\t" || c === "\n")) {
      rows[rows.length - 1].push(value);
      value = "";
      if (c === "\n") rows.push([]);
      if (rows.length > 40 || rows[rows.length - 1].length > columns.length) return null;
    } else value += c;
  }
  if (quoted) return null;
  rows[rows.length - 1].push(value);
  return rows;
}

export function PlanGrid(props: Editing & { onReview: (type: "activity", id: string) => void }) {
  const { data, actor, busy, save } = props;
  const { draft, change, warning, dirty, undo, redo, travel } = useSheetDraft<Changes>("pdt:" + data.core.id, {},
    changes => !!changes && typeof changes==="object" && !Array.isArray(changes) &&
      Object.values(changes).every(row=>typeof row?.basis==="string" && !!row.values &&
        typeof row.values==="object" && !Array.isArray(row.values) &&
        Object.entries(row.values).every(([key,value])=>typeof value==="string" && columns.some(([field])=>field===key))));
  const [edit, setEdit] = useState(dirty);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [entry, setEntry] = useState<OpenForm>();
  const editable = canManageTechnical(actor) && data.state !== "closed";
  const summary = useMemo(() => technicalSummary(data), [data]);
  const table = useMemo(() => {
    const orders = new Map(data.orders.map((o) => [o.id, o.reference]));
    const assignments = new Map(data.assignments.map((a) => [a.id, a]));
    const byId = new Map(
      data.activities.map((a) => [
        a.id,
        {
          activity: a,
          order: orders.get(a.orderId || ""),
          people: new Set<string>(),
          actual: 0,
          last: "",
          assigned: 0,
        },
      ]),
    );
    for (const a of data.assignments) {
      const row = byId.get(a.activityId);
      if (!row) continue;
      if (a.status !== "cancelled") row.people.add(a.personName);
      row.assigned += technicalAllocationHours(data, a);
    }
    for (const e of data.executions) {
      const a = assignments.get(e.assignmentId);
      if (!a || e.outcome === "cancelled" || e.review === "returned") continue;
      const row = byId.get(a.activityId);
      if (!row) continue;
      row.actual += e.actualHours;
      row.people.add(a.personName);
      if (e.date > row.last) row.last = e.date;
    }
    return [...byId.values()];
  }, [data]);
  const filtered = table.filter(
    ({ activity: a, order, people }) =>
      !search.trim() ||
      [a.month, order, a.scheduledDate, ...people, ...columns.map(([field]) => a[field])]
        .join(" ")
        .toLocaleLowerCase("es")
        .includes(search.trim().toLocaleLowerCase("es")),
  );
  const ids = Object.keys(draft);
  const stale = ids.some(
    (id) => JSON.stringify(data.activities.find((a) => a.id === id)) !== draft[id].basis,
  );
  const read = (a: TechnicalActivity, k: Field) => draft[a.id]?.values[k] ?? String(a[k] ?? "");
  const hourIssues = useMemo(() => {
    const edits = new Map<string, number>();
    for (const id of ids) {
      if (draft[id]?.values.plannedHours !== undefined) {
        edits.set(id, numberHours(draft[id].values.plannedHours!));
      }
    }
    return planHourIssues(data, edits);
  }, [data, draft, ids]);
  const titleIssues = useMemo(() => {
    const missing = new Set<string>();
    for (const id of ids) {
      const row = data.activities.find((a) => a.id === id);
      if (row && !read(row, "title").trim()) missing.add(id);
    }
    return missing;
  }, [data.activities, draft, ids]);
  const issueCount = new Set([...hourIssues.keys(), ...titleIssues]).size;
  const planned = table.reduce(
    (n, { activity: a }) =>
      a.status === "cancelled" || a.parentId ? n : n + numberHours(read(a, "plannedHours")),
    0,
  );
  function fill(startRow: number, startCol: number, cells: string[][]) {
    setError("");
    const next = { ...draft };
    for (const [offset, fields] of cells.entries()) {
      const row = filtered[startRow + offset]?.activity;
      if (!row || row.status === "cancelled" || startCol + fields.length > columns.length) {
        setError(
          "El bloque no cabe en las filas editables o incluye una actividad cancelada. No se pegó ningún cambio.",
        );
        return;
      }
      const values = { ...next[row.id]?.values };
      for (const [i, v] of fields.entries()) {
        const [field, label, limit] = columns[startCol + i];
        if (v.length > limit) {
          setError(label + " supera el máximo de " + limit + " caracteres.");
          return;
        }
        if (String(row[field] ?? "") === v) delete values[field];
        else values[field] = v;
      }
      if (Object.keys(values).length)
        next[row.id] = { basis: next[row.id]?.basis ?? JSON.stringify(row), values };
      else delete next[row.id];
    }
    if (Object.keys(next).length > 40) {
      setError("Guarda hasta 40 filas por operación antes de editar más.");
      return;
    }
    change(next, Object.keys(next).length === 0);
  }
  async function commit() {
    if (!editable || busy || stale || !ids.length) return;
    if (titleIssues.size > 0) {
      setError("Completa el nombre de la actividad en las filas marcadas antes de guardar.");
      return;
    }
    if (hourIssues.size > 0) {
      const firstIssue = hourIssues.values().next().value;
      setError(firstIssue || "Revisa las horas marcadas antes de guardar.");
      return;
    }
    const steps = [];
    for (const id of ids) {
      const row = data.activities.find((a) => a.id === id)!;
      const title = read(row, "title").trim();
      const plannedHours = numberHours(read(row, "plannedHours"));
      if (!title || !Number.isFinite(plannedHours)) {
        setError("Completa la actividad y revisa sus horas. Puedes usar punto o coma decimal.");
        return;
      }
      steps.push({ type: "activity" as const, item: { ...row, ...draft[id].values, title, plannedHours } });
    }
    setError("");
    if (await save({ type: "planning_batch", steps })) {
      change({}, true);
      setEdit(false);
    }
  }
  const editing = edit && editable;
  return (
    <>
      <div className="grid-strip">
        <span>
          Programadas <b>{Number.isFinite(planned) ? hours(planned) + " h" : "Revisar"}</b>
        </span>
        <span>
          Ejecutadas <b>{hours(summary.actualHours)} h</b>
        </span>
        <span>
          Pendientes{" "}
          <b>{Number.isFinite(planned) ? hours(Math.max(0, planned - summary.actualHours)) + " h" : "—"}</b>
        </span>
        <span>
          Cumplimiento <b>{percent(summary.actualHours, planned)}</b>
        </span>
      </div>
      <div className="sheet-tools">
        <input
          type="search"
          placeholder="Actividad, orden, mes o consultor"
          aria-label="Filtrar filas del plan"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {editable && <DailyHistory<Changes> section={"pdt:" + data.core.id} label="Plan de trabajo"
          snapshot={dirty ? draft : null} title={ids.length + " actividades editadas"} disabled={busy}
          recover={copy => {
            if (Object.keys(copy).some(id => JSON.stringify(data.activities.find(row => row.id === id)) !== copy[id].basis))
              throw new Error("El plan guardado cambió. Revisa las actividades antes de editarlas.");
            change(copy); setEdit(true); setError("");
          }} />}
        {editable && !editing && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setEntry({ kind: "activity", initial: emptyTechnicalItem("activity", data, actor) })
              }
            >
              + Fila del plan
            </button>
            <button type="button" disabled={busy || !table.length} onClick={() => setEdit(true)}>
              Editar celdas
            </button>
          </>
        )}
        {editing && (
          <>
            <button type="button" disabled={busy || stale || !ids.length} onClick={() => void commit()}>
              Guardar filas · {ids.length}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (dirty && !window.confirm("¿Descartar las ediciones de esta cuadrícula?")) return;
                change({}, true);
                setEdit(false);
                setError("");
              }}
            >
              Cancelar edición
            </button>
          </>
        )}
        {editing && <>
          <button type="button" disabled={busy||!undo} onClick={()=>travel()}>Deshacer edición</button>
          <button type="button" disabled={busy||!redo} onClick={()=>travel(true)}>Rehacer edición</button>
        </>}
        <button
          type="button"
          disabled={dirty}
          onClick={() => exportTechnicalPdtCronogramaGps003(data, "xlsx")}
        >
          Descargar 003 (.xlsx)
        </button>
        <button
          type="button"
          disabled={dirty}
          onClick={() => exportTechnicalActivityManagementGps011(data, "xlsx")}
        >
          Descargar 011 (.xlsx)
        </button>
      </div>
      {editing && (
        <p>
          Escribe o pega desde otra hoja en las columnas azules. Tab cambia de columna y Enter baja una fila. Los
          totales incluyen el proyecto completo y las ediciones pendientes.
        </p>
      )}
      {editing && issueCount > 0 && (
        <p className="grid-warning-line" role="status">
          Revisa {issueCount === 1 ? "la fila marcada" : "las " + issueCount + " filas marcadas"} antes de guardar.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {warning && <p role="alert">{warning}</p>}
      {stale && (
        <p role="alert">
          El plan cambió. Copia tus cambios y cancela la edición para revisar la última versión.
        </p>
      )}
      <div
        className={"sheet-scroll sheet-wide-rows project-grid" + (editing ? " is-writing" : "")}
        role="region"
        aria-label="Cuadrícula del plan de trabajo"
        onKeyDown={e=>{if(editing&&!busy)sheetShortcut(e,travel);}}
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th>Fila</th>
              {columns.map(([key, label]) => (
                <th key={key} className="grid-write">
                  {label}
                </th>
              ))}
              {["Consultor", "Fechas", "Ejecución", "Estado y avance"].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ activity: a, order, people, actual, last, assigned }, i) => {
              const cancelled = a.status === "cancelled";
              const cellHours = numberHours(read(a, "plannedHours"));
              const rowHourIssue = hourIssues.get(a.id);
              const rowTitleIssue = titleIssues.has(a.id) ? "Escribe el nombre de la actividad." : undefined;
              return (
                <tr key={a.id} className={rowHourIssue || rowTitleIssue ? "grid-row-issue" : undefined}>
                  <td data-label="Fila">
                    {editable && !editing && !cancelled ? (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={"Editar fila " + (i + 1)}
                        onClick={() => setEntry({ kind: "activity", initial: { ...a } })}
                      >
                        {i + 1} ↗
                      </button>
                    ) : (
                      i + 1
                    )}
                    <small>
                      {a.month}
                      {order && " · " + order}
                      {a.parentId && " · Subactividad"}
                    </small>
                  </td>
                  {columns.map(([field, label, limit], j) => {
                    const cellIssue = field === "plannedHours" ? rowHourIssue : field === "title" ? rowTitleIssue : undefined;
                    return (
                    <td
                      key={field}
                      data-label={label}
                      className={cellIssue ? "grid-short" : draft[a.id]?.values[field] != null ? "grid-dirty" : ""}
                    >
                      {editing && !cancelled ? (
                        <>
                        <textarea
                          rows={2}
                          maxLength={limit}
                          disabled={busy || stale}
                          value={read(a, field)}
                          aria-label={label + " · fila " + (i + 1)}
                          aria-invalid={cellIssue ? true : undefined}
                          data-column={j}
                          onChange={(e) => fill(i, j, [[e.target.value]])}
                          onPaste={(e) => {
                            const block = e.clipboardData
                              .getData("text/plain")
                              .replace(/\r\n?/g, "\n")
                              .replace(/\n$/, "");
                            if (!/[\t\n]/.test(block)) return;
                            e.preventDefault();
                            const cells = clipboardRows(block);
                            if (cells) fill(i, j, cells);
                            else
                              setError(
                                "Revisa los datos copiados. Pega hasta 40 filas, sin comillas abiertas.",
                              );
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                            e.preventDefault();
                            const target = e.currentTarget
                              .closest("tr")
                              ?.nextElementSibling?.querySelector<HTMLTextAreaElement>(
                                `textarea[data-column="${j}"]`,
                              );
                            target?.focus();
                            target?.select();
                          }}
                        />
                        {cellIssue ? (
                          <small className="grid-cell-error">{cellIssue}</small>
                        ) : field === "plannedHours" && assigned > 0 ? (
                          <small className="grid-cell-hint">Asignadas {hours(assigned)} h</small>
                        ) : null}
                        </>
                      ) : (
                        read(a, field) || "—"
                      )}
                    </td>
                    );
                  })}
                  <td data-label="Consultor">{[...people].join(", ") || "Sin asignar"}</td>
                  <td data-label="Fechas">
                    <small>Plan</small>
                    {a.scheduledDate || "—"}
                    <small>Entrega</small>
                    {a.dueDate || "—"}
                    {last && (
                      <>
                        <small>Última ejecución</small>
                        {last}
                      </>
                    )}
                  </td>
                  <td data-label="Ejecución">
                    <b>{percent(actual, cellHours)}</b>
                    <small>Asignadas {hours(assigned)} h</small>
                    <small>Ejecutadas {hours(actual)} h</small>
                  </td>
                  <td data-label="Estado y avance">
                    {cancelled
                      ? "Cancelada"
                      : a.verifiedProgress === 100
                        ? "Verificada"
                        : actual
                          ? "En ejecución"
                          : "Planificada"}
                    <small>
                      {a.verifiedProgress == null
                        ? "Sin verificar"
                        : "Verificado " + a.verifiedProgress + " %"}
                    </small>
                    {!cancelled && !edit && data.state !== "closed" && canReviewTechnical(actor, data) && (
                      <button type="button" disabled={busy} onClick={() => props.onReview("activity", a.id)}>
                        Verificar avance
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan={13}>
                  {table.length
                    ? "No hay coincidencias."
                    : "Crea una fila del plan o agrega actividades y consultores."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {entry && <EntryWindow {...props} entry={entry} close={() => setEntry(undefined)} />}
    </>
  );
}

export function BudgetGrid({
  data,
  actor,
  busy,
  onCommand,
  selectMonth,
}: Base & {
  onCommand: (command: TechnicalCommand) => Promise<void>;
  selectMonth: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [inspected, setInspected] = useState("");
  const finance = canManageTechnicalFinance(actor);
  const totals = useMemo(() => monthlyControlBreakdown(data), [data]);
  const detail = totals.find((row) => row.month === inspected);
  const sum = (field: (row: (typeof totals)[number]) => number) =>
    totals.reduce((n, row) => n + field(row), 0);
  const anyPendingRate = totals.some((row) => row.pendingRates > 0);
  const authorizedRows = totals.filter((row) => row.authorized != null);
  const authorizedPendingRate = authorizedRows.some((row) => row.pendingRates > 0);
  const plannedBalanceTotal = authorizedRows.reduce((n, row) => n + (row.plannedBalance ?? 0), 0);
  const realBalanceTotal = authorizedRows.reduce((n, row) => n + (row.realBalance ?? 0), 0);
  return (
    <>
      <div className="sheet-tools">
        {finance && (
          <button type="button" disabled={busy} onClick={() => setOpen(true)}>
            Control financiero 009
          </button>
        )}
        <span>Pulsa un mes para abrir su presupuesto o Desglose para ver cómo se calcula cada saldo.</span>
      </div>
      <div
        className="sheet-scroll sheet-wide-rows project-grid"
        tabIndex={0}
        role="region"
        aria-label="Matriz de recursos por mes"
      >
        <table>
          <thead>
            <tr>
              {[
                "Mes",
                "Autorizado",
                "Reserva",
                "Gastos fijos",
                "Horas",
                "Honorarios",
                "Saldo previsto",
                "Pagado",
                "Saldo real",
                "Tope / h",
                "Desglose",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {totals.map((row) => {
              const {
                month,
                period,
                authorized,
                reserve,
                fixedCosts,
                hours: monthHours,
                fees,
                pendingRates,
                plannedBalance,
                additionalPaid,
                totalPaid,
                realBalance,
                hourlyCeiling,
              } = row;
              const isOpen = inspected === month;
              return (
                <tr key={month} className={isOpen ? "grid-dirty" : undefined}>
                  <td data-label="Mes">
                    <button type="button" onClick={() => selectMonth(month)}>
                      {month}
                    </button>
                  </td>
                  <td data-label="Autorizado">
                    {authorized == null ? (period ? "Borrador" : "Sin definir") : money(authorized)}
                  </td>
                  <td data-label="Reserva">{period ? money(reserve) : "—"}</td>
                  <td data-label="Gastos fijos">{period ? money(fixedCosts) : "—"}</td>
                  <td data-label="Horas">{hours(monthHours)}</td>
                  <td data-label="Honorarios">{pendingRates ? "Falta tarifa" : money(fees)}</td>
                  <td
                    data-label="Saldo previsto"
                    className={
                      plannedBalance == null ? undefined : plannedBalance < 0 ? "grid-short" : "grid-balance"
                    }
                    title={
                      plannedBalance != null && authorized != null
                        ? `${money(authorized)} − ${money(reserve)} − ${money(fixedCosts)} − ${money(fees)}`
                        : undefined
                    }
                  >
                    {plannedBalance == null ? (
                      <>
                        —
                        <small>
                          {pendingRates ? "Falta tarifa" : period ? "Sin autorizar" : "Sin presupuesto"}
                        </small>
                      </>
                    ) : (
                      money(plannedBalance)
                    )}
                  </td>
                  <td data-label="Pagado">{money(totalPaid)}</td>
                  <td
                    data-label="Saldo real"
                    className={
                      realBalance == null ? undefined : realBalance < 0 ? "grid-short" : "grid-balance"
                    }
                    title={
                      realBalance != null && authorized != null
                        ? `${money(authorized)} + ${money(additionalPaid)} − ${money(totalPaid)}`
                        : undefined
                    }
                  >
                    {realBalance == null ? (
                      <>
                        —
                        {totalPaid > 0 && <small>Sin autorizar</small>}
                      </>
                    ) : (
                      <>
                        {money(realBalance)}
                        {additionalPaid > 0 && <small>+{money(additionalPaid)} adic.</small>}
                      </>
                    )}
                  </td>
                  <td data-label="Tope / h">{hourlyCeiling != null ? money(hourlyCeiling) : "—"}</td>
                  <td data-label="Desglose">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={"Desglose de " + month}
                      onClick={() => setInspected(isOpen ? "" : month)}
                    >
                      {isOpen ? "Ocultar" : "Ver desglose"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {detail && (
        <section className="grid-breakdown" aria-label={"Desglose de " + detail.month}>
          <div className="grid-breakdown-head">
            <div>
              <strong>Desglose de {detail.month}</strong>
              <small>
                {detail.authorized != null
                  ? "Presupuesto autorizado"
                  : detail.period
                    ? "Presupuesto en borrador (sin autorizar)"
                    : "Mes sin presupuesto registrado"}
              </small>
            </div>
            <div className="sheet-tools">
              <button type="button" onClick={() => selectMonth(detail.month)}>
                Abrir presupuesto de {detail.month}
              </button>
              <button type="button" onClick={() => setInspected("")}>
                Cerrar desglose
              </button>
            </div>
          </div>
          <div className="grid-breakdown-cards">
            <div className="grid-breakdown-card">
              <h4>Saldo previsto</h4>
              <dl className="grid-breakdown-list">
                <dt>Autorizado</dt>
                <dd>
                  {detail.authorized != null
                    ? money(detail.authorized)
                    : detail.draftAmount != null
                      ? "Borrador · " + money(detail.draftAmount)
                      : "Sin definir"}
                </dd>
                <dt>− Reserva</dt>
                <dd>{detail.period ? money(detail.reserve) : "—"}</dd>
                <dt>− Gastos fijos</dt>
                <dd>{detail.period ? money(detail.fixedCosts) : "—"}</dd>
                <dt>− Honorarios ({hours(detail.hours)} h)</dt>
                <dd>
                  {detail.pendingRates
                    ? `Falta tarifa (${detail.pendingRates})`
                    : money(detail.fees)}
                </dd>
                <dt className="grid-breakdown-total">= Saldo previsto</dt>
                <dd
                  className={
                    "grid-breakdown-total " +
                    (detail.plannedBalance == null
                      ? ""
                      : detail.plannedBalance < 0
                        ? "grid-short"
                        : "grid-balance")
                  }
                >
                  {detail.plannedBalance == null
                    ? detail.pendingRates
                      ? "Completa las tarifas pendientes"
                      : "Requiere autorización mensual"
                    : money(detail.plannedBalance)}
                </dd>
              </dl>
              {detail.period?.expenseLines && detail.period.expenseLines.length > 0 && (
                <small className="grid-breakdown-note">
                  Gastos fijos:{" "}
                  {detail.period.expenseLines
                    .map((line) => `${line.label} (${money(line.quantity * line.amount)})`)
                    .join(" · ")}
                </small>
              )}
            </div>
            <div className="grid-breakdown-card">
              <h4>Saldo real (caja del mes)</h4>
              <dl className="grid-breakdown-list">
                <dt>Autorizado</dt>
                <dd>{detail.authorized != null ? money(detail.authorized) : "Sin autorizar"}</dd>
                <dt>+ Recursos adicionales pagados</dt>
                <dd>{money(detail.additionalPaid)}</dd>
                <dt>− Pagos a consultores</dt>
                <dd>{money(detail.consultantPaid)}</dd>
                <dt>− Gastos operativos pagados</dt>
                <dd>{money(detail.operatingPaid)}</dd>
                <dt className="grid-breakdown-total">= Saldo real</dt>
                <dd
                  className={
                    "grid-breakdown-total " +
                    (detail.realBalance == null
                      ? ""
                      : detail.realBalance < 0
                        ? "grid-short"
                        : "grid-balance")
                  }
                >
                  {detail.realBalance == null ? "Requiere autorización mensual" : money(detail.realBalance)}
                </dd>
              </dl>
            </div>
          </div>
        </section>
      )}
      <div className="grid-strip">
        <span>
          Autorizado <b>{money(sum((r) => r.authorized ?? 0))}</b>
        </span>
        <span title="Reserva + gastos fijos + honorarios comprometidos">
          Comprometido{" "}
          <b>
            {anyPendingRate
              ? "Faltan tarifas"
              : money(sum((r) => r.reserve + r.fixedCosts + r.fees))}
          </b>
        </span>
        <span>
          Saldo previsto{" "}
          <b>
            {!authorizedRows.length
              ? "Sin autorizar"
              : authorizedPendingRate
                ? "Faltan tarifas"
                : money(plannedBalanceTotal)}
          </b>
        </span>
        <span>
          Horas de equipo <b>{hours(sum((r) => r.hours))} h</b>
        </span>
        <span>
          Pagado <b>{money(sum((r) => r.totalPaid))}</b>
        </span>
        <span>
          Saldo real <b>{authorizedRows.length ? money(realBalanceTotal) : "Sin autorizar"}</b>
        </span>
      </div>
      {open && finance && (
        <SheetDialog
          title="Distribución del proyecto · GPS-FOR-009"
          busy={busy}
          onDismiss={() => setOpen(false)}
          wide
          showError
        >
          <div className="technical-workspace">
            <Suspense fallback={<p role="status">Cargando el control mensual…</p>}>
              <Control data={data} actor={actor} busy={busy} onCommand={onCommand} />
            </Suspense>
          </div>
        </SheetDialog>
      )}
    </>
  );
}

function reportedHours(rows: Record<string, string | number>[] | undefined, key: string) {
  const values = rows?.map((r) => r[key]).filter((v): v is number => typeof v === "number");
  return values?.length ? hours(values.reduce((n, v) => n + v, 0)) + " h" : "—";
}

function RecordPreview({
  title,
  sections,
  close,
}: {
  title: string;
  sections: TechnicalRecordSection[];
  close: () => void;
}) {
  return (
    <SheetDialog title={title} onDismiss={close} wide>
      {sections.map(({ heading, table, paragraphs }, i) => (
        <section key={i}>
          <h4>{heading}</h4>
          {paragraphs?.map((text, n) => (
            <p key={n}>{text}</p>
          ))}
          {table &&
            (table.rows.length ? (
              <div className="sheet-scroll" role="region" aria-label={heading} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {table.headers.map((head, k) => (
                        <th key={k}>{head}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, n) => (
                      <tr key={n}>
                        {row.map((value, k) => (
                          <td key={k}>{value || "—"}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>Sin registros en este apartado.</p>
            ))}
        </section>
      ))}
    </SheetDialog>
  );
}

export function TrackingGrid({ month, onOpen, ...props }: Editing & {
  month: string;
  onOpen: (section: "documents" | "reports", id: string) => void;
}) {
  const { data, actor, busy } = props;
  const [entry, setEntry] = useState<OpenForm>();
  const manage = canManageTechnical(actor) && data.state !== "closed";
  const weekly = data.documents.filter((d) => d.type === "weekly_report");
  const reports = data.reports.filter((r) => r.cadence !== "final");
  const [preview, setPreview] = useState<{ title: string; sections: TechnicalRecordSection[] }>();
  function createWeek() {
    const initial = emptyTechnicalItem("document", data, actor);
    setEntry({
      kind: "document",
      initial: {
        ...initial,
        type: "weekly_report",
        title: ("Seguimiento semanal · " + data.core.company + " · " + month).slice(0, 200),
        period: month,
        templateName: defaultTemplateForDocumentType("weekly_report"),
        assignmentId: null,
        executionId: null,
        activityId: null,
        dueDate: "",
        summary: "",
        results: "",
        commitments: "",
      },
    });
  }
  return (
    <>
      <div className="sheet-tools">
        {manage && (
          <>
            <button type="button" disabled={busy} onClick={createWeek}>
              + Reporte semanal 004
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setEntry({ kind: "report", initial: emptyTechnicalItem("report", data, actor) })}
            >
              + Informe de avance 005
            </button>
          </>
        )}
      </div>
      <div
        className="sheet-scroll sheet-wide-rows project-grid"
        role="region"
        aria-label="Reportes semanales 004"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th>004 · Semana</th>
              <th>Plan</th>
              <th>Presencial</th>
              <th>Virtual</th>
              <th>Cumplimiento</th>
              <th>Observaciones</th>
              <th>Estado</th>
              <th>Archivo</th>
            </tr>
          </thead>
          <tbody>
            {weekly.map((d) => (
              <tr key={d.id}>
                <td data-label="Semana">
                  {d.period || d.title} {d.recordData?.weekNumber != null && " · " + d.recordData.weekNumber}
                  <small>
                    {d.title} · v{d.version}
                  </small>
                  {manage && (d.status === "draft" || d.status === "returned") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEntry({ kind: "document", initial: { ...d } })}
                    >
                      Editar 004
                    </button>
                  )}
                </td>
                <td data-label="Plan">
                  {typeof d.recordData?.plannedHours === "number" ? d.recordData.plannedHours + " h" : "—"}
                </td>
                <td data-label="Presencial">{reportedHours(d.recordRows?.work, "onSiteHours")}</td>
                <td data-label="Virtual">{reportedHours(d.recordRows?.work, "remoteHours")}</td>
                <td data-label="Cumplimiento">
                  {typeof d.recordData?.planCompliance === "number"
                    ? d.recordData.planCompliance + " %"
                    : "—"}
                </td>
                <td data-label="Observaciones">{d.recordData?.concerns || d.results || "—"}</td>
                <td data-label="Estado">
                  <button type="button" disabled={busy} onClick={() => onOpen("documents", d.id)}>
                    {TECHNICAL_LABELS[d.status]} · Gestionar 004
                  </button>
                </td>
                <td data-label="Archivo">
                  <button
                    type="button"
                    onClick={() => {
                      const sections = technicalRecordSections(
                        "weekly_report",
                        d.recordData,
                        d.recordRows,
                        (id) => data.activities.find((a) => a.id === id)?.title || "Sin actividad vinculada",
                      );
                      const paragraphs = [d.summary, d.results, d.commitments].filter(Boolean);
                      if (paragraphs.length) sections.push({ heading: "Información adicional", paragraphs });
                      setPreview({ title: d.title, sections });
                    }}
                  >
                    Ver 004
                  </button>
                  <button type="button" onClick={() => exportTechnicalDocumentOfficial(data, d, "xlsx")}>
                    Descargar 004 (.xlsx)
                  </button>
                </td>
              </tr>
            ))}
            {!weekly.length && (
              <tr>
                <td colSpan={8}>Aún no hay reportes semanales.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div
        className="sheet-scroll sheet-wide-rows project-grid"
        role="region"
        aria-label="Informes de avance 005"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th>005 · Corte</th>
              <th>Consultores</th>
              <th>Horas reales</th>
              <th>Reconocidas</th>
              <th>Avance esperado</th>
              <th>Resultados</th>
              <th>Estado</th>
              <th>Archivo</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => {
              const executions = data.executions.filter(
                (e) =>
                  e.date >= r.from && e.date <= r.to && e.outcome !== "cancelled" && e.review !== "returned",
              );
              const snapshot = r.approvedSnapshot;
              const actual = snapshot?.actualHours ?? executions.reduce((s, e) => s + e.actualHours, 0);
              const recognized =
                snapshot?.recognizedHours ??
                executions.reduce((s, e) => s + (e.review === "approved" ? (e.recognizedHours ?? 0) : 0), 0);
              return (
                <tr key={r.id}>
                  <td data-label="Corte">
                    {r.from} → {r.to}
                    <small>{r.title}</small>
                    {manage && r.status === "draft" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEntry({ kind: "report", initial: { ...r } })}
                      >
                        Editar 005
                      </button>
                    )}
                  </td>
                  <td data-label="Consultores">{r.contributors.map((c) => c.name).join(", ") || "—"}</td>
                  <td data-label="Horas reales">{hours(actual)} h</td>
                  <td data-label="Reconocidas">{hours(recognized)} h</td>
                  <td data-label="Avance esperado">
                    {typeof r.reportData?.expectedProgress === "number"
                      ? r.reportData.expectedProgress + " %"
                      : "—"}
                  </td>
                  <td data-label="Resultados">{r.results || "—"}</td>
                  <td data-label="Estado">
                    <button type="button" disabled={busy} onClick={() => onOpen("reports", r.id)}>
                      {TECHNICAL_LABELS[r.status]} · Gestionar 005
                    </button>
                  </td>
                  <td data-label="Archivo">
                    <button
                      type="button"
                      onClick={() =>
                        setPreview({ title: r.title, sections: technicalReportSections(data, r) })
                      }
                    >
                      Ver 005
                    </button>
                    <button type="button" onClick={() => exportTechnicalReport(data, r, "xlsx")}>
                      Descargar 005 (.xlsx)
                    </button>
                  </td>
                </tr>
              );
            })}
            {!reports.length && (
              <tr>
                <td colSpan={8}>Aún no hay informes de avance.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {preview && <RecordPreview {...preview} close={() => setPreview(undefined)} />}
      {entry && <EntryWindow {...props} entry={entry} close={() => setEntry(undefined)} />}
    </>
  );
}
