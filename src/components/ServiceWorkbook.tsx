import React, { useEffect, useState } from "react";
import type { AuthenticatedIdentity } from "../services/authService";
import { captureAccountGuard, getAccountStorageScope } from "../lib/accountStorage";
import { technicalSimulation } from "../lib/technicalSimulationMode";
import {
  canManageTechnicalFinance,
  commitTechnicalCommand,
  getTechnicalWorkspace,
  loadTechnicalWorkspaces,
  technicalAllocationHours,
  technicalDirectory,
  technicalMonthlyBalance,
  technicalOrderControl,
  type TechnicalActor,
  type TechnicalActivity,
  type TechnicalAssignment,
  type TechnicalCommand,
  type TechnicalDirectoryPerson,
  type TechnicalEnvelope,
  type TechnicalPeriod,
  type TechnicalPlanningStep,
  type TechnicalWorkspace,
} from "../services/technicalWorkflowService";
import {
  ClientSheet,
  companies,
  getBrief,
  money,
  serviceTypes,
  type Brief,
  type Company,
} from "./ServiceClients";
import { bogotaTime } from "../services/ludicaCalendarService";
import { loadTechnicalEntries, type TechnicalQuotationEntry } from "../services/technicalWorkflowService";
import { technicalQuotationSource } from "../../supabase/functions/_shared/technicalQuotationSource";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import { ServiceMovements } from "./ServiceMovements";

const uuid = () => crypto.randomUUID();
type Save = (command: TechnicalCommand) => Promise<boolean>;
type Expense = { label: string; quantity: number; amount: number };
type Period = TechnicalPeriod & { expenseLines?: Expense[] };
const describe = (error: unknown) =>
  error instanceof Error ? error.message : "No se pudo guardar. Revisa la conexión.";
const totalExpenses = (lines: Expense[]) => lines.reduce((sum, line) => sum + line.quantity * line.amount, 0);
const validNumber = (value: string) =>
  value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

// Separate drafts by tab, account, role, project and period. Clearing a saved
// draft never discards work being entered for a different client.
function useSheetDraft<T>(key: string, initial: T) {
  const storageKey = "siggy-sheet:" + getAccountStorageScope() + ":" + key;
  const [warning, setWarning] = useState("");
  const [draft, setDraft] = useState<T>(() => {
    try {
      const cached = sessionStorage.getItem(storageKey);
      return cached ? (JSON.parse(cached) as T) : initial;
    } catch {
      return initial;
    }
  });
  const [dirty, setDirty] = useState(() => {
    try {
      return !!sessionStorage.getItem(storageKey);
    } catch {
      return false;
    }
  });
  function change(next: T, saved = false) {
    setDraft(next);
    setDirty(!saved);
    try {
      if (saved) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify(next));
      setWarning("");
    } catch {
      setWarning("No se pudo actualizar la copia temporal. Guarda antes de salir.");
    }
  }
  return { draft, change, warning, dirty };
}

export default function ServiceWorkbook({
  identity,
  onOpen,
  initialEntry,
}: {
  identity: AuthenticatedIdentity;
  onOpen: (id: string) => void;
  initialEntry?: TechnicalQuotationEntry;
}) {
  const [records, setRecords] = useState<TechnicalEnvelope[]>([]);
  const [people, setPeople] = useState<TechnicalDirectoryPerson[]>([]);
  const [directors, setDirectors] = useState<TechnicalDirectoryPerson[]>([]);
  const [directory, setDirectory] = useState<Company[]>([]);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const [brief, setBrief] = useState<Brief | null>(null);
  const [creating, setCreating] = useState(false);
  const actor: TechnicalActor = {
    id: identity.id,
    name: identity.displayName,
    role: identity.role as TechnicalActor["role"],
  };
  const finance = canManageTechnicalFinance(actor);
  const current = records.find((record) => record.data.core.id === selected);
  const project = current?.data;
  async function load() {
    const guard = captureAccountGuard();
    setBusy(true);
    setNotice("");
    setSaveError("");
    try {
      const [team, clients] = await Promise.all([technicalDirectory(), companies()]);
      const rows = new Map<string, TechnicalEnvelope>();
      let page = await loadTechnicalWorkspaces(technicalSimulation, { pageSize: 50 });
      while (true) {
        guard();
        if (!technicalSimulation && page.source !== "cloud")
          throw new Error(page.warning || "Conecta SIGGY para cargar los proyectos compartidos.");
        for (const row of page.records) rows.set(row.data.core.id, row);
        if (!page.nextCursor) break;
        page = await loadTechnicalWorkspaces(technicalSimulation, { pageSize: 50, cursor: page.nextCursor });
      }
      setPeople(team.filter((p) => p.active && p.facilitatorId));
      setDirectors(team.filter((p) => p.active && !p.facilitatorId));
      setDirectory(clients);
      setRecords([...rows.values()]);
      setSelected("");
    } catch (e) {
      setNotice(describe(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function select(id: string) {
    const guard = captureAccountGuard();
    setBusy(true);
    setNotice("");
    setSaveError("");
    try {
      const [fresh, sheet] = await Promise.all([getTechnicalWorkspace(id), getBrief("", id)]);
      guard();
      setRecords((rows) => rows.map((row) => (row.data.core.id === id ? fresh : row)));
      setBrief(sheet);
      setSelected(id);
      setCreating(false);
    } catch (e) {
      setNotice(describe(e));
    } finally {
      setBusy(false);
    }
  }
  async function save(command: TechnicalCommand) {
    if (busy) return false;
    setBusy(true);
    setNotice("");
    setSaveError("");
    try {
      const guard = captureAccountGuard();
      const saved = await commitTechnicalCommand(
        command.type === "create" ? null : current || null,
        command,
        actor,
      );
      guard();
      setRecords((old) => [saved, ...old.filter((record) => record.data.core.id !== saved.data.core.id)]);
      if (command.type === "create") setBrief(null);
      setCreating(false);
      setSelected(saved.data.core.id);
      setNotice(
        technicalSimulation
          ? "Guardado en el simulador de este navegador."
          : saved.source === "cloud"
            ? "Cambios guardados en el proyecto."
            : "Copia local pendiente de sincronización.",
      );
      window.dispatchEvent(new Event("siggy_technical_updated"));
      return true;
    } catch (e) {
      setSaveError(describe(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const matches = records.filter(({ data }) =>
    [
      data.core.company,
      data.core.companyNit,
      data.core.title,
      data.core.quoteReference,
      ...data.orders.flatMap((o) => [o.reference, o.arl]),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const groups = new Map<string, TechnicalEnvelope[]>();
  for (const row of matches) {
    const key = row.data.core.companyNit || row.data.core.company;
    const group = groups.get(key) || [];
    group.push(row);
    groups.set(key, group);
  }
  const siblings =
    project &&
    records.filter(
      ({ data }) =>
        (data.core.companyNit || data.core.company) === (project.core.companyNit || project.core.company),
    );
  const blocked =
    !technicalSimulation && current && (current.pending.length > 0 || current.source !== "cloud");
  return (
    <section className="service-sheet service-book">
      <div className="sheet-tools">
        <h2>Planeación por cliente</h2>
        <input
          type="search"
          aria-label="Buscar proyecto"
          placeholder="Empresa, NIT, orden o proyecto"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" disabled={busy} onClick={() => void load()}>
          Actualizar
        </button>
        <button type="button" disabled={busy} onClick={() => setCreating(!creating)}>
          {creating ? "Volver" : "+ Proyecto o servicio directo"}
        </button>
      </div>
      <IncomingServices
        busy={busy}
        save={save}
        onReceived={setBrief}
        directors={directors}
        initialEntry={initialEntry}
      />
      <nav className="sheet-tabs" aria-label="Proyectos por empresa usuaria">
        {Array.from(groups, ([key, group]) => (
          <button
            type="button"
            key={key}
            disabled={busy}
            aria-pressed={!creating && group.some((row) => row.data.core.id === selected)}
            onClick={() => void select(group[0].data.core.id)}
          >
            {group[0].data.core.company}
            <small>{group.length === 1 ? group[0].data.core.title : group.length + " servicios"}</small>
          </button>
        ))}
      </nav>
      {busy && <p role="status">Consultando SIGGY…</p>}
      {saveError && (
        <p className="sheet-error" role="alert">
          {saveError}
        </p>
      )}
      {notice && (
        <p className="sheet-notice" role="status">
          {notice}
        </p>
      )}
      {!project && !creating && !busy && (
        <p>
          {matches.length
            ? "Selecciona un proyecto para ver órdenes, recursos y actividades."
            : "No hay proyectos para esta búsqueda."}
        </p>
      )}
      {creating ? (
        <NewProject directors={directors} busy={busy} save={save} onDirectory={setDirectory} />
      ) : (
        project &&
        current && (
          <>
            <div className="sheet-tools">
              <h3>
                {project.core.company} · {project.core.title}
              </h3>
              {siblings && siblings.length > 1 && (
                <label>
                  Servicio
                  <select disabled={busy} value={selected} onChange={(e) => void select(e.target.value)}>
                    {siblings.map(({ data }) => (
                      <option key={data.core.id} value={data.core.id}>
                        {data.core.title} · {data.core.quoteReference || data.core.startDate}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span>
                {project.core.kind === "single" ? "Servicio puntual" : "Proyecto fijo"} ·{" "}
                {project.core.startDate} a {project.core.endDate}
              </span>
              <button type="button" onClick={() => onOpen(project.core.id)}>
                Abrir expediente y cronograma
              </button>
            </div>
            {blocked && (
              <p role="alert">
                Abre el expediente y sincroniza los cambios locales antes de editar esta hoja.
              </p>
            )}
            <div key={project.core.id}>
              {brief ? (
                <p>
                  <strong>
                    Cliente pagador ·{" "}
                    {directory.find((c) => c.id === brief.payer)?.name || "Consulta la ficha"}
                  </strong>{" "}
                  · {brief.service_type} · {brief.description}
                </p>
              ) : (
                <p>
                  Recursos por confirmar
                  {project.core.quoteId ? " en el cotizador" : " en la ficha del servicio"}.
                </p>
              )}
              <ClientSheet
                core={project.core}
                code={project.core.quoteReference}
                finance={finance}
                nit={project.core.companyNit}
                onSaved={setBrief}
                onDirectory={setDirectory}
              />
              <fieldset disabled={busy || blocked || project.state === "closed"}>
                <Planning
                  data={project}
                  brief={brief}
                  team={people}
                  save={save}
                  finance={finance}
                  directory={directory}
                />
              </fieldset>
            </div>
          </>
        )
      )}
    </section>
  );
}

type ProjectFormProps = { busy: boolean; save: Save; directors: TechnicalDirectoryPerson[] };
function DirectorField({ directors }: Pick<ProjectFormProps, "directors">) {
  return (
    <label>
      Dirección del proyecto
      <select name="director">
        <option value="">Asignar después</option>
        {directors.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
function IncomingServices({
  busy,
  save,
  onReceived,
  directors,
  initialEntry,
}: ProjectFormProps & { onReceived: (brief: Brief) => void; initialEntry?: TechnicalQuotationEntry }) {
  const [records, setRecords] = useState<TechnicalQuotationEntry[]>(initialEntry ? [initialEntry] : []);
  const [entry, setEntry] = useState<TechnicalQuotationEntry>();
  const [brief, setBrief] = useState<Brief | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function search(text: string) {
    setLoading(true);
    setMessage("");
    setEntry(undefined);
    try {
      const page = await loadTechnicalEntries({ search: text, pageSize: 50 });
      setRecords(page.records);
      if (!page.records.length)
        setMessage("Sin entradas disponibles. Verifica la aceptación y la recepción previa.");
      if (page.nextCursor)
        setMessage("Se muestran las primeras 50 entradas. Filtra por empresa o consecutivo.");
    } catch (error) {
      setMessage(describe(error));
    } finally {
      setLoading(false);
    }
  }
  async function choose(id: string) {
    setLoading(true);
    setEntry(undefined);
    setMessage("");
    try {
      const row = records.find((item) => item.id === id);
      if (!row) return;
      const sheet = await getBrief(row.codigo_consecutivo);
      if (!sheet) {
        setMessage(
          "La cotización aún no tiene un pase de recursos. Solicita su confirmación en el cotizador.",
        );
        return;
      }
      setEntry(row);
      setBrief(sheet);
    } catch (error) {
      setMessage(describe(error));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (initialEntry) void choose(initialEntry.id);
  }, []);
  return (
    <details className="sheet-block" open={initialEntry ? true : undefined}>
      <summary>Recibir un pase autorizado de Línea A</summary>
      <form
        className="sheet-tools"
        onSubmit={(e) => {
          e.preventDefault();
          void search(String(new FormData(e.currentTarget).get("search") || ""));
        }}
      >
        <input name="search" type="search" aria-label="Buscar pase" placeholder="Empresa o consecutivo" />
        <button disabled={loading || busy}>Consultar entradas</button>
      </form>
      {records.length > 0 && (
        <label>
          Cotización aceptada
          <select
            disabled={loading || busy}
            value={entry?.id || ""}
            onChange={(e) => void choose(e.target.value)}
          >
            <option value="">Elegir cotización</option>
            {records.map((row) => (
              <option key={row.id} value={row.id}>
                {row.codigo_consecutivo} · {row.empresa_nombre} · {row.tematica}
              </option>
            ))}
          </select>
        </label>
      )}
      {message && <p role="status">{message}</p>}
      {entry && brief && (
        <form
          className="sheet-fields"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const source = technicalQuotationSource(
              entry.propuesta_tecnica_payload,
              entry.duracion_horas,
              entry.activity_location,
              entry.subtotal_operativo,
              entry.matriz_operativa,
            );
            const ok = await save({
              type: "create",
              core: {
                id: uuid(),
                origin: "quotation",
                quoteId: entry.id,
                quoteReference: entry.codigo_consecutivo,
                kind: brief.kind,
                company: entry.empresa_nombre,
                companyNit: entry.empresa_nit,
                contactEmail: entry.contacto_email,
                title: brief.service_type,
                scope: brief.description,
                arl: entry.nombre_arl || "",
                sourceTechnical: source,
                directorId: String(form.get("director") || ""),
                startDate: String(form.get("start")),
                endDate: String(form.get("end")),
              },
            });
            if (ok) {
              onReceived(brief);
              setRecords((list) => list.filter((row) => row.id !== entry.id));
              setEntry(undefined);
            }
          }}
        >
          <p>
            {brief.description} · {brief.hours} h · {money(brief.resource)}
          </p>
          <DirectorField directors={directors} />
          <label>
            Inicio
            <input type="date" name="start" required />
          </label>
          <label>
            Fin
            <input type="date" name="end" required />
          </label>
          <button disabled={busy}>Recibir y planificar</button>
        </form>
      )}
    </details>
  );
}

function NewProject({
  directors,
  save,
  busy,
  onDirectory,
}: ProjectFormProps & { onDirectory: (rows: Company[]) => void }) {
  const [company, setCompany] = useState<Company>();
  const [payer, setPayer] = useState<Company>();
  return (
    <div className="sheet-body">
      <ClientSheet
        code=""
        nit={company?.nit || ""}
        finance={false}
        onUse={setCompany}
        onDirectory={onDirectory}
        onPayer={setPayer}
      />
      <form
        className="sheet-fields"
        onSubmit={(event) => {
          event.preventDefault();
          if (!company || !payer) return;
          const form = new FormData(event.currentTarget);
          const text = (key: string) => String(form.get(key) || "").trim();
          const core = {
            id: uuid(),
            title: text("title"),
            scope: text("scope"),
            kind: text("kind") === "single" ? "single" : "project",
            origin: "provisional",
            arl: payer.kind === "ARL" ? payer.name : "",
            quoteId: null,
            quoteReference: "",
            company: company.name,
            companyNit: company.nit,
            servicePayerId: payer.id,
            contactEmail: company.email,
            directorId: text("director"),
            startDate: text("start"),
            endDate: text("end"),
          } as const;
          void save({ type: "create", core });
        }}
      >
        <label>
          Modalidad
          <select name="kind">
            <option value="single">Servicio puntual</option>
            <option value="project">Proyecto fijo</option>
          </select>
        </label>
        <label>
          Servicio
          <input name="title" required maxLength={200} list="direct-services" />
        </label>
        <DirectorField directors={directors} />
        <datalist id="direct-services">
          {serviceTypes.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </datalist>
        <label>
          Desde
          <input type="date" name="start" required />
        </label>
        <label>
          Hasta
          <input type="date" name="end" required />
        </label>
        <label className="sheet-wide">
          Descripción y alcance
          <textarea name="scope" required />
        </label>
        <button type="submit" disabled={!company || !payer || busy}>
          Crear para {company?.name || "la empresa usuaria"}
        </button>
      </form>
    </div>
  );
}

type PlanningProps = {
  data: TechnicalWorkspace;
  team: TechnicalDirectoryPerson[];
  save: Save;
  finance: boolean;
  directory: Company[];
  brief: Brief | null;
};
function Planning(props: PlanningProps) {
  const { data, brief, save, finance, directory } = props;
  const source = data.core.sourceTechnical;
  const [month, setMonth] = useState(data.core.startDate.slice(0, 7));
  const [orderId, setOrderId] = useState("");
  const activeOrders = data.orders.filter((row) => row.status === "active");
  const order = activeOrders.find((o) => o.id === orderId);
  const [newOrder, setNewOrder] = useState(false);
  const [editing, setEditing] = useState<TechnicalAssignment>();
  const period = data.periods.find((row) => row.month === month);
  const rows = data.activities.filter((a) => a.month === month && (!orderId || a.orderId === orderId));
  const allocation = data.assignments.map((a) => ({
    assignment: a,
    hours: technicalAllocationHours(data, a),
    activity: data.activities.find((row) => row.id === a.activityId)!,
  }));
  const totalHours = allocation.reduce((sum, row) => sum + row.hours, 0);
  const thisMonth = allocation.filter((row) => row.activity.month === month);
  const committed = thisMonth.reduce((sum, row) => sum + row.hours * (row.assignment.hourlyPay ?? 0), 0);
  const pendingRate = thisMonth.some((row) => row.hours && row.assignment.hourlyPay === null);
  const movements = technicalMonthlyBalance(data).find((row) => row.month === month);
  const resource = brief?.resource ?? source?.operatingAmount;
  const rest =
    resource == null
      ? null
      : resource - data.periods.reduce((sum, p) => (p.approved ? sum + (p.authorizedAmount ?? 0) : sum), 0);
  const available =
    period?.authorizedAmount == null
      ? null
      : period.authorizedAmount - period.fixedCosts - period.reserveAmount - committed;
  const projectAvailable =
    resource == null
      ? null
      : resource -
        allocation.reduce((sum, row) => sum + row.hours * (row.assignment.hourlyPay ?? 0), 0) -
        data.periods.reduce((sum, row) => sum + (row.approved ? row.reserveAmount + row.fixedCosts : 0), 0);
  const assignmentLimit =
    available == null
      ? projectAvailable
      : projectAvailable == null
        ? available
        : Math.min(available, projectAvailable);
  const prior = data.projectData?.priorInformation;
  const costs = source?.operatingItems || [];
  return (
    <>
      <div className="sheet-summary">
        <span>
          Recurso del proyecto <strong>{resource == null ? "Por definir" : money(resource)}</strong>
        </span>
        <span>
          Por distribuir entre meses <strong>{rest == null ? "Pendiente" : money(rest)}</strong>
        </span>
        <span>
          Horas comprometidas{" "}
          <strong>
            {totalHours.toFixed(2)}
            {brief ? " de " + brief.hours : ""}
          </strong>
        </span>
        {source?.hours != null && (
          <span>
            Duración cotizada <strong>{source.hours} h</strong>
          </span>
        )}
      </div>
      <details>
        <summary>Alcance, diagnóstico e insumos de origen</summary>
        <p>{data.core.scope || source?.objective || "Alcance pendiente"}</p>
        {prior && (
          <ul>
            {[
              prior.audInternaAcc,
              prior.audExternaAcc,
              prior.accidDetalle,
              ...(prior.additionalRows || []).map((r) => r.finding + " · " + r.action),
            ]
              .filter(Boolean)
              .map((value, i) => (
                <li key={i}>{value}</li>
              ))}
          </ul>
        )}
        {data.projectData?.offer?.map((o, i) => (
          <p key={i}>
            {o.description} · {o.totalQuantity} · {o.observation}
          </p>
        ))}
        {costs.map((row, index) => (
          <p key={index}>
            {row.description} · {row.quantity} × {money(row.unitCost)} = {money(row.quantity * row.unitCost)}
          </p>
        ))}
      </details>
      <div className="sheet-tools">
        <h3>Órdenes y cobros</h3>
        <button type="button" onClick={() => setNewOrder(!newOrder)}>
          {newOrder ? "Cancelar" : "+ Orden de servicio"}
        </button>
      </div>
      {newOrder && (
        <OrderForm
          data={data}
          save={async (command) => {
            const ok = await save(command);
            if (ok && command.type === "order") {
              setNewOrder(false);
              setOrderId(command.item.id);
              setMonth(command.item.startDate.slice(0, 7));
            }
            return ok;
          }}
          directory={directory}
          brief={brief}
        />
      )}
      {data.orders.length > 0 && (
        <div className="sheet-scroll">
          <table>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Cliente</th>
                <th>Servicio</th>
                <th>Vigencia</th>
                <th>Horas autorizadas</th>
                <th>Planeadas</th>
                <th>Asignadas</th>
                <th>Reconocidas</th>
                {finance && <th>Facturado</th>}
              </tr>
            </thead>
            <tbody>
              {data.orders.map((o) => {
                const stats = technicalOrderControl(data, o);
                return (
                  <tr key={o.id}>
                    <td>
                      {o.reference} ·{" "}
                      {o.status === "active"
                        ? "Activa"
                        : o.status === "provisional"
                          ? "Provisional"
                          : "Inactiva"}
                    </td>
                    <td>{o.arl}</td>
                    <td>{o.serviceType}</td>
                    <td>
                      {o.startDate} / {o.endDate}
                    </td>
                    <td>{o.authorizedHours ?? "Sin límite registrado"}</td>
                    <td>{stats.planned}</td>
                    <td>{stats.assigned}</td>
                    <td>{stats.recognized}</td>
                    {finance && (
                      <td>
                        {money(
                          data.finance
                            .filter(
                              (f) =>
                                f.orderId === o.id && f.type === "client_invoice" && f.status !== "cancelled",
                            )
                            .reduce((sum, f) => sum + f.amount, 0),
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="sheet-tools">
        <label>
          Mes
          <input
            type="month"
            min={data.core.startDate.slice(0, 7)}
            max={data.core.endDate.slice(0, 7)}
            value={month}
            onChange={(e) => {
              if (e.target.value) {
                setMonth(e.target.value);
                setEditing(undefined);
              }
            }}
          />
        </label>
        <label>
          Orden
          <select
            value={orderId}
            onChange={(e) => {
              setOrderId(e.target.value);
              setEditing(undefined);
            }}
          >
            <option value="">Todas las órdenes</option>
            {activeOrders.map((o) => (
              <option value={o.id} key={o.id}>
                {o.reference}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="sheet-summary">
        <span>
          Mes · {period?.approved ? "Autorizado" : "Proyección"}{" "}
          <strong>
            {period?.authorizedAmount == null ? "Sin presupuesto" : money(period.authorizedAmount)}
          </strong>
        </span>
        <span>
          Honorarios{" "}
          <strong>
            {money(committed)}
            {pendingRate && " + tarifas pendientes"}
          </strong>
        </span>
        <span>
          Reserva y gastos previstos{" "}
          <strong>{money((period?.reserveAmount || 0) + (period?.fixedCosts || 0))}</strong>
        </span>
        <span>
          Saldo proyectado{" "}
          <strong>{available == null || pendingRate ? "Pendiente" : money(available)}</strong>
        </span>
        <span>
          Salidas pagadas <strong>{money(movements?.expenses || 0)}</strong>
        </span>
        <span>
          Saldo real del mes{" "}
          <strong>{period?.approved && movements ? money(movements.balance) : "Sin autorización"}</strong>
        </span>
      </div>
      <Budget
        key={"budget-" + month}
        {...props}
        month={month}
        period={period}
        committed={committed}
        rest={rest}
      />
      {finance && (
        <ServiceMovements
          key={"movements-" + month + orderId}
          data={data}
          month={month}
          orderId={orderId}
          save={save}
        />
      )}
      <h3>Actividades y cronograma</h3>
      <div className="sheet-scroll">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Actividad</th>
              <th>Orden</th>
              <th>Consultor</th>
              <th>Horas</th>
              <th>Tarifa</th>
              <th>Subtotal</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const items = allocation.filter((r) => r.activity.id === a.id);
              if (!items.length)
                return (
                  <tr key={a.id}>
                    <td>{a.scheduledDate || a.dueDate}</td>
                    <td>{a.title}</td>
                    <td colSpan={7}>
                      {a.status === "cancelled"
                        ? "Cancelada"
                        : a.plannedHours + " h planeadas · sin asignación directa"}
                    </td>
                  </tr>
                );
              return items.map(({ assignment: as, hours }) => (
                <tr key={as.id}>
                  <td>
                    {as.start
                      ? new Date(Date.parse(as.start) - 18000000).toISOString().slice(0, 10) +
                        " " +
                        bogotaTime(as.start)
                      : a.scheduledDate || a.dueDate}
                  </td>
                  <td>
                    {a.title}
                    {as.notes !== a.title && <small>{as.notes}</small>}
                    {a.processes && <small>{a.processes}</small>}
                    {!a.billable && <small>Incluida en oferta</small>}
                  </td>
                  <td>{data.orders.find((o) => o.id === a.orderId)?.reference || "Proyecto"}</td>
                  <td>{as.personName}</td>
                  <td>{hours}</td>
                  <td>{as.hourlyPay == null ? "Pendiente" : money(as.hourlyPay)}</td>
                  <td>{as.hourlyPay == null ? "Pendiente" : money(as.hourlyPay * hours)}</td>
                  <td>{as.status === "cancelled" ? "Cancelada" : as.start ? "Agendada" : "Asignada"}</td>
                  <td>
                    {as.status !== "cancelled" && (
                      <button type="button" onClick={() => setEditing(as)}>
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
      {editing && (
        <EditAssignment
          key={editing.id}
          item={editing}
          save={save}
          close={() => setEditing(undefined)}
          data={data}
        />
      )}
      <NewActivities
        key={"activities-" + month + orderId}
        {...props}
        month={month}
        orderId={order?.id || ""}
        available={pendingRate ? null : assignmentLimit}
        remainingHours={brief ? brief.hours - totalHours : null}
      />
    </>
  );
}

function OrderForm({
  data,
  save,
  directory,
  brief,
}: Pick<PlanningProps, "data" | "save" | "directory" | "brief">) {
  return (
    <form
      className="sheet-fields"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) || "").trim();
        const payer = directory.find((c) => c.id === read("payer"));
        if (!payer) return;
        const item = {
          id: uuid(),
          reference: read("reference"),
          arl: payer.name,
          issuerId: payer.id,
          contact: payer.email,
          serviceType: read("service"),
          notes: read("notes"),
          startDate: read("start"),
          endDate: read("end"),
          authorizedHours: Number(read("hours")),
          paymentCeiling: read("rate") ? Number(read("rate")) : null,
          authorizedHourlyValue: null,
          level: "",
          status: "active",
          reason: "",
        } as const;
        void save({ type: "order", item });
      }}
    >
      <label>
        Referencia
        <input name="reference" required maxLength={120} />
      </label>
      <label>
        Empresa que emite la orden
        <select name="payer" required defaultValue={brief?.payer || ""}>
          <option value="">Seleccionar</option>
          {directory.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.nit}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tipo de servicio
        <input required name="service" list="order-types" defaultValue={brief?.service_type} />
      </label>
      <datalist id="order-types">
        {Array.from(new Set([...serviceTypes, ...data.orders.map((o) => o.serviceType)])).map(
          (t) => t && <option key={t}>{t}</option>,
        )}
      </datalist>
      <label>
        Desde
        <input
          type="date"
          required
          name="start"
          min={data.core.startDate}
          max={data.core.endDate}
          defaultValue={data.core.startDate}
        />
      </label>
      <label>
        Hasta
        <input
          type="date"
          required
          name="end"
          min={data.core.startDate}
          max={data.core.endDate}
          defaultValue={data.core.endDate}
        />
      </label>
      <label>
        Horas autorizadas
        <input type="number" required min="0.01" step="0.01" name="hours" />
      </label>
      <label>
        Tope de pago por hora
        <input type="number" min="0" name="rate" />
      </label>
      <label>
        Descripción
        <input name="notes" />
      </label>
      <button type="submit">Registrar orden</button>
    </form>
  );
}

function Budget({
  data,
  month,
  period,
  save,
  committed,
  finance,
  rest,
}: PlanningProps & {
  month: string;
  period?: Period;
  committed: number;
  rest: number | null;
}) {
  const initial = {
    resource: String(period?.authorizedAmount ?? ""),
    reserve: String(period?.reserveAmount ?? 0),
    lines:
      Array.isArray(period?.expenseLines) && totalExpenses(period.expenseLines) === period.fixedCosts
        ? period.expenseLines
        : period?.fixedCosts
          ? [{ label: "Costos registrados", quantity: 1, amount: period.fixedCosts }]
          : [],
    approved: period?.approved || false,
    basis: JSON.stringify(period || null),
  };
  const { draft, change, dirty, warning } = useSheetDraft("budget:" + data.core.id + ":" + month, initial);
  const { resource, reserve, lines, approved } = draft;
  const stale = dirty && draft.basis !== initial.basis;
  const setLines = (next: Expense[]) => change({ ...draft, lines: next });
  const [error, setError] = useState("");
  const balance = Number(resource) - Number(reserve) - totalExpenses(lines) - committed;
  const locked = period?.approved && !finance;
  function patch(i: number, updates: Partial<Expense>) {
    setLines(lines.map((row, index) => (index === i ? { ...row, ...updates } : row)));
  }
  async function submit() {
    if (
      !validNumber(resource) ||
      !validNumber(reserve) ||
      lines.some(
        (line) =>
          !line.label.trim() ||
          line.amount < 0 ||
          line.quantity <= 0 ||
          !Number.isFinite(line.quantity * line.amount),
      )
    ) {
      setError("Completa el presupuesto, la reserva y cada gasto.");
      return;
    }
    if (
      balance < -0.01 ||
      (rest !== null &&
        Number(resource) > rest + (period?.approved ? period.authorizedAmount || 0 : 0) + 0.01)
    ) {
      setError("El plan supera el saldo del proyecto o del mes.");
      return;
    }
    const item: Period = {
      ...period,
      id: period?.id || uuid(),
      month,
      authorizedAmount: Number(resource),
      reserveAmount: Number(reserve),
      fixedCosts: totalExpenses(lines),
      expenseLines: lines,
      approved,
      notes: period?.notes || "",
    };
    if (await save({ type: "period", item })) {
      setError("");
      change({ ...draft, basis: JSON.stringify(item) }, true);
    }
  }
  return (
    <details className="sheet-block">
      <summary>Previsión de gastos e imprevistos · {month}</summary>
      {warning && <p role="alert">{warning}</p>}
      {dirty && (
        <div className="sheet-tools">
          <span>
            {stale
              ? "El presupuesto cambió en otra sesión. Revisa la proyección antes de volver a cargar."
              : "Borrador de esta pestaña"}
          </span>
          <button type="button" onClick={() => change(initial, true)}>
            Volver al presupuesto guardado
          </button>
        </div>
      )}
      <fieldset disabled={locked || stale}>
        <div className="sheet-tools">
          <label>
            Recurso del mes
            <input
              type="number"
              min="0"
              value={resource}
              onChange={(e) => change({ ...draft, resource: e.target.value })}
            />
          </label>
          <label>
            Reserva de imprevistos
            <input
              type="number"
              min="0"
              value={reserve}
              onChange={(e) => change({ ...draft, reserve: e.target.value })}
            />
          </label>
          <button type="button" onClick={() => setLines([...lines, { label: "", quantity: 1, amount: 0 }])}>
            + Gasto u obsequio
          </button>
          {!lines.length &&
            data.core.sourceTechnical?.operatingItems?.some((item) => item.kind !== "personal") && (
              <button
                type="button"
                onClick={() =>
                  setLines(
                    (data.core.sourceTechnical?.operatingItems || [])
                      .filter((item) => item.kind !== "personal")
                      .map((item) => ({
                        label: item.description,
                        quantity: item.quantity,
                        amount: item.unitCost,
                      })),
                  )
                }
              >
                Traer insumos y transporte de Línea A
              </button>
            )}
        </div>
        <datalist id="expense-kinds">
          {["Capacitación incluida", "Obsequio", "Transporte", "Materiales", "Alquiler"].map((label) => (
            <option key={label}>{label}</option>
          ))}
        </datalist>
        <div className="sheet-scroll">
          <table>
            <thead>
              <tr>
                <th>Descripción</th>
                <th>Cantidad</th>
                <th>Valor unitario</th>
                <th>Subtotal</th>
                <th>Saldo tras el gasto</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={i}>
                  <td>
                    <input
                      aria-label="Concepto"
                      list="expense-kinds"
                      value={line.label}
                      onChange={(e) => patch(i, { label: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Cantidad"
                      type="number"
                      min="1"
                      value={line.quantity}
                      onChange={(e) => patch(i, { quantity: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Valor unitario"
                      type="number"
                      min="0"
                      value={line.amount}
                      onChange={(e) => patch(i, { amount: Number(e.target.value) })}
                    />
                  </td>
                  <td>{money(line.quantity * line.amount)}</td>
                  <td>
                    {money(
                      Number(resource) - Number(reserve) - committed - totalExpenses(lines.slice(0, i + 1)),
                    )}
                  </td>
                  <td>
                    <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sheet-tools">
          <strong>Saldo proyectado {money(balance)}</strong>
          {finance && (
            <label>
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => change({ ...draft, approved: e.target.checked })}
              />{" "}
              Autorizar presupuesto mensual
            </label>
          )}
          {!locked && (
            <button type="button" onClick={submit}>
              Guardar presupuesto del mes
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </fieldset>
    </details>
  );
}

function EditAssignment({
  item,
  save,
  close,
  data,
}: {
  item: TechnicalAssignment;
  save: Save;
  close: () => void;
  data: TechnicalWorkspace;
}) {
  const [draft, setDraft] = useState(item);
  const tracked =
    data.executions.some((e) => e.assignmentId === item.id) ||
    data.finance.some((f) => f.assignmentId === item.id);
  return (
    <div className="sheet-fields sheet-edit">
      <strong>{item.personName}</strong>
      <label>
        Actividad puntual
        <input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
      </label>
      <label>
        Horas
        <input
          type="number"
          min="0.01"
          step="0.01"
          disabled={tracked}
          value={draft.hours}
          onChange={(e) => setDraft({ ...draft, hours: Number(e.target.value) })}
        />
      </label>
      <label>
        Pago por hora
        <input
          type="number"
          min="0"
          disabled={tracked}
          value={draft.hourlyPay ?? ""}
          onChange={(e) => setDraft({ ...draft, hourlyPay: e.target.value ? Number(e.target.value) : null })}
        />
      </label>
      <button
        type="button"
        disabled={draft.hours <= 0 || draft.hourlyPay === null || draft.hourlyPay < 0}
        onClick={async () => {
          if (await save({ type: "assignment", item: draft })) close();
        }}
      >
        Guardar cambios
      </button>
      <button type="button" onClick={close}>
        Cancelar
      </button>
    </div>
  );
}

const emptyLine = () => ({
  id: uuid(),
  newActivityId: uuid(),
  task: "",
  person: "",
  day: "",
  time: "",
  hours: "",
  rate: "",
  activity: "",
  billable: true,
});
type WorkLine = ReturnType<typeof emptyLine>;
function NewActivities({
  data,
  month,
  orderId,
  team,
  available,
  remainingHours,
  save,
}: PlanningProps & {
  month: string;
  orderId: string;
  available: number | null;
  remainingHours: number | null;
}) {
  const initial = {
    lines: [emptyLine()],
    standard: "",
    pnp: "",
    category: "capacitacion" as NonNullable<TechnicalActivity["category"]>,
    location: data.core.sourceTechnical?.location || null,
  };
  const { draft, change, dirty, warning } = useSheetDraft(
    "work:" + data.core.id + ":" + month + ":" + orderId,
    initial,
  );
  const { lines, standard, pnp, category, location } = draft;
  const setLines = (next: WorkLine[]) => change({ ...draft, lines: next });
  const [error, setError] = useState("");
  const [showMap, setShowMap] = useState(false);
  const order = data.orders.find((o) => o.id === orderId);
  const start = [month + "-01", data.core.startDate, order?.startDate || ""].sort().pop();
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
    .toISOString()
    .slice(0, 10);
  const end = [lastDay, data.core.endDate, order?.endDate || lastDay].sort()[0];
  const activities = data.activities.filter(
    (a) =>
      a.status === "planned" &&
      a.month === month &&
      a.orderId === (orderId || null) &&
      !data.activities.some((child) => child.parentId === a.id),
  );
  function update(index: number, patch: Partial<WorkLine>) {
    setLines(lines.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }
  const total = lines.reduce((sum, l) => sum + Number(l.hours) * Number(l.rate), 0);
  const hours = lines.reduce((sum, l) => sum + Number(l.hours), 0);
  const pending = lines.some((l) => !validNumber(l.rate) || !(Number(l.hours) > 0));
  const period = data.periods.find((p) => p.month === month && p.approved);
  const ceilings = [
    order?.paymentCeiling,
    period?.hourlyCeiling,
    available != null && hours > 0 ? Math.floor(available / hours) : null,
  ].filter((value): value is number => value != null);
  const hourlyMax = ceilings.length ? Math.max(0, Math.min(...ceilings)) : null;
  async function submit(planOnly: boolean) {
    setError("");
    try {
      if (planOnly && lines.some((l) => l.activity || l.time || l.person || l.rate))
        throw new Error(
          "Para guardar solo el plan, usa filas nuevas sin consultor, tarifa ni hora de inicio.",
        );
      if (
        (!planOnly && pending) ||
        lines.some((l) => !l.task.trim() || !l.day || l.day < start! || l.day > end || !(Number(l.hours) > 0))
      )
        throw new Error(
          "Completa actividad, fecha dentro de la vigencia y horas. Para asignar también se necesita la tarifa.",
        );
      if (data.orders.some((o) => o.status === "active") && !order)
        throw new Error("Selecciona la orden a la que cargarás estas horas.");
      if (remainingHours != null && hours > remainingHours + 0.0001)
        throw new Error("El reparto supera las horas disponibles del proyecto.");
      if (!planOnly && available != null && total > available + 0.01)
        throw new Error("El costo supera el saldo previsto del mes o del proyecto.");
      const steps: TechnicalPlanningStep[] = [];
      for (const row of lines) {
        const person = team.find((p) => p.facilitatorId === row.person);
        if (row.activity && !activities.some((a) => a.id === row.activity))
          throw new Error("Revisa la actividad de origen. El plan cambió.");
        const activityId = row.activity || row.newActivityId;
        if (!row.activity)
          steps.push({
            type: "activity",
            item: {
              id: activityId,
              orderId: orderId || null,
              title: row.task.trim().slice(0, 200),
              description: row.task.trim(),
              category,
              month,
              scheduledDate: row.day,
              dueDate: row.day,
              billable: row.billable,
              processes: pnp.trim() ? "PNP · " + pnp.trim() : "",
              requirement: "",
              finding: "",
              action: row.task.trim(),
              deliverables: "",
              plannedHours: Number(row.hours),
              hourType: "operational",
              status: "planned",
              reason: "",
            },
          });
        if (planOnly) continue;
        if (!person?.facilitatorId) throw new Error("Selecciona un consultor activo por fila.");
        const date = row.time ? new Date(row.day + "T" + row.time + ":00-05:00") : null;
        if (date && (!location || !person.userId))
          throw new Error(
            "Para agendar se requiere ubicación y cuenta vinculada. Guarda sin hora para asignar y programa desde el expediente.",
          );
        if (row.activity && !date && activities.find((a) => a.id === row.activity)?.scheduledDate !== row.day)
          throw new Error("Usa la fecha de la actividad existente o define una hora de visita.");
        steps.push({
          type: "assignment",
          item: {
            id: row.id,
            activityId,
            facilitatorId: person.facilitatorId,
            userId: person.userId || null,
            personName: person.name,
            hours: Number(row.hours),
            hourlyPay: Number(row.rate),
            notes: row.task.trim(),
            location,
            start: date?.toISOString() || "",
            end: date ? new Date(date.getTime() + Number(row.hours) * 3600000).toISOString() : "",
            status: "planned",
            reason: "",
          },
        });
      }
      if (await save({ type: "planning_batch", steps })) change(initial, true);
    } catch (e) {
      setError(describe(e));
    }
  }
  return (
    <div className="sheet-block">
      <div className="sheet-tools">
        <h3>Distribuir actividades y horas</h3>
        <label>
          Tipo en agenda
          <select
            value={category}
            onChange={(e) => change({ ...draft, category: e.target.value as typeof category })}
          >
            <option value="capacitacion">Capacitación o formación</option>
            <option value="inspeccion">Inspección</option>
            <option value="auditoria">Auditoría</option>
            <option value="reunion_coordinacion">Coordinación</option>
          </select>
        </label>
        <label>
          Tarifa por hora del proyecto
          <input
            type="number"
            min="0"
            value={standard}
            onChange={(e) => change({ ...draft, standard: e.target.value })}
          />
        </label>
        <label>
          Referencia PNP de nuevas actividades
          <input value={pnp} onChange={(e) => change({ ...draft, pnp: e.target.value })} />
        </label>
        <button
          type="button"
          disabled={!validNumber(standard)}
          onClick={() => setLines(lines.map((l) => ({ ...l, rate: standard })))}
        >
          Aplicar a estas filas
        </button>
      </div>
      {warning && <p role="alert">{warning}</p>}
      <div className="sheet-tools">
        <button type="button" aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>
          {showMap ? "Cerrar mapa" : location ? "Ver ubicación" : "Elegir ubicación"}
        </button>
        <span>Una fila por día y consultor. Con ubicación y hora de inicio se agenda la visita.</span>
        {dirty && <span>Borrador de esta pestaña</span>}
      </div>
      {showMap && technicalSimulation && (
        <div className="sheet-tools">
          <span>
            {location
              ? `${location.label} · ${location.latitude}, ${location.longitude}`
              : "Ubicación de práctica sin conexión"}
          </span>
          {!data.core.sourceTechnical?.location && (
            <button
              type="button"
              onClick={() =>
                change({
                  ...draft,
                  location: location
                    ? null
                    : {
                        latitude: 10.391,
                        longitude: -75.479,
                        municipality: "Cartagena",
                        label: "Punto de prueba · Cartagena",
                        source: "map",
                      },
                })
              }
            >
              {location ? "Quitar punto" : "Usar punto de prueba en Cartagena"}
            </button>
          )}
        </div>
      )}
      {showMap && !technicalSimulation && (
        <CoordinateLocationPicker
          value={location}
          focusCartagena
          disabled={Boolean(data.core.quoteId && data.core.sourceTechnical?.location)}
          onChange={(point) => change({ ...draft, location: point })}
        />
      )}
      <div className="sheet-scroll">
        <table>
          <thead>
            <tr>
              <th>Actividad del plan</th>
              <th>Actividad puntual</th>
              <th>Consultor</th>
              <th>Día</th>
              <th>Inicio</th>
              <th>Horas</th>
              <th>Pago / h</th>
              <th>Adicional al cliente</th>
              <th>Subtotal</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id}>
                <td>
                  <select
                    aria-label="Actividad del plan"
                    value={l.activity}
                    onChange={(e) => {
                      const a = activities.find((item) => item.id === e.target.value);
                      update(i, {
                        activity: e.target.value,
                        day: a?.scheduledDate || l.day,
                        billable: a?.billable ?? true,
                        task: a?.title || l.task,
                      });
                    }}
                  >
                    <option value="">Nueva actividad</option>
                    {activities.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} · {a.plannedHours} h
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    aria-label="Actividad puntual"
                    value={l.task}
                    onChange={(e) => update(i, { task: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    aria-label="Consultor"
                    value={l.person}
                    onChange={(e) => {
                      const person = team.find((p) => p.facilitatorId === e.target.value);
                      update(i, {
                        person: e.target.value,
                        rate: standard || String(person?.hourlyRate ?? ""),
                      });
                    }}
                  >
                    <option value="">Seleccionar</option>
                    {team.map((p) => (
                      <option key={p.facilitatorId} value={p.facilitatorId}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    aria-label="Día"
                    type="date"
                    min={start}
                    max={end}
                    value={l.day}
                    onChange={(e) => update(i, { day: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label="Inicio"
                    type="time"
                    disabled={!location}
                    value={l.time}
                    onChange={(e) => update(i, { time: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label="Horas"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={l.hours}
                    onChange={(e) => update(i, { hours: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label="Pago por hora"
                    type="number"
                    min="0"
                    value={l.rate}
                    onChange={(e) => update(i, { rate: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    aria-label="Facturación"
                    disabled={!!l.activity}
                    value={l.billable ? "yes" : "no"}
                    onChange={(e) => update(i, { billable: e.target.value === "yes" })}
                  >
                    <option value="yes">Facturable</option>
                    <option value="no">Incluida en oferta</option>
                  </select>
                </td>
                <td>{l.hours && l.rate ? money(Number(l.hours) * Number(l.rate)) : "Por calcular"}</td>
                <td>
                  <button
                    type="button"
                    disabled={lines.length === 1}
                    onClick={() => setLines(lines.filter((r) => r.id !== l.id))}
                  >
                    Quitar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sheet-tools">
        <button
          type="button"
          disabled={lines.length >= 20}
          onClick={() => setLines([...lines, { ...emptyLine(), rate: standard }])}
        >
          + Consultor o día
        </button>
        <strong>
          {hours.toFixed(2)} h · {pending ? "Por calcular" : money(total)}
        </strong>
        {hourlyMax != null && hours > 0 && <span>Máximo medio para estas horas {money(hourlyMax)}/h</span>}
        {available != null && !pending && <strong>Saldo tras asignar {money(available - total)}</strong>}
        <button type="button" onClick={() => void submit(true)}>
          Guardar plan sin asignar
        </button>
        <button type="button" className="sheet-primary" onClick={() => void submit(false)}>
          Guardar y asignar
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
