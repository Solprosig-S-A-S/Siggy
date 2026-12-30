import {IntakeAssignment,type LudicMapVisit} from "./IntakeAssignment";
import {SheetDialog} from "./SheetDialog";
import "./ServiceSheet.css";
import {calendarWirePayload} from "../services/calendarWireContract";
import {validateCalendarEvent} from "../services/ludicaCalendarService";
import {OrderFocus} from "./OrderFocus";
import type { TechnicalQuotationEntry } from "../services/technicalWorkflowService";
import { SavedInput } from "./SavedOptions";
import {LudicOrders} from "./LudicOrders";
import { ArlInbox, QuoteTicket, ArlSummary, hasRemainingVisit, type ArlReceipt } from "./ArlInbox";
import {contactAndNotes} from "../services/orderParts";
import {siteRows} from "../services/arlAssistance";
import { agendaLine, isLudicCategory, type AgendaScope } from "../services/lineAgenda";
import type { ServiceAgenda } from "./ServiceVisits";
import { DailyHistory } from "./DailyHistory";
import {useBusyTeam} from "./TeamAvailability";
import { FieldCoordination } from "./FieldCoordination";
import { protectEditor } from "../services/moduleHistory";
import {
  hasCoordinates,
  MapLocation,
  normalizeMapLocation,
} from "../../supabase/functions/_shared/location.ts";
import { getSupabaseClient } from "../lib/supabase";
import { appStorage, captureAccountGuard } from "../lib/accountStorage";
import { cartagenaSearchArea } from "../services/placeSearchService";
import { facilitatorDirectoryColumns } from "../services/supabaseRepository";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import {
  canManageCalendarCategory,
  hasPermission,
  normalizeRole,
} from "../../supabase/functions/_shared/accessControl.ts";
import {SlotHint,CostWarning,ReuseActivity} from "./AssignmentHints";
import {patternKey,learn,fit,habits} from "../services/assignmentHints";
import {AssignmentPay,assignmentPay,type PayDraft} from "./AssignmentPay";
import {ActivityFiles} from "./IntakeActivities";
import {ActivityMaterials,materialsOf,withMaterials} from "./ActivityMaterials";
import React, { useEffect, useRef, useState } from "react";
import {
  CotizacionGuardadaRecord,
  DinamicaRagItem,
  FacilitadorConPila,
  RolSistema,
  type OrdenLogisticaRecord,
} from "../types/enterprise";
import {
  getLocalBacklogOrders,
  removeLocalBacklogOrder,
  BacklogOrderCard,
} from "../services/calendarBridgeService";
import { receiptSlot, visitSlot, visitEnd } from "../services/visitSlot";
import { LudicaCalendarView, type PendingVisit } from "./LudicaCalendarView";
import { loadSchedulingRequests } from "../services/schedulingRequestService";
import {
  bogotaDate,
  bogotaTime,
  calendarDays,
  calendarTimestamp,
  getActualLocalEvents,
  loadLudicaCalendar,
  layoutDayEvents,
  LudicaCalendarEvent,
  saveLudicaCalendarEvent,
  deleteLudicaCalendarEvent,
  ALL_CALENDAR_CATEGORIES,
} from "../services/ludicaCalendarService";
import { CuentasCobroService } from "../services/cuentasCobroService";

interface Props {
  quotes?: readonly TechnicalQuotationEntry[];
  preferredOrder?:string;
  ordersView?:boolean;
  scope?: AgendaScope;
  servicePanel?: (context: ServiceAgenda) => React.ReactNode;
  currentRole: RolSistema;
  catalogoDinamicas?: DinamicaRagItem[];
  facilitadores?: FacilitadorConPila[];
  actorName?: string | null;
  requestQuote?: string | null;
  visibleQuoteCodes?: readonly string[];
  getFieldBudget?: (quoteId: string) => import("../services/quoteBudget").QuoteBudget | null;
  onOpenQuote?: (code: string) => void;
  focusActivityId?: string | null;
  logisticsOrders?: ReadonlyArray<Pick<OrdenLogisticaRecord, "cotizacion_codigo" | "estado_logistica">>;
  onOpenTechnical?: (workspaceId: string, assignmentId: string) => void;
  onPlanArl?: (row:ArlReceipt)=>void;
  onPlanAcceptedQuote?: (quoteId: string) => void;
  onPlanLudicService?: (code: string, id?: string) => void;
  onRequestBodega?: (event: LudicaCalendarEvent) => void;
}
type EventForm = {
  plans?:Record<string,PayDraft & {minutes?:string;instructions?:string}>;
  original?: LudicaCalendarEvent;
  id?: string;
  title: string;
  company: string;
  address: string;
  preserveAddress?: boolean;
  location: MapLocation | null;
  facilitatorId: string;
  team?: string[];
  date: string;
  start: string;
  end: string;
  description: string;
  quote: string;
  arlName: string;
  reason: string;
  activityType?: string;
  category: LudicaCalendarEvent["category"];
  status: LudicaCalendarEvent["status"];
  backlogId?: string;
  direct?: NonNullable<LudicaCalendarEvent["ludic_order_details"]>;
  receipt?: ArlReceipt;
};
function activityInstructions(form: EventForm) {
  const delivery = form.direct?.deliverable.trim();
  return [form.description.trim(), delivery && "Entregable: " + delivery].filter(Boolean).join("\n\n");
}
const ludicaBacklog = () =>
  getLocalBacklogOrders().filter((row) =>
    ALL_CALENDAR_CATEGORIES.includes(row.category),
  );
function addDays(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00-05:00`);
  date.setUTCDate(date.getUTCDate() + offset);
  return bogotaDate(date);
}
function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
function shiftMonth(day: string, offset: number) {
  const date = new Date(`${day.slice(0, 7)}-01T12:00:00-05:00`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return bogotaDate(date);
}

const emptyDirectory: FacilitadorConPila[] = [];
export const LudicaCalendar: React.FC<Props> = ({
  currentRole,
  quotes = [],
  preferredOrder,ordersView=false,scope = "all",
  servicePanel,
  catalogoDinamicas = [],
  facilitadores: initialDirectory = emptyDirectory,
  actorName,
  requestQuote,
  getFieldBudget,
  visibleQuoteCodes = [],
  onOpenQuote,
  focusActivityId,
  logisticsOrders,
  onOpenTechnical,
  onPlanArl, onPlanAcceptedQuote,
  onPlanLudicService,
  onRequestBodega,
}) => {
  const [events, setEvents] =
    useState<LudicaCalendarEvent[]>(getActualLocalEvents);
  const knownCompanies = (() => {
    const map = new Map<string, { name: string; arl?: string }>();
    try {
      const raw = appStorage.getItem("siggy_v45_cotizaciones");
      if (raw) {
        const quotes = JSON.parse(raw) as CotizacionGuardadaRecord[];
        for (const q of quotes) {
          const name = (q.empresa_nombre || "").trim();
          if (name && !map.has(name.toLowerCase())) {
            map.set(name.toLowerCase(), {
              name,
              arl: q.nombre_arl || (q.canal === "ARL_SURA" ? "ARL" : undefined),
            });
          }
        }
      }
    } catch {}
    for (const ev of events) {
      const name = (ev.company_name_snapshot || "").trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { name, arl: ev.arl_name || undefined });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "es"));
  })();
  const [backlog, setBacklog] = useState<BacklogOrderCard[]>(ludicaBacklog);
  const [focusDate, setFocusDate] = useState(bogotaDate);
  const [view, setView] = useState<"week" | "month">("month");
  const [search, setSearch] = useState("");
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [facilitatorFilter, setFacilitatorFilter] = useState("");
  const [source, setSource] = useState<"local" | "cloud">("local");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldRevision,refreshPlans]=useState(0);
  const [fieldRequest,showPlan]=useState<{id:string;worker?:string}>();


  const [technicalVisits,setTechnicalVisits]=useState<ArlReceipt[]>([]);
  const [receipts,setReceipts]=useState<ArlReceipt[]>([]);
  const [teamOrder,openTeam]=useState<string|null>(preferredOrder??null);
  useEffect(()=>{openTeam(preferredOrder??null)},[preferredOrder]);
  const [form, setForm] = useState<EventForm | null>(null);
  const occupied=useBusyTeam(form?.date,form?.start,form?.end,form?.id);
  const linkedReceipt=form?.receipt ?? (form?.id && form.direct ? receipts.find(r=>r.id===form.direct?.intake_id||r.event_id===form.id) : undefined);
  const [showFullDetails, setShowFullDetails] = useState(false);
  const [showLocationEditor, setShowLocationEditor] = useState(false);
  const [formError, setFormError] = useState("");
  const [equipment, setEquipment] = useState<{ eventId: string; count?: number } | null>(null);
  const original = form?.original;
  const scheduleChanged = Boolean(form && original &&
    (form.date !== bogotaDate(new Date(original.start_time)) || form.start !== bogotaTime(original.start_time) ||
      form.end !== bogotaTime(original.end_time)));
  const placeChanged = Boolean(form && original &&
    (form.address.trim() !== original.location_address || form.location?.latitude !== (original.activity_location?.latitude ?? original.latitude) ||
      form.location?.longitude !== (original.activity_location?.longitude ?? original.longitude)));
  const quoteCode = original?.consecutivo_siggy?.trim() || "";
  const canCheckResources = hasPermission(currentRole, "logistics");
  const changedEventId = (scheduleChanged || placeChanged) ? original?.id : undefined;
  useEffect(() => {
    if (!changedEventId || !canCheckResources) return;
    let active = true;
    const guard = captureAccountGuard();
    const client = getSupabaseClient();
    const timeout = AbortSignal.timeout(10000);
    setEquipment(null);
    async function checkReservations(eventId: string) {
      if (!client) throw new Error("Conexión no disponible.");
      const query = () => client.from("custodia_dispositivos").select("id")
        .in("estado_prestamo", ["RESERVADO", "DESPACHADO", "EN_USO"]).abortSignal(timeout);
      const [event, quote] = await Promise.all([
        query().eq("evento_calendario_id", eventId),
        quoteCode ? query().eq("consecutivo_siggy", quoteCode) : Promise.resolve({ data: [], error: null }),
      ]);
      guard();
      if (event.error || quote.error) throw new Error("No se pudieron consultar las reservas.");
      const count = new Set([...(event.data ?? []), ...(quote.data ?? [])].map(row => row.id)).size;
      if (active) setEquipment({ eventId, count });
    }
    void checkReservations(changedEventId).catch(() => {
      if (active) setEquipment({ eventId: changedEventId });
    });
    return () => { active = false; };
  }, [quoteCode, canCheckResources, changedEventId]);

  const linkedOrders = logisticsOrders?.filter(order => order.cotizacion_codigo === quoteCode &&
    order.estado_logistica !== "ENTREGADO_EN_PLANTA") ?? [];
  const scheduleWarnings: string[] = [];
  if (form && (scheduleChanged || placeChanged)) {
    if (original && !original.technical_workspace_id) scheduleWarnings.push("Al cambiar el horario o el destino, revisa y vuelve a publicar los planes individuales. Se retiran las solicitudes y los topes anteriores.");
    if (original && scheduleChanged) {
      const previousMinutes = Math.round((Date.parse(original.end_time) - Date.parse(original.start_time)) / 60_000);
      const newMinutes = minutes(form.end) - minutes(form.start);
      if (Number.isFinite(previousMinutes) && newMinutes > 0 && previousMinutes !== newMinutes) {
        scheduleWarnings.push(`La duración cambia de ${previousMinutes} a ${newMinutes} min. Verifica las horas y el costo de personal antes de confirmar con el cliente.`);
      }
    }
    if (quoteCode && placeChanged) scheduleWarnings.push("Verifica la ruta, el costo de transporte y el acceso de la visita con Operaciones.");
    if (form.facilitatorId) scheduleWarnings.push(scheduleChanged
      ? "Vuelve a confirmar la disponibilidad del facilitador para el nuevo horario."
      : "Comparte la nueva ubicación con el facilitador asignado.");
    else scheduleWarnings.push("La actividad sigue sin facilitador asignado.");
    if (quoteCode && !canCheckResources) scheduleWarnings.push("Pide a Operaciones que revise reservas y despachos de esta actividad.");
    if (canCheckResources && changedEventId && equipment?.eventId !== changedEventId) scheduleWarnings.push("Consultando equipos asociados…");
    if (canCheckResources && equipment?.eventId === changedEventId && equipment?.count === undefined) scheduleWarnings.push("No se pudieron comprobar los equipos asociados. Revisa las reservas con Operaciones.");
    if (canCheckResources && equipment?.eventId === changedEventId && equipment?.count) scheduleWarnings.push(
      equipment.count + (equipment.count === 1 ? " equipo vinculado requiere revisión." : " equipos vinculados requieren revisión."));
    if (quoteCode && canCheckResources && linkedOrders.length) scheduleWarnings.push(
      linkedOrders.length + (linkedOrders.length === 1 ? " despacho pendiente. Revisa la fecha y el destino con Logística." : " despachos pendientes. Revisa las fechas y el destino con Logística."));
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const newEventId = useRef<string | null>(null);
  const revealedActivityId = useRef<string | null>(null);
  const refreshRevision = useRef(0);
  const [connectionRevision, setConnectionRevision] = useState(0);
  const role = normalizeRole(currentRole);
  const [combined, setCombined] = useState(false);
  const manager = role === "admin_operaciones" || role === "gerencia_general";
  const target = focusActivityId ? events.find(e=>e.id===focusActivityId || e.technical_assignment_id===focusActivityId)
    : requestQuote ? backlog.find(r=>r.consecutivo_siggy===requestQuote) : undefined;
  const line = manager && !servicePanel && !ordersView && combined ? "all" : scope;
  useEffect(()=>{
    if (manager && !servicePanel && target && scope !== "all") setCombined(agendaLine(target)!==scope);
  },[focusActivityId,requestQuote,target?.id,scope,manager,!!servicePanel]);
  const scopedEvents=events.filter(event=>line==="all"||agendaLine(event)===line);
  const canEditCategory = (category: string) =>
    Boolean(role && (line==="all" || isLudicCategory(category)===(line==="ludic")) && canManageCalendarCategory(role, category));
  const canManage = ALL_CALENDAR_CATEGORIES.some(canEditCategory);
  const canPlan = manager || role==="ludica_vivencial" || role==="tecnica_higiene";
  const [directory, setDirectory] = useState<FacilitadorConPila[]>();
  const facilitadores = directory ?? initialDirectory;
  const quickTeam=form&&!form.id&&form.status!=="cancelled"&&canPlan&&isLudicCategory(form.category)&&
    (form.direct||form.backlogId)&&form.facilitatorId?facilitadores.filter(f=>f.user_id&&
      (f.id===form.facilitatorId||form.team?.includes(f.user_id))):[];
  const quickPlans=quickTeam.map(f=>{
    const worker=f.user_id!,draft=form!.plans?.[worker]??{};
    const pay=assignmentPay(draft,f.tarifa_hora);
    const duration=minutes(form!.end)-minutes(form!.start);
    const instruction=materialsOf(form!.receipt?.instructions||form!.description).text;
    const safe=instruction.split("\n").filter(s=>!(/[$€£@]|\b(COP|USD|IVA|tarifa|honorarios|precio|margen)\b/i.test(s))).join("\n").trim();
    return {worker,minutes:draft.minutes===undefined?duration:Number(draft.minutes),hourly_rate:pay.rate??0,
      travel_estimate:pay.travel??0,instructions:(draft.instructions??(safe.length>=3?safe:form!.title)).trim()};
  });
  const activityKey=patternKey("A",form?.receipt?.issuer||form?.arlName||"",form?.title||"");
  const routine=React.useMemo(()=>habits(activityKey),[activityKey]);
  const ranking=new Map(facilitadores.map(p=>{
    const eligible=p.user_id&&p.activo!==false&&p.verificado_por_operaciones&&!p.bloqueado_para_servicio;
    const score=form&&!form.id&&eligible?fit(events,p.user_id!,p.especialidad||"",form.title,routine.workers,
      form.date,form.start,minutes(form.end)-minutes(form.start),form.location):{score:0,label:""};
    return [p.id,occupied?.includes(p.user_id||"")?{score:-11,label:""}:score] as const;
  }));
  const plannedTravel=quickPlans.reduce((n,p)=>n+p.travel_estimate,0);
  const planEvents = scopedEvents.filter(e=>manager || canEditCategory(e.category));
  useEffect(()=>{setDirectory(undefined);},[role,initialDirectory]);
  const [directoryWarning,setDirectoryWarning] = useState("");
  const editing = !!form;
  useEffect(()=>{
    if(!canManage) setDirectory(undefined);
    const client = getSupabaseClient();
    if (!client || !canManage || !editing) return;
    let active=true, loading=false;
    const refresh = async()=>{
      if(loading || document.hidden) return;
      loading=true;
      try {
        const period=bogotaDate().slice(0,7);
        const [people,checks]=await Promise.all([
          client.from("facilitadores").select(facilitatorDirectoryColumns).eq("activo",true).order("nombre_completo"),
          client.from("validaciones_seguridad_social").select("facilitador_id,verificado_por_operaciones,bloqueado_para_servicio").eq("periodo_mes_anio",period)
        ]);
        if(!active)return;
        if(people.error || checks.error) throw Error();
        const verified=new Map(checks.data.map(c=>[c.facilitador_id,c]));
        setDirectory(people.data.map(person=>{
          const check=verified.get(person.id);
          return {...person,documento_identidad:"",numero_planilla_pila:"",arl_afiliada:"",eps_afiliada:"",soporte_pago_url:"",
            pila_periodo:check?period:"",verificado_por_operaciones:!!check?.verificado_por_operaciones,
            bloqueado_para_servicio:!check || !!check.bloqueado_para_servicio};
        }));
        setDirectoryWarning("");
      } catch {
        if(active)setDirectoryWarning("No se pudo actualizar el equipo. Se muestra la última lista disponible.");
      } finally {loading=false;}
    };
    void refresh();
    const timer=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[editing,canManage,role]);
  const actualCatalog = catalogoDinamicas.filter((row) =>
    currentRole === "tecnica_higiene"
      ? row.linea === "TECNICA_HIGIENE"
      : currentRole === "ludica_vivencial"
        ? row.linea === "LUDICA_VIVENCIAL"
        : true,
  );
  const quoteCodes = new Set(visibleQuoteCodes);
  const visibleBacklog = backlog.filter(row => (line==="all" || agendaLine(row)===line) &&
    (canEditCategory(row.category) || (row.technicalPlanning && quoteCodes.has(row.consecutivo_siggy))))
    .sort((a,b)=>Number(b.consecutivo_siggy===requestQuote)-Number(a.consecutivo_siggy===requestQuote));
  const linkedQuote = form?.backlogId ? visibleBacklog.find(q=>q.id===form.backlogId) : undefined;
  const otherQuotes = quotes.filter(q=>(line==="all" || (q.linea_operativa==="LUDICA_VIVENCIAL")===(line==="ludic")) &&
    !visibleBacklog.some(o=>o.quoteId ? o.quoteId===q.id : o.consecutivo_siggy===q.codigo_consecutivo));
  const refresh = async () => {
    const revision = ++refreshRevision.current;
    setLoading(true);
    try {
      const guard=captureAccountGuard();
      const [result, requests, visits] = await Promise.all([
        loadLudicaCalendar(),
        loadSchedulingRequests(),
        scope==="technical" && onPlanArl && (manager || role==="tecnica_higiene")
          ? getSupabaseClient()?.rpc("pending_technical_visits") : null,
      ]);
      if (revision !== refreshRevision.current) return;
      guard();
      setTechnicalVisits(visits?.data??[]);
      setEvents(result.events);
      setSource(result.source);
      setNotice(
        [result.error, requests.error, visits?.error && "No se pudieron consultar las citas ARL de Técnica."].filter(Boolean).join(" ") || null,
      );
      setBacklog(
        requests.orders.filter((row) =>
          ALL_CALENDAR_CATEGORIES.includes(row.category as any),
        ),
      );
    } catch (error) {
      if (revision !== refreshRevision.current) return;
      setNotice(
        error instanceof Error ? error.message : "No se pudo cargar la agenda.",
      );
    } finally {
      if (revision === refreshRevision.current) setLoading(false);
    }
  };
  useEffect(() => {
    void refresh();
    const update = () => {
      setEvents(getActualLocalEvents());
      setBacklog(ludicaBacklog());
    };
    window.addEventListener("siggy_calendar_updated", update);
    window.addEventListener("siggy_backlog_updated", update);
    window.addEventListener("storage", update);
    const reconnect = () => {
      setConnectionRevision((value) => value + 1);
    };
    window.addEventListener("siggy_connection_updated", reconnect);
    window.addEventListener("online", refresh);
    const resume = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const client = getSupabaseClient();
    const channel = client
      ?.channel(`siggy-calendar-${crypto.randomUUID()}`)
      .on("postgres_changes",{event:"*",schema:"public",table:"arl_intake"},()=>{
        clearTimeout(timer);
        timer=setTimeout(()=>{if(!stopped)void refresh();},300);
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calendar_events" },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (!stopped) void refresh();
          }, 300);
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "activity_scheduling_requests" },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (!stopped) void refresh();
          }, 300);
        },
      )
      .subscribe((status: string) => {
        if (!stopped && status === "SUBSCRIBED") void refresh();
        if (!stopped && ["CHANNEL_ERROR", "TIMED_OUT"].includes(status))
          setNotice(
            "No se reciben cambios en vivo. Pulsa Actualizar para consultar la agenda.",
          );
      });
    return () => {
      stopped = true;
      refreshRevision.current++;
      clearTimeout(timer);
      if (channel) void client?.removeChannel(channel);
      window.removeEventListener("siggy_calendar_updated", update);
      window.removeEventListener("siggy_backlog_updated", update);
      window.removeEventListener("storage", update);
      window.removeEventListener("siggy_connection_updated", reconnect);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [connectionRevision]);
  useEffect(() => {
    if (form && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [Boolean(form)]);
  const focusedActivity = focusActivityId ? scopedEvents.find(row =>
    row.id === focusActivityId || row.technical_assignment_id === focusActivityId) :
    requestQuote && !visibleBacklog.some(row=>row.consecutivo_siggy===requestQuote) ?
      scopedEvents.filter(row=>row.consecutivo_siggy===requestQuote && row.status!=="cancelled")
        .sort((a,b)=>b.start_time.localeCompare(a.start_time))[0] : undefined;
  useEffect(() => {
    if (!focusedActivity || revealedActivityId.current === focusedActivity.id) return;
    revealedActivityId.current = focusedActivity.id;
    setFocusDate(bogotaDate(new Date(focusedActivity.start_time)));
    setSearch("");
    setFacilitatorFilter("");
    if (focusedActivity.status === "cancelled") setIncludeCancelled(true);
  }, [focusActivityId, focusedActivity]);
  const openForm = (
    date: string,
    event?: LudicaCalendarEvent,
    order?: BacklogOrderCard,
    startTime = "08:00",
  ) => {
    const slot = visitSlot(order?.visitAt);
    if(slot){
      date=slot.date;
      startTime=slot.time;
    }
    if (order?.technicalPlanning) {
      if (order.quoteId && onPlanAcceptedQuote) onPlanAcceptedQuote(order.quoteId);
      else setNotice("Esta cotización aceptada se planifica desde Línea B · Técnica. Allí se asignan la persona, fecha y horario.");
      return;
    }
    if (event?.technical_workspace_id) {
      if (onOpenTechnical && event.technical_assignment_id) {
        onOpenTechnical(
          event.technical_workspace_id,
          event.technical_assignment_id,
        );
        return;
      }
      setNotice(
        "Esta visita pertenece a un proyecto técnico. Abre su planificación para revisar equipo, horas y entregables.",
      );
      return;
    }

    if (!canManage) return;
    if ((event || order) && !canEditCategory((event || order)!.category)) {
      setNotice(
        "Tu perfil permite modificar solo las actividades de tu línea.",
      );
      return;
    }
    if (!event && !slot && date < bogotaDate()) {
      setNotice("No puedes seleccionar una fecha anterior a hoy.");
      return;
    }
    setFormError("");
    // A deleted event must reopen as a new pending activity. Keep one stable ID
    // per draft so restoring that same copy twice cannot create a second event.
    newEventId.current = crypto.randomUUID();
    const duration = order?.durationMinutes ?? 60;
    const endMinutes = Math.min(1439, minutes(startTime) + duration);
    const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
    const point =
      normalizeMapLocation(
        event?.activity_location || order?.activity_location,
      ) ||
      (hasCoordinates(event)
        ? {
            latitude: event.latitude,
            longitude: event.longitude,
            label: event.location_address,
            municipality: "",
            source: "map" as const,
          }
        : null);
    const planned = !event && Array.isArray(order?.plannedPeople) ? [...new Set(order.plannedPeople)] : [];
    const available = planned.flatMap(id=>facilitadores.filter(p=>p.id===id && p.activo!==false && p.linea_operativa!=="TECNICA_HIGIENE" &&
      p.user_id && p.verificado_por_operaciones && !p.bloqueado_para_servicio));
    if (planned.length>available.length) setNotice("Hay personas del plan sin cuenta vinculada o sin habilitación. Revisa el equipo antes de confirmar.");
    const initialFacilitatorId =
      event?.facilitador_id ??
      facilitadores.find(
        (person) =>
          person.user_id && person.user_id === event?.assigned_worker_id,
      )?.id ??
      available[0]?.id ?? order?.facilitatorId ??
      "";
    const initialFacilitator = facilitadores.find(
      (person) => person.id === initialFacilitatorId,
    );
    const initialFacilitatorReady = Boolean(
      initialFacilitator &&
        initialFacilitator.verificado_por_operaciones &&
        !initialFacilitator.bloqueado_para_servicio,
    );
    const direct = event?.ludic_order_details ?? undefined;
    const description = event?.description ?? order?.materials ?? "";
    const suffix = direct?.deliverable.trim() ? "Entregable: " + direct.deliverable.trim() : "";
    setShowFullDetails(Boolean(event));
    setShowLocationEditor(!order || !hasCoordinates(point));
    setForm({
      original: event,
      location: point,
      id: event?.id,
      title: event?.title ?? order?.title ?? "",
      company: event?.company_name_snapshot ?? order?.company ?? "",
      address: event?.location_address ?? order?.address ?? "",
      preserveAddress: !!(event?.location_address || order?.address),
      facilitatorId: initialFacilitatorId,
      team: event?.co_workers ?? available.slice(1).map(p=>p.user_id!),
      date: event ? bogotaDate(new Date(event.start_time)) : date<bogotaDate()?"":date,
      start: event ? bogotaTime(event.start_time) : startTime,
      end: event ? bogotaTime(event.end_time) : slot ? visitEnd(startTime,duration) : end,
      direct,
      description: suffix && (description === suffix || description.endsWith("\n\n" + suffix))
        ? description.slice(0, -suffix.length).trimEnd() : description,
      quote: event?.consecutivo_siggy ?? order?.consecutivo_siggy ?? "",
      arlName: event?.arl_name ?? order?.arl ?? "",
      reason: "",
      activityType:event?.activity_type ?? order?.activityType ?? "",
      category:
        event?.category ??
        order?.category ??
        (scope === "technical" || currentRole === "tecnica_higiene" ? "capacitacion" : "ludica_arl"),
      status: event?.status ?? (order && initialFacilitatorReady ? "scheduled" : "pending"),
      backlogId: order?.id,
    });
  };
  const calendarCopy = form
    ? {...form,original:undefined,revision:form.original?.updated_at,draftId:newEventId.current}
    : null;
  const updateForm = (patch: Partial<EventForm>) =>
    setForm((previous) => (previous ? { ...previous, ...patch } : null));
  const [mapOrder,setMapOrder]=useState<ArlReceipt>();
  const mapArea=useRef<HTMLDivElement>(null);
  function organize(row:ArlReceipt){
    if(row.destination!=="ludic"||row.needs_review||!canEditCategory("ludica_arl"))return;
    setMapOrder({...row,minutes:row.minutes==null?null:row.minutes-(row.scheduled_minutes??0)});
  }
  async function publishMap(entries:LudicMapVisit[],pending:import("./IntakeActivities").PreparedActivity[],revision:number){
    if(!mapOrder||!entries.length||!canEditCategory("ludica_arl"))throw Error("Actualiza las órdenes de Lúdica.");
    const guard=captureAccountGuard();
    const db=getSupabaseClient();
    if(!db)throw Error("Conecta SIGGY antes de publicar.");
    const row=mapOrder;
    const direct=row.details.origin==="direct";
    const whole=entries.length===1&&!row.visit_ids?.length&&(!row.minutes||entries[0].minutes===row.minutes);
    const batch=entries.map(({activity,person,minutes,rate,travel,start,end,location})=>{
      const address=location.label||row.address||[location.latitude,location.longitude].join(", ");
      const event:LudicaCalendarEvent={
        id:crypto.randomUUID(),title:activity.title.trim(),category:"ludica_arl",status:"scheduled",
        description:[activity.description,contactAndNotes(row)].filter(Boolean).join("\n"),
        start_time:start,end_time:end,facilitador_id:person.facilitatorId!,assigned_worker_id:person.userId!,
        assigned_worker_name:person.name,co_workers:[],company_name_snapshot:row.company,arl_name:direct?null:row.issuer,
        location_address:address,activity_location:location,latitude:location.latitude,longitude:location.longitude,is_locked_by_admin:true
      };
      validateCalendarEvent(event,events);
      const safe=materialsOf(activity.description).text.split("\n").filter(s=>!(/[$€£@]|\b(COP|USD|IVA|tarifa|honorarios|precio|margen)\b/i.test(s))).join("\n").trim();
      return {activity:activity.id,event:calendarWirePayload(event,actorName||currentRole,"Asignación desde el mapa de Lúdica"),
        details:{source:direct?"direct":"arl",reference:row.reference,intake_id:row.id,required_files:activity.requiredFiles??"",
          budget:whole?row.budget:null,transport:whole?row.transport:null,deliverable:""},
        team:[{worker:person.userId,minutes,hourly_rate:rate,travel_estimate:travel,instructions:safe.length>=3?safe:event.title}]};
    });
    setSaving(true);
    try{
      const {error}=await db.rpc("publish_ludic_map",{p_id:row.id,p_version:row.edit_version??0,p_revision:revision,
        p_scheduled:row.scheduled_minutes??0,p_pending:pending,p_batch:batch});
      guard();
      if(error)throw Error(error.message);
      setMapOrder(undefined);
      setFocusDate(entries[0].start.slice(0,10));
      setNotice("Asignaciones guardadas en la agenda de Lúdica.");
      window.dispatchEvent(new Event("siggy-orders-updated"));
      void refresh();
      openTeam(row.id);
    }finally{setSaving(false)}
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || !canManage || saving) return;
    const checkAccount=captureAccountGuard();
    if (!form.id && isLudicCategory(form.category) && !form.direct?.intake_id && !form.quote.trim()) {
      setFormError("Selecciona una orden recibida o una cotización aprobada de Lúdica antes de agendar.");
      return;
    }
    if (!form.id && ["capacitacion","inspeccion","auditoria"].includes(form.category)) {
      setFormError("En Técnica, abre la orden recibida y crea la actividad desde allí para asignarla.");
      return;
    }
    if(form.status!=="cancelled" && linkedReceipt && ((linkedReceipt.starts && form.date<linkedReceipt.starts) || (linkedReceipt.ends && form.date>linkedReceipt.ends))){
      setFormError("Elige un día dentro de la vigencia de la orden.");
      return;
    }
    if(!form.id && form.receipt?.minutes && minutes(form.end)-minutes(form.start)>form.receipt.minutes-(form.receipt.scheduled_minutes||0)){
      setFormError("La jornada supera el saldo de horas de la orden.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      if (!canEditCategory(form.category))
        throw new Error("Tu perfil no permite agendar esta categoría.");
      if (!form.id && newEventId.current && [...events,...getActualLocalEvents()].some(row => row.id === newEventId.current))
        throw new Error("Esta actividad ya se guardó. Ábrela desde la agenda para editarla.");
      const facilitator = facilitadores.find(
        (row) => row.id === form.facilitatorId,
      );
      if(form.status!=="cancelled" && facilitator && (!facilitator.user_id || facilitator.activo===false || facilitator.bloqueado_para_servicio || !facilitator.verificado_por_operaciones))
        throw new Error("Elige una persona habilitada con cuenta vinculada o deja la actividad sin asignar.");
      if (form.facilitatorId && !facilitator)
        throw new Error("Selecciona un facilitador registrado.");
      if(form.status!=="cancelled"&&(form.backlogId||form.category==="ludica_arl"||form.category==="pausa_activa")&&
        (facilitator?.linea_operativa==="TECNICA_HIGIENE"||form.team?.some(id=>facilitadores.some(f=>f.user_id===id&&f.linea_operativa==="TECNICA_HIGIENE"))))
        throw new Error("Elige personal activo de Lúdica o mixto.");
      if (form.id && !form.reason.trim())
        throw new Error("Indica el motivo de la modificación.");
      const meetingPoint = form.address.trim() || form.location?.label ||
        (form.location ? `${form.location.latitude}, ${form.location.longitude}` : "");
      const existing = form.original;
      if(form.status!=="cancelled" && form.location && hasCoordinates(form.location)){
        const [west,south,east,north]=cartagenaSearchArea;
        const {latitude,longitude}=form.location;
        if((longitude<west || longitude>east || latitude<south || latitude>north) &&
          !window.confirm("El punto está fuera de Cartagena y alrededores ("+latitude+", "+longitude+"). ¿Confirmas que la actividad es en ese lugar?")) return;
      }
      const support = [...new Set(form.team ?? existing?.co_workers ?? [])]
        .filter(id => id !== facilitator?.user_id);
      if (support.some(id => !existing?.co_workers?.includes(id) &&
          !facilitadores.some(f => f.user_id === id && f.activo!==false && f.verificado_por_operaciones && !f.bloqueado_para_servicio)))
        throw new Error("Selecciona personas de apoyo habilitadas por Operaciones.");
      if (form.status !== "cancelled" && !hasCoordinates(form.location))
        throw new Error("Selecciona la ubicación de la actividad en el mapa.");
      if (
        !["pending", "cancelled"].includes(form.status) &&
        (!facilitator ||
          facilitator.bloqueado_para_servicio ||
          !facilitator.verificado_por_operaciones)
      )
        throw new Error(
          "Para confirmar la actividad, asigna un facilitador habilitado por operaciones.",
        );
      if(quickPlans.length){
        if(quickPlans.length!==support.length+1)throw Error("Revisa las cuentas del equipo antes de publicar.");
        for(const plan of quickPlans){
          if(!Number.isInteger(plan.minutes)||plan.minutes<=0||plan.minutes>minutes(form.end)-minutes(form.start))
            throw Error("Revisa los minutos de cada persona dentro de la duración de la visita.");
          if(!Number.isInteger(plan.hourly_rate)||plan.hourly_rate<=0||!Number.isInteger(plan.travel_estimate)||plan.travel_estimate<0)
            throw Error("Indica la tarifa por hora y el transporte en pesos enteros.");
        }
      }
      const data: LudicaCalendarEvent = {
        ...existing,
        id: form.id ?? newEventId.current ?? crypto.randomUUID(),
        title: form.title.trim(),
        company_name_snapshot: form.company.trim(),
        location_address: meetingPoint,
        activity_type:form.activityType?.trim() || null,
        category: form.category,
        description: activityInstructions(form),
        ludic_order_details: form.direct && !form.direct.reference.trim()?{...form.direct,reference:"PROV-"+(form.id||newEventId.current||crypto.randomUUID()).slice(0,13).toUpperCase()}:form.direct,
        start_time: calendarTimestamp(form.date, form.start),
        end_time: calendarTimestamp(form.date, form.end),
        facilitador_id: facilitator?.id ?? null,
        assigned_worker_id: facilitator?.user_id ?? null,
        co_workers: support,
        assigned_worker_name: facilitator?.nombre_completo ?? "",
        activity_location: form.location
          ? { ...form.location, label: meetingPoint }
          : null,
        latitude: form.location?.latitude,
        longitude: form.location?.longitude,
        status: form.status,
        consecutivo_siggy: form.quote.trim() || undefined,
        arl_name: form.arlName.trim() || null,
        is_locked_by_admin: true,
      };
      const savedSource = await saveLudicaCalendarEvent(
        data,
        events,
        actorName || currentRole,
        form.reason.trim() || "Actividad creada desde la agenda",
        form.backlogId ? form.quote : undefined,
        quickPlans,
      );
      refreshRevision.current++;
      setLoading(false);
      if(savedSource.source==="cloud"&&!form.id&&isLudicCategory(form.category)&&quickPlans.length){
        try{
          checkAccount();
          learn({id:savedSource.event.id,key:activityKey,workers:quickPlans.map(p=>p.worker),
            docs:(form.direct?.required_files||"").split("\n"),materials:materialsOf(form.description).materials});
        }catch{/* Local suggestions are optional. */}
      }
      if (form.backlogId) removeLocalBacklogOrder(form.backlogId);
      setEvents((previous) => [
        ...previous.filter((row) => row.id !== savedSource.event.id),
        savedSource.event,
      ]);
      setBacklog(ludicaBacklog());
      setSource(savedSource.source);
      setFocusDate(form.date);
      const saveMessage = savedSource.source === "cloud"
        ? savedSource.warning || "Actividad guardada en la agenda compartida con Flutter."
        : "Actividad guardada en este navegador. No está sincronizada con otros equipos.";
      setNotice([saveMessage, ...scheduleWarnings.filter(message => !message.startsWith("Consultando")),
        scheduleWarnings.some(message => message.startsWith("Consultando")) ? "Verifica las reservas de equipos con Operaciones." : ""]
        .filter(Boolean).join(" "));
      setForm(null);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "No fue posible guardar la actividad.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteActivity = async () => {
    if (!form?.id || !canManage || saving) return;
    if (
      !window.confirm(
        `¿Eliminar la actividad "${form.title}"? Podrás recuperar el formulario desde Historial de hoy.`,
      )
    )
      return;
    setSaving(true);
    setFormError("");
    try {
      await protectEditor("agenda",form.title,calendarCopy);
      const deletedSource = await deleteLudicaCalendarEvent(
        form.id,
        actorName || currentRole,
        form.original?.updated_at,
      );
      refreshRevision.current++;
      setLoading(false);
      setEvents(getActualLocalEvents());
      setNotice(
        deletedSource === "cloud"
          ? "Actividad eliminada de Supabase con éxito."
          : "Actividad eliminada localmente.",
      );
      setForm(null);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "No fue posible eliminar la actividad.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCancelActivity = async () => {
    if (!form?.id || !canManage || saving) return;
    if (!form.reason.trim()) {
      setFormError(
        "Indica el motivo de la cancelación en el campo 'Motivo del cambio'.",
      );
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const existing = form.original;
      const meetingPoint = existing?.location_address || form.address.trim();
      const data: LudicaCalendarEvent = {
        ...existing,
        id: form.id,
        title: form.title.trim(),
        company_name_snapshot: form.company.trim(),
        location_address: meetingPoint,
        activity_type:form.activityType?.trim() || null,
        category: form.category,
        description: activityInstructions(form),
        ludic_order_details: form.direct,
        start_time: calendarTimestamp(form.date, form.start),
        end_time: calendarTimestamp(form.date, form.end),
        facilitador_id: form.facilitatorId || null,
        assigned_worker_id:
          facilitadores.find((p) => p.id === form.facilitatorId)?.user_id ||
          null,
        assigned_worker_name:
          facilitadores.find((p) => p.id === form.facilitatorId)
            ?.nombre_completo || "",
        status: "cancelled",
        activity_location: form.location
          ? { ...form.location, label: meetingPoint }
          : null,
        latitude: form.location?.latitude,
        longitude: form.location?.longitude,
        consecutivo_siggy: form.quote.trim() || undefined,
        arl_name: form.arlName.trim() || null,
        is_locked_by_admin: true,
      };
      const savedSource = await saveLudicaCalendarEvent(
        data,
        events,
        actorName || currentRole,
        form.reason.trim(),
      );
      refreshRevision.current++;
      setLoading(false);
      setEvents((previous) => [
        ...previous.filter((row) => row.id !== savedSource.event.id),
        savedSource.event,
      ]);
      setNotice(
        savedSource.source === "cloud"
          ? savedSource.warning ||
              "Actividad cancelada en la agenda compartida con Flutter."
          : "Actividad cancelada localmente.",
      );
      setForm(null);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "No fue posible cancelar la actividad.",
      );
    } finally {
      setSaving(false);
    }
  };
  const today = bogotaDate();
  const filtered = scopedEvents.filter(
    (event) =>
      (includeCancelled || event.status !== "cancelled") &&
      (!facilitatorFilter ||
        event.facilitador_id === facilitatorFilter ||
        event.assigned_worker_id ===
          facilitadores.find((person) => person.id === facilitatorFilter)
            ?.user_id) &&
      `${event.title} ${event.company_name_snapshot} ${event.consecutivo_siggy??""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const days = calendarDays(focusDate, view);
  const visits:PendingVisit[]=[];
  function addVisit(id:string,slot:ReturnType<typeof visitSlot>,company:string,reference:string,plan:()=>void){
    if(!slot || facilitatorFilter || ![company,reference].join(" ").toLowerCase().includes(search.trim().toLowerCase()))return;
    const start=calendarTimestamp(slot.date,slot.time);
    // Un minuto solo para ubicar el marcador en la cuadrícula. Nunca se factura ni se exporta.
    visits.push({id,title:"Por asignar · "+company,company_name_snapshot:company,reference,plan,
      status:"pending",start_time:start,end_time:new Date(Date.parse(start)+60000).toISOString()});
  }
  for(const row of [...receipts,...technicalVisits]){
    if((line!=="all" && line!==row.destination) || events.some(e=>e.id===row.id || e.ludic_order_details?.intake_id===row.id))continue;
    addVisit("arl-"+row.id,receiptSlot(row),row.company,[row.issuer,row.reference,row.service].join(" · "),
      ()=>row.destination==="technical"?onPlanArl?.(row):organize(row));
  }
  for(const order of visibleBacklog){
    if((order.technicalPlanning && !onPlanAcceptedQuote) || events.some(e=>e.status!=="cancelled" && e.consecutivo_siggy===order.consecutivo_siggy))continue;
    addVisit("quote-"+order.id,visitSlot(order.visitAt),order.company,order.consecutivo_siggy+" · "+order.title,
      ()=>openForm(focusDate,undefined,order));
  }
  const visibleCount = filtered.filter((event) =>
    days.some((day) => layoutDayEvents([event], day).length),
  ).length;
  return (
    <section className="ludica-calendar" aria-label={line==="technical"?"Agenda de Técnica":line==="ludic"?"Agenda de Lúdica":"Agenda operativa"}>
      {mapOrder&&canEditCategory("ludica_arl")&&<div className="service-sheet" style={{display:"contents"}}>
        <SheetDialog wide title={"Organizar actividades · "+mapOrder.issuer+" "+mapOrder.reference} busy={saving}
          allowDismiss={()=>!mapArea.current?.querySelector('[aria-busy="true"]')&&(!mapArea.current?.querySelector('[data-unsaved],[data-assignment]')||window.confirm("¿Salir y descartar los cambios sin confirmar?"))}
          onDismiss={()=>setMapOrder(undefined)}>
          <div ref={mapArea}>
            <IntakeAssignment key={mapOrder.id} row={mapOrder} busy={saving} publishLudic={publishMap}
              people={facilitadores.filter(f=>f.user_id&&f.activo!==false&&f.verificado_por_operaciones&&!f.bloqueado_para_servicio&&f.linea_operativa!=="TECNICA_HIGIENE")
                .map(f=>({id:f.id,facilitatorId:f.id,userId:f.user_id!,role:"consultant",active:true,name:f.nombre_completo,specialty:f.especialidad||"",hourlyRate:f.tarifa_hora}))}/>
            <details><summary>Ver orden completa</summary><ArlSummary row={receipts.find(r=>r.id===mapOrder.id)??mapOrder} readOnly/></details>
          </div>
        </SheetDialog>
      </div>}
      {scope==="ludic" && canEditCategory("ludica_arl") &&
        <>
        {ordersView&&<nav className="ludic-work-tabs" aria-label="Trabajo con órdenes">
          <button type="button" aria-pressed={teamOrder===null} onClick={()=>{showPlan(undefined);openTeam(null)}}>Órdenes recibidas</button>
          <button type="button" aria-pressed={teamOrder!==null} onClick={()=>{if(teamOrder===null)openTeam("")}}>Actividades y equipo</button>
        </nav>}
        <div hidden={!ordersView||teamOrder!==null}><ArlInbox line="ludic" embeddedTab={ordersView} expanded={ordersView} onTeam={openTeam}
          incoming={ordersView?({search,empty})=>{
            const plain=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
            const pending=visibleBacklog.filter(q=>!q.technicalPlanning&&q.estado_orden!=="AGENDADA_EN_CALENDARIO"&&
              plain(search).split(/\s+/).every(term=>plain([q.title,q.company,q.consecutivo_siggy,q.arl].join(" ")).includes(term)));
            return pending.length?pending.map(q=><QuoteTicket key={q.id} code={q.consecutivo_siggy} title={q.title} company={q.company}
              hours={q.durationMinutes/60} disabled={saving||loading} label="Agendar" open={()=>{openForm(today,undefined,q);setShowFullDetails(true)}}/>)
              :empty?<p role="status">{loading?"Consultando…":search?"Sin coincidencias.":"No hay órdenes ni cotizaciones en esta vista."}</p>:null;
          }:undefined} onReceipts={setReceipts} onWork={organize} disabled={saving} revision={events.length+":"+refreshRevision.current} /></div></>}
      {ordersView && canEditCategory("ludica_arl")?(teamOrder===null?null:<LudicOrders revision={fieldRevision} preferred={teamOrder||undefined} receipts={receipts} people={facilitadores} events={scopedEvents}
        requests={visibleBacklog} field={canPlan?(id,worker)=>showPlan({id,worker}):undefined} busy={saving||loading} plan={onPlanLudicService} schedule={organize}

        edit={(e,id)=>{
          openForm(bogotaDate(new Date(e.start_time)),e);
          const person=facilitadores.find(f=>f.id===id);
          if(person?.user_id){
            if(e.assigned_worker_id)updateForm({team:[...new Set([...(e.co_workers??[]),person.user_id])]});
            else updateForm({facilitatorId:person.id,status:e.status==="pending"?"scheduled":e.status});
          }
        }}
        start={q=>{openForm(today,undefined,q);setShowFullDetails(true)}}
        repeat={e=>{
          openForm(today);
          updateForm({title:e.title,company:e.company_name_snapshot,quote:e.consecutivo_siggy||"",arlName:e.arl_name||"",
            location:e.activity_location||null,address:e.location_address,category:e.category,activityType:e.activity_type||"",
            date:"",start:"",end:"",facilitatorId:"",team:[]});
          setShowFullDetails(true);setShowLocationEditor(true);
        }}/>) : servicePanel ? servicePanel({
        events:scopedEvents, requests:visibleBacklog, loading, online:source==="cloud", refresh,
        schedule:order=>openForm(today,undefined,order),
        edit:event=>openForm(bogotaDate(new Date(event.start_time)),event),
        supplies:onRequestBodega,
      }) : <>
      <header className="ludica-calendar-heading">
        <div>
          <span className="ludica-calendar-eyebrow">
            {line==="technical" || currentRole === "tecnica_higiene"
              ? "PLANIFICACIÓN · LÍNEA B"
              : line==="ludic" || currentRole === "ludica_vivencial"
                ? "PLANIFICACIÓN · LÍNEA A"
                : "PLANIFICACIÓN · MULTILÍNEA A + B"}
          </span>
          <h2>Agenda de actividades</h2>
          <p>Fechas, responsables y solicitudes en un mismo lugar.</p>
        </div>
        <div className="ludica-calendar-actions">
          {manager && scope!=="all" && <button type="button" aria-pressed={combined} onClick={()=>setCombined(!combined)}>
            {combined?"Solo esta línea":"Ver ambas líneas"}
          </button>}
          {canManage && <DailyHistory<NonNullable<typeof calendarCopy>> section="agenda" label="Agenda de actividades"
            title={form ? form.date + " · " + (form.title || form.company || "Actividad") : "Agenda"}
            snapshot={form && (form.title || form.description || form.company || form.address) ? calendarCopy : null}
            hint="Abre el formulario para revisar fecha, lugar y responsable. Una actividad eliminada se recupera como pendiente."
            disabled={saving || loading}
            recover={copy => {
              if (!canEditCategory(copy.category)) throw new Error("Tu perfil no puede editar esta categoría.");
              const original = events.find(row => row.id === copy.id);
              if (!original && copy.draftId && [...events,...getActualLocalEvents()].some(row => row.id === copy.draftId))
                throw new Error("Este borrador ya se guardó. Abre la actividad desde la agenda.");
              if (original && (original.technical_workspace_id || original.updated_at !== copy.revision || !canEditCategory(original.category)))
                throw new Error("La actividad cambió o pertenece a Técnica. Revisa la agenda actual.");
              const order = visibleBacklog.find(row => row.id === copy.backlogId);
              if (copy.backlogId && (!order || order.technicalPlanning || order.consecutivo_siggy !== copy.quote))
                throw new Error("La solicitud de agenda ya no está pendiente.");
              newEventId.current = copy.draftId ?? crypto.randomUUID();
              setShowFullDetails(true);
              setShowLocationEditor(true);
              setFormError("");
              setForm({...copy,original,id:original?.id,status:original?.status ?? "pending",reason:""});
            }} />}
          <button
            type="button"
            className="action-btn-outline"
            onClick={() =>
              CuentasCobroService.exportarAgendaAExcel(
                scopedEvents,
                facilitadores,
                focusDate.slice(0, 7),
              )
            }
            title="Descargar actividades y solicitudes en formato CSV"
          >
            Descargar agenda (.csv)
          </button>
          {canManage && (
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => openForm(focusDate)}
            >
              + Agendar actividad
            </button>
          )}
        </div>
      </header>
      {canPlan && <FieldCoordination events={planEvents} focusDate={focusDate} facilitadores={facilitadores} getFieldBudget={getFieldBudget} />}
      </>}
      {ordersView && teamOrder!==null && canPlan && fieldRequest && <FieldCoordination onPublished={()=>refreshPlans(n=>n+1)} events={planEvents} request={fieldRequest} focusDate={focusDate} facilitadores={facilitadores} getFieldBudget={getFieldBudget}/>}
      {notice && (
        <div className="ludica-calendar-notice" role="status">
          <p>{notice}</p>
          <button
            type="button"
            aria-label="Cerrar aviso de agenda"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}
      {!servicePanel && !ordersView && <>
      <div className="calendar-navigation">
      <div className="ludica-calendar-controls">
        <div className="ludica-calendar-period">
          <h3>
            {new Date(`${focusDate}T12:00:00-05:00`).toLocaleDateString(
              "es-CO",
              { timeZone: "America/Bogota", month: "long", year: "numeric" },
            )}
          </h3>
          <div className="ludica-period-buttons">
            <button
              type="button"
              aria-label="Período anterior"
              onClick={() => {
                const previous =
                  view === "week"
                    ? addDays(focusDate, -7)
                    : shiftMonth(focusDate, -1);
                setFocusDate(previous);
              }}
            >
              ‹
            </button>
            <button type="button" onClick={() => setFocusDate(today)}>
              Hoy
            </button>
            <button
              type="button"
              aria-label="Período siguiente"
              onClick={() =>
                setFocusDate(
                  view === "week"
                    ? addDays(focusDate, 7)
                    : shiftMonth(focusDate, 1),
                )
              }
            >
              ›
            </button>
          </div>
        </div>
        <div className="ludica-calendar-view" aria-label="Vista del calendario">
          <button
            type="button"
            aria-pressed={view === "month"}
            onClick={() => setView("month")}
          >
            Mes
          </button>
          <button
            type="button"
            aria-pressed={view === "week"}
            onClick={() => setView("week")}
          >
            Semana
          </button>
        </div>
      </div>
      <div className="ludica-calendar-filters">
        <input
          type="search"
          aria-label="Buscar actividad o empresa"
          placeholder="Actividad, empresa o consecutivo"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Filtrar por facilitador"
          value={facilitatorFilter}
          onChange={(event) => setFacilitatorFilter(event.target.value)}
        >
          <option value="">Todos los facilitadores</option>
          {facilitadores.map((person) => (
            <option key={person.id} value={person.id} disabled={!!occupied?.includes(person.user_id||"")||!person.user_id||person.activo===false||person.bloqueado_para_servicio||!person.verificado_por_operaciones}>
              {person.nombre_completo}
            </option>
          ))}
        </select>
        <label className="ludica-cancelled-filter">
          <input
            type="checkbox"
            checked={includeCancelled}
            onChange={(event) => setIncludeCancelled(event.target.checked)}
          />
          Incluir canceladas
        </label>
      </div>
      </div>
      <LudicaCalendarView
        visits={visits} events={filtered}
        backlog={visibleBacklog}
        focusDate={focusDate}
        view={view}
        canManage={canManage}
        canEditEvent={(event) => canEditCategory(event.category)}
        requestQuote={requestQuote}
        canPlanAcceptedQuote={Boolean(onPlanAcceptedQuote)}
        canNotifyBilling={role === "ludica_vivencial" || role === "admin_operaciones" || role === "gerencia_general"}
        focusedEventId={focusedActivity?.id}
        onOpenTechnical={onOpenTechnical}
        onSelectDate={setFocusDate}
        onCreate={(day, time) => openForm(day, undefined, undefined, time)}
        onEdit={(event) =>
          openForm(bogotaDate(new Date(event.start_time)), event)
        }
        onPlanLudicService={onPlanLudicService}
        onSchedule={(order) => openForm(focusDate, undefined, order)}
        onOpenQuote={onOpenQuote}
        onRequestBodega={onRequestBodega}
      />
      <footer className="ludica-calendar-footer">
        <span>
          {visibleCount} actividades en el período{" "}
          <span aria-hidden="true">·</span> Hora de Colombia
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontWeight: 600 }}>
            {source === "cloud"
              ? "Sincronizado en línea"
              : "Guardado localmente"}
          </span>
          <button type="button" disabled={loading} onClick={refresh}>
            {loading ? "Consultando…" : "Actualizar"}
          </button>
        </div>
      </footer>
      </>}
      {form && (
        <dialog
          ref={dialog}
          aria-labelledby="ludica-event-title"
          className="ludica-event-dialog"
          onCancel={(event) => {
            event.preventDefault();
            setForm(null);
          }}
        >
          <form onSubmit={submit} onChange={()=>{if(formError&&!saving)setFormError("")}}>
            <div className="ludica-event-dialog-heading">
              <div>
                <span>
                  {currentRole === "tecnica_higiene"
                    ? "LÍNEA B · AGENDA"
                    : currentRole === "ludica_vivencial"
                      ? "LÍNEA A · AGENDA"
                      : "AGENDA OPERATIVA"}
                </span>
                <h2 id="ludica-event-title">
                  {form.id ? "Editar actividad" : "Agendar actividad"}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar formulario"
                onClick={() => setForm(null)}
              >
                ×
              </button>
            </div>
            <div className="ludica-event-fields">
              {linkedReceipt ? <>
                <OrderFocus source={linkedReceipt.issuer} reference={linkedReceipt.reference} company={linkedReceipt.company} service={linkedReceipt.service}
                  status={linkedReceipt.minutes==null?undefined:Number(((linkedReceipt.scheduled_minutes??0)/60).toFixed(2))+" de "+Number((linkedReceipt.minutes/60).toFixed(2))+" h programadas"}/>
                <details><summary>Ver orden completa</summary><ArlSummary row={linkedReceipt} readOnly hideIdentity/></details>
              </> : linkedQuote&&<OrderFocus source="Cotización" reference={linkedQuote.consecutivo_siggy} company={linkedQuote.company}
                service={linkedQuote.title} status={linkedQuote.durationMinutes>0?Number((linkedQuote.durationMinutes/60).toFixed(2))+" h cotizadas":undefined}/>}
              {!form.id && linkedReceipt && siteRows(linkedReceipt.details.sites,(linkedReceipt.minutes||0)/60).map(site=>
                <button type="button" key={site.name} disabled={site.hours*60>(linkedReceipt.minutes||0)-(linkedReceipt.scheduled_minutes||0)||!visitEnd(form.start,site.hours*60)}
                  onClick={()=>updateForm({title:linkedReceipt.service+" · "+site.name,end:visitEnd(form.start,site.hours*60)})}>
                  Usar {site.name} · {site.hours} h
                </button>)}
              {linkedReceipt && <p>Registra solo el presupuesto y el transporte de esta jornada.</p>}
              {!servicePanel && !ordersView && !form.original && !form.receipt && scope === "ludic" && (
                <label>Orden recibida
                  <select value="" onChange={e=>{
                    const row=receipts.find(r=>r.id===e.target.value);
                    if(row){setForm(null);organize(row);}
                  }}>
                    <option value="">Selecciona una orden aprobada…</option>
                    {receipts.filter(hasRemainingVisit).map(r=><option key={r.id} value={r.id}>{r.reference} · {r.company} · {r.service}</option>)}
                  </select>
                </label>
              )}
              {!servicePanel && !ordersView && !form.original && !form.direct && (
                <label>
                  Cotización relacionada
                  <select value={form.backlogId || ""} onChange={event=>{
                    const order = visibleBacklog.find(row=>row.id===event.target.value);
                    if(order?.technicalPlanning && order.quoteId && onPlanAcceptedQuote) setForm(null);
                    if(order) openForm(form.date,undefined,order,form.start);
                    else if(!event.target.value) openForm(form.date,undefined,undefined,form.start);
                  }}>
                    <option value="">Selecciona una solicitud aceptada…</option>
                    {visibleBacklog.length>0 && <optgroup label="Pendientes de programar">
                      {visibleBacklog.map(order=><option key={order.id} value={order.id}>
                        {order.consecutivo_siggy} · {order.company} · {order.title} · {order.technicalPlanning?"Planificar en Técnica":order.durationMinutes+" min"}
                      </option>)}
                    </optgroup>}
                    {otherQuotes.length>0 && <optgroup label="Sin solicitud pendiente">
                      {otherQuotes.map(q=><option disabled key={q.id} value={"quote-"+q.id}>
                        {q.codigo_consecutivo} · {q.empresa_nombre} · {q.tematica} · {scopedEvents.some(e=>e.status!=="cancelled" &&
                          (e.cotizacion_id ? e.cotizacion_id===q.id : e.consecutivo_siggy===q.codigo_consecutivo))?"Agendada":
                          q.estado==="BORRADOR_IA"?"Borrador":q.estado==="EJECUTADO_AUDITADO"?"Ejecutada":q.estado==="DESPACHADO"?"Enviada":"Revisar aceptación"}
                      </option>)}
                    </optgroup>}
                  </select>
                </label>
              )}

              {scope !== "ludic" && !form.original && !form.backlogId && !showFullDetails && (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 8,
                    border: "1px dashed var(--border-strong)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    fontSize: 12.5,
                    color: "var(--ink-secondary)",
                  }}
                >
                  <span>
                    {visibleBacklog.length ? "Selecciona la solicitud para recuperar los datos de la actividad." : "Selecciona una orden recibida o una cotización aprobada de esta línea."}
                  </span>
                  {canEditCategory("reunion_coordinacion") && <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => {
                      updateForm({category:"reunion_coordinacion",activityType:""});
                      setShowFullDetails(true);
                      setShowLocationEditor(true);
                    }}
                  >
                    Evento interno sin cotización
                  </button>}
                </div>
              )}

              {form.backlogId && !showFullDetails && (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 8,
                    border: "1px solid var(--border-strong)",
                    background: "var(--bg-subtle, rgba(0, 51, 160, 0.04))",
                    display: "grid",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <strong style={{ fontSize: 14 }}>
                      {form.title || "Actividad seleccionada"}
                    </strong>
                    {form.quote && (
                      <span className="status-pill" data-tone="safe">
                        {form.quote}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                    {form.company}
                    {form.arlName ? ` · ${form.arlName}` : ""}
                  </div>
                  {form.address && (
                    <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                      Ubicación: {form.address}
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      marginTop: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    {hasCoordinates(form.location) && !showLocationEditor && (
                      <button
                        type="button"
                        className="action-btn-outline"
                        onClick={() => setShowLocationEditor(true)}
                      >
                        Cambiar ubicación
                      </button>
                    )}
                    <button
                      type="button"
                      className="action-btn-outline"
                      onClick={() => setShowFullDetails(true)}
                    >
                      Editar detalles completos
                    </button>
                  </div>
                </div>
              )}

              {showFullDetails && actualCatalog.length > 0 && (
                <label>
                  Elegir del banco de experiencias
                  <select
                    defaultValue=""
                    onChange={(event) => {
                      const activity = actualCatalog.find(
                        (row) => row.id === event.target.value,
                      );
                      if (activity)
                        updateForm({
                          title: activity.titulo,
                          description: activity.descripcion_metodologica,
                        });
                    }}
                  >
                    <option value="">
                      Selecciona una experiencia (opcional)
                    </option>
                    {actualCatalog.map((activity) => (
                      <option key={activity.id} value={activity.id}>
                        {activity.titulo}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {showFullDetails && (
                <>
                  <label>
                    Actividad
                    <input
                      autoFocus
                      required
                      maxLength={200}
                      value={form.title}
                      onChange={(event) =>
                        updateForm({ title: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    {form.direct ? "Empresa usuaria" : "Empresa solicitante"}
                    <input
                      required
                      maxLength={255}
                      list="ludica-known-companies"
                      readOnly={!!linkedReceipt} value={form.company}
                      onChange={(event) => {
                        const nextName = event.target.value;
                        const matched = knownCompanies.find(
                          (c) => c.name.toLowerCase() === nextName.trim().toLowerCase(),
                        );
                        updateForm({
                          company: nextName,
                          arlName: !form.arlName && matched?.arl ? matched.arl : form.arlName,
                        });
                      }}
                    />
                    <datalist id="ludica-known-companies">
                      {knownCompanies.map((c) => (
                        <option key={c.name} value={c.name} />
                      ))}
                    </datalist>
                  </label>
                  <label>
                    {form.direct?.source === "arl" ? "ARL que emite la orden" : "ARL / Convenio (opcional)"}
                    <SavedInput catalog="agreement"
                      required={form.direct?.source === "arl"}
                      maxLength={150}
                      placeholder="Nombre de la ARL o convenio"
                      readOnly={!!linkedReceipt} value={form.arlName}
                      onChange={(event) =>
                        updateForm({ arlName: event.target.value })
                      }
                    />
                  </label>
                </>
              )}
              {form.direct && <div className="ludic-order-fields">
                <label>{form.direct.source === "arl" ? "Número de orden ARL" : "Referencia (opcional)"}
                  <input placeholder="Automático si queda vacío" maxLength={100} readOnly={!!linkedReceipt} value={form.direct.reference}
                    onChange={e=>updateForm({direct:{...form.direct!,reference:e.target.value}})}/>
                </label>
                {(["budget","transport"] as const).map(key=><label key={key}>
                  {key==="budget" ? "Presupuesto disponible (COP)" : "Transporte previsto (COP)"}
                  <input type="number" min={0} max={999999999999} step={1} placeholder="Por definir" value={form.direct![key]??""}
                    onChange={e=>updateForm({direct:{...form.direct!,[key]:e.target.value===""?null:Number(e.target.value)}})}/>
                </label>)}
                <label>¿Qué debe entregar el facilitador?
                  <input placeholder="Ej. Grabar un vídeo testimonial" maxLength={500} value={form.direct.deliverable}
                    onChange={e=>updateForm({direct:{...form.direct!,deliverable:e.target.value}})}/>
                </label>
                {!form.id&&<ReuseActivity pattern={activityKey} description={form.description} documents={form.direct.required_files||""}
                  limit={10000} disabled={saving} apply={(description,required_files)=>updateForm({description,direct:{...form.direct!,required_files}})}/>}
                <ActivityFiles value={form.direct.required_files??""} disabled={saving}
                  onChange={required_files=>updateForm({direct:{...form.direct!,required_files}})}/>
                <small>El facilitador recibe el entregable y las indicaciones. El presupuesto y el transporte son internos. El transporte previsto no autoriza un pago.</small>
              </div>}
              <ActivityMaterials value={form.description} disabled={saving} limit={10000}
                onChange={description=>updateForm({description})}/>
              {(showFullDetails || form.backlogId) &&
                (showFullDetails || showLocationEditor || !hasCoordinates(form.location)) && (
                <>
                  <label>Dirección o punto de encuentro que recibirá el facilitador
                    <input className="input-clean" value={form.address} disabled={saving} maxLength={255}
                      onChange={e=>updateForm({address:e.target.value,preserveAddress:!!e.target.value.trim()})}/>
                  </label>
                  <CoordinateLocationPicker focusCartagena suggestedAddress={form.address}
                    key={form.id || newEventId.current}
                    value={form.location}
                    disabled={saving}
                    onChange={place=>setForm(previous=>previous && ({
                      ...previous,location:place,
                      address:previous.preserveAddress ? previous.address :
                        place?.label || (place ? `${place.latitude}, ${place.longitude}` : "")
                    }))}
                  />
                  {form.preserveAddress && form.location?.label && form.location.label!==form.address &&
                    <button type="button" className="action-btn-outline" disabled={saving}
                      onClick={()=>updateForm({address:form.location!.label,preserveAddress:false})}>
                      Usar dirección del mapa · {form.location.label}
                    </button>}
                </>
              )}
              {(showFullDetails || form.backlogId) && (
              <>
              <div className="ludica-event-time-fields">
                <label>
                  Fecha
                  <input
                    type="date"
                    required
                    min={today}
                    value={form.date}
                    onChange={(event) =>
                      updateForm({ date: event.target.value })
                    }
                  />
                </label>
                <label>
                  Inicio
                  <input
                    type="time"
                    required
                    value={form.start}
                    onChange={event=>{
                      const start=event.target.value;
                      const order=visibleBacklog.find(o=>o.id===form.backlogId);
                      const duration=order?.durationMinutes ?? (form.direct && form.start && form.end ? minutes(form.end)-minutes(form.start) : 0);
                      if(duration<=0 || !start) return updateForm({start});
                      const end=minutes(start)+duration;
                      updateForm({start,end:end>=1440?"":String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0")});
                    }}
                  />
                </label>
                <label>
                  Fin
                  <input
                    type="time"
                    required
                    value={form.end}
                    onChange={(event) =>
                      updateForm({ end: event.target.value })
                    }
                  />
                </label>
              </div>
              {form.direct && <label>Duración en horas
                <input type="number" min="0.01" max="23.99" step="any" disabled={!form.start}
                  value={form.end && minutes(form.end)>minutes(form.start) ? Number(((minutes(form.end)-minutes(form.start))/60).toFixed(2)) : ""}
                  onChange={e=>{
                    const end=minutes(form.start)+Math.round(Number(e.target.value)*60);
                    updateForm({end:end>=1440 || end<=minutes(form.start) ? "" : String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0")});
                  }}/>
              </label>}
              <label>
                Consultor / Facilitador
                <select
                  value={form.facilitatorId}
                  onChange={(event) => {
                    const nextId = event.target.value;
                    const person = facilitadores.find((row) => row.id === nextId);
                    const canAutoConfirm = Boolean(
                      person &&
                        person.verificado_por_operaciones &&
                        !person.bloqueado_para_servicio,
                    );
                    updateForm({
                      facilitatorId: nextId,
                      team: form.team?.filter(id => id !== person?.user_id),
                      status:
                        (!form.id || !form.facilitatorId) && form.status === "pending" && canAutoConfirm
                          ? "scheduled"
                          : !nextId && form.status === "scheduled"
                            ? "pending"
                            : form.status,
                    });
                  }}
                >
                  <option value="">
                    Sin asignar · pendiente de coordinación
                  </option>
                  {facilitadores.filter(p=>(!form.backlogId&&form.category!=="ludica_arl"&&form.category!=="pausa_activa")||p.linea_operativa!=="TECNICA_HIGIENE"||p.id===form.facilitatorId)
                    .sort((a,b)=>ranking.get(b.id)!.score-ranking.get(a.id)!.score).map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.nombre_completo} {person.especialidad && " · "+person.especialidad}
                      {ranking.get(person.id)?.label&&" · "+ranking.get(person.id)?.label}
                      {occupied?.includes(person.user_id||"")?" · horario ocupado":!person.user_id ? " · sin cuenta vinculada" : person.activo===false ? " · inactivo" : person.bloqueado_para_servicio ||
                      !person.verificado_por_operaciones
                        ? " · pendiente de habilitación"
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
              {(role === "admin_operaciones" || role === "gerencia_general" || role==="ludica_vivencial") && !form.original?.technical_workspace_id &&
                <details>
                  <summary>Personal de apoyo ({form.team?.length ?? 0})</summary>
                  <p>{form.id?"Revisa los planes al cambiar el equipo.":"Las horas y tarifas de cada persona se publican al guardar."}</p>
                  {facilitadores.filter(f=>f.id!==form.facilitatorId && f.user_id&&((!form.backlogId&&form.category!=="ludica_arl"&&form.category!=="pausa_activa")||f.linea_operativa!=="TECNICA_HIGIENE"||form.team?.includes(f.user_id))).map(f=>{
                    const id=f.user_id!;
                    const selected=form.team?.includes(id) ?? false;
                    return <label key={f.id} style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" style={{width:"auto"}} checked={selected}
                        disabled={!selected && (occupied?.includes(id)||f.activo===false || f.bloqueado_para_servicio || !f.verificado_por_operaciones)}
                        onChange={e=>updateForm({team:e.target.checked?[...(form.team??[]),id]:form.team?.filter(item=>item!==id)})}/>
                      {f.nombre_completo} {f.especialidad && " · "+f.especialidad}{occupied?.includes(id)&&" · horario ocupado"}
                    </label>;
                  })}
                </details>}
              {!!quickPlans.length&&<>
                <SlotHint day={form.date} time={form.start} minutes={minutes(form.end)-minutes(form.start)}
                  workers={quickPlans.map(p=>p.worker)} rows={events} location={form.location} disabled={saving}
                  apply={(start,end)=>updateForm({start,end})}/>
                <CostWarning total={quickPlans.reduce((n,p)=>n+Math.round(p.minutes*p.hourly_rate/60),plannedTravel)}
                  budget={form.direct?.budget} allowance={form.direct?.transport} travel={plannedTravel}/>
              </>}
              {quickPlans.map((plan,i)=>{
                const worker=plan.worker,draft=form.plans?.[worker]??{};
                const update=(patch:typeof draft)=>updateForm({plans:{...form.plans,[worker]:{...draft,...patch}}});
                return <div key={worker} style={{gridColumn:"1/-1"}}>
                  <strong>{quickTeam[i].nombre_completo} · {plan.minutes||0} min</strong>
                  <AssignmentPay place={form.location} address={form.address} minutes={plan.minutes} base={quickTeam[i].tarifa_hora} value={draft} name={quickTeam[i].nombre_completo} onChange={update} disabled={saving}/>
                  <details><summary>Ajustar minutos e indicaciones</summary>
                    <label>Minutos de esta persona<input type="number" min={1} value={draft.minutes??plan.minutes} onChange={e=>update({minutes:e.target.value})}/></label>
                    <label>Tarea para el facilitador<textarea maxLength={6000} value={draft.instructions??plan.instructions} onChange={e=>update({instructions:e.target.value})}/></label>
                  </details>
                </div>;
              })}
              <p
                style={{
                  fontSize: 12,
                  color: "var(--text-muted, #666)",
                  margin: "4px 0 10px",
                }}
              >
                Para asignar, elige una persona con seguridad social verificada y cuenta vinculada.
                Si aún no está habilitada, selecciona «Sin asignar» y guarda la actividad pendiente.
              </p>
              </>
              )}
              {showFullDetails && (
                <>
                  <label>
                    Grupo de actividad
                    <select
                      disabled={Boolean(form.quote || form.direct?.intake_id)}
                      value={form.category}
                      onChange={(event) =>
                        updateForm({
                          activityType:"", category: event.target
                            .value as LudicaCalendarEvent["category"],
                        })
                      }
                    >
                      {canEditCategory("ludica_arl") && (
                        <option value="ludica_arl">
                          Línea A · Dinámica lúdica vivencial
                        </option>
                      )}
                      {canEditCategory("pausa_activa") && (
                        <option value="pausa_activa">
                          Línea A · Pausa activa lúdica
                        </option>
                      )}
                      {canEditCategory("capacitacion") && (
                        <option value="capacitacion">
                          Línea B · Capacitación técnica SST
                        </option>
                      )}
                      {canEditCategory("inspeccion") && (
                        <option value="inspeccion">
                          Línea B · Inspección / Medición ONAC
                        </option>
                      )}
                      {canEditCategory("auditoria") && (
                        <option value="auditoria">
                          Línea B · Auditoría SG-SST / Res. 0312
                        </option>
                      )}
                      {canEditCategory("reunion_coordinacion") && (
                        <option value="reunion_coordinacion">
                          Coordinación · Mesa técnica SST
                        </option>
                      )}
                      {canEditCategory("despacho") && (
                        <option value="despacho">
                          Operaciones · Despacho y logística
                        </option>
                      )}
                    </select>
                  </label>
                  <label>
                    Estado
                    <select
                      value={form.status}
                      onChange={(event) =>
                        updateForm({
                          status: event.target
                            .value as LudicaCalendarEvent["status"],
                        })
                      }
                    >
                      <option value="pending">Pendiente de coordinación</option>
                      <option value="confirmed">Confirmada</option>
                      <option value="scheduled">Programada</option>
                      <option value="on_site">En sitio</option>
                      <option value="in_progress">En curso</option>
                      <option value="completed">Completada</option>
                      <option value="cancelled">Cancelada</option>
                    </select>
                  </label>
                  <label>
                    Tipo de actividad
                    <SavedInput catalog={isLudicCategory(form.category)?"activity-ludic":"activity-technical"}
                      options={isLudicCategory(form.category)?["Dinámica lúdica vivencial","Pausa activa lúdica"]:["Capacitación","Inspección","Auditoría","Consultoría"]}
                      maxLength={160} value={form.activityType??""} placeholder="Selecciona o escribe un tipo nuevo"
                      onChange={e=>updateForm({activityType:e.target.value})}/>
                  </label>
                  {form.quote && <p>Cotización vinculada · {form.quote}</p>}
                  <label>
                    Indicaciones
                    <textarea
                      rows={3}
                      maxLength={Math.max(0,10000-form.description.length+materialsOf(form.description).text.length)}
                      value={materialsOf(form.description).text}
                      onChange={(event) =>
                        updateForm({ description: withMaterials(event.target.value,materialsOf(form.description).materials) })
                      }
                    />
                  </label>
                </>
              )}
              {form.id && (
                <label>
                  Motivo del cambio o cancelación
                  <textarea
                    required
                    rows={2}
                    maxLength={1000}
                    value={form.reason}
                    onChange={(event) =>
                      updateForm({ reason: event.target.value })
                    }
                  />
                </label>
              )}
              {scheduleWarnings.length > 0 && <aside className="calendar-change-impact" aria-label="Tareas después de reprogramar">
                <strong>Qué revisar por este cambio</strong>
                <ul>{scheduleWarnings.map(message => <li key={message}>{message}</li>)}</ul>
              </aside>}
              {directoryWarning && <p role="status">{directoryWarning}</p>}
              {formError && (
                <p className="ludica-event-error" role="alert">
                  {formError}
                </p>
              )}
            </div>
            <div
              className="ludica-event-dialog-footer"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                width: "100%",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", gap: 8 }}>
                {form.id && (
                  <>
                    <button
                      type="button"
                      className="action-btn-outline"
                      style={{
                        color: "#c0392b",
                        borderColor: "rgba(192, 57, 43, 0.4)",
                      }}
                      onClick={handleDeleteActivity}
                      disabled={saving}
                      title="Eliminar y conservar una copia del formulario hasta medianoche"
                    >
                      🗑️ Eliminar
                    </button>
                    {form.status !== "cancelled" && (
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{
                          color: "#d35400",
                          borderColor: "rgba(211, 84, 0, 0.4)",
                        }}
                        onClick={handleCancelActivity}
                        disabled={saving}
                        title="Marcar como cancelada y registrar en auditoría"
                      >
                        🚫 Cancelar
                      </button>
                    )}
                  </>
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => setForm(null)}
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={saving || (!showFullDetails && !form.backlogId)}
                >
                  {saving
                    ? "Guardando…"
                    : form.id
                      ? "Guardar cambios"
                      : "Guardar actividad"}
                </button>
              </div>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
};
