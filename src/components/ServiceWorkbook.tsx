import {receiptCompanies} from "./ServiceClients";
import {IntakeAssignment} from "./IntakeAssignment";
import {IntakeActivities,orderSites} from "./IntakeActivities";
import {OrderWorkspace} from "./OrderWorkspace";


import {directFixedProject} from "../../supabase/functions/_shared/technicalWorkflow";
import {OrderBoard} from "./OrderBoard";
import {ConsultantSlot} from "./TeamAvailability";
import {OrderCard} from "./OrderCard";
import {ArlInbox,ArlSummary,QuoteTicket,arlNotes,type InboxFilter,type ArlReceipt} from "./ArlInbox";
import { WorkspaceIcon } from "./WorkspaceIcon";
import { ModalityField, SavedInput } from "./SavedOptions";
import { ActionMenu } from "./ActionMenu";
import { ApprovedCompanies } from "./CompanyPair";
import { DailyHistory } from "./DailyHistory";
import React, { useEffect, useRef, useState } from "react";
import { emptyTechnicalItem, TECHNICAL_LABELS, type TechnicalFormKind, type TechnicalSection } from "./technical/forms/formModel";
import { canReviewTechnicalItem } from "../../supabase/functions/_shared/technicalReviewRouting";
import { captureAccountGuard } from "../lib/accountStorage";
import {TeamSplit} from "./TeamSplit";
import { technicalSimulation } from "../lib/technicalSimulationMode";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  technicalActivityDateRange,
  technicalAllocationHours,
  technicalDistributionWarning,
  technicalMonthlyBalance,
  technicalMovementOrderId,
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
import { firstActivityFromQuote, pendingQuoteExpenses, technicalPlanSuggestions, type PlanSuggestion } from "../services/technicalOfficialFormats";
import { bogotaDate, bogotaTime } from "../services/ludicaCalendarService";
import { loadTechnicalEntries, type TechnicalQuotationEntry } from "../services/technicalWorkflowService";
import { technicalQuotationSource } from "../../supabase/functions/_shared/technicalQuotationSource";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import { SheetDialog, SheetError } from "./SheetDialog";
import { useSheetDraft, sheetShortcut } from "./useSheetDraft";
import { WorkbookAssistant } from "./technical/WorkbookAssistant";
import {AutomationEditor, RuleBar} from "./technical/AutomationEditor";
import {ProjectAnalysis} from "./technical/ProjectAnalysis";
const ExcelExchange=React.lazy(()=>import("./technical/ExcelExchange").then(m=>({default:m.ExcelExchange})));
import { useSheetPreferences } from "./technical/useSheetPreferences";
import { splitQuantity } from "../services/sheetTools";
import { technicalSummary } from "../services/technicalWorkflowService";
import { PlanGrid, BudgetGrid, TrackingGrid } from "./TechnicalSheetGrids";
import { useSheetBoard } from "./SheetBoard";
import { ProjectModule, type LiveModuleDraft } from "./technical/ProjectModule";
import { ModuleHistory } from "./technical/ModuleHistory";
import { BillingReminderButton } from "./BillingReminder";
import { CellSelectionBar, ModuleCellScope } from "./technical/ModuleCellMenu";
import { ServiceMovements } from "./ServiceMovements";
import { Gps009OfferEditor } from "./technical/Gps009OfferEditor";
import { TechnicalPriorInformationEditor } from "./technical/TechnicalPriorInformationEditor";

const uuid = () => crypto.randomUUID();
type Save = (command: TechnicalCommand) => Promise<boolean>;
type Expense = NonNullable<TechnicalPeriod["expenseLines"]>[number];
const describe = (error: unknown) =>
  error instanceof Error ? error.message : "No se pudo guardar. Revisa la conexión.";
const totalExpenses = (lines: Expense[]) => Math.round(lines.reduce((sum, line) => sum + line.quantity * line.amount, 0) * 100) / 100;
const validNumber = (value: string) =>
  value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

type Operations = {
  sheetNavigation?: React.RefObject<((id:string)=>void)>;
  open: (section: TechnicalSection, recordId?: string) => void;
  edit: (kind: TechnicalFormKind, initial: Record<string, unknown>) => void;
  review: (type: "execution" | "document" | "activity", id: string) => void;
  calendar?: (id: string) => void;
};
type WorkbookProps = {
  agendaOrder?:ArlReceipt;
  actor: TechnicalActor;
  records: TechnicalEnvelope[];
  team: TechnicalDirectoryPerson[];
  selected: string;
  initialEntry?: TechnicalQuotationEntry;
  busy: boolean;
  notice: string;
  warning: string;
  saveError: string;
  onClearError: () => void;
  onRefresh: () => Promise<void>;
  onSelect: (id: string) => Promise<void>;
  onCommand: (command: TechnicalCommand, intakeSteps?:Extract<TechnicalCommand,{type:"order"|"planning_batch"}>[]) => Promise<void>;
  onMore?: () => Promise<void>;
  resume?:React.ReactNode;
  settings?:React.ReactNode;
  quotationExpenses?: (team: import("../services/linePlanning").TeamCommitment) => React.ReactNode;
  operations: Operations;
};

export default function ServiceWorkbook({
  agendaOrder,actor, records, team, selected, initialEntry, busy, notice, warning, saveError,
  onClearError, onRefresh, onSelect, onCommand, onMore, resume, settings, operations, quotationExpenses,
}: WorkbookProps) {
  const people = team.filter((p) => p.active && p.facilitatorId);
  const directors = team.filter((p) => p.active && !p.facilitatorId);
  const [directory, setDirectory] = useState<Company[]>([]);
  const [query, setQuery] = useState("");
  const [filterState,setFilterState]=useState("");
  const [filterKind,setFilterKind]=useState("");
  const [reload, setReload] = useState(0);
  const [directoryError, setDirectoryError] = useState("");
  const [resource, setResource] = useState<{ id: string; brief: Brief | null; error?: string }>();
  const [stacked, setStacked] = useState(false);

  const tabs=["Órdenes recibidas","Proyectos y servicios",...(settings?["Configuración"]:[])];
  const tabId=React.useId();
  const [page,showPage]=useState(selected&&!initialEntry?1:0);
  const tabBar=useRef<HTMLDivElement>(null);
  const [lastOrder,chooseOrder]=useState("");
  const [jump,jumpTo]=useState("");
  useEffect(()=>{
    if(!jump||busy||!records.find(r=>r.data.core.id===selected)?.data.orders.some(o=>o.id===jump))return;
    document.querySelector(".operator-orders")?.scrollIntoView({block:"start"});
    jumpTo("");
  },[jump,busy,selected,records,page]);

  const [receipt,setReceipt]=useState<ArlReceipt>();
  const intakeArea=useRef<HTMLDivElement>(null);
  function leaveIntake(){
    const area=intakeArea.current;
    if(area?.querySelector('[aria-busy="true"]'))return false;
    return !area?.querySelector('[data-unsaved],[data-assignment]')||window.confirm("¿Salir y descartar los cambios sin confirmar?");
  }
  const [receipts,setReceipts]=useState<ArlReceipt[]>([]);
  const linkedOrders=receipts.filter(r=>r.project_id===selected);
  const [link,setLink]=useState("");
  useEffect(()=>{
    if(!agendaOrder)return;
    showPage(agendaOrder.order_id?1:0);
    chooseOrder("");
    setReceipt(agendaOrder.order_id?undefined:agendaOrder);
    setLink(agendaOrder.project_id||"");
  },[agendaOrder]);
  const revealedOrder=useRef<ArlReceipt>();
  useEffect(()=>{
    if(agendaOrder===revealedOrder.current)return;
    if(agendaOrder?.order_id && selected===agendaOrder.project_id && linkedOrders.some(r=>r.id===agendaOrder.id))
    {
      const section=document.querySelector(".operator-orders");
      if(section){section.scrollIntoView({block:"center"});revealedOrder.current=agendaOrder;}
    }
  },[agendaOrder,selected,receipts,records]);
  const compatible=receipt ? records.filter(({data})=>data.state!=="closed" && (receipt.project_id
    ? data.core.id===receipt.project_id
    : receipt.nit ? data.core.companyNit?.replace(/\D/g,"")===receipt.nit.replace(/\D/g,"")
    : data.core.company.trim().toLowerCase()===receipt.company.toLowerCase())) : [];
  const [creating, setCreating] = useState(false);
  const [compact, setCompact] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [expanded, setExpanded] = useState(false);
  const density=useSheetPreferences("density",{size:"normal"});
  const [pan, setPan] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    table: HTMLElement;
    pointer: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  useEffect(() => {
    if (!expanded) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[aria-modal="true"], dialog[open]')) setExpanded(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [expanded]);

  function fitSheet(event: React.MouseEvent<HTMLButtonElement>) {
    const book = event.currentTarget.closest(".service-book");
    const matrix = book?.querySelector<HTMLElement>(".service-matrix");
    const controls = book?.querySelector<HTMLElement>(".service-section-header");
    if (!matrix || !controls) return;
    setStacked(false);
    setCompact(true);
    setZoom(100);
    requestAnimationFrame(() => {
      if (!matrix.isConnected) return;
      const offset =
        (parseFloat(getComputedStyle(controls).top) || 0) +
        controls.offsetHeight +
        16;
      const room = window.innerHeight - offset;
      // Re-measure after zoom, as narrow tables can switch between stacked and tabular layouts.
      function fit(current: number, attempt: number) {
        if (!matrix?.isConnected) return;
        const ratio = room / matrix.getBoundingClientRect().height;
        const next = Math.max(45, Math.min(100, 5 * Math.floor(current * ratio / 5)));
        if (next !== current && attempt < 3) {
          setZoom(next);
          requestAnimationFrame(() => fit(next, attempt + 1));
        } else matrix.scrollIntoView({ block: "start" });
      }
      fit(100, 0);
    });
  }

  function startPan(event: React.PointerEvent<HTMLElement>) {
    if (!pan || event.button !== 0 || event.pointerType === "touch" || drag.current) return;
    const target = event.target;
    if (
      !(target instanceof Element) ||
      target.closest("input,select,textarea,button,a,label,summary,[contenteditable=true]")
    )
      return;
    const table = target.closest<HTMLElement>(".sheet-scroll");
    if (!table || (table.scrollWidth <= table.clientWidth && table.scrollHeight <= table.clientHeight))
      return;
    if (target === table) return; // Leave native scrollbars available.
    event.preventDefault();
    table.setPointerCapture(event.pointerId);
    drag.current = {
      table,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: table.scrollLeft,
      top: table.scrollTop,
    };
    setDragging(true);
  }

  function movePan(event: React.PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (current?.pointer !== event.pointerId) return;
    const scale = current.table.closest("dialog") ? 1 : zoom / 100;
    current.table.scrollLeft = current.left + (current.x - event.clientX) / scale;
    current.table.scrollTop = current.top + (current.y - event.clientY) / scale;
  }

  function endPan(event: React.PointerEvent<HTMLElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }
  const finance = canManageTechnicalFinance(actor);
  const current = records.find((record) => record.data.core.id === selected);
  const project = current?.data;
  const dailyInbox=!technicalSimulation&&canManageTechnical(actor);
  const activePage=dailyInbox?page:1;
  useEffect(()=>{if(selected)showPage(1)},[selected]);
  useEffect(()=>{if(initialEntry)showPage(0)},[initialEntry?.id]);
  function navigate(index:number){
    if(index!==1){setExpanded(false);setPan(false)}
    showPage(index);
  }
  function tabKeys(event:React.KeyboardEvent<HTMLButtonElement>,index:number){
    const next=event.key==="ArrowRight"?(index+1)%tabs.length:event.key==="ArrowLeft"?(index+tabs.length-1)%tabs.length:
      event.key==="Home"?0:event.key==="End"?tabs.length-1:-1;
    if(next<0)return;
    event.preventDefault();navigate(next);
    tabBar.current?.querySelectorAll("button")[next]?.focus();
  }
  const resolved = resource?.id === selected ? resource : undefined;
  const brief = resolved?.brief ?? null;
  useEffect(() => {
    const guard = captureAccountGuard();
    let active = true;
    setDirectoryError("");
    void companies().then((clients) => {
      guard();
      if (active) setDirectory(clients);
    }).catch((cause) => {
      if (active) setDirectoryError(describe(cause));
    });
    return () => { active = false; };
  }, [actor.id, actor.role, reload, initialEntry?.id]);
  const projectId = project?.core.id;
  useEffect(() => {
    setResource(undefined);
    if (!projectId) return;
    const guard = captureAccountGuard();
    let active = true;
    void getBrief("", projectId).then((sheet) => {
      guard();
      if (active) setResource({ id: projectId, brief: sheet });
    }).catch((cause) => {
      if (active) setResource({ id: projectId, brief: null, error: describe(cause) });
    });
    return () => { active = false; };
  }, [projectId, reload]);
  async function save(command: TechnicalCommand) {
    if (busy) return false;
    try {
      await onCommand(command);
      setCreating(false);
      return true;
    } catch {
      // The workspace keeps the error visible in the active form and sheet.
      return false;
    }
  }
  const matches = records.filter(({ data }) =>
    (!filterState||data.state===filterState)&&(!filterKind||data.core.kind===filterKind)&&[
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
  function renderDistribution(row:ArlReceipt){
    if(!project)return null;
    const order=project.orders.find(o=>o.id===row.order_id);
    if(!order||order.status!=="active")return null;

    const locked=busy||!!blocked||project.state==="closed"||!resolved||!!resolved.error;
    const minutes=Math.floor(((order.authorizedHours??0)-technicalOrderControl(project,order).planned+.00009)*60);
    const start=order.startDate>project.core.startDate?order.startDate:project.core.startDate;
    const end=order.endDate<project.core.endDate?order.endDate:project.core.endDate;
    const sameMonth=start.slice(0,7)===end.slice(0,7);
    const period=project.periods.find(p=>p.month===start.slice(0,7));
    const costs=project.assignments.map(v=>({
      month:project.activities.find(a=>a.id===v.activityId)?.month,
      value:technicalAllocationHours(project,v)*(v.hourlyPay??0)
    }));
    const resource=brief?.resource??project.core.sourceTechnical?.operatingAmount;
    const balances:number[]=[];
    if(resource!=null)balances.push(resource-costs.reduce((sum,c)=>sum+c.value,0)-
      project.periods.reduce((sum,p)=>sum+(p.approved?p.reserveAmount+p.fixedCosts:0),0));
    if(period?.authorizedAmount!=null)balances.push(period.authorizedAmount-period.fixedCosts-period.reserveAmount-
      costs.reduce((sum,c)=>sum+(c.month===period.month?c.value:0),0));
    const limits=[order.paymentCeiling,period?.approved?period.hourlyCeiling:null].filter((n):n is number=>n!=null);
    const persons=people.filter(p=>p.role==="consultant");
    return <div className="order-distribution">
      <details><summary>Ver orden completa</summary><ArlSummary row={row} readOnly/></details>
      {minutes>0&&<details><summary>Repartir horas disponibles entre varias personas</summary>
      {minutes>0&&sameMonth&&start<=end&&<TeamSplit key={order.id+minutes} technical minutes={minutes}
        task={row.service} budget={balances.length?Math.min(...balances):null} busy={locked} ceiling={limits.length?Math.min(...limits):null}
        people={persons.map(p=>({id:p.id,name:[p.name,p.specialty||p.level].filter(Boolean).join(" · "),rate:p.hourlyRate}))}
        apply={shares=>{
          if(shares.length>39)throw Error("Elige hasta 39 personas por reparto.");
          const activityId=crypto.randomUUID();
          return save({type:"planning_batch",steps:[
            {type:"activity",item:{id:activityId,parentId:null,title:row.service,description:row.instructions,
              month:start.slice(0,7),orderId:order.id,requirement:"",finding:"",action:"",deliverables:"",
              requiredFiles:"",plannedHours:minutes/60,hourType:"operational",billable:true,dueDate:end,status:"planned",reason:""}},
            ...shares.map(s=>{
              const p=persons.find(person=>person.id===s.id)!;
              return {type:"assignment" as const,item:{id:crypto.randomUUID(),activityId,facilitatorId:p.id,
                personName:p.name,userId:p.userId||null,hours:s.minutes/60,hourlyPay:s.rate,
                start:"",end:"",location:null,notes:[s.task,arlNotes(row)].filter(Boolean).join("\n"),
                status:"planned" as const,reason:"",requiredDocumentType:"visit_record" as const,documentDueDate:end}};
            })
          ]});
        }}/>}
      {minutes>0&&!sameMonth&&<p>Distribuye las horas por mes en Actividades y cronograma.</p>}
      </details>}
    </div>;
  }
  const searchTools = (
    <>
      <input
        type="search"
        aria-label="Buscar proyecto"
        placeholder="Empresa, NIT, orden o proyecto"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <select aria-label="Estado del proyecto" value={filterState} onChange={e=>setFilterState(e.target.value)}>
        <option value="">Todos los estados</option>
        {["planning","active","closed"].map(value=><option key={value} value={value}>{TECHNICAL_LABELS[value]}</option>)}
      </select>
      <select aria-label="Tipo de servicio" value={filterKind} onChange={e=>setFilterKind(e.target.value)}>
        <option value="">Todos los tipos</option><option value="project">Proyectos</option><option value="single">Servicios puntuales</option>
      </select>
      <button type="button" disabled={busy} onClick={() => { setReload((n) => n + 1); void onRefresh(); }}>
        Actualizar
      </button>
    </>
  );
  return (
    <section
      data-start={activePage!==1||!project||undefined}
      className={`service-sheet service-book${compact ? " is-compact" : ""}${stacked ? " is-stacked" : ""}${expanded ? " is-expanded" : ""}${pan ? " can-pan" : ""}${dragging ? " is-panning" : ""}`}
      style={{ "--service-view-scale": zoom / 100 } as React.CSSProperties}
      data-density={density.value.size}
      onPointerDown={startPan}
      onPointerMove={movePan}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onLostPointerCapture={endPan}
    >
      {dailyInbox&&<div className="technical-pages" ref={tabBar} role="tablist" aria-label="Trabajo de Técnica">
        {tabs.map((name,index)=><button type="button" key={name} role="tab" id={tabId+"-tab-"+index}
          aria-selected={activePage===index} aria-controls={tabId+"-panel-"+index} tabIndex={activePage===index?0:-1}
          onKeyDown={event=>tabKeys(event,index)} onClick={()=>navigate(index)}>
            <WorkspaceIcon name={index===0?"inbox":index===1?"folder":"rules"}/>{name}
          </button>)}
      </div>}
      {dailyInbox&&<div className="technical-page" role="tabpanel" id={tabId+"-panel-0"} aria-labelledby={tabId+"-tab-0"} hidden={activePage!==0}>
        <ArlInbox line="technical" embeddedTab
          incoming={filter=><IncomingServices key={initialEntry?.id??"queue"} filter={filter} directory={directory} busy={busy} save={save} directors={directors} initialEntry={initialEntry}/>}
          onReceipts={setReceipts} disabled={busy} revision={String(reload)+":"+String(project?.orders.length)}
          onWork={row=>{
            onClearError();
            if(row.order_id&&row.project_id){
              if(row.project_id===selected)showPage(1);
              chooseOrder(row.order_id);jumpTo(row.order_id);
              if(row.project_id!==selected)void onSelect(row.project_id);
              return;
            }
            setReceipt(row);
            setLink(row.project_id||"");
            if(row.project_id && row.project_id!==selected) void onSelect(row.project_id);
          }}/>
      </div>}
      <div className="technical-page project-shelf" role={dailyInbox?"tabpanel":undefined} id={tabId+"-panel-1"}
        aria-labelledby={dailyInbox?tabId+"-tab-1":undefined} hidden={activePage!==1}>
      <div className="sheet-tools service-book-toolbar">
        {dailyInbox?<div className="project-heading"><strong>Proyectos por empresa</strong>
          <span>Abre un proyecto para ver sus módulos, presupuesto y cronograma.</span>
        </div>:<h2>Planeación por cliente</h2>}
        {resume}

        <button
          type="button"
          disabled={busy}
          className="sheet-primary"
          onClick={() => {
            onClearError();
            setCreating(true);
          }}
        >
          + Proyecto o servicio directo
        </button>
      </div>
      <div className="service-intake project-filters">
        {searchTools}
        {!dailyInbox&&<IncomingServices
          directory={directory}
          busy={busy}
          save={save}
          key={initialEntry?.id ?? "incoming"}
          directors={directors}
          initialEntry={initialEntry}
        />}
      </div>
      <nav className="sheet-tabs" aria-label="Proyectos por empresa usuaria">
        {Array.from(groups, ([key, group]) => (
          <button
            type="button"
            key={key}
            disabled={busy}
            aria-pressed={!creating && group.some((row) => row.data.core.id === selected)}
            onClick={() => void onSelect(group[0].data.core.id)}
          >
            {group[0].data.core.company}
            <small>{group.length === 1 ? group[0].data.core.title : group.length + " servicios"}</small>
          </button>
        ))}
        {onMore && <button type="button" disabled={busy} onClick={() => void onMore()}>Más proyectos</button>}
      </nav>
      {!creating&&!busy&&!matches.length&&<p className="project-empty" role="status"><WorkspaceIcon name="folder"/>{query.trim()||filterState||filterKind?"Sin proyectos con esos filtros.":"Aún no hay proyectos. Puedes crear uno aquí o asignar una orden recibida."}</p>}
      </div>
      {dailyInbox&&settings&&<div className="technical-page order-settings" role="tabpanel" id={tabId+"-panel-2"}
        aria-labelledby={tabId+"-tab-2"} hidden={activePage!==2}>{settings}</div>}
      {warning && !technicalSimulation && <p role="status">{warning}</p>}
      {directoryError && <p className="sheet-error" role="alert">{directoryError}</p>}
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
      <SheetError.Provider value={saveError}>
        {receipt && !creating && <SheetDialog wide title={"Organizar actividades · "+receipt.issuer+" "+receipt.reference} busy={busy} showError allowDismiss={leaveIntake} onDismiss={()=>setReceipt(undefined)}>
          <div ref={intakeArea}>
          <IntakeAssignment key={receipt.id} row={receipt} people={people} busy={busy}
            project={receipt.project_id===selected&&!blocked?project:undefined}
            submit={async (first,steps)=>{
              await onCommand(first,steps);
              showPage(1);chooseOrder(receipt.id);jumpTo(receipt.id);setReceipt(undefined);setReload(n=>n+1);
            }}/>
          </div>
          <details key={receipt.id+"-info"} className="ia-options ia-secondary">
            <summary>Ver orden completa</summary>
            <ArlSummary row={receipt} readOnly/>
          </details>
          <details className="ia-options ia-secondary"><summary>Servicio y proyecto</summary>
          <div className="ia-overview"><small>{receipt.issuer} · Orden {receipt.reference}</small>
            <strong>{receipt.company}</strong><span>{receipt.service}{receipt.minutes!=null?" · "+ +(receipt.minutes/60).toFixed(2)+" h":""}</span>
          </div>
          {!receipt.project_id && <div className="arl-controls">
            <button className="action-btn-primary" type="button" disabled={busy} onClick={()=>{if(leaveIntake())setCreating(true)}}>Nuevo servicio para esta orden</button>
            {compatible.length>0 && <label>O vincular a un proyecto de la empresa
              <select disabled={busy} value={link} onChange={e=>{
                const id=e.target.value;
                setLink(id);
                if(id && id!==selected) void onSelect(id);
              }}>
                <option value="">Seleccionar proyecto</option>
                {compatible.map(({data})=><option key={data.core.id} value={data.core.id}>{data.core.title} · {data.core.startDate} a {data.core.endDate}</option>)}
              </select>
            </label>}
            {onMore && <button type="button" disabled={busy} onClick={()=>void onMore()}>Cargar más proyectos</button>}
          </div>}
          {link && !busy && (project && project.core.id===link && project.state!=="closed" ?
            <OrderForm key={link+receipt.id} receipt={receipt} data={project} directory={directory} brief={brief}
              save={async cmd=>{if(!leaveIntake())return false;const ok=await save(cmd);if(ok){showPage(1);chooseOrder(receipt.id);jumpTo(receipt.id);setReceipt(undefined);setReload(n=>n+1);}return ok;}}/>
            : <p role="alert">Revisa que el proyecto esté disponible y abierto.</p>)}
          </details>
        </SheetDialog>}
        {creating && (
          <SheetDialog
            title={receipt?"Servicio de "+receipt.company:"Proyecto o servicio directo"}
            busy={busy}
            showError
            onDismiss={() => setCreating(false)}
          >
            {receipt && <details><summary>Datos de la orden {receipt.reference}</summary><ArlSummary row={receipt} readOnly/></details>}
            <NewProject receipt={receipt}
              directors={directors}
              busy={busy}
              save={async cmd=>{
                const ok=await save(cmd);
                if(ok && receipt){
                  setReceipt({...receipt,project_id:receipt.project_key});
                  setLink(receipt.project_key);
                  setReload(n=>n+1);
                }
                return ok;
              }}
              onDirectory={setDirectory}
              finance={finance}
            />
          </SheetDialog>
        )}
        {project && current && (
          <div className="technical-page project-content" hidden={activePage!==1}>
            {!technicalSimulation && canManageTechnical(actor)&&<>
              <OrderBoard key={selected+lastOrder+(agendaOrder?.id||"")+jump} preferred={lastOrder||agendaOrder?.order_id||undefined}
                actions={<button type="button" className="action-btn-outline" disabled={busy} onClick={()=>{navigate(0);tabBar.current?.scrollIntoView({block:"center"})}}>Volver a órdenes</button>}
                orders={[...project.orders,...(project.core.quoteId || directFixedProject(project) || project.activities.some(a=>!a.orderId) ?[{
                  id:null,reference:project.core.quoteReference||(project.core.quoteId?"Orden de cotización":"Proyecto fijo · sin orden"),arl:project.core.arl,serviceType:project.core.title,notes:project.core.scope,
                  authorizedHours:brief?.hours??null,status:"active",startDate:project.core.startDate,endDate:project.core.endDate
                }]:[])].map(order=>{
                  const activities=project.activities.filter(a=>a.orderId===order.id);
                  const stats=order.id===null?{
                    planned:activities.filter(a=>!a.parentId).reduce((n,a)=>n+a.plannedHours,0),
                    assigned:project.assignments.filter(v=>v.status!=="cancelled"&&activities.some(a=>a.id===v.activityId)).reduce((n,v)=>n+v.hours,0)
                  }:technicalOrderControl(project,order);
                  const source=order.id?linkedOrders.find(r=>r.order_id===order.id):undefined;
                  const remaining=order.authorizedHours==null?null:Math.max(0,order.authorizedHours-stats.planned);
                  const locked=busy||!!blocked||project.state==="closed"||order.status!=="active";
                  const requiresOrder=!order.id&&!project.core.quoteId&&!directFixedProject(project);
                  const start=order.startDate>project.core.startDate?order.startDate:project.core.startDate;
                  const end=order.endDate<project.core.endDate?order.endDate:project.core.endDate;
                  return {id:order.id??project.core.id,company:project.core.company,reference:order.reference,title:order.serviceType||order.arl,
                    origin:source?.details.origin==="direct"?"Directa":source?source.issuer:order.id?"Orden":project.core.quoteId?"Cotización":"Proyecto",
                    summary:[order.authorizedHours!=null?order.authorizedHours+" h autorizadas":"Sin límite de horas",+stats.planned.toFixed(2)+" h en actividades",+stats.assigned.toFixed(2)+" h asignadas"].join(" · "),
                    render:()=> <>
                      {order.id?<OrderCard kind="manual" id={order.id} assignmentRevision={JSON.stringify(project.assignments)}/>:project.core.quoteId&&<OrderCard kind="quote" id={project.core.quoteId} assignmentRevision={JSON.stringify(project.assignments)}/>}
                      <div className="operator-actions">
                        <button className="action-btn-primary" type="button" disabled={locked||requiresOrder||remaining===0||start>end}
                          onClick={()=>operations.edit("activity",{...emptyTechnicalItem("activity",project,actor),
                            orderId:order.id,title:source?.service||order.serviceType||"",description:source?.instructions||order.notes||"",
                            requiredFiles:"",deliverables:"",month:start.slice(0,7),dueDate:end,plannedHours:remaining??0})}>+ Crear actividad</button>
                        {source && orderSites(source).filter(site=>!activities.some(a=>a.title===source.service+" · "+site.name)).map(site=>
                          <button type="button" key={site.name} disabled={locked||start>end||(remaining!=null&&site.hours>remaining)}
                            onClick={()=>operations.edit("activity",{...emptyTechnicalItem("activity",project,actor),
                              orderId:order.id,title:source.service+" · "+site.name,description:source.instructions,
                              requiredFiles:"",deliverables:"",month:start.slice(0,7),dueDate:end,plannedHours:site.hours})}>
                            + {site.name} · {site.hours} h
                          </button>)}
                        <span>{order.status!=="active"?"Orden inactiva o provisional":remaining===0?"Todas las horas están en actividades":remaining!=null?+remaining.toFixed(2)+" h por planificar":""}</span>
                      </div>
                      {source&&renderDistribution(source)}
                      {source&&<IntakeActivities row={source} existing={project.activities.map(a=>a.id)} disabled={locked||start>end} remaining={remaining}
                        onCreate={rows=>void save({type:"planning_batch",steps:rows.map(a=>({type:"activity",item:{
                          id:a.id,orderId:order.id,title:a.title,description:a.description,requiredFiles:a.requiredFiles??"",deliverables:"",
                          parentId:null,requirement:"",finding:"",action:"",hourType:"operational",billable:true,status:"planned",reason:"",
                          month:start.slice(0,7),dueDate:end,plannedHours:+(a.minutes/60).toFixed(4)
                        }}))})}/>}
                      {saveError&&<p role="alert">{saveError}</p>}
                      <OrderWorkspace finance={finance} due={end} total={order.authorizedHours==null?null:Math.round(order.authorizedHours*60)}
                        people={people.filter(p=>p.role==="consultant").map(p=>({id:p.id,user:p.userId,name:p.name,skill:p.specialty||p.level,rate:p.hourlyRate,ready:!!p.userId}))}
                        tasks={activities.map(a=>{
                          const assigned=project.assignments.filter(v=>v.activityId===a.id&&v.status!=="cancelled");
                          const used=assigned.reduce((s,v)=>s+technicalAllocationHours(project,v),0);
                          const left=+(a.plannedHours-used).toFixed(4);
                          return {id:a.id,title:a.title,detail:a.month+" · "+ +used.toFixed(2)+" de "+a.plannedHours+" h asignadas",
                            edit:locked?undefined:()=>operations.edit("activity",{...a}),
                            availableMinutes:Math.round(left*60),requiredFiles:a.requiredFiles,
                            quick:!locked&&a.status==="planned"&&left>0&&!project.activities.some(child=>child.parentId===a.id)?async (id:string,rate:number|null,travel:number|null)=>{
                              const p=people.find(v=>v.id===id&&v.role==="consultant");
                              if(!p?.facilitatorId||!p.userId||assigned.some(v=>v.userId===p.userId))return false;
                              return save({type:"assignment",item:{
                                id:uuid(),activityId:a.id,hours:left,notes:source?.address||"",
                                facilitatorId:p.facilitatorId,personName:p.name,userId:p.userId,hourlyPay:rate,travelEstimate:travel,
                                location:assigned.find(v=>v.location)?.location??project.core.sourceTechnical?.location??null,
                                documentDueDate:a.dueDate||end,start:"",end:"",reason:"",status:"planned"
                              }});
                            }:undefined,
                            add:!locked&&a.status==="planned"&&left>0&&!project.activities.some(child=>child.parentId===a.id)?id=>{
                              const p=people.find(v=>v.id===id);
                              operations.edit("assignment",{
                                ...emptyTechnicalItem("assignment",project,actor),activityId:a.id,hours:left<24?left:0,notes:source?.address||"",
                                location:assigned.find(v=>v.location)?.location??project.core.sourceTechnical?.location??null,
                                documentDueDate:a.dueDate||end,
                                ...(p&&p.facilitatorId?{facilitatorId:p.facilitatorId,personName:p.name,userId:p.userId||null,hourlyPay:finance?p.hourlyRate??null:null}:{})
                              })
                            }:undefined,action:"Asignar "+left+" h disponibles",
                            members:assigned.map(v=>({key:v.id,user:v.userId,name:v.personName,start:v.start,end:v.end,
                              mins:Math.round(v.hours*60),rate:v.hourlyPay,travel:v.travelEstimate,edit:locked?undefined:()=>operations.edit("assignment",{...v})}))
                          }
                        })}/>
                    </>};
                })}/>
            </>}
            <div className="sheet-tools service-book-project">
              <div className="service-book-project-name">
                <h3>{project.core.company}</h3>
                <p>
                  {project.core.title} ·{" "}
                  {project.core.modality || (project.core.kind === "single" ? "Servicio puntual" : "Proyecto fijo")} ·{" "}
                  {project.core.startDate} a {project.core.endDate}
                </p>
              </div>
              {siblings && siblings.length > 1 && (
                <label>
                  Servicio
                  <select disabled={busy} value={selected} onChange={(e) => void onSelect(e.target.value)}>
                    {siblings.map(({ data }) => (
                      <option key={data.core.id} value={data.core.id}>
                        {data.core.title} · {data.core.quoteReference || data.core.startDate}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <strong>{TECHNICAL_LABELS[project.state]}</strong>
            </div>
            {blocked && (
              <p role="alert">
                Abre el resumen técnico y sincroniza los cambios locales antes de editar esta hoja.
              </p>
            )}
            <div key={project.core.id}>
              {!resolved ? <p role="status">Consultando recursos del servicio…</p> :
                resolved.error ? <p role="alert">{resolved.error} Pulsa Actualizar para reintentar.</p> : brief ? (
                <p>
                  <strong>
                    Cliente pagador ·{" "}
                    {directory.find((c) => c.id === brief.payer)?.name || "Consulta la ficha"}
                  </strong>{" "}
                  · {brief.service_type} · {brief.description}
                  {brief.total!=null && brief.net!=null && <strong> · Total con IVA {money(brief.total)} · Total sin IVA {money(brief.net)}</strong>}
                </p>
              ) : (
                <p>
                  Recursos por confirmar
                  {project.core.quoteId ? " en el cotizador" : " en la ficha del servicio"}.
                </p>
              )}
              <Planning
                receipts={linkedOrders}
                quotationExpenses={quotationExpenses}
                projectActions={<>
                  <ActionMenu label="Proyecto">
                    <button type="button" disabled={busy} onClick={() => operations.open("overview")}>Resumen técnico</button>
                    <button type="button" disabled={busy} onClick={() => operations.open("plan")}>Plan 003 / 011</button>
                    <button type="button" disabled={busy} onClick={() => operations.open("orders")}>Órdenes de servicio</button>
                    <button type="button" disabled={busy} onClick={() => operations.open("budget")}>Control 009</button>
                    <button type="button" disabled={busy} onClick={() => operations.open("finance")}>Facturación y cierre</button>
                  </ActionMenu>
                  <ActionMenu label="Seguimiento">
                      {([
                        ["assignments", "Equipo y agenda"], ["execution", "Ejecución"],
                        ["documents", "Actas y soportes"], ["issues", "Riesgos y compromisos"],
                        ["reports", "Informes 005"], ["history", "Historial"],
                      ] as const).map(([section, label]) => (
                        <button type="button" key={section} disabled={busy} onClick={() => operations.open(section)}>{label}</button>
                      ))}
                  </ActionMenu>
                </>}
                zoomControls={
                  <div className="service-view-controls" role="group" aria-label="Vista de la hoja">
                    <button
                      type="button"
                      aria-label="Alejar hoja"
                      title="Alejar hoja"
                      disabled={zoom <= 45}
                      onClick={() => setZoom((value) => Math.max(45, value - 10))}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="service-zoom-reset"
                      title="Restablecer zoom"
                      aria-label={`Restablecer zoom, actual ${zoom}%`}
                      onClick={() => {
                        setZoom(100);
                        setCompact(false);
                      }}
                    >
                      {zoom}%
                    </button>
                    <button
                      type="button"
                      aria-label="Acercar hoja"
                      title="Acercar hoja"
                      disabled={zoom >= 150}
                      onClick={() => setZoom((value) => Math.min(150, value + 10))}
                    >
                      +
                    </button>
                  </div>
                }
                viewOptions={<>
                  <button type="button" aria-pressed={expanded} onClick={() => setExpanded((value) => !value)}>
                    {expanded ? "Salir de vista amplia" : "Ampliar vista"}
                  </button>
                  <button
                    type="button"
                    aria-pressed={pan}
                    title="Arrastra las celdas para mover una tabla"
                    onClick={() => setPan((value) => !value)}
                  >
                    Mover tablas
                  </button>
                  <button
                    type="button"
                    aria-pressed={compact}
                    onClick={(event) => {
                      if (compact) {
                        setCompact(false);
                        setZoom(100);
                      } else fitSheet(event);
                    }}
                  >
                    {compact ? "Mostrar todas las filas" : "Ajustar a pantalla"}
                  </button>
                  <button type="button" aria-pressed={stacked} onClick={() => setStacked(!stacked)}>
                    {stacked ? "Ver en cuadrícula" : "Una columna"}
                  </button>
                  <label>Espaciado<select aria-label="Espaciado de la hoja" value={density.value.size} onChange={e=>density.update({size:e.target.value})}>
                    <option value="compact">Compacto</option><option value="normal">Normal</option><option value="roomy">Amplio</option>
                  </select></label>
                  {density.warning && <small role="alert">{density.warning}</small>}
                </>}
                others={records.map(r=>r.data).filter(r=>r.core.id!==project.core.id)}
                operations={operations}
                data={project}
                brief={brief}
                team={people}
                save={save}
                finance={finance}
                directory={directory}
                actor={actor}
                busy={busy || Boolean(blocked) || !resolved || Boolean(resolved.error)}
                clientSheet={
                  <ClientSheet
                    core={project.core}
                    code={project.core.quoteReference}
                    finance={finance}
                    nit={project.core.companyNit}
                    onSaved={(value) => setResource({ id: selected, brief: value })}
                    onDirectory={setDirectory}
                  />
                }
              />
            </div>
          </div>
        )}
      </SheetError.Provider>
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
  filter, directory,
  busy,
  save,
  directors,
  initialEntry,
}: ProjectFormProps & { filter?:InboxFilter; directory: Company[]; initialEntry?: TechnicalQuotationEntry }) {
  const intake = React.useRef<HTMLDetailsElement>(null);
  const [records, setRecords] = useState<TechnicalQuotationEntry[]>(initialEntry ? [initialEntry] : []);
  const [entry, setEntry] = useState<TechnicalQuotationEntry>();
  const [brief, setBrief] = useState<Brief | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const [fetching,fetchingQuotes]=useState(!!filter);
  const [quoteError,setQuoteError]=useState("");
  const [cursor,more]=useState<Awaited<ReturnType<typeof loadTechnicalEntries>>["nextCursor"]>(null);
  const request=useRef(0);
  async function queryQuotes(text:string,append=false){
    const token=++request.current;
    fetchingQuotes(true);setQuoteError("");
    if(!append){setRecords([]);more(null)}
    try{
      const page=await loadTechnicalEntries({search:text,pageSize:50,cursor:append?cursor:null});
      if(token!==request.current)return;
      setRecords(prev=>append?[...prev,...page.records]:page.records);
      more(page.nextCursor);
    }catch(e){if(token===request.current)setQuoteError(describe(e))}
    finally{if(token===request.current)fetchingQuotes(false)}
  }
  useEffect(()=>{
    if(!filter||entry||loading)return;
    const timer=window.setTimeout(()=>void queryQuotes(filter.search),filter.search?250:0);
    return ()=>{window.clearTimeout(timer);request.current++};
  },[filter?.search,filter?.revision,entry,loading]);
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
  const confirmation=entry&&brief&&(
        <form
          className="sheet-fields"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const source = technicalQuotationSource(
              entry.propuesta_tecnica_payload,
              entry.duracion_horas,
              entry.activity_location,
              brief.resource,
              entry.matriz_operativa,
            );
            const ok = await save({
              type: "create",
              core: {
                id: uuid(),
                origin: "quotation",
                quoteId: entry.id,
                quoteReference: entry.codigo_consecutivo,
                kind: brief.kind, modality: brief.modality || undefined,
                company: entry.empresa_nombre,
                companyNit: entry.empresa_nit,
                servicePayerId: brief.payer,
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
              if (intake.current) intake.current.open = false;
              setRecords((list) => list.filter((row) => row.id !== entry.id));
              setEntry(undefined);
            }
          }}
        >
          {filter&&<strong className="sheet-wide">{entry.empresa_nombre} · {brief.service_type} · {brief.hours} h</strong>}
          <details className="sheet-wide" open={!filter||undefined}>
          <summary>Empresas, alcance y presupuesto</summary>
          <ApprovedCompanies
            user={{ name: entry.empresa_nombre, nit: entry.empresa_nit }}
            payer={brief.payer === brief.beneficiary
              ? { name: entry.empresa_nombre, nit: entry.empresa_nit }
              : directory.find(c => c.id === brief.payer)}
          />
          <p>
            {brief.description} · {brief.hours} h · {brief.total!=null && brief.net!=null
              ? <>Total con IVA {money(brief.total)} · Presupuesto sin IVA {money(brief.net)}</>
              : money(brief.resource)}
          </p>
          </details>
          <DirectorField directors={directors} />
          <label>
            Inicio
            <input type="date" name="start" required />
          </label>
          <label>
            Fin
            <input type="date" name="end" required />
          </label>
          <button className="sheet-primary" disabled={busy}>Iniciar planificación</button>
        </form>
      );
  if(filter)return <>
    {records.map(row=><QuoteTicket key={row.id} code={row.codigo_consecutivo} company={row.empresa_nombre}
      title={row.tematica} hours={row.duracion_horas} disabled={loading||busy} label="Planificar" open={()=>void choose(row.id)}/>)}
    {cursor&&<button type="button" disabled={fetching||loading||busy} onClick={()=>void queryQuotes(filter.search,true)}>Más cotizaciones</button>}
    {quoteError&&<p role="alert">{quoteError}</p>}
    {message&&<p role="status">{message}</p>}
    {loading&&<p role="status">Abriendo cotización…</p>}
    {filter.empty&&!loading&&!quoteError&&!message&&!records.length&&<p role="status">{fetching?"Consultando cotizaciones…":filter.search?"Sin coincidencias.":"No hay órdenes ni cotizaciones en esta vista."}</p>}
    {confirmation&&<SheetDialog title={"Planificar · "+entry?.codigo_consecutivo} busy={busy} onDismiss={()=>setEntry(undefined)}>{confirmation}</SheetDialog>}
  </>;
  return (
    <details ref={intake} className="sheet-block" open={initialEntry ? true : undefined}>
      <summary>Recibir cotización de Técnica</summary>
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
      {confirmation}
    </details>
  );
}

function NewProject({
  receipt, directors,
  save,
  busy,
  onDirectory,
  finance,
}: ProjectFormProps & { receipt?: ArlReceipt; finance: boolean; onDirectory: (rows: Company[]) => void }) {
  const [company, setCompany] = useState<Company>();
  const [payer, setPayer] = useState<Company>();
  const [kind,setKind]=useState<"single"|"project">("single");
  const [modality,setModality]=useState<string>();
  return (
    <div className="sheet-body project-intake">
      <ClientSheet
        intakeOrder={receipt} code=""
        nit={company?.nit || ""}
        finance={finance}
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
            id: receipt?.project_key ?? uuid(),
            title: text("title"),
            scope: text("scope"),
            kind, modality:modality?.trim() || undefined,
            origin: receipt && receipt.details.origin!=="direct" ? "arl" : "provisional",
            arl: receipt?.details.origin==="direct"?"":receipt?.issuer || (payer.kind === "ARL" ? payer.name : ""),
            quoteId: null,
            quoteReference: "",
            company: company.name,
            companyNit: company.nit,
            servicePayerId: payer.id.startsWith("order-")?undefined:payer.id,
            contactEmail: company.email||(receipt&&company.name===receipt.company?receipt.details.email:"")||"",
            directorId: text("director"),
            startDate: text("start"),
            endDate: text("end"),
          } as const;
          void save({ type: "create", core });
        }}
      >
        <ModalityField kind={kind} name={modality} change={(next,label)=>{setKind(next);setModality(label);}}/>
        <label>
          Servicio
          <SavedInput catalog="service-type" name="title" defaultValue={receipt?.service} required maxLength={200} options={serviceTypes} />
        </label>
        <DirectorField directors={directors} />
        <label>
          Desde
          <input type="date" name="start" defaultValue={receipt?.starts||""} required />
        </label>
        <label>
          Hasta
          <input type="date" name="end" defaultValue={receipt?.ends||receipt?.starts||""} required />
        </label>
        <label className="sheet-wide">
          Descripción y alcance
          <textarea name="scope" rows={5} style={{minHeight:120}} defaultValue={receipt ? receipt.instructions||receipt.service : ""} required />
        </label>
        <button type="submit" className="sheet-primary" disabled={!company || !payer || busy}>
          Crear para {company?.name || "la empresa usuaria"}
        </button>
      </form>
    </div>
  );
}

const serviceSections = [
  { id: "overview", label: "Ficha y alcance" },
  { id: "diagnosis", label: "Diagnóstico y oferta" },
  { id: "orders", label: "Órdenes" },
  { id: "budget", label: "Presupuesto y cobros" },
  { id: "activities", label: "Actividades y cronograma" },
  { id: "pdt", label: "Plan de trabajo · 003 / 011" },
  { id: "distribution", label: "Control mensual · 009" },
  { id: "followup", label: "Seguimiento · 004 / 005" },
] as const;

type SheetSection = (typeof serviceSections)[number]["id"];

function useSheetTour(prefix: string, finance: boolean, closed: boolean) {
  const [index, setIndex] = useState<number | null>(null);
  const start = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLElement>(null);
  const steps: { section: SheetSection; title: string; text: string }[] = [
    {
      section: "overview",
      title: "Identifica quién paga y quién recibe",
      text:
        "Abre el directorio y revisa la empresa usuaria, el pagador y sus contactos. En un servicio directo pueden coincidir. Compara el alcance y los insumos con la cotización aceptada." +
        (finance ? " En Documentos de cada empresa puedes adjuntar sus soportes." : ""),
    },
    {
      section: "diagnosis",
      title: "Convierte los hallazgos en tareas",
      text: "En Editar diagnóstico registra qué encontraste y la acción prevista. En Editar oferta indica las actividades incluidas y sus cantidades. Al guardar podrás elegirlas en Actividad del plan.",
    },
    {
      section: "orders",
      title: "Delimita el trabajo de cada orden",
      text: "Registra la orden desde Recepción de órdenes en el menú superior. Tras la revisión, abre Órdenes recibidas en Técnica y vincúlala al servicio. Si el proyecto se gestiona sin órdenes, pasa al presupuesto.",
    },
    {
      section: "budget",
      title: "Distribuye los recursos del mes",
      text:
        "Elige el mes y, si corresponde, la orden. En Editar presupuesto y gastos separa los imprevistos y los gastos previstos. El saldo proyectado también descuenta los honorarios comprometidos." +
        (finance
          ? " Revisa la proyección antes de autorizar el mes."
          : " La autorización corresponde a Gerencia o Administración de Operaciones."),
    },
    {
      section: "activities",
      title: "Reparte las horas entre consultores",
      text: "En + Actividades y consultores elige una tarea o escribe una nueva. Añade una fila por persona y día, con horas y tarifa. Dos personas con cuatro horas cada una consumen ocho horas de equipo. Revisa el total antes de asignar.",
    },
    {
      section: "pdt",
      title: "Edita el plan en la cuadrícula",
      text: "Cada actividad ocupa una fila. Pulsa Editar celdas para escribir o pegar varias celdas desde otra hoja. Revisa las horas y guarda los cambios juntos. La ejecución y el avance verificado vienen del expediente.",
    },
    {
      section: "distribution",
      title: "Compara los meses del proyecto",
      text: "Compara reservas, gastos y honorarios con los pagos reales. Pulsa un mes para abrir su presupuesto." +
        (finance ? " Desde Control financiero puedes preparar y confirmar el reparto del 009." : ""),
    },
    {
      section: "followup",
      title: "Registra el seguimiento semanal y el avance",
      text: "Usa el 004 para registrar actividades, horas presenciales y virtuales. El 005 reúne los resultados de cada corte del proyecto. Puedes abrir los borradores y descargar los registros desde aquí.",
    },
  ];
  if (finance)
    steps.push({
      section: "budget",
      title: "Distingue lo previsto de lo pagado",
      text: "En Movimientos revisa el mes y la orden. Usa + Movimiento para registrar gastos, facturas o pagos con referencia y estado. Compara el saldo proyectado con el saldo real del mes.",
    });
  const current = index === null ? undefined : steps[index];
  useEffect(() => {
    if (!current) return;
    tip.current?.focus({ preventScroll: true });
    document.getElementById(prefix + current.section)?.scrollIntoView({ block: "start" });
  }, [index, prefix, current?.section]);
  function finish() {
    setIndex(null);
    start.current?.focus();
  }
  function hint(section: SheetSection) {
    if (index === null || !current || current.section !== section) return null;
    return (
      <aside
        className="sheet-tour"
        ref={tip}
        tabIndex={-1}
        aria-label={current.title}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            finish();
          }
        }}
      >
        <strong>
          {index + 1} de {steps.length} · {current.title}
        </strong>
        <p>{current.text}</p>
        <small>
          {closed ? "Expediente cerrado. Solo consulta." : "Avanzar en la guía no guarda cambios."}
        </small>
        <div className="sheet-tools">
          <button type="button" disabled={!index} onClick={() => setIndex(index - 1)}>
            Anterior
          </button>
          {index + 1 < steps.length && (
            <button type="button" className="sheet-primary" onClick={() => setIndex(index + 1)}>
              Siguiente
            </button>
          )}
          <button type="button" onClick={finish}>
            {index + 1 === steps.length ? "Finalizar recorrido" : "Salir de la guía"}
          </button>
        </div>
      </aside>
    );
  }
  return {
    hint,
    active: current?.section,
    jump(section: SheetSection) {
      if (current) setIndex(steps.findIndex((step) => step.section === section));
    },
    button: (
      <button
        type="button"
        ref={start}
        aria-pressed={Boolean(current)}
        onClick={() => (current ? finish() : setIndex(0))}
      >
        {current ? "Cerrar recorrido" : "Recorrido guiado"}
      </button>
    ),
  };
}

function AssignmentProgress({ data, assignment, actor, operations, locked }: {
  data: TechnicalWorkspace;
  assignment: TechnicalAssignment;
  actor: TechnicalActor;
  operations: Operations;
  locked: boolean;
}) {
  const executions = data.executions.filter((row) => row.assignmentId === assignment.id);
  const activity = data.activities.find((row) => row.id === assignment.activityId);
  if (!executions.length || !activity) return null;
  return <>
    {executions.map((row) => {
      const act = data.documents.find((document) => document.executionId === row.id && document.type === "visit_record");
      return (
        <div key={row.id} className="sheet-row-actions">
          <button type="button" onClick={() => operations.open("execution", row.id)}>
            {row.date} · {row.actualHours} h reales · {row.review === "approved"
              ? row.recognizedHours + " h reconocidas" : row.review === "returned" ? "Devuelta" : "En revisión"}
          </button>
          {row.review === "approved" && (row.recognizedHours ?? 0) > 0 && canManageTechnical(actor) && !technicalSimulation &&
            <BillingReminderButton source={{ projectId: data.core.id, executionId: row.id }}/>}
          {row.review === "pending" && canReviewTechnicalItem(actor, data, row) && (
            <button type="button" disabled={locked} onClick={() => operations.review("execution", row.id)}>
              Revisar ejecución
            </button>
          )}
          {row.review === "returned" && (
            <button type="button" disabled={locked} onClick={() => operations.edit("execution", { ...row })}>
              Corregir ejecución
            </button>
          )}
          {act ? <button type="button" onClick={() => operations.open("documents", act.id)}>Ver acta 001</button> :
            <button type="button" disabled={locked || assignment.status === "cancelled"} onClick={() => operations.edit("document", {
              ...emptyTechnicalItem("document", data, actor),
              assignmentId: assignment.id,
              activityId: activity.id,
              executionId: row.id,
              period: activity.month,
              summary: activity.action || activity.description || activity.title,
              results: row.result,
              dueDate: activity.dueDate,
            })}>Crear acta 001</button>}
        </div>
      );
    })}
  </>;
}

type PlanningProps = {
  receipts: ArlReceipt[];
  others:TechnicalWorkspace[];
  operations: Operations;
  actor: TechnicalActor;
  busy: boolean;
  data: TechnicalWorkspace;
  team: TechnicalDirectoryPerson[];
  save: Save;
  finance: boolean;
  directory: Company[];
  brief: Brief | null;
};
function Planning({ clientSheet, projectActions, zoomControls, viewOptions, quotationExpenses, ...props }: PlanningProps & {
  clientSheet: React.ReactNode;
  quotationExpenses?: WorkbookProps["quotationExpenses"];
  projectActions: React.ReactNode;
  zoomControls: React.ReactNode;
  viewOptions: React.ReactNode;
}) {
  const [showBudgetDetail, setShowBudgetDetail] = useState(false);
  const header = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const bar = header.current;
    const book = bar?.closest<HTMLElement>(".service-book");
    if (!bar || !book) return;
    const measure = () => book.style.setProperty("--sheet-bar-height", bar.offsetHeight + "px");
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(bar);
    return () => {
      observer.disconnect();
      book.style.removeProperty("--sheet-bar-height");
    };
  }, []);
  const { data, brief, save, finance, directory, actor, busy } = props;
  const sectionPrefix = React.useId();
  const tour = useSheetTour(sectionPrefix, finance, data.state === "closed");
  const locked = busy || data.state === "closed";
  const [creatingModule, setCreatingModule] = useState(false);
  const [assistant,assist]=useState(false);
  const [tool,openTool]=useState<"import"|"rules"|"analysis">();
  const closeTool=()=>openTool(undefined);
  const [historyOpen,setHistoryOpen] = useState(false);
  const modules = data.projectData?.modules || [];
  const drafts = useRef(new Map<string, LiveModuleDraft>()).current;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  async function downloadWorkbook() {
    if (exporting) return;
    if (drafts.size && !window.confirm("Hay módulos con cambios sin guardar. ¿Descargar la última versión guardada?")) return;
    setExportError("");
    setExporting(true);
    try {
      const guard = captureAccountGuard();
      const { exportBook } = await import("../services/technicalExcel");
      guard();
      const file = new Blob([exportBook(data)], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "SIGGY-" + data.core.id + ".xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) {
      setExportError(describe(error));
    } finally {
      setExporting(false);
    }
  }
  const moduleProps = { project: data.core.id, prefix: sectionPrefix, locked, finance, save, modules, drafts };
  const board = useSheetBoard(
    data.core.id,
    sectionPrefix,
    serviceSections,
    [
      { id: "team", label: "Carga por consultor" },
      { id: "pending", label: "Actividades sin asignar" },
      { id: "expenses", label: "Gastos previstos" },
    ],
    Boolean(tour.active),
    modules.map(m => ({ id: "module-" + m.id, label: m.title })),
    locked ? undefined : () => setCreatingModule(true),
  );
  React.useImperativeHandle(props.operations.sheetNavigation,()=>board.navigate);
  const source = data.core.sourceTechnical;
  const [month, setMonth] = useState(data.core.startDate.slice(0, 7));
  const [selectedOrderId, setOrderId] = useState("");
  const [newOrder, setNewOrder] = useState(false);
  const [editing, setEditing] = useState<TechnicalAssignment>();
  const activeOrders = data.orders.filter((row) => row.status === "active");
  // Every consumer must use the same selection, even during the render that retires an order.
  const order = activeOrders.find((o) => o.id === selectedOrderId);
  const orderId = order?.id ?? "";
  useEffect(() => {
    if (selectedOrderId && !orderId) {
      setOrderId("");
      setEditing(undefined);
    }
  }, [selectedOrderId, orderId]);
  const period = data.periods.find((row) => row.month === month);
  const rows = data.activities.filter((a) => a.month === month && (!orderId || a.orderId === orderId));
  const allocation = data.assignments.map((a) => ({
    assignment: a,
    hours: technicalAllocationHours(data, a),
    activity: data.activities.find((row) => row.id === a.activityId)!,
  }));
  const totalHours = allocation.reduce((sum, row) => sum + row.hours, 0);
  const thisMonth = allocation.filter((row) => row.activity.month === month);
  const workload = new Map<string, { name: string; hours: number }>();
  for (const { assignment, hours, activity } of thisMonth) {
    if (!hours || (orderId && activity.orderId !== orderId)) continue;
    const id = assignment.facilitatorId || assignment.userId || assignment.id;
    const previous = workload.get(id);
    workload.set(id, { name: assignment.personName, hours: (previous?.hours || 0) + hours });
  }
  const unassigned = rows.filter(
    (row) =>
      row.status === "planned" &&
      !data.activities.some((child) => child.parentId === row.id) &&
      !thisMonth.some((item) => item.activity.id === row.id && item.assignment.status !== "cancelled"),
  );
  const expenses = period?.expenseLines || [];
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
  const approvedMonths = data.periods.filter(row => row.approved);
  const approvedFixed = approvedMonths.reduce((sum,row) => sum + row.fixedCosts, 0);
  const reserve = approvedMonths.reduce((sum,row) => sum + row.reserveAmount, 0);
  const projectAvailable =
    resource == null
      ? null
      : resource -
        allocation.reduce((sum, row) => sum + row.hours * (row.assignment.hourlyPay ?? 0), 0) -
        (approvedFixed + reserve);
  const assignmentLimit =
    available == null
      ? projectAvailable
      : projectAvailable == null
        ? available
        : Math.min(available, projectAvailable);
  const totals=React.useMemo(()=>technicalSummary(data),[data]);
  const remaining=brief ? brief.hours-totalHours : null;
  const hoursUsed = brief && brief.hours > 0 ? totalHours / brief.hours : null;
  const unallocatedShare = resource != null && resource > 0 && rest != null ? rest / resource : null;
  const percent = (ratio: number) => ratio.toLocaleString("es-CO", {style:"percent", maximumFractionDigits:1});
  const pendingProjectRate=allocation.some(a=>a.hours>0 && a.assignment.hourlyPay==null);
  const usable= pendingProjectRate ? null : assignmentLimit;
  const caps=[order?.paymentCeiling,period?.approved?period.hourlyCeiling:null].filter((n):n is number=>n!=null);
  const ceiling=caps.length?Math.min(...caps):null;
  const maxRate=usable!=null && remaining!=null && remaining>0 ?
    Math.min(ceiling??Infinity,Math.max(0,Math.floor(usable/remaining))) : null;
  const prior = data.projectData?.priorInformation;
  const findings = [
    [prior?.audInternaCom, prior?.audInternaAcc],
    [prior?.audExternaCom, prior?.audExternaAcc],
    [prior?.accidEventos, prior?.accidDetalle],
    ...(prior?.additionalRows || []).map((row) => [row.finding, row.action]),
  ].filter(([finding, action]) => finding || action);
  const offer = [...(data.projectData?.offer || [])].sort(
    (a, b) =>
      Number(Boolean(b.totalQuantity || b.monthlyQuantity)) -
      Number(Boolean(a.totalQuantity || a.monthlyQuantity)),
  );
  const costs = source?.operatingItems || [];
  async function saveProjectData(command: TechnicalCommand) {
    if (!(await save(command))) throw new Error("No se guardaron los cambios. Revisa el aviso de la hoja.");
  }
  return (
    <>
      <section className="project-indicators" aria-label="Presupuesto en tiempo real">
        <span>Recurso del proyecto <strong>{resource == null ? "Por definir" : money(resource)}</strong></span>
        <span>Comprometido <b>{pendingProjectRate?"Faltan tarifas":money(totals.committed+
          data.periods.reduce((sum,p)=>sum+(p.approved?p.reserveAmount+p.fixedCosts:0),0))}</b></span>
        <span>{period?.approved?"Disponible mes":"Proyección del mes"} <b>{available==null||pendingRate?"Pendiente":money(available)}</b></span>
        <span>
          Horas comprometidas{" "}
          <strong>
            {totalHours.toFixed(2)}
            {brief ? " de " + brief.hours : ""}
            {hoursUsed != null && <small> · {percent(hoursUsed)}</small>}
          </strong>
        </span>
        <button type="button" aria-expanded={showBudgetDetail} onClick={() => setShowBudgetDetail(value => !value)}>
          {showBudgetDetail ? "Ocultar detalle" : "Ver detalle"}
        </button>
        {showBudgetDetail && (
          <div className="project-budget-detail">
            <span>
              Por distribuir entre meses <strong>{rest == null ? "Pendiente" : money(rest)}{unallocatedShare != null && <small> · {percent(unallocatedShare)}</small>}</strong>
            </span>
            <span>Pagado <b>{money(totals.expenses)}</b></span>
            <span>Saldo de caja <b>{resource==null?"Pendiente":money(resource+totals.additional-totals.expenses)}</b></span>
            <span>Horas libres <b>{remaining==null?"Sin ficha":remaining.toLocaleString("es-CO",{maximumFractionDigits:4})}</b></span>
            <span>{month} · Reserva <b>{period?money(period.reserveAmount):"Sin definir"}</b></span>
            {source?.hours != null && (
              <span>
                Duración cotizada <strong>{source.hours} h</strong>
              </span>
            )}
            <span title="Promedio posible si todas las horas restantes del equipo se asignan en el mes y la orden seleccionados.">Máx. medio / h <b>{maxRate==null?"Por calcular":money(maxRate)}</b></span>
          </div>
        )}
      </section>
      <ModuleCellScope project={modules.length?data.core.id:undefined}>
      {exportError && <p className="sheet-error" role="alert">{exportError}</p>}
      {exporting && <p role="status">Preparando archivo…</p>}
      <div className="service-section-header" ref={header}>
        <nav className="service-section-nav" aria-label="Herramientas de la hoja">
          <ActionMenu label="Ir a cuadro">
            {board.sections.map(({ id, label }, position) => (
              <a
                key={id}
                aria-current={tour.active === id ? "step" : undefined}
                href={"#" + sectionPrefix + id}
                onClick={(event) => {
                  event.preventDefault();
                  if (!tour.active) { board.navigate(id); return; }
                  const target = document.getElementById(sectionPrefix + id);
                  if (!target) return;
                  const step = serviceSections.find((section) => section.id === id);
                  if (step) tour.jump(step.id);
                  target.focus({ preventScroll: true });
                  target.scrollIntoView({ block: "start" });
                }}
              >
                <span aria-hidden="true">{position + 1}</span>
                {label}
              </a>
            ))}
          </ActionMenu>
          {!tour.active && <>
            {projectActions}
            <button type="button" aria-haspopup="dialog" onClick={()=>assist(true)}><WorkspaceIcon name="template" />Plantillas</button>
            <ActionMenu label="Archivo">
              {data.state !== "closed" && <button type="button" disabled={locked} aria-haspopup="dialog" onClick={()=>openTool("import")}><WorkspaceIcon name="import" />Importar hoja</button>}
              <button type="button" disabled={exporting || busy} onClick={downloadWorkbook}
                title="Descarga el proyecto y los cuadros guardados a los que tienes acceso">
                <WorkspaceIcon name="download" />{exporting ? "Preparando archivo…" : "Descargar proyecto (.xlsx)"}
              </button>
            </ActionMenu>
            <ActionMenu label="Herramientas">
              <button type="button" aria-haspopup="dialog" onClick={()=>openTool("rules")}><WorkspaceIcon name="ideas" />Automatizaciones IA</button>
              <button type="button" aria-haspopup="dialog" onClick={()=>openTool("analysis")}><WorkspaceIcon name="analysis" />Análisis y Gantt</button>
              <button type="button" aria-haspopup="dialog" onClick={() => setHistoryOpen(true)}><WorkspaceIcon name="history" />Historial de hoy</button>
              {tour.button}
            </ActionMenu>
          </>}
          <ActionMenu label="Vista">
            {board.viewActions}
            {viewOptions}
          </ActionMenu>
          {tour.active ? tour.button : board.actions}
          {zoomControls}
        </nav>
      {!tour.active&&<RuleBar data={data} go={(id,targetMonth)=>{
        if(id==="budget" && targetMonth && targetMonth!==month){
          setEditing(undefined);
          setMonth(targetMonth);
        }
        board.navigate(id);
      }} open={()=>openTool("rules")}/>}
      {!!modules.length && <CellSelectionBar />}
      </div>
      {tool==="rules"&&<AutomationEditor data={data} save={save} locked={locked} canBlock={finance||actor.id===data.core.directorId} close={closeTool}/>}
      {tool==="analysis"&&<ProjectAnalysis data={data} others={props.others} month={month} available={usable} ceiling={ceiling} remaining={remaining} close={closeTool}
        edit={id=>{closeTool();if(!locked)props.operations.edit("activity",{...data.activities.find(a=>a.id===id)});else board.navigate("pdt");}}/>}
      {tool==="import"&&<React.Suspense fallback={<p role="status">Preparando importación…</p>}>
        <ExcelExchange data={data} finance={finance} orderId={orderId} month={month} locked={locked} save={save} close={closeTool}/>
      </React.Suspense>}
      {creatingModule && <ProjectModule {...moduleProps} close={() => setCreatingModule(false)} />}
      {assistant && <WorkbookAssistant create={()=>{assist(false);setCreatingModule(true);}} data={data} save={save} finance={finance} locked={locked} close={()=>assist(false)}
        month={month} available={usable} ceiling={ceiling} remaining={remaining} distribute={()=>{
          assist(false);
          board.navigate("activities");
          requestAnimationFrame(()=>document.getElementById(sectionPrefix+"activities")?.querySelector<HTMLButtonElement>("[data-distribute]")?.click());
        }}/>}
      {historyOpen && <ModuleHistory {...moduleProps} restoreNote={board.restoreNote} dismiss={() => setHistoryOpen(false)} />}
      {board.render(
        <>
          <section
            id={sectionPrefix + "overview"}
            aria-labelledby={sectionPrefix + "overview-title"}
            tabIndex={-1}
            className="client-sheet-panel"
          >
            <h3 id={sectionPrefix + "overview-title"}>Ficha y alcance</h3>
            {tour.hint("overview")}
            <dl className="sheet-facts">
              <dt>Usuaria</dt>
              <dd>{data.core.company}</dd>
              <dt>NIT</dt>
              <dd>{data.core.companyNit || "Pendiente"}</dd>
              <dt>Pagador</dt>
              <dd>
                {directory.find(
                  (c) =>
                    c.id ===
                    (brief?.payer || data.core.servicePayerId),
                )?.name || "Por confirmar"}
              </dd>
              <dt>Servicio</dt>
              <dd>{brief?.service_type || data.core.title}</dd>
            </dl>
            {clientSheet}
            <details className="sheet-block" open>
              <summary>Alcance e insumos de origen</summary>
              <p>{data.core.scope || source?.objective || "Alcance pendiente"}</p>
              {costs.length > 0 && (
                <div
                  className="sheet-scroll sheet-insumos sheet-cost-grid"
                  tabIndex={0}
                  role="region"
                  aria-label="Insumos de origen"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Partida</th>
                        <th scope="col">Cantidad</th>
                        <th scope="col">Valor unitario</th>
                        <th scope="col">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {costs.map((row, index) => (
                        <tr key={index}>
                          <td data-label="Partida">{row.description}</td>
                          <td data-label="Cantidad">{row.quantity}</td>
                          <td data-label="Valor unitario">{money(row.unitCost)}</td>
                          <td data-label="Total">{money(row.quantity * row.unitCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>
          </section>
          <section
            id={sectionPrefix + "diagnosis"}
            aria-labelledby={sectionPrefix + "diagnosis-title"}
            tabIndex={-1}
            className="client-sheet-panel"
          >
            <h3 id={sectionPrefix + "diagnosis-title"}>Diagnóstico y oferta</h3>
            {tour.hint("diagnosis")}
            <div className="sheet-tools">
              <SheetDialog
                trigger="Editar diagnóstico"
                title="Diagnóstico e información previa"
                busy={busy}
                wide
                showError
              >
                <TechnicalPriorInformationEditor
                  data={data}
                  busy={busy}
                  editable={canManageTechnical(actor)}
                  onCommand={saveProjectData}
                />
              </SheetDialog>
              <SheetDialog trigger="Editar oferta" title="Oferta del proyecto" busy={busy} wide showError>
                <Gps009OfferEditor data={data} actor={actor} busy={busy} onCommand={saveProjectData} />
              </SheetDialog>
            </div>
            <div
              className="sheet-scroll sheet-compact"
              tabIndex={0}
              role="region"
              aria-label="Hallazgos y acciones"
            >
              <table>
                <thead>
                  <tr>
                    <th>Hallazgo</th>
                    <th>Acción prevista</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map(([finding, action], index) => (
                    <tr key={index}>
                      <td>{finding || "—"}</td>
                      <td>{action || "—"}</td>
                    </tr>
                  ))}
                  {!findings.length && (
                    <tr>
                      <td colSpan={2}>Sin hallazgos registrados</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div
              className="sheet-scroll sheet-compact"
              tabIndex={0}
              role="region"
              aria-label="Oferta guardada"
            >
              <table>
                <thead>
                  <tr>
                    <th>Partida de oferta</th>
                    <th>Mes</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {offer.map((line, index) => (
                    <tr key={index}>
                      <td>{line.description}</td>
                      <td>{line.monthlyQuantity}</td>
                      <td>{line.totalQuantity}</td>
                    </tr>
                  ))}
                  {!offer.length && (
                    <tr>
                      <td colSpan={3}>Sin partidas guardadas</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <section
            id={sectionPrefix + "orders"}
            aria-labelledby={sectionPrefix + "orders-title"}
            tabIndex={-1}
            className="client-sheet-panel"
          >
            {tour.hint("orders")}
            <fieldset disabled={locked}>
              <div className="sheet-tools">
                <h3 id={sectionPrefix + "orders-title"}>Órdenes</h3>
                {technicalSimulation&&<button type="button" onClick={() => setNewOrder(!newOrder)}>
                  {newOrder ? "Cancelar" : "+ Orden de servicio"}
                </button>}
              </div>
              {newOrder && (
                <SheetDialog
                  title="Nueva orden de servicio"
                  busy={busy}
                  showError
                  onDismiss={() => setNewOrder(false)}
                >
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
                </SheetDialog>
              )}
              {!data.orders.length && <p>Sin órdenes registradas</p>}
              {data.orders.length > 0 && (
                <div
                  className="sheet-scroll sheet-orders"
                  tabIndex={0}
                  role="region"
                  aria-label="Tabla de órdenes"
                >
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
                            <td data-label="Orden">
                              {o.reference} ·{" "}
                              {o.status === "active"
                                ? "Activa"
                                : o.status === "provisional"
                                  ? "Provisional"
                                  : "Inactiva"}
                              {!technicalSimulation&&<OrderCard kind="manual" id={o.id}/>}
                            </td>
                            <td data-label="Cliente">{o.arl}</td>
                            <td data-label="Servicio">{o.serviceType}</td>
                            <td data-label="Vigencia">
                              {o.startDate} / {o.endDate}
                            </td>
                            <td data-label="Autorizadas">{o.authorizedHours ?? "Sin límite registrado"}</td>
                            <td data-label="Planeadas">{stats.planned}</td>
                            <td data-label="Asignadas">{stats.assigned}</td>
                            <td data-label="Reconocidas">{stats.recognized}</td>
                            {finance && (
                              <td data-label="Facturado">
                                {money(
                                  data.finance
                                    .filter(
                                      (f) =>
                                        f.type === "client_invoice" &&
                                        technicalMovementOrderId(data, f) === o.id &&
                                        f.status !== "cancelled",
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
            </fieldset>
          </section>
          <section
            id={sectionPrefix + "budget"}
            aria-labelledby={sectionPrefix + "budget-title"}
            tabIndex={-1}
            className="client-sheet-panel"
          >
            <div className="sheet-tools service-period-bar">
              <h3 id={sectionPrefix + "budget-title"}>Presupuesto y cobros</h3>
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
            {tour.hint("budget")}
            {quotationExpenses?.({ minutes: Math.round(totalHours * 60), fees: totals.committed, missingRate: pendingProjectRate, approvedFixed, reserve })}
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
                <strong>
                  {period?.approved && movements ? money(movements.balance) : "Sin autorización"}
                </strong>
                {Boolean(movements?.additional) && (
                  <small>Incluye +{money(movements!.additional)} adicionales</small>
                )}
              </span>
            </div>
            <fieldset disabled={locked}>
              <SheetDialog
                trigger="Editar presupuesto y gastos"
                title={"Presupuesto · " + month}
                busy={busy}
                wide
                showError
              >
                <Budget
                  key={"budget-" + month}
                  {...props}
                  month={month}
                  period={period}
                  committed={committed}
                  rest={rest}
                />
              </SheetDialog>
              {finance && (
                <ServiceMovements
                  key={"movements-" + month + orderId}
                  data={data}
                  busy={busy}
                  month={month}
                  orderId={orderId}
                  save={save}
                />
              )}
            </fieldset>
          </section>
          <section
            id={sectionPrefix + "activities"}
            aria-labelledby={sectionPrefix + "activities-title"}
            tabIndex={-1}
            className="client-sheet-panel"
          >
            <div className="sheet-tools service-period-bar">
              <h3 id={sectionPrefix + "activities-title"}>Actividades y cronograma</h3>
              <span>
                {month}
                {order ? " · " + order.reference : " · Todas las órdenes"}
              </span>
            </div>
            {tour.hint("activities")}
            {!technicalSimulation&&canManageTechnical(actor)&&data.state!=="closed"&&rows.length>0&&<details className="op-links">
              <summary>Repartir horas por actividad y consultor</summary>
              <p>Elige el equipo y reparte las horas disponibles.</p>
              {rows.map(a=>{
              if(a.status!=="planned"||data.activities.some(child=>child.parentId===a.id))return null;
              const linked=data.orders.find(o=>o.id===a.orderId);
              const source=props.receipts.find(r=>r.order_id && r.order_id===a.orderId);
              if(a.orderId&&linked?.status!=="active")return null;
              const balance=a.plannedHours-allocation.filter(r=>r.activity.id===a.id).reduce((sum,r)=>sum+r.hours,0);
              const minutes=Math.floor((balance+.00009)*60);
              if(minutes<1)return null;
              const limits=[linked?.paymentCeiling,period?.approved?period.hourlyCeiling:null].filter((n):n is number=>n!=null);
              const persons=props.team.filter(p=>p.role==="consultant"&&p.active);
              return <div key={a.id}>
                <strong>{a.title} · {linked?.reference||"Proyecto"} · {a.month}</strong>
                {source&&<details><summary>Ver orden completa</summary><ArlSummary row={source}/></details>}
                <TeamSplit key={a.id+"-"+minutes} technical minutes={minutes} task={a.title} budget={usable}
                  ceiling={limits.length?Math.min(...limits):null} busy={locked}
                  people={persons.map(p=>({id:p.id,name:[p.name,p.specialty||p.level].filter(Boolean).join(" · "),rate:p.hourlyRate}))}
                  apply={shares=>save({type:"planning_batch",steps:shares.map(s=>{
                    const person=persons.find(p=>p.id===s.id)!;
                    return {type:"assignment" as const,item:{id:crypto.randomUUID(),activityId:a.id,facilitatorId:s.id,
                      personName:person.name,userId:person.userId||null,hours:s.minutes/60,hourlyPay:s.rate,
                      start:"",end:"",location:null,notes:[s.task,source&&arlNotes(source)].filter(Boolean).join("\n"),status:"planned" as const,reason:"",
                      requiredDocumentType:"visit_record" as const,documentDueDate:a.dueDate||""}};
                  })})}/>
              </div>;
            })}</details>}
            <div
              className="sheet-scroll sheet-wide-rows sheet-schedule"
              tabIndex={0}
              role="region"
              aria-label="Tabla del cronograma"
            >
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
                    <th>Operación</th>
                  </tr>
                </thead>
                <tbody>
                  {!rows.length && (
                    <tr>
                      <td colSpan={9}>Sin actividades para este período y orden</td>
                    </tr>
                  )}
                  {rows.map((a) => {
                    const items = allocation.filter((r) => r.activity.id === a.id);
                    const orderState = data.orders.find((item) => item.id === a.orderId)?.status;
                    const executable = a.status !== "cancelled" && orderState !== "cancelled" && orderState !== "withdrawn";
                    if (!items.length)
                      return (
                        <tr key={a.id}>
                          <td data-label="Fecha">{a.scheduledDate || a.dueDate}</td>
                          <td data-label="Actividad">{a.title}</td>
                          <td colSpan={7}>
                            {a.status === "cancelled"
                              ? "Cancelada"
                              : a.plannedHours + " h planeadas · sin asignación directa"}
                          </td>
                        </tr>
                      );
                    return items.map(({ assignment: as, hours }) => (
                      <tr key={as.id}>
                        <td data-label="Fecha">
                          {as.start
                            ? bogotaDate(new Date(as.start)) +
                              " " +
                              bogotaTime(as.start)
                            : a.scheduledDate || a.dueDate}
                        </td>
                        <td data-label="Actividad">
                          {a.title}
                          {as.notes !== a.title && <small>{as.notes}</small>}
                          {a.processes && <small>{a.processes}</small>}
                          {!a.billable && <small>Incluida en oferta</small>}
                        </td>
                        <td data-label="Orden">
                          {data.orders.find((o) => o.id === a.orderId)?.reference || "Proyecto"}
                        </td>
                        <td data-label="Consultor">{as.personName}</td>
                        <td data-label="Horas">{hours}</td>
                        <td data-label="Tarifa">
                          {as.hourlyPay == null ? "Pendiente" : money(as.hourlyPay)}
                        </td>
                        <td data-label="Subtotal">
                          {as.hourlyPay == null ? "Pendiente" : money(as.hourlyPay * hours)}
                        </td>
                        <td data-label="Estado">
                          {as.status === "cancelled" ? "Cancelada" : as.start ? "Agendada" : "Asignada"}
                          <AssignmentProgress data={data} assignment={as} actor={actor}
                            operations={props.operations} locked={locked} />
                        </td>
                        <td data-label="Operación">
                          <div className="sheet-row-actions">
                            {as.status !== "cancelled" && (
                              <button type="button" disabled={locked} onClick={() => setEditing(as)}>
                                Editar
                              </button>
                            )}
                            <button type="button" disabled={busy} onClick={() => props.operations.open("assignments", as.id)}>
                              Ver asignación
                            </button>
                            {as.start && props.operations.calendar && as.status !== "cancelled" && (
                              <button type="button" onClick={() => props.operations.calendar?.(as.id)}>Ver en Agenda</button>
                            )}
                            {executable && as.status !== "cancelled" && (
                              <button type="button" disabled={locked} onClick={() => props.operations.edit("execution", {
                                ...emptyTechnicalItem("execution", data, actor),
                                assignmentId: as.id,
                                date: as.start ? bogotaDate(new Date(as.start)) : a.scheduledDate || a.dueDate,
                                actualHours: "",
                                reportedProgress: null,
                                result: "",
                              })}>Registrar ejecución</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
            <fieldset disabled={locked}>
              {editing && (
                <SheetDialog
                  title="Editar asignación"
                  busy={busy}
                  showError
                  onDismiss={() => setEditing(undefined)}
                >
                  <EditAssignment
                    key={editing.id}
                    item={editing}
                    save={save}
                    close={() => setEditing(undefined)}
                    data={data}
                  />
                </SheetDialog>
              )}
              <SheetDialog
                trigger="+ Actividades y consultores"
                distribute
                title={month + " · " + (order?.reference || "Proyecto")}
                busy={busy}
                wide
                showError
              >
                <NewActivities
                  key={"activities-" + month + orderId}
                  {...props}
                  month={month}
                  orderId={orderId}
                  available={usable}
                  remainingHours={brief ? brief.hours - totalHours : null}
                />
              </SheetDialog>
            </fieldset>
          </section>
          <section className="client-sheet-panel" id={sectionPrefix + "pdt"} aria-labelledby={sectionPrefix + "pdt-title"} tabIndex={-1}>
            <h3 id={sectionPrefix + "pdt-title"}>Plan de trabajo · 003 / 011</h3>
            {tour.hint("pdt")}
            <PlanGrid onReview={props.operations.review} data={data} busy={busy} save={save} actor={actor} team={props.team} />
          </section>
          <section className="client-sheet-panel" id={sectionPrefix + "distribution"} aria-labelledby={sectionPrefix + "distribution-title"} tabIndex={-1}>
            <h3 id={sectionPrefix + "distribution-title"}>Control mensual · 009</h3>
            {tour.hint("distribution")}
            <BudgetGrid data={data} busy={busy} actor={actor} onCommand={saveProjectData} selectMonth={(target) => {
              setEditing(undefined);
              setOrderId("");
              setMonth(target);
              const budget = document.getElementById(sectionPrefix + "budget");
              budget?.focus({ preventScroll: true });
              budget?.scrollIntoView({ block: "start" });
            }} />
          </section>
          <section className="client-sheet-panel" id={sectionPrefix + "followup"} aria-labelledby={sectionPrefix + "followup-title"} tabIndex={-1}>
            <h3 id={sectionPrefix + "followup-title"}>Seguimiento · 004 / 005</h3>
            {tour.hint("followup")}
            <TrackingGrid onOpen={props.operations.open} data={data} busy={busy} actor={actor} team={props.team} save={save} month={month} />
          </section>
          <section
            className="client-sheet-panel"
            id={sectionPrefix + "team"}
            tabIndex={-1}
            aria-label="Carga por consultor"
          >
            <h3>Carga por consultor · {month}</h3>
            <p>{order?.reference || "Todas las órdenes"}</p>
            <div className="sheet-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Consultor</th>
                    <th>Horas comprometidas</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(workload, ([id, person]) => (
                    <tr key={id}>
                      <td>{person.name}</td>
                      <td>{person.hours.toFixed(2)}</td>
                    </tr>
                  ))}
                  {!workload.size && (
                    <tr>
                      <td colSpan={2}>Sin horas comprometidas</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <section
            className="client-sheet-panel"
            id={sectionPrefix + "pending"}
            tabIndex={-1}
            aria-label="Actividades sin asignar"
          >
            <h3>Actividades sin asignar · {month}</h3>
            <p>{order?.reference || "Todas las órdenes"}</p>
            <div className="sheet-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Actividad</th>
                    <th>Fecha</th>
                    <th>Horas</th>
                  </tr>
                </thead>
                <tbody>
                  {unassigned.map((row) => (
                    <tr key={row.id}>
                      <td>{row.title}</td>
                      <td>{row.scheduledDate || row.dueDate}</td>
                      <td>{row.plannedHours}</td>
                    </tr>
                  ))}
                  {!unassigned.length && (
                    <tr>
                      <td colSpan={3}>Sin actividades pendientes de asignar</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <section
            className="client-sheet-panel"
            id={sectionPrefix + "expenses"}
            tabIndex={-1}
            aria-label="Gastos previstos"
          >
            <h3>Gastos previstos · {month}</h3>
            <p>Todo el mes · {period ? money(period.fixedCosts) : "Sin presupuesto"}</p>
            <div className="sheet-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Concepto</th>
                    <th>Cantidad</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((line, i) => (
                    <tr key={i}>
                      <td>{line.label}</td>
                      <td>{line.quantity}</td>
                      <td>{money(line.amount * line.quantity)}</td>
                    </tr>
                  ))}
                  {!expenses.length && (
                    <tr>
                      <td colSpan={3}>Sin desglose de gastos</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          {modules.map(m => <ProjectModule key={m.id} {...moduleProps} source={m} />)}
        </>,
      )}
      </ModuleCellScope>
    </>
  );
}

function OrderForm({
  receipt, data,
  save,
  directory,
  brief,
}: Pick<PlanningProps, "data" | "save" | "directory" | "brief"> & {receipt?: ArlReceipt}) {
  const parties=receipt&&receiptCompanies(receipt,directory);
  const issuers=parties?[...parties.options,...directory]:directory;
  const payerId=parties?parties.payer.id:brief?.payer||"";
  const payerName=issuers.find(c=>c.id===payerId)?.name;
  return (
    <form
      className={receipt?"ia-link":"ia-manual"}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) || "").trim();
        const payer = issuers.find((c) => c.id === read("payer"));
        if (!payer) return;
        const item = {
          id: receipt?.id ?? uuid(),
          reference: read("reference") || "PROV-"+uuid().slice(0,12).toUpperCase(),
          arl: payer.name,
          issuerId: payer.id.startsWith("order-")?undefined:payer.id,
          contact: receipt?.contact||payer.email,
          serviceType: read("service"),
          notes: read("notes"),
          startDate: read("start"),
          endDate: read("end"),
          authorizedHours: Number(read("hours")),
          paymentCeiling: read("rate") ? Number(read("rate")) : null,
          authorizedHourlyValue: receipt?.minutes && ["Colmena","SURA"].includes(receipt.issuer) &&
            /^\d+$/.test(receipt.details.rate||"") ? Number(receipt.details.rate) : null,
          level: "",
          status: "active",
          reason: "",
        } as const;
        void save({ type: "order", item });
      }}
    >
      <details open={!receipt||!payerName||!receipt.minutes||!receipt.service||undefined} className={receipt?"ia-options":"ia-plain"}
        onInvalidCapture={e=>{e.currentTarget.open=true}}>
        <summary>{receipt?"Revisar datos de la orden":"Datos de la orden"}</summary>
        <div className="sheet-fields">
      <label>
        Referencia
        <input name="reference" readOnly={!!receipt} defaultValue={receipt?.reference} placeholder="Automático si queda vacío" maxLength={120} />
      </label>
      <label>
        Empresa que emite la orden
        <select name="payer" required key={payerId} defaultValue={payerId}>
          <option value="">Seleccionar</option>
          {issuers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}{c.nit?" · "+c.nit:""}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tipo de servicio
        <SavedInput catalog="service-type" required name="service" maxLength={200} defaultValue={receipt?.service || brief?.service_type}
          options={[...serviceTypes, ...data.orders.map(o => o.serviceType || "")]} />
      </label>
      <label>
        Desde
        <input
          type="date"
          required
          name="start"
          min={receipt?.starts && receipt.starts>data.core.startDate ? receipt.starts : data.core.startDate}
          max={receipt?.ends && receipt.ends<data.core.endDate ? receipt.ends : data.core.endDate}
          defaultValue={receipt?.starts && receipt.starts>data.core.startDate ? receipt.starts : data.core.startDate}
        />
      </label>
      <label>
        Hasta
        <input
          type="date"
          required
          name="end"
          min={receipt?.starts && receipt.starts>data.core.startDate ? receipt.starts : data.core.startDate}
          max={receipt?.ends && receipt.ends<data.core.endDate ? receipt.ends : data.core.endDate}
          defaultValue={receipt?.ends && receipt.ends<data.core.endDate ? receipt.ends : data.core.endDate}
        />
      </label>
      <label>
        Horas autorizadas
        <input type="number" required min={receipt?.details.quantity && !receipt.minutes ? "0":"0.01"} step="0.01" name="hours" max={receipt?.minutes ? (receipt.minutes/60).toFixed(2) : undefined}
          defaultValue={receipt?.minutes ? (receipt.minutes/60).toFixed(2) : receipt?.details.quantity ? "0" : ""} />
        {receipt?.details.quantity && !receipt.minutes && <small>La cantidad es de unidades. Con cero horas no se podrán programar horas de trabajo.</small>}
      </label>
      <label>
        Tope de pago por hora
        <input type="number" min="0" name="rate" />
      </label>
      <label>
        Descripción
        <textarea name="notes" defaultValue={receipt ? arlNotes(receipt) : ""} />
      </label>
        </div>
      </details>
      <button className="action-btn-primary" type="submit">{receipt?"Abrir actividades y asignar equipo":"Registrar orden"}</button>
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
  period?: TechnicalPeriod;
  committed: number;
  rest: number | null;
}) {
  const onlyMonth = !period && data.core.startDate.slice(0, 7) === month && data.core.endDate?.slice(0, 7) === month;
  const suggested = onlyMonth ? pendingQuoteExpenses(data, month, []) : [];
  const initial = {
    resource: String(period?.authorizedAmount ?? (onlyMonth && rest != null && rest >= 0 ? rest : "")),
    reserve: String(period?.reserveAmount ?? 0),
    lines:
      Array.isArray(period?.expenseLines) && Math.abs(totalExpenses(period.expenseLines) - period.fixedCosts) <= 0.01
        ? period.expenseLines
        : period?.fixedCosts
          ? [{ label: "Costos registrados", quantity: 1, amount: period.fixedCosts }]
          : suggested,
    approved: period?.approved || false,
    basis: JSON.stringify(period || null),
  };
  const { draft: edits, change, dirty, warning, undo, redo, travel } = useSheetDraft("budget:" + data.core.id + ":" + month, initial,
    saved=>typeof saved?.basis==="string" && typeof saved.resource==="string" && typeof saved.reserve==="string" &&
      typeof saved.approved==="boolean" && Array.isArray(saved.lines) && saved.lines.every(line=>
        typeof line?.label==="string" && Number.isFinite(line.amount) && Number.isFinite(line.quantity)));
  // The dialog stays mounted while the 009 or a sync can change this period.
  const draft = dirty ? edits : initial;
  const { resource, reserve, lines, approved } = draft;
  const stale = dirty && draft.basis !== initial.basis;
  const missingExpenses = pendingQuoteExpenses(data, month, lines);
  const setLines = (next: Expense[]) => change({ ...draft, lines: next });
  const [error, setError] = useState("");
  const balance = Number(resource) - Number(reserve) - totalExpenses(lines) - committed;
  const locked = period?.approved && !finance;
  function patch(i: number, updates: Partial<Expense>) {
    setLines(lines.map((row, index) => (index === i ? { ...row, ...updates } : row)));
  }
  async function submit() {
    if (locked || stale) return;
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
    const item: TechnicalPeriod = {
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
    <details className="sheet-block" open onKeyDown={e=>{if(!locked&&!stale)sheetShortcut(e,travel);}}>
      <summary>Previsión de gastos e imprevistos · {month}</summary>
      <div className="pm-bar">
        <button type="button" disabled={locked || stale || !undo} onClick={()=>travel()}>Deshacer edición</button>
        <button type="button" disabled={locked || stale || !redo} onClick={()=>travel(true)}>Rehacer edición</button>
        <strong aria-live="polite">
          Proyección del mes · Reserva {money(Number(reserve))} · Gastos {money(totalExpenses(lines))} · Honorarios{" "}
          {money(committed)} · Saldo {money(balance)}
        </strong>
      </div>
      {!locked && <DailyHistory section={"budget:" + data.core.id + ":" + month}
        label="Previsión de gastos" snapshot={draft} title={month + " · " + lines.length + " gastos"}
        hint="Recupera los importes y las partidas del borrador. La aprobación se conserva por separado."
        recover={copy => {
          if (copy.basis !== initial.basis) throw new Error("La versión del presupuesto cambió.");
          change({...copy,approved:initial.approved});
        }} />}
      {warning && <p role="alert">{warning}</p>}
      {dirty && (
        <div className="sheet-tools">
          <span>
            {stale
              ? "El presupuesto cambió desde que empezaste el borrador. Copia tus cambios y vuelve al presupuesto guardado para revisarlos."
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
          {missingExpenses.length > 0 && <button type="button"
            onClick={() => setLines([...lines, ...missingExpenses])}>
            Traer gastos pendientes de la cotización ({missingExpenses.length})
          </button>}
          {suggested.length > 0 && !dirty && <small>Gastos de la cotización. Revisa las cantidades antes de guardar.</small>}
        </div>
        <div className="sheet-scroll" tabIndex={0} role="region" aria-label="Tabla de gastos previstos">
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
                    <SavedInput catalog="expense-concept" aria-label="Concepto" maxLength={200}
                      options={["Capacitación incluida", "Obsequio", "Transporte", "Materiales", "Alquiler"]}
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
  const initial={basis:JSON.stringify(item),notes:item.notes,hours:item.hours,hourlyPay:item.hourlyPay};
  const {draft,change:setDraft,undo,redo,travel,warning}=useSheetDraft(
    "assignment:"+data.core.id+":"+item.id, initial, value=>!!value && typeof value.notes==="string" &&
    Number.isFinite(value.hours) && (value.hourlyPay===null || Number.isFinite(value.hourlyPay)) && typeof value.basis==="string");
  const stale=draft.basis!==JSON.stringify(data.assignments.find(row=>row.id===item.id));
  const tracked =
    data.executions.some((e) => e.assignmentId === item.id) ||
    data.finance.some((f) => f.assignmentId === item.id);
  return (
    <div className="sheet-fields sheet-edit" onKeyDown={e=>sheetShortcut(e,travel)}>
      <strong>{item.personName}</strong>
      {stale && <p role="alert">La asignación cambió. Copia tus datos y cancela el borrador antes de volver a editar.</p>}
      <div className="pm-bar">
        <button type="button" disabled={!undo} onClick={()=>travel()}>Deshacer edición</button>
        <button type="button" disabled={!redo} onClick={()=>travel(true)}>Rehacer edición</button>
        <span>Honorarios · {draft.hourlyPay==null?"Falta tarifa":money(draft.hourlyPay*draft.hours)}</span>
      </div>
      {warning && <p role="alert">{warning}</p>}
      <DailyHistory section={"assignment:" + data.core.id + ":" + item.id} label="Asignación"
        title={item.personName + " · " + draft.hours + " h"}
        snapshot={{notes:draft.notes,hours:draft.hours,rate:draft.hourlyPay}}
        recover={copy => setDraft({...draft,notes:copy.notes,...(tracked ? {} : {hours:copy.hours,hourlyPay:copy.rate})})} />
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
          disabled={stale || draft.hours <= 0 || draft.hourlyPay === null || draft.hourlyPay < 0}
        onClick={async () => {
          if (await save({ type: "assignment", item: {...item,notes:draft.notes,...(tracked?{}:{hours:draft.hours,hourlyPay:draft.hourlyPay})} })) {
            setDraft(initial,true);close();
          }
        }}
      >
        Guardar cambios
      </button>
      <button type="button" onClick={()=>{setDraft(initial,true);close();}}>
        Cancelar
      </button>
    </div>
  );
}

const emptyLine = () => ({
  id: uuid(),
  newActivityId: uuid(),
  source: null as PlanSuggestion | null,
  task: "",
  person: "",
  day: "",
  time: "",
  hours: "",
  suggestedHours: "",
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
  const first = firstActivityFromQuote(data);
  const quoteLine: PlanSuggestion | null = first?.task ? {
    key: "quote:0", task: first.task, requirement: first.requirement, finding: "",
    recommendations: first.action, deliverables: first.deliverables, fromOffer: false,
  } : null;
  const initial = {
    lines: [quoteLine && first && !data.orders.length
      ? { ...emptyLine(), source: quoteLine, task: quoteLine.task, hours: first.hours, suggestedHours: first.hours }
      : emptyLine()],
    standard: "",
    pnp: "",
    category: "capacitacion" as NonNullable<TechnicalActivity["category"]>,
    location: data.core.sourceTechnical?.location || null,
  };
  const { draft, change, dirty, warning, undo, redo, travel } = useSheetDraft(
    "work:" + data.core.id + ":" + month + ":" + orderId,
    initial,
    saved=>Array.isArray(saved?.lines) && saved.lines.length>0 && saved.lines.length<=20 &&
      typeof saved.standard==="string" && typeof saved.pnp==="string" &&
      ["capacitacion","inspeccion","auditoria","reunion_coordinacion"].includes(saved.category) &&
      (!saved.location || (Number.isFinite(saved.location.latitude) && Number.isFinite(saved.location.longitude))) &&
      saved.lines.every(row=>row && typeof row.billable==="boolean" &&
        [row.id,row.newActivityId,row.task,row.activity,row.person,row.day,row.time,row.rate,row.hours].every(v=>typeof v==="string") &&
        (!row.source || typeof row.source.key==="string")),
  );
  const { lines, standard, pnp, category, location } = draft;
  const setLines = (next: WorkLine[]) => change({ ...draft, lines: next });
  const [share,setShare]=useState("");
  const [error, setError] = useState("");
  const [showMap, setShowMap] = useState(false);
  const order = data.orders.find((o) => o.id === orderId);
  const { start, end } = technicalActivityDateRange(data, month, orderId);
  const activities = data.activities.filter(
    (a) =>
      a.status === "planned" &&
      a.month === month &&
      a.orderId === (orderId || null) &&
      !data.activities.some((child) => child.parentId === a.id),
  );
  const suggestions = [...(quoteLine ? [quoteLine] : []), ...technicalPlanSuggestions(data)];
  const diagnosticActions = suggestions.filter((s) => !s.fromOffer && s !== quoteLine);
  const offeredActivities = suggestions.filter((s) => s.fromOffer);
  const sourceMatches = (source: PlanSuggestion) =>
    suggestions.some((current) => current.key === source.key &&
      current.task === source.task && current.requirement === source.requirement &&
      current.finding === source.finding && current.deliverables === source.deliverables &&
      current.recommendations === source.recommendations);
  const option = (source: PlanSuggestion) => (
    <option key={source.key} value={source.key}>
      {suggestions.filter((s) => s.task === source.task).length > 1
        ? `${source.task} · ${source.finding || source.deliverables || source.requirement} (${Number(source.key.split(":")[1]) + 1})`
        : source.task}
    </option>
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
  const quantity=Number(share);
  const parts=quantity>0 && quantity<=1e8 && Number(quantity.toFixed(4))===quantity ? splitQuantity(quantity,lines.length,4) : [];
  const cost=parts.reduce((sum,h,i)=>sum+h*Number(lines[i].rate),0);
  function distributionWarning(values:number[]) {
    return technicalDistributionWarning(data,month,orderId,lines.map((row,index)=>({
      activity:row.activity,hours:values[index],
    })));
  }
  const splitError= !parts.length || parts.some(h=>h<0.01) ? "Escribe al menos 0,01 h por fila, con hasta cuatro decimales en el total." :
    remainingHours!=null && quantity>remainingHours+0.0001 ? "Supera las horas libres del proyecto." :
    lines.some(l=>!l.person || !team.some(p=>p.facilitatorId===l.person) || !validNumber(l.rate))?"Selecciona un consultor activo y una tarifa por fila." :
    lines.some(l=>l.source && !sourceMatches(l.source))?"El diagnóstico o la oferta cambió. Revisa la actividad de origen." :
    lines.some(l=>Number(l.rate)>Math.min(order?.paymentCeiling??Infinity,period?.hourlyCeiling??Infinity))?"Una tarifa supera el tope." :
    distributionWarning(parts) || (available==null?"Falta confirmar presupuesto o tarifas.":cost>available+0.01?"El reparto supera el saldo.":"");
  async function submit(planOnly: boolean) {
    setError("");
    try {
      if (!technicalSimulation && !orderId && !data.core.quoteId) throw new Error("Selecciona una orden antes de distribuir las horas.");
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
      if (remainingHours != null && hours > remainingHours + 0.0001)
        throw new Error("El reparto supera las horas disponibles del proyecto.");
      const allocationError=distributionWarning(lines.map(row=>Number(row.hours)));
      if(allocationError) throw new Error(allocationError);
      if(!planOnly && lines.some(l=>Number(l.rate)>Math.min(order?.paymentCeiling??Infinity,period?.hourlyCeiling??Infinity)))
        throw new Error("Una tarifa supera el tope de pago de la orden o del mes.");
      if (!planOnly && available != null && total > available + 0.01)
        throw new Error("El costo supera el saldo previsto del mes o del proyecto.");
      const steps: TechnicalPlanningStep[] = [];
      for (const row of lines) {
        const person = team.find((p) => p.facilitatorId === row.person);
        if (row.activity && !activities.some((a) => a.id === row.activity))
          throw new Error("Revisa la actividad de origen. El plan cambió.");
        if (row.source && !sourceMatches(row.source))
          throw new Error("El diagnóstico o la oferta cambió. Selecciona de nuevo la fila de origen para revisar los datos.");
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
              requirement: row.source?.requirement ?? "",
              finding: row.source?.finding ?? "",
              action: row.source?.key === "quote:0" ? row.source.recommendations || row.task.trim() : row.source?.task ?? row.task.trim(),
              recommendations: row.source?.key === "quote:0" ? "" : row.source?.recommendations ?? "",
              deliverables: row.source?.deliverables ?? "",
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
      if (await save({ type: "planning_batch", steps })) change({ ...initial, lines: [emptyLine()] }, true);
    } catch (e) {
      setError(describe(e));
    }
  }
  return (
    <div className="sheet-block" onKeyDown={e=>sheetShortcut(e,travel)}>
      <div className="sheet-tools">
        <h3>Distribuir actividades y horas</h3>
        <button type="button" disabled={!undo} onClick={()=>travel()}>Deshacer edición</button>
        <button type="button" disabled={!redo} onClick={()=>travel(true)}>Rehacer edición</button>
        <DailyHistory section={"work:" + data.core.id + ":" + month + ":" + orderId} label="Distribución de actividades"
          title={month + " · " + lines.length + " filas"} snapshot={dirty ? draft : null}
          hint="Revisa las fechas, las personas y las horas antes de guardar."
          recover={copy => {
            if (copy.lines.some(row => data.assignments.some(item => item.id === row.id) ||
              data.activities.some(item => item.id === row.newActivityId)))
              throw new Error("Esta distribución ya se guardó. Revisa las actividades actuales.");
            change(copy);
          }} />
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
          Tarifa alternativa para filas sin precio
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
          onClick={() => setLines(lines.map((l) => l.rate.trim() ? l : { ...l, rate: standard }))}
        >
          Completar solo tarifas vacías
        </button>
      </div>
      <div className="work-ledger" role="status">
        <span>En borrador <b>{hours.toLocaleString("es-CO",{maximumFractionDigits:4})} h</b></span>
        <span>Importe <b>{pending?"Por calcular":money(total)}</b></span>
        <span>Tras asignar <b>{available!=null&&!pending?money(available-total):"Pendiente"}</b></span>
        <span>Tope / h <b>{hourlyMax==null?"Pendiente":money(hourlyMax)}</b></span>
      </div>
      <details className="pm-assist">
        <summary>Repartir horas entre estas filas</summary>
        <label>Horas a distribuir<input type="number" min="0.01" step="0.0001" value={share} onChange={e=>setShare(e.target.value)}/></label>
        {share && <p role="status">{splitError || "Costo "+money(cost)+" · Quedaría "+money(available!-cost)}</p>}
        {parts.map((h,i)=><div key={lines[i].id}>{team.find(p=>p.facilitatorId===lines[i].person)?.name || "Fila "+(i+1)} · {h} h</div>)}
        <button type="button" disabled={!!splitError} onClick={()=>{setLines(lines.map((l,i)=>({...l,hours:String(parts[i]),suggestedHours:""})));setShare("");}}>Aplicar reparto al borrador</button>
      </details>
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
      <div
        className="sheet-scroll"
        tabIndex={0}
        role="region"
        aria-label="Tabla de asignación de actividades"
      >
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
                    value={l.source && !sourceMatches(l.source) ? "stale" : l.source?.key || l.activity}
                    onChange={(e) => {
                      const selected = e.target.value;
                      const source = suggestions.find((s) => s.key === selected);
                      const manualHours = l.hours && l.hours !== l.suggestedHours;
                      if (source) {
                        const suggestedHours = source === quoteLine ? first?.hours ?? "" : "";
                        update(i, { activity: "", source, task: source.task, billable: !source.fromOffer,
                          hours: manualHours ? l.hours : suggestedHours, suggestedHours: manualHours ? "" : suggestedHours });
                        return;
                      }
                      const a = activities.find((item) => item.id === selected);
                      const used = a ? data.assignments.filter(item => item.activityId === a.id)
                        .reduce((sum, item) => sum + technicalAllocationHours(data, item), 0)
                        + lines.reduce((sum, line, j) => sum + (j !== i && line.activity === a.id ? Number(line.hours) : 0), 0) : 0;
                      const free = a ? Math.round((a.plannedHours - used) * 10000) / 10000 : 0;
                      const suggestedHours = free > 0 ? String(free) : "";
                      update(i, {
                        hours: manualHours ? l.hours : suggestedHours, suggestedHours: manualHours ? "" : suggestedHours,
                        source: null,
                        activity: e.target.value,
                        day: a?.scheduledDate || l.day,
                        billable: a?.billable ?? true,
                        task: a?.title || l.task,
                      });
                    }}
                  >
                    <option value="">Nueva actividad</option>
                    {l.activity && !activities.some(a=>a.id===l.activity) &&
                      <option disabled value={l.activity}>Actividad no disponible · vuelve a elegir</option>}
                    {l.source && !sourceMatches(l.source) && <option disabled value="stale">Origen modificado · vuelve a elegir</option>}
                    {activities.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} · {a.plannedHours} h
                      </option>
                    ))}
                    {quoteLine && <optgroup label="Cotización de origen">{option(quoteLine)}</optgroup>}
                    {diagnosticActions.length > 0 && (
                      <optgroup label="Acciones del diagnóstico">
                        {diagnosticActions.map(option)}
                      </optgroup>
                    )}
                    {offeredActivities.length > 0 && (
                      <optgroup label="Partidas incluidas en la oferta">
                        {offeredActivities.map(option)}
                      </optgroup>
                    )}
                  </select>
                  {l.source && <small>{[l.source.requirement, l.source.finding, l.source.deliverables, l.source.recommendations].filter(Boolean).join(" · ")}</small>}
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
                        rate: person?.hourlyRate && person.hourlyRate>0 ? String(person.hourlyRate) : "",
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
                  <ConsultantSlot day={l.day} start={l.time} hours={l.hours} worker={team.find(p=>p.facilitatorId===l.person)?.userId}/>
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
                    step="0.0001"
                    value={l.hours}
                    onChange={(e) => update(i, { hours: e.target.value, suggestedHours: "" })}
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
          onClick={() => setLines([...lines, emptyLine()])}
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
