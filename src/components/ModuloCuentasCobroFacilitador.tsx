import { SavedInput } from "./SavedOptions";
import { DailyHistory } from "./DailyHistory";
import { historyDay, historyTime } from "../services/moduleHistory";
import type { RemovedSupports } from "../services/cuentasCobroService";
import { BillingScanSummary } from "./BillingScanSummary";
import { BillingAcknowledgment } from "./BillingAcknowledgment";
import { PaidClaimCorrections } from "./PaidClaimCorrections";
// ========================================================================================
// MÓDULO DE GESTIÓN Y LIQUIDACIÓN DE CUENTAS DE COBRO DE FACILITADORES (SIGGY CLOUD)
// ========================================================================================
// Conexión integral con la app móvil de facilitadores:
// - Los facilitadores radican sus cuentas de cobro y soportes desde la app móvil.
// - Desde SIGGY Cloud (esta web): Operaciones aprueba, rechaza o devuelve las cuentas
//   con los archivos y observaciones que indican qué pasa y cómo pasa.
// - Exportación directa de la agenda y solicitudes a Excel (.xlsx / .csv).
// ========================================================================================

import React, { useEffect, useRef, useState } from "react";
import {TransportRequests} from "./TransportRequests";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import { captureAccountGuard, getAccountScope } from "../lib/accountStorage";
import { resolveStoredFileUrl } from "../services/fileUploadService";
import {
  CuentaCobroFacilitador,
  EstadoCuentaCobro,
  FacilitadorConPila,
  NotificacionFacilitador,
} from "../types/enterprise";
import {
  CuentasCobroService, calendarWork, previewFees, scheduledHours,
} from "../services/cuentasCobroService";
import {
  bogotaDate,
  bogotaTime,
  LudicaCalendarEvent,
} from "../services/ludicaCalendarService";
import { SupabaseEnterpriseRepository } from "../services/supabaseRepository";
import { billingHours, billingTime } from "../lib/billingTime";

type BillCopy = { period:string; rate:string; travel:number; notes:string; work:string[] };
const workKeys = (bill:CuentaCobroFacilitador) => bill.items.map(item =>
  JSON.stringify([item.evento_id,item.technical_execution_id || "",item.horas,item.tarifa_hora,item.field_revision,item.transport_amount,
    ...(item.plan_revision==null?[]:[item.plan_revision])])).sort();
const travelTotal = (bill:CuentaCobroFacilitador) =>
  bill.items.reduce((sum,line)=>sum+Math.round((line.transport_amount??0)*100),0)/100;

function FieldEvidence({eventId,worker,revision,open}:{
  eventId:string;worker?:string|null;revision:number;open:(url:string)=>void;
}){
  const [report,setReport]=useState<Record<string,unknown>>();
  const [loading,busy]=useState(false);
  const [error,warn]=useState("");
  async function load(){
    const guard=captureAccountGuard();
    busy(true);warn("");
    try{
      const client=getSupabaseClient();
      if(!client||!worker)throw new Error();
      const {data,error}=await client.from("field_visits").select("report")
        .eq("event_id",eventId).eq("worker_id",worker).eq("revision",revision).single();
      guard();
      if(error||!data)throw new Error();
      setReport(data.report);
    }catch{warn("No se pudo consultar esta versión del registro.");}
    finally{busy(false);}
  }
  if(!worker)return null;
  if(!report)return <><button type="button" disabled={loading} className="action-btn-outline"
    onClick={load}>{loading?"Consultando…":"Ver registro de campo"}</button>{error&&<small>{error}</small>}</>;
  const files=Array.isArray(report.files)?report.files.filter((p):p is string=>typeof p==="string"&&
    p.startsWith(worker+"/campo/"+eventId+"/")&&!p.includes("..")):[];
  return <div>
    <small>{({company:"Cubierto por la empresa",none:"Sin gasto",shared:"Parte personal de viaje compartido",personal:"Pago personal"} as Record<string,string>)[String(report.payer)]}</small>
    {["origin","arrival","notes","incident","inventory","customer"].map((key,i)=>typeof report[key]==="string" && report[key] ?
      <p key={key}><b>{["Origen","Llegada","Informe","Novedad","Materiales","Responsable"][i]}</b> · {String(report[key])}</p>:null)}
    {Array.isArray(report.attendance)&&<details><summary>Asistentes ({report.attendance.length})</summary>
      {report.attendance.map((a,i)=><div key={i}>{String(a)}</div>)}</details>}
    {files.map((path,i)=><button type="button" key={path} className="action-btn-outline"
      onClick={()=>open("storage://documentos-firmados/"+path)}>{path.split("/").pop()?.split("-")[0]} · {i+1}</button>)}
    <button type="button" className="action-btn-outline" onClick={()=>setReport(undefined)}>Ocultar registro</button>
  </div>;
}

interface ModuloCuentasCobroFacilitadorProps {
  openVisit?:(id:string)=>void;
  focusBill?: { billId?: string };
  mode: "OPERACIONES" | "FACILITADOR";
  currentFacilitadorId?: string;
  facilitadores?: FacilitadorConPila[];
  calendarEvents?: LudicaCalendarEvent[];
  onOpenTechnical?: (workspaceId: string, assignmentId: string, executionId?: string) => void;
  onUploadActaForActivity?: (
    consecutivo: string,
    file: File,
  ) => Promise<string | null>;
}

export const ModuloCuentasCobroFacilitador: React.FC<ModuloCuentasCobroFacilitadorProps> = props => {
  if (props.mode === "FACILITADOR" && !props.facilitadores?.some(person => person.id === props.currentFacilitadorId))
    return <p role="status">Selecciona una ficha de facilitador para consultar sus cuentas.</p>;
  return <BillingPanel key={JSON.stringify([props.mode,props.currentFacilitadorId])} {...props} />;
};

const emptyAgenda: LudicaCalendarEvent[] = [];
const formatBillingCurrency = (amount: number) => !Number.isFinite(amount) ? "Por revisar" : amount.toLocaleString("es-CO", {
  style: "currency", currency: "COP", maximumFractionDigits: 2,
});

const BillingPanel:React.FC<ModuloCuentasCobroFacilitadorProps> = ({
  openVisit,focusBill,
  mode,
  currentFacilitadorId,
  facilitadores = [],
  calendarEvents = emptyAgenda,
  onOpenTechnical,
}) => {
  const technicalLink = (source: {
    technical_workspace_id?: string | null;
    technical_assignment_id?: string | null;
    technical_execution_id?: string;
    evento_id?: string;
  }) => {
    if (!onOpenTechnical) return null;
    const linkedEvent = !source.technical_workspace_id && source.evento_id
      ? calendarEvents.find(event => event.id === source.evento_id) : undefined;
    const workspaceId = source.technical_workspace_id ?? linkedEvent?.technical_workspace_id;
    const assignmentId = source.technical_assignment_id ?? linkedEvent?.technical_assignment_id;
    if (!workspaceId || !assignmentId) return null;
    return <button type="button" className="action-btn-outline"
      onClick={() => onOpenTechnical(workspaceId, assignmentId, source.technical_execution_id)}>
      {source.technical_execution_id ? "Ver ejecución reconocida" : "Ver asignación técnica"}
    </button>;
  };
  const [cuentas, setCuentas] = useState<CuentaCobroFacilitador[]>([]);
  const [notificaciones, setNotificaciones] = useState<
    NotificacionFacilitador[]
  >([]);
  const [selection, setSelectedCuenta] = useState<CuentaCobroFacilitador | null>(null);
  const [refreshError,setRefreshError] = useState("");
  const refreshRevision = useRef(0);
  const mounted = useRef(false);
  const protectDraft = useRef<(() => Promise<void>) | null>(null);
  const [filterEstado, setFilterEstado] = useState<string>("TODOS");
  const [allPeriods, setAllPeriods] = useState(false);
  const [selectedPeriodo, setSelectedPeriodo] = useState<string>(
    bogotaDate().slice(0, 7),
  );

  // Estados para modal de devolución / rechazo con archivo
  const [motivoInput, setMotivoInput] = useState<string>("");
  const [archivoDevolucion, setArchivoDevolucion] = useState<File | null>(null);
  const [actionPromptType, setActionPromptType] = useState<
    "DEVOLVER" | "RECHAZO" | null
  >(null);
  const [isProcessingAction, setIsProcessingAction] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Estados para creación de cuenta de cobro en modo facilitador
  const [isCreatingDraft, setIsCreatingDraft] = useState<boolean>(false);
  const selectedCuenta = isCreatingDraft ? selection : cuentas.find(c => c.id === selection?.id) ?? null;
  const appliedBillFocus = useRef<typeof focusBill>();
  const billDetail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isProcessingAction || !focusBill?.billId || appliedBillFocus.current === focusBill) return;
    const target = cuentas.find(row => row.id === focusBill.billId);
    if (!target) return;
    appliedBillFocus.current = focusBill;
    setIsCreatingDraft(false);
    setFilterEstado("TODOS");
    setSelectedPeriodo(target.periodo_mes_anio);
    setAllPeriods(false);
    setActionPromptType(null);
    setArchivoDevolucion(null);
    setMotivoInput("");
    setSelectedCuenta(target);
  }, [cuentas, focusBill, isProcessingAction]);
  useEffect(() => {
    setArchivoDevolucion(null);
    setMotivoInput("");
    setActionPromptType(null);
  },[selectedCuenta?.id, selectedCuenta?.estado, selectedCuenta?.fecha_revision, selectedCuenta?.fecha_radicacion, selectedCuenta?.actualizado_en]);
  useEffect(() => {
    if (selectedCuenta?.id && selectedCuenta.id === focusBill?.billId && !isCreatingDraft) {
      billDetail.current?.focus();
    }
  }, [selectedCuenta?.id, focusBill, isCreatingDraft]);
  const [draftBanco, setDraftBanco] = useState<string>("");
  const [draftTipoCuenta, setDraftTipoCuenta] = useState<string>("Ahorros");
  const [draftNumeroCuenta, setDraftNumeroCuenta] = useState<string>("");
  const [draftTarifa, setDraftTarifa] = useState("");
  const [draftViaticos, setDraftViaticos] = useState<number>(0);
  const [draftObservaciones, setDraftObservaciones] = useState<string>("");
  const [claimPdf, setClaimPdf] = useState<File | null>(null);

  // Estados para Modal de Purga y Ciclo de Vida de Storage
  const [isPurgaModalOpen, setIsPurgaModalOpen] = useState<boolean>(false);
  const [diasRetencion, setDiasRetencion] = useState<number>(90);
  const [isProcessingPurga, setIsProcessingPurga] = useState<boolean>(false);
  const [removed,setRemoved] = useState<RemovedSupports[]>([]);
  const [purgeMessage,setPurgeMessage] = useState("");
  const [reloadHistory,setReloadHistory] = useState(0);
  useEffect(() => {
    if (!isPurgaModalOpen || mode !== "OPERACIONES") return;
    let active = true;
    setRemoved([]);
    void CuentasCobroService.soportesRetiradosHoy().then(rows => {
      if (active) setRemoved(rows);
    }).catch(error => { if (active) setPurgeMessage(error.message); });
    const timer = window.setInterval(() => setRemoved(rows =>
      rows.some(row => historyDay(Date.parse(row.at)) !== historyDay()) ? [] : rows), 1000);
    return () => { active = false; window.clearInterval(timer); };
  },[isPurgaModalOpen,mode,reloadHistory]);

  async function restoreSupports(copy:RemovedSupports) {
    if (isProcessingPurga || !window.confirm("¿Recuperar los soportes de " + copy.number + "? El pago se mantiene intacto.")) return;
    setIsProcessingPurga(true);
    setPurgaResult(null);
    try {
      await CuentasCobroService.recuperarSoportes(copy.id);
      setPurgeMessage("Soportes recuperados para " + copy.number + ".");
      setReloadHistory(value => value+1);
      await refreshData();
    } catch (cause) { setPurgeMessage(cause instanceof Error ? cause.message : "No se pudo recuperar."); }
    finally { setIsProcessingPurga(false); }
  }
  const [purgaResult, setPurgaResult] = useState<{
    status: string;
    cuentas_afectadas: number;
    espacio_liberado_estimado_mb: number;
    simulacion: boolean;
  } | null>(null);

  // Estados para Visor Rápido Interactivo (Lightbox Modal con zoom y rotación)
  const [previewSupport, setPreviewSupport] = useState<{
    url: string;
    nombre: string;
    tipo: string;
    zoom: number;
    rotation: number;
  } | null>(null);

  const isPdfPreview = (s: { url: string; nombre: string; tipo: string }) =>
    s.tipo === "CUENTA_COBRO" ||
    s.url.toLowerCase().includes(".pdf") ||
    s.url.toLowerCase().startsWith("data:application/pdf") ||
    s.nombre.toLowerCase().endsWith(".pdf");

  const handleOpenSupportUrl = async (
    rawUrl: string | undefined,
    nombre: string,
    tipo: string,
    action: "preview" | "tab",
  ) => {
    if (!rawUrl) return;
    try {
      const resolvedUrl = await resolveStoredFileUrl(rawUrl);
      if (action === "preview") {
        setPreviewSupport({
          url: resolvedUrl,
          nombre,
          tipo,
          zoom: 1,
          rotation: 0,
        });
      } else if (typeof window !== "undefined") {
        window.open(resolvedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      setFeedbackMsg(
        error instanceof Error
          ? error.message
          : "No se pudo abrir el archivo de soporte.",
      );
    }
  };

  // Estados para Balance Tributario y Retenciones de Ley (ReteFuente & ReteICA)
  const [tarifaReteFuente, setTarifaReteFuente] = useState<number>(10); // 0%, 4%, 10%, 11%
  const [tarifaReteIca, setTarifaReteIca] = useState<number>(9.66); // 0‰, 7‰, 9.66‰, 10‰

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && previewSupport) {
        setPreviewSupport(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewSupport]);

  const handleEjecutarPurga = async (simulacion: boolean) => {
    if (!simulacion && !window.confirm("¿Retirar los soportes de las cuentas pagadas que cumplen la retención? Puedes recuperarlos hasta medianoche en esta ventana.")) return;
    setPurgeMessage("");
    setIsProcessingPurga(true);
    setPurgaResult(null);
    try {
      const res = await CuentasCobroService.purgarSoportesAntiguos(
        diasRetencion,
        simulacion,
      );
      setPurgaResult(res);
      if (!simulacion) {
        setReloadHistory(value => value+1);
        setFeedbackMsg("Soportes retirados en " + res.cuentas_afectadas + " cuentas.");
        await refreshData();
      }
    } catch (error) {
      setPurgeMessage(error instanceof Error ? error.message : "No se pudo confirmar la operación.");
    } finally {
      setIsProcessingPurga(false);
    }
  };

  const facilitadorActual =
    facilitadores.find((f) => f.id === currentFacilitadorId);

  useEffect(() => {
    if (!facilitadorActual) return;
    if (facilitadorActual.tarifa_hora > 0) {
      setDraftTarifa((prev) => (prev.trim() ? prev : String(facilitadorActual.tarifa_hora)));
    }
    if (facilitadorActual.banco_nombre) {
      setDraftBanco((prev) => (prev.trim() ? prev : facilitadorActual.banco_nombre || ""));
    }
    if (facilitadorActual.numero_cuenta_bancaria) {
      setDraftNumeroCuenta((prev) => (prev.trim() ? prev : facilitadorActual.numero_cuenta_bancaria || ""));
    }
  }, [mode,facilitadorActual?.id, facilitadorActual?.tarifa_hora, facilitadorActual?.banco_nombre, facilitadorActual?.numero_cuenta_bancaria]);

  const refreshData = async () => {
    if (!mounted.current) return;
    const revision = ++refreshRevision.current;
    const facilitator = mode === "FACILITADOR" ? currentFacilitadorId : undefined;
    try {
      const data = await CuentasCobroService.getCuentasCobro(facilitator,true);
      if (revision !== refreshRevision.current) return;
      setCuentas(data);
      setRefreshError("");
      if (facilitator) {
        const notifs = await CuentasCobroService.getNotificaciones(facilitator);
        if (revision === refreshRevision.current) {
          setNotificaciones([...notifs].sort((a,b) => Number(a.leida) - Number(b.leida)));
        }
      }
    } catch {
      if (revision === refreshRevision.current) {
        setRefreshError("No se pudo actualizar la lista de cuentas. Comprueba la conexión y vuelve a intentar.");
      }
    }
  };

  useEffect(() => {
    mounted.current = true;
    void refreshData();
    const handleUpdate = () => void refreshData();
    window.addEventListener("siggy_cuentas_cobro_updated", handleUpdate);
    window.addEventListener("siggy_notificaciones_updated", handleUpdate);
    return () => {
      mounted.current = false;
      refreshRevision.current++;
      window.removeEventListener("siggy_cuentas_cobro_updated", handleUpdate);
      window.removeEventListener("siggy_notificaciones_updated", handleUpdate);
    };
  }, [mode, currentFacilitadorId]);

  const liveBilling = isLiveSupabaseConfigured();
  const [preview, setPreview] = useState<{
    person: string; period: string; work: Awaited<ReturnType<typeof calendarWork>> | null;
  }>();
  useEffect(() => {
    setPreview(undefined);
    if (!liveBilling || mode !== "FACILITADOR" || !currentFacilitadorId || !selectedPeriodo) return;
    let disposed = false;
    const identity = { person: currentFacilitadorId, period: selectedPeriodo };
    void calendarWork(identity.person, identity.period).then(work => {
      if (!disposed) setPreview({ ...identity, work });
    }).catch(() => { if (!disposed) setPreview({ ...identity, work: null }); });
    return () => { disposed = true; };
  }, [liveBilling, mode, currentFacilitadorId, selectedPeriodo, cuentas, calendarEvents]);
  const declared = draftTarifa.trim() ? Number(draftTarifa) : (facilitadorActual?.tarifa_hora || null);
  const work = preview && preview.person === currentFacilitadorId && preview.period === selectedPeriodo ? preview.work : undefined;
  const estimates = previewFees(work ?? [], declared);
  const billWarnings=work?.flatMap(r=>{
    const issue=r.eligible!==true?"Revisar tarifa":r.transport_ceiling!=null&&r.transport_amount>r.transport_ceiling?
      "Transporte por encima de la autorización":null;
    return issue?[{name:r.titulo||"Actividad",issue}]:[];
  })??[];

  // Actividades del calendario del periodo seleccionado
  const eventosPeriodo = calendarEvents.filter((ev) => {
    const matchFac = currentFacilitadorId
      ? ev.facilitador_id === currentFacilitadorId ||
        Boolean(facilitadorActual?.user_id && (ev.assigned_worker_id === facilitadorActual.user_id || (liveBilling && ev.co_workers?.includes(facilitadorActual.user_id))))
      : true;
    const matchPeriod =
      (ev.start_time ? bogotaDate(new Date(ev.start_time)).slice(0, 7) : "") ===
      selectedPeriodo;
    const matchStatus = ev.status !== "cancelled" || estimates.has(ev.id);
    return matchFac && matchPeriod && matchStatus;
  });

  // Operaciones de aprobación, devolución con archivos y rechazo
  const handleAprobar = async (cuenta: CuentaCobroFacilitador) => {
    setIsProcessingAction(true);
    try {
      const {notificada} = await CuentasCobroService.actualizarEstadoRevision(
        cuenta,
        "APROBADA",
        undefined,
        undefined,
        "Coordinación de Operaciones",
      );
      setFeedbackMsg(
        "Cuenta " + cuenta.numero_consecutivo + " aprobada. " +
          (notificada ? "Notificación registrada." : "No se pudo confirmar la notificación al facilitador."),
      );
      await refreshData();
    } catch (error) {
      setFeedbackMsg(
        error instanceof Error
          ? error.message
          : "Error al aprobar la cuenta de cobro.",
      );
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleConfirmarDevolucionORechazo = async () => {
    if (mode !== "OPERACIONES" || !actionPromptType || !selectedCuenta || !motivoInput.trim() || isProcessingAction || refreshError) return;
    const guard = captureAccountGuard();
    setIsProcessingAction(true);
    try {
      let archivoObservacionUrl: string | undefined = undefined;

      // Subir archivo explicativo a Supabase Storage si se adjuntó
      if (archivoDevolucion) {
        const uploadRes =
          await SupabaseEnterpriseRepository.uploadFileToSupabaseBucket(
            "auditoria-operaciones",
            `devoluciones/${selectedCuenta.numero_consecutivo}_${archivoDevolucion.name}`,
            archivoDevolucion,
          );
        if (isLiveSupabaseConfigured() && !uploadRes.uploadedToCloud) {
          throw new Error(
            "No se pudo subir el archivo de soporte de devolución. Verifica tu conexión o permisos.",
          );
        }
        archivoObservacionUrl = uploadRes.url;
      }

      guard();
      if (!mounted.current) return;
      const nuevoEstado: EstadoCuentaCobro =
        actionPromptType === "DEVOLVER" ? "DEVUELTA" : "RECHAZADA";

      const {notificada} = await CuentasCobroService.actualizarEstadoRevision(
        selectedCuenta,
        nuevoEstado,
        motivoInput.trim(),
        archivoObservacionUrl,
        "Mesa de Control y Operaciones SIGGY",
      );

      setFeedbackMsg(
        "Cuenta " + selectedCuenta.numero_consecutivo + (actionPromptType === "DEVOLVER" ? " devuelta." : " rechazada.") +
          (notificada ? " Notificación registrada." : " No se pudo confirmar la notificación al facilitador."),
      );
      setActionPromptType(null);
      setMotivoInput("");
      setArchivoDevolucion(null);
      await refreshData();
    } catch (error) {
      setFeedbackMsg(
        error instanceof Error
          ? error.message
          : "Error al procesar la acción.",
      );
    } finally {
      setIsProcessingAction(false);
    }
  };

  const billCopy:BillCopy|null = isCreatingDraft && selectedCuenta && selectedCuenta.facilitador_id === facilitadorActual?.id
    ? {period:selectedCuenta.periodo_mes_anio,rate:draftTarifa,travel:draftViaticos,notes:draftObservaciones,work:workKeys(selectedCuenta)}
    : null;
  const billTitle = "Cuenta · " + selectedPeriodo + " · Viáticos " + formatBillingCurrency(draftViaticos);
  const closeBillDraft = () => {
    setIsCreatingDraft(false);
    setSelectedCuenta(null);
    setClaimPdf(null);
    setDraftObservaciones("");
    setDraftViaticos(0);
  };
  async function cancelBillDraft() {
    if (!billCopy || !facilitadorActual || isProcessingAction) return;
    setIsProcessingAction(true);
    try {
      if (!protectDraft.current) throw new Error("Espera a que termine de cargar el historial.");
      await protectDraft.current();
      closeBillDraft();
      setFeedbackMsg("Borrador cancelado. Puedes recuperarlo en Historial de hoy hasta medianoche.");
    } catch (cause) {
      setFeedbackMsg(cause instanceof Error ? cause.message : "No se pudo guardar la copia del borrador.");
    } finally { setIsProcessingAction(false); }
  }

  function prepareBill(person:FacilitadorConPila,period:string,rate:string,travel:number) {
    return CuentasCobroService.generarDesdeEventosCalendario(
      person.id,person.nombre_completo,person.documento_identidad,period,calendarEvents,
      rate.trim() ? Number(rate) : person.tarifa_hora > 0 ? person.tarifa_hora : null, travel,
    );
  }

  const handleIniciarBorradorDesdeAgenda = async (copy?:BillCopy, assertCurrent?:()=>void) => {
    if (!facilitadorActual || mode !== "FACILITADOR" || isProcessingAction) return;
    const rate = copy?.rate ?? draftTarifa;
    setIsProcessingAction(true);
    try {
      const borrador = await prepareBill(facilitadorActual,copy?.period ?? selectedPeriodo,rate,copy?.travel ?? draftViaticos);
      assertCurrent?.();
      if (!mounted.current) return;
      if (copy) {
        if (JSON.stringify(workKeys(borrador)) !== JSON.stringify(copy.work))
          throw new Error("Cambiaron las actividades disponibles, las horas o la tarifa. Genera una cuenta nueva desde la agenda.");
        setSelectedPeriodo(copy.period);
        setDraftTarifa(copy.rate);
        setDraftViaticos(copy.travel);
        setDraftObservaciones(copy.notes);
        setFeedbackMsg("Borrador recuperado. Verifica los datos bancarios y vuelve a adjuntar el PDF antes de radicar.");
      } else {
        setDraftObservaciones("");
      }
      setSelectedCuenta(borrador);
      setDraftBanco(facilitadorActual.banco_nombre || "");
      setDraftTipoCuenta("Ahorros");
      if (facilitadorActual.tipo_cuenta_bancaria) {
        const typeMap: Record<string, string> = {
          AHORROS: "Ahorros",
          CORRIENTE: "Corriente",
          BILLETERA: "Billetera digital",
        };
        setDraftTipoCuenta(
          typeMap[facilitadorActual.tipo_cuenta_bancaria] || facilitadorActual.tipo_cuenta_bancaria,
        );
      }
      setDraftNumeroCuenta(facilitadorActual.numero_cuenta_bancaria || "");
      if (!rate.trim() && facilitadorActual.tarifa_hora > 0) {
        setDraftTarifa(String(facilitadorActual.tarifa_hora));
      }
      setClaimPdf(null);
      setIsCreatingDraft(true);
    } catch (error) {
      if (copy) throw error;
      setFeedbackMsg(
        error instanceof Error
          ? error.message
          : "No se pudo preparar la cuenta.",
      );
    } finally {
      setIsProcessingAction(false);
    }
  };

  const uploadClaimPdf = async (file: File, claimCode: string) => {
    const guard = captureAccountGuard();
    if (file.size > 8 * 1024 * 1024 || await file.slice(0, 5).text() !== "%PDF-") {
      throw new Error("Selecciona un PDF válido de hasta 8 MB.");
    }
    guard();
    const client = getSupabaseClient();
    if (!client) throw new Error("Conecta SIGGY para guardar el PDF antes de radicar.");
    const safeCode = claimCode.replace(/[^a-zA-Z0-9_-]/g, "_");
    const path = `${getAccountScope()}/cuentas_cobro/${safeCode}/${crypto.randomUUID()}_cuenta.pdf`;
    const result = await client.storage.from("documentos-firmados").upload(path, file, {
      contentType: "application/pdf", upsert: false,
    });
    guard();
    if (result.error) throw new Error("No se pudo guardar el PDF de la cuenta de cobro.");
    return "storage://documentos-firmados/" + path;
  };

  const handleRadicarCuentaCobro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCuenta || !facilitadorActual || !billCopy || isProcessingAction || mode !== "FACILITADOR") return;
    const guard = captureAccountGuard();

    setIsProcessingAction(true);
    try {
      if (!isLiveSupabaseConfigured()) throw new Error("Conecta Supabase para confirmar el trabajo disponible antes de radicar.");
      const fresh = await prepareBill(facilitadorActual,billCopy.period,billCopy.rate,billCopy.travel);
      guard();
      if (!mounted.current) return;
      if (JSON.stringify(workKeys(fresh)) !== JSON.stringify(billCopy.work))
        throw new Error("Cambió el trabajo disponible. Revisa la agenda y genera la cuenta de nuevo.");
      const support = claimPdf ? await uploadClaimPdf(claimPdf, selectedCuenta.numero_consecutivo) : selectedCuenta.soporte_cuenta_cobro_url;
      guard();
      if (!mounted.current) return;
      const cuentaFinal: CuentaCobroFacilitador = {
        ...fresh,
        id:selectedCuenta.id,
        numero_consecutivo:selectedCuenta.numero_consecutivo,
        soporte_cuenta_cobro_url: support,
        banco_nombre: draftBanco,
        tipo_cuenta: draftTipoCuenta,
        numero_cuenta: draftNumeroCuenta,
        observaciones_facilitador: draftObservaciones,
        estado: "RADICADA",
        fecha_radicacion: new Date().toISOString(),
      };

      await CuentasCobroService.saveCuentaCobro(cuentaFinal);
      setFeedbackMsg(
        `Cuenta de cobro ${cuentaFinal.numero_consecutivo} radicada con éxito. Queda disponible para revisión de Operaciones.`,
      );
      closeBillDraft();
      await refreshData();
    } catch (error) {
      setFeedbackMsg(
        error instanceof Error
          ? error.message
          : "No se pudo radicar la cuenta de cobro.",
      );
    } finally {
      setIsProcessingAction(false);
    }
  };

  const periodClaims = cuentas.filter(c => allPeriods || !selectedPeriodo || c.periodo_mes_anio === selectedPeriodo);
  const inReview = (c: CuentaCobroFacilitador) => c.estado === "RADICADA" || c.estado === "EN_REVISION";
  const returned = (c: CuentaCobroFacilitador) => c.estado === "DEVUELTA" || c.estado === "REQUIERE_DETALLES";
  const approved = (c: CuentaCobroFacilitador) => c.estado === "APROBADA" || c.estado === "PAGADA";
  const filteredCuentas = periodClaims.filter(c => {
    if (filterEstado === "RADICADA") return inReview(c);
    if (filterEstado === "DEVUELTA") return returned(c);
    return filterEstado === "TODOS" || c.estado === filterEstado;
  });
  // Drafts do not represent submitted work. Rejections remain visible in the total presented.
  const submitted = periodClaims.filter(c => c.estado !== "BORRADOR");
  const sumClaims = (rows: CuentaCobroFacilitador[]) => rows.reduce((total, c) => total + c.total_liquidado, 0);
  const totalMontoRadicado = sumClaims(submitted);
  const totalHorasRadicadas = submitted.reduce((total, c) => total + c.total_horas, 0);
  const totalMontoAprobado = sumClaims(submitted.filter(approved));
  const totalMontoEnRevision = sumClaims(submitted.filter(inReview));
  const totalMontoDevuelto = sumClaims(submitted.filter(returned));
  const porcentajeAprobado = totalMontoRadicado > 0
    ? Math.round((totalMontoAprobado / totalMontoRadicado) * 100)
    : 0;

  // Semáforo de Vencimiento y Conformidad de Seguridad Social PILA (Mejora #3)
  const getPilaStatus = (cuenta: CuentaCobroFacilitador) => {
    if (!cuenta.soporte_pila_numero && !cuenta.soporte_pila_url) {
      return {
        status: "FALTA_PILA" as const,
        tone: "critical" as const,
        label: "Falta la planilla de seguridad social",
        badge: "Sin soporte",
        title:
          "No se ha registrado número ni soporte de planilla de seguridad social obligatoria.",
      };
    }

    const fac = facilitadores.find((f) => f.id === cuenta.facilitador_id);
    const pilaPeriodo = fac?.pila_periodo;
    const periodoCuenta = cuenta.periodo_mes_anio;

    if (pilaPeriodo && periodoCuenta && pilaPeriodo < periodoCuenta) {
      return {
        status: "DESFASADA" as const,
        tone: "warning" as const,
        label: "Seguridad social de otro período",
        badge: "Desfasada",
        title: `Planilla de seguridad social (${pilaPeriodo}) es anterior al periodo cobrado (${periodoCuenta}).`,
      };
    }

    if (cuenta.soporte_pila_url) {
      return {
        status: "VIGENTE" as const,
        tone: "safe" as const,
        label: "Seguridad social vigente",
        badge: "Vigente",
        title: `Planilla de seguridad social verificada con archivo adjunto (N° ${cuenta.soporte_pila_numero || "Registrado"}).`,
      };
    }

    return {
      status: "POR_VERIFICAR" as const,
      tone: "warning" as const,
      label: "N° sin Archivo PDF",
      badge: "N° sin PDF",
      title: `Registró N° ${cuenta.soporte_pila_numero}, pero no ha adjuntado el archivo soporte.`,
    };
  };

  const getBadgeColor = (estado: EstadoCuentaCobro) => {
    switch (estado) {
      case "APROBADA":
      case "PAGADA":
        return "safe";
      case "DEVUELTA":
      case "REQUIERE_DETALLES":
        return "warning";
      case "RECHAZADA":
        return "danger";
      case "RADICADA":
      case "EN_REVISION":
        return "neutral";
      default:
        return "neutral";
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {mode==="OPERACIONES"&&<TransportRequests/>}
      {/* NOTIFICACIONES PARA EL FACILITADOR */}
      {mode === "FACILITADOR" && notificaciones.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {notificaciones.slice(0, 3).map((notif) => (
            <div
              key={notif.id}
              className="surface-card"
              style={{
                borderLeft: `4px solid ${
                  notif.tipo === "APROBADA"
                    ? "var(--state-safe)"
                    : notif.tipo === "REQUIERE_DETALLES"
                      ? "var(--state-warning)"
                      : "var(--state-danger)"
                }`,
                padding: "10px 14px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "var(--bg-surface-elevated)",
              }}
            >
              <div>
                <strong style={{ fontSize: 13, color: "var(--ink-primary)" }}>
                  {notif.titulo}
                </strong>
                <p
                  style={{
                    fontSize: 12,
                    margin: "2px 0 0 0",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {notif.mensaje}
                  {openVisit&&notif.id.startsWith("assignment:")&&<button type="button" className="action-btn-outline" onClick={()=>openVisit(notif.id.split(":")[1])}>Ver asignación</button>}
                </p>
                <small className="text-muted" style={{ fontSize: 10.5 }}>
                  {new Date(notif.fecha).toLocaleString("es-CO", {
                    timeZone: "America/Bogota",
                  })}
                </small>
              </div>
              {!notif.leida && (
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={async () => {
                    try { await CuentasCobroService.marcarLeida(notif.id); }
                    catch (cause) {
                      if (mounted.current) setFeedbackMsg(cause instanceof Error ? cause.message : "No se pudo confirmar la lectura del aviso.");
                    }
                  }}
                >
                  Entendido
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* FEEDBACK MSG */}
      {refreshError && <p role="alert">{refreshError}{" "}
        <button type="button" className="action-btn-outline" onClick={() => void refreshData()}>Actualizar cuentas</button>
      </p>}
      {feedbackMsg && (
        <div
          role="status"
          className="surface-card"
          style={{
            padding: 12,
            background: "rgba(0, 51, 160, 0.08)",
            border: "1px solid var(--sura-blue)",
            color: "var(--sura-blue)",
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {feedbackMsg}
        </div>
      )}

      {/* CONTENEDOR PRINCIPAL */}
      <div className="work-panel">
        <div className="panel-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <span className="panel-step-badge">
              {mode === "OPERACIONES"
                ? "MESA DE CONTROL · OPERACIONES"
                : "PORTAL FACILITADOR"}
            </span>
            <h2 style={{ marginTop: 4 }}>
              {mode === "OPERACIONES"
                ? "Gestión y Liquidación de Cuentas de Cobro"
                : "Administración de Cuentas de Cobro y Actividades"}
            </h2>
          </div>

          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            {mode === "FACILITADOR" && facilitadorActual && <DailyHistory<BillCopy>
              section={"billing:" + facilitadorActual.id} label="Cuentas de cobro"
              title={billTitle}
              hint="Revisa el borrador antes de radicar. Las actividades se validan de nuevo. La copia no incluye datos bancarios ni adjuntos."
              disabled={isProcessingAction} recover={handleIniciarBorradorDesdeAgenda}
              snapshot={billCopy} protectBeforeClose={protectDraft} />}
            <label
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: "var(--ink-secondary)",
              }}
            >
              Periodo:
            </label>
            <input
              type="month"
              className="input-clean"
              style={{ width: 140 }}
              value={selectedPeriodo}
              aria-label="Período de la agenda y las cuentas"
              disabled={isCreatingDraft || isProcessingAction}
              onChange={(e) => {
                setSelectedPeriodo(e.target.value);
                setAllPeriods(!e.target.value);
                setSelectedCuenta(null);
              }}
            />

            {/* BOTÓN DE EXPORTACIÓN A EXCEL */}
            <button
              type="button"
              className="action-btn-outline"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
              onClick={() =>
                CuentasCobroService.exportarAgendaAExcel(
                  mode === "FACILITADOR" ? eventosPeriodo : calendarEvents,
                  facilitadores,
                  selectedPeriodo,
                )
              }
              title="Descargar actividades de esta vista y período en formato CSV"
            >
              Descargar agenda (.csv)
            </button>

            {mode === "OPERACIONES" && (
              <button
                type="button"
                className="action-btn-outline"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  borderColor: "var(--state-warning)",
                  color: "#b45309",
                }}
                onClick={() => {
                  setPurgaResult(null);
                  setPurgeMessage("");
                  setIsPurgaModalOpen(true);
                }}
                title="Retirar soportes antiguos o recuperar los de hoy"
              >
                Retención y Purga
              </button>
            )}

            {mode === "FACILITADOR" && (
              <label>
                Tarifa declarada por hora · visitas completadas
                <input
                  type="number"
                  min={0}
                  step="any"
                  disabled={isCreatingDraft || isProcessingAction}
                  value={draftTarifa}
                  placeholder={
                    facilitadorActual && facilitadorActual.tarifa_hora > 0
                      ? String(facilitadorActual.tarifa_hora)
                      : "Definir tarifa"
                  }
                  onChange={(event) => setDraftTarifa(event.target.value)}
                />
                <small>
                  Los planes individuales y las visitas técnicas conservan las horas y tarifas asignadas.
                </small>
              </label>
            )}
            {mode === "FACILITADOR" && (
              <button
                type="button"
                className="action-btn-primary"
                disabled={isProcessingAction || isCreatingDraft || !facilitadorActual}
                onClick={() => void handleIniciarBorradorDesdeAgenda()}
              >
                + Generar Cuenta desde mi Agenda
              </button>
            )}
          </div>
        </div>

        <div className="panel-body">
          {/* MODO FACILITADOR: CUADRO DE A DÓNDE VAN, QUÉ HACEN Y TIEMPOS */}
          {mode === "FACILITADOR" && (
            <div style={{ marginBottom: 20 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <h3
                  style={{
                    fontSize: 14,
                    margin: 0,
                    color: "var(--ink-primary)",
                  }}
                >
                  Actividades en tu Agenda ({selectedPeriodo}): Dónde fuiste,
                  qué hiciste y tiempos
                </h3>
                <span className="mono-code text-muted" style={{ fontSize: 11 }}>
                  {eventosPeriodo.length} actividades programadas
                </span>
              </div>

              {liveBilling&&<div role="status">
                {work===undefined?"Consultando trabajo del período…":work===null?"No se pudo consultar el trabajo del período.":
                  work.length===0?"Sin registros para preparar la cuenta.":<>
                  <strong>{work.length} {work.length===1?"registro":"registros"} para el borrador</strong>
                  {" · Transporte registrado "+formatBillingCurrency(work.reduce((n,r)=>n+(r.field_revision!=null&&Number.isFinite(r.transport_amount)?r.transport_amount:0),0))}
                  {billWarnings.length>0&&<ul>{billWarnings.map((item,i)=><li key={i}>{item.name} · {item.issue}</li>)}</ul>}
                </>}
              </div>}
              {eventosPeriodo.length === 0&&work?.length ? null : eventosPeriodo.length === 0 ? (
                <p className="text-muted" style={{ padding: "12px 0" }}>
                  No tienes actividades agendadas en el periodo{" "}
                  {selectedPeriodo}.
                </p>
              ) : (
                <div className="table-touch-container">
                  <table className="financial-breakdown-table">
                    <thead>
                      <tr>
                        <th>Fecha y Tiempos</th>
                        <th>Empresa / Sede (A dónde fuiste)</th>
                        <th>Actividad / Temática (Qué hiciste)</th>
                        <th>Horas agendadas</th>
                        <th>Honorarios Estimados</th>
                        <th>Soportes de Campo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {eventosPeriodo.map((ev) => {
                        const diffHours = scheduledHours(ev);
                        const estimate = estimates.get(ev.id);
                        const fees = ev.status !== "completed" && !estimates.has(ev.id) ? "Pendiente de ejecutar"
                          : liveBilling ? work === undefined ? "Consultando…"
                            : work === null ? "No se pudo consultar el plan"
                            : estimate === undefined ? "Sin trabajo disponible para cobrar"
                            : estimate === null ? "Revisar horas y tarifa" : formatBillingCurrency(estimate.fees)
                          : ev.technical_workspace_id ? "Consulta las horas reconocidas en línea"
                          : diffHours === null ? "Revisar horario"
                          : declared != null && declared >= 0 ? formatBillingCurrency(diffHours * declared) : "Tarifa por definir";
                        return (
                          <tr key={ev.id}>
                            <td>
                              <strong
                                className="mono-code"
                                style={{ fontSize: 11.5 }}
                              >
                                {ev.start_time ? bogotaDate(new Date(ev.start_time)) : ""}
                              </strong>
                              <small
                                style={{
                                  display: "block",
                                  color: "var(--ink-muted)",
                                  fontSize: 10.5,
                                }}
                              >
                                {bogotaTime(ev.start_time)} –{" "}
                                {bogotaTime(ev.end_time)}
                              </small>
                            </td>
                            <td>
                              <strong>
                                {ev.company_name_snapshot || "Empresa Cliente"}
                              </strong>
                              <small
                                style={{
                                  display: "block",
                                  color: "var(--ink-secondary)",
                                  fontSize: 11,
                                }}
                              >
                                {ev.location_address || "Cartagena"}
                              </small>
                            </td>
                            <td>
                              <div>{ev.title}</div>
                              {ev.consecutivo_siggy && (
                                <span
                                  className="mono-code text-muted"
                                  style={{ fontSize: 10 }}
                                >
                                  {ev.consecutivo_siggy}
                                </span>
                              )}
                              {technicalLink(ev)}
                            </td>
                            <td>
                              <strong>{diffHours === null ? "Revisar horario" : diffHours.toLocaleString("es-CO",{maximumFractionDigits:4}) + " h"}</strong>
                            </td>
                            <td>
                              <span
                                style={{
                                  color: "var(--sura-blue)",
                                  fontWeight: 700,
                                }}
                              >
                                {fees}
                                {estimate?.assigned && <small style={{display:"block"}}>
                                  {billingHours(estimate.hours)} {ev.technical_workspace_id ? "reconocidas" : "asignadas"}
                                </small>}
                              </span>
                            </td>
                            <td>
                              <span
                                className="status-pill"
                                data-tone="safe"
                                style={{ fontSize: 10 }}
                              >
                                {ev.status === "completed"
                                  ? "Ejecutado"
                                  : "Programado"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <label style={{ display: "inline-flex", gap: 6, alignItems: "center", marginBottom: 12 }}>
            <input type="checkbox" checked={allPeriods || !selectedPeriodo}
              disabled={isCreatingDraft || isProcessingAction || !selectedPeriodo}
              onChange={event => {
                setAllPeriods(event.target.checked);
                setSelectedCuenta(null);
              }} />
            Ver cuentas de todos los períodos
          </label>
          {mode === "OPERACIONES" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                marginBottom: 18,
              }}
            >
              <div className="kpi-grid-four">
                {/* KPI 1: Presupuesto Total Radicado */}
                <div className="kpi-metric-box">
                  <span className="kpi-eyebrow">
                    Total radicado ({submitted.length})
                  </span>
                  <div className="kpi-value">
                    {formatBillingCurrency(totalMontoRadicado)}
                  </div>
                  <span className="kpi-caption">
                    {totalHorasRadicadas.toLocaleString("es-CO", {maximumFractionDigits:4})} horas de campo consolidadas
                  </span>
                </div>

                {/* KPI 2: Por Revisar en Mesa de Control */}
                <div className="kpi-metric-box">
                  <span className="kpi-eyebrow">
                    Por revisar ({submitted.filter(inReview).length})
                  </span>
                  <div
                    className="kpi-value"
                    style={{ color: "var(--area-ink)" }}
                  >
                    {formatBillingCurrency(totalMontoEnRevision)}
                  </div>
                  <span className="kpi-caption">
                    En espera de validación de soportes
                  </span>
                </div>

                {/* KPI 3: Devueltas con Observaciones */}
                <div className="kpi-metric-box">
                  <span className="kpi-eyebrow">
                    Devueltas / Ajuste ({submitted.filter(returned).length})
                  </span>
                  <div
                    className="kpi-value"
                    style={{ color: "var(--state-warning)" }}
                  >
                    {formatBillingCurrency(totalMontoDevuelto)}
                  </div>
                  <span className="kpi-caption">
                    Pendiente reenvío de facilitador
                  </span>
                </div>

                {/* KPI 4: Aprobadas Listas para Desembolso */}
                <div className="kpi-metric-box">
                  <span className="kpi-eyebrow">
                    Aprobadas y pagadas ({submitted.filter(approved).length})
                  </span>
                  <div
                    className="kpi-value"
                    style={{ color: "var(--state-safe)" }}
                  >
                    {formatBillingCurrency(totalMontoAprobado)}
                  </div>
                  <span className="kpi-caption">
                    {porcentajeAprobado}% del valor radicado
                  </span>
                </div>
              </div>

              {/* Barra de Distribución Presupuestal */}
              {totalMontoRadicado > 0 && (
                <div
                  style={{
                    background: "var(--bg-surface-subtle)",
                    border: "1px solid var(--border-hairline)",
                    borderRadius: 8,
                    padding: "10px 14px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: "var(--ink-primary)",
                      }}
                    >
                      Distribución del valor radicado
                    </span>
                    <span
                      style={{ fontSize: 11, color: "var(--ink-secondary)" }}
                    >
                      Valor aprobado o pagado{" "}
                      <strong>{porcentajeAprobado}%</strong>
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      height: 8,
                      borderRadius: 4,
                      overflow: "hidden",
                      background: "rgba(0, 0, 0, 0.06)",
                    }}
                  >
                    <div
                      style={{
                        width: `${(totalMontoAprobado / totalMontoRadicado) * 100}%`,
                        background: "#059669",
                        transition: "width 0.3s ease",
                      }}
                      title={`Aprobado: ${formatBillingCurrency(totalMontoAprobado)}`}
                    />
                    <div
                      style={{
                        width: `${(totalMontoEnRevision / totalMontoRadicado) * 100}%`,
                        background: "#0284c7",
                        transition: "width 0.3s ease",
                      }}
                      title={`Por Revisar: ${formatBillingCurrency(totalMontoEnRevision)}`}
                    />
                    <div
                      style={{
                        width: `${(totalMontoDevuelto / totalMontoRadicado) * 100}%`,
                        background: "#d97706",
                        transition: "width 0.3s ease",
                      }}
                      title={`Devueltas: ${formatBillingCurrency(totalMontoDevuelto)}`}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* FILTROS DE ESTADO */}
          <div
            style={{
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
              marginBottom: 14,
            }}
          >
            {[
              { id: "TODOS", label: "Todas" },
              { id: "RADICADA", label: "Radicadas / En Revisión" },
              { id: "DEVUELTA", label: "Devueltas con Observaciones" },
              { id: "APROBADA", label: "Aprobadas" },
              { id: "PAGADA", label: "Pagadas" },
              { id: "RECHAZADA", label: "Rechazadas" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`preset-pill ${filterEstado === f.id ? "active" : ""}`}
                onClick={() => setFilterEstado(f.id)}
                style={{ fontSize: 11 }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* TABLA PRINCIPAL DE CUENTAS DE COBRO */}
          <div className="table-touch-container">
            <table className="financial-breakdown-table">
              <thead>
                <tr>
                  <th>Consecutivo</th>
                  {mode === "OPERACIONES" && <th>Facilitador</th>}
                  <th>Periodo</th>
                  <th>Actividades</th>
                  <th>Total Horas</th>
                  <th>Total Liquidado</th>
                  <th>Documentos</th>
                  <th>Seguridad social</th>
                  <th>Estado</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredCuentas.length === 0 ? (
                  <tr>
                    <td
                      colSpan={mode === "OPERACIONES" ? 10 : 9}
                      style={{ textAlign: "center", padding: "18px 0" }}
                    >
                      No hay cuentas de cobro registradas con este filtro.
                    </td>
                  </tr>
                ) : (
                  filteredCuentas.map((c) => (
                    <tr
                      key={c.id}
                      style={{
                        background:
                          selectedCuenta?.id === c.id
                            ? "rgba(0, 51, 160, 0.05)"
                            : undefined,
                      }}
                    >
                      <td className="mono-code">
                        <strong>{c.numero_consecutivo}</strong>
                        <small
                          style={{
                            display: "block",
                            color: "var(--ink-muted)",
                            fontSize: 10.5,
                          }}
                        >
                          {(c.fecha_radicacion || "Sin radicar").slice(0, 10)}
                        </small>
                      </td>
                      {mode === "OPERACIONES" && (
                        <td>
                          <strong>{c.facilitador_nombre}</strong>
                          <small
                            style={{
                              display: "block",
                              color: "var(--ink-secondary)",
                              fontSize: 11,
                            }}
                          >
                            CC {c.facilitador_documento}
                          </small>
                        </td>
                      )}
                      <td className="mono-code">{c.periodo_mes_anio}</td>
                      <td>{(c.items || []).length} ses.</td>
                      <td>{billingHours(c.total_horas)}</td>
                      <td>
                        <strong style={{ color: "var(--sura-blue)" }}>
                          {formatBillingCurrency(c.total_liquidado)}
                        </strong>
                      </td>
                      <td>
                        {c.archivos_purgados ? (
                          <span
                            className="status-pill"
                            data-tone="warning"
                            style={{
                              fontSize: 9.5,
                              cursor: "help",
                              padding: "2px 6px",
                            }}
                            title="Soportes retirados. La cuenta conserva su pago y sus valores."
                          >
                            Soportes retirados
                          </span>
                        ) : c.soporte_cuenta_cobro_url ? (
                          <button
                            type="button"
                            className="status-pill"
                            data-tone="safe"
                            style={{
                              fontSize: 10,
                              textDecoration: "none",
                              border: "none",
                              cursor: "pointer",
                            }}
                            title="Abrir PDF de cuenta de cobro"
                            onClick={() =>
                              void handleOpenSupportUrl(
                                c.soporte_cuenta_cobro_url,
                                `Cuenta_Cobro_${c.numero_consecutivo || c.id}.pdf`,
                                "CUENTA_COBRO",
                                "tab",
                              )
                            }
                          >
                            PDF Adjunto ↗
                          </button>
                        ) : (
                          <span
                            className="text-muted"
                            style={{ fontSize: 10.5 }}
                          >
                            Digital
                          </span>
                        )}
                      </td>
                      <td>
                        {(() => {
                          const pilaInfo = getPilaStatus(c);
                          return (
                            <span
                              className="status-pill"
                              data-tone={pilaInfo.tone}
                              style={{
                                fontSize: 10,
                                cursor: "help",
                                whiteSpace: "nowrap",
                              }}
                              title={pilaInfo.title}
                            >
                              {pilaInfo.badge}
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        <span
                          className="status-pill"
                          data-tone={getBadgeColor(c.estado)}
                          style={{ fontSize: 10.5 }}
                        >
                          {(c.estado || "BORRADOR").replace(/_/g, " ")}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="action-btn-outline"
                          disabled={isProcessingAction}
                          onClick={() => {
                            setActionPromptType(null);
                            setMotivoInput("");
                            setArchivoDevolucion(null);
                            setSelectedCuenta(c);
                            setIsCreatingDraft(false);
                          }}
                        >
                          Revisar detalle →
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* DETALLE COMPLETO DE LA CUENTA DE COBRO SELECCIONADA */}
          {selectedCuenta && !isCreatingDraft && (
            <div
              ref={billDetail}
              tabIndex={-1}
              className="surface-card"
              style={{
                marginTop: 20,
                padding: 16,
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-card)",
                background: "var(--bg-surface-elevated)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <span
                    className="mono-code"
                    style={{
                      color: "var(--sura-blue)",
                      fontWeight: 800,
                      fontSize: 12,
                    }}
                  >
                    DETALLE DE CUENTA DE COBRO ·{" "}
                    {selectedCuenta.numero_consecutivo}
                  </span>
                  <h3
                    style={{
                      margin: "4px 0",
                      fontSize: 16,
                      color: "var(--ink-primary)",
                    }}
                  >
                    Facilitador: {selectedCuenta.facilitador_nombre} (CC{" "}
                    {selectedCuenta.facilitador_documento})
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12,
                      color: "var(--ink-secondary)",
                    }}
                  >
                    Periodo: <strong>{selectedCuenta.periodo_mes_anio}</strong>{" "}
                    · Radicada el {(selectedCuenta.fecha_radicacion || "Sin radicar").slice(0, 10)}
                  </p>
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span
                    className="status-pill"
                    data-tone={getBadgeColor(selectedCuenta.estado)}
                  >
                    {(selectedCuenta.estado || "BORRADOR").replace(/_/g, " ")}
                  </span>
                  <button
                    type="button"
                    className="action-btn-outline"
                    disabled={isProcessingAction}
                    onClick={() => setSelectedCuenta(null)}
                  >
                    Cerrar
                  </button>
                </div>
              </div>

              {/* SEMÁFORO DE CONFORMIDAD DE SEGURIDAD SOCIAL PILA (Mejora #3) */}
              {(() => {
                const pila = getPilaStatus(selectedCuenta);
                return (
                  <div
                    style={{
                      marginTop: 12,
                      padding: "10px 14px",
                      borderRadius: 8,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      background:
                        pila.status === "VIGENTE"
                          ? "rgba(16, 185, 129, 0.08)"
                          : pila.status === "FALTA_PILA"
                            ? "rgba(239, 68, 68, 0.08)"
                            : "rgba(245, 158, 11, 0.08)",
                      border: `1px solid ${
                        pila.status === "VIGENTE"
                          ? "rgba(16, 185, 129, 0.25)"
                          : pila.status === "FALTA_PILA"
                            ? "rgba(239, 68, 68, 0.25)"
                            : "rgba(245, 158, 11, 0.25)"
                      }`,
                    }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <div>
                        <strong
                          style={{
                            fontSize: 12.5,
                            display: "block",
                            color: "var(--ink-primary)",
                          }}
                        >
                          Auditoría de Seguridad Social: {pila.label}
                        </strong>
                        <small
                          style={{
                            color: "var(--ink-secondary)",
                            fontSize: 11,
                          }}
                        >
                          {pila.title} · Periodo de radicación:{" "}
                          <strong>{selectedCuenta.periodo_mes_anio}</strong>
                        </small>
                      </div>
                    </div>
                    <span
                      className="status-pill"
                      data-tone={pila.tone}
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "3px 10px",
                      }}
                    >
                      {pila.status === "VIGENTE"
                        ? "SEGURIDAD SOCIAL AL DÍA"
                        : "REVISAR ANTES DE APROBAR"}
                    </span>
                  </div>
                );
              })()}

              {/* GALERÍA Y SOPORTES DIGITALES COMPRIMIDOS RADICADOS EN CAMPO */}
              <div
                style={{
                  marginTop: 14,
                  padding: "14px 16px",
                  background: "var(--bg-surface-subtle)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 8,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                  }}
                >
                  <h4
                    style={{
                      margin: 0,
                      fontSize: 13,
                      color: "var(--ink-primary)",
                    }}
                  >
                    Soportes y Documentos Adjuntos (
                    {selectedCuenta.archivos_adjuntos?.length ||
                      (selectedCuenta.soporte_cuenta_cobro_url ? 1 : 0)}
                    )
                  </h4>
                  {selectedCuenta.archivos_purgados ? (
                    <span
                      className="status-pill"
                      data-tone="warning"
                      style={{ fontSize: 10 }}
                    >
                      Soportes retirados por retención
                    </span>
                  ) : (
                    <span
                      className="mono-code text-muted"
                      style={{ fontSize: 10.5 }}
                    >
                      Soportes de la cuenta
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                    gap: 10,
                  }}
                >
                  {/* Documento Cuenta de Cobro Oficial */}
                  {selectedCuenta.soporte_cuenta_cobro_url && (
                    <div
                      style={{
                        padding: "10px 12px",
                        background: "var(--bg-surface-elevated)",
                        border: "1px solid var(--area-edge)",
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: 11.5, display: "block" }}>
                            Cuenta de Cobro Oficial
                          </strong>
                          <small
                            style={{ color: "var(--ink-muted)", fontSize: 10 }}
                          >
                            PDF Vectorial Certificado
                          </small>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="action-btn-outline"
                          style={{
                            cursor: "pointer",
                          }}
                          onClick={() =>
                            void handleOpenSupportUrl(
                              selectedCuenta.soporte_cuenta_cobro_url,
                              `Cuenta de Cobro - ${selectedCuenta.numero_consecutivo || selectedCuenta.id}.pdf`,
                              "CUENTA_COBRO",
                              "preview",
                            )
                          }
                        >
                          Vista Rápida
                        </button>
                        <button
                          type="button"
                          className="action-btn-primary"
                          style={{
                            cursor: "pointer",
                          }}
                          onClick={() =>
                            void handleOpenSupportUrl(
                              selectedCuenta.soporte_cuenta_cobro_url,
                              `Cuenta de Cobro - ${selectedCuenta.numero_consecutivo || selectedCuenta.id}.pdf`,
                              "CUENTA_COBRO",
                              "tab",
                            )
                          }
                        >
                          Abrir PDF ↗
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Comprobante PILA */}
                  {(selectedCuenta.soporte_pila_url ||
                    selectedCuenta.soporte_pila_numero) && (
                    <div
                      style={{
                        padding: "10px 12px",
                        background: "var(--bg-surface-elevated)",
                        border: "1px solid rgba(16, 185, 129, 0.25)",
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: 11.5, display: "block" }}>
                            Seguridad social del mes
                          </strong>
                          <small
                            style={{ color: "var(--ink-muted)", fontSize: 10 }}
                          >
                            {selectedCuenta.soporte_pila_numero
                              ? `N° ${selectedCuenta.soporte_pila_numero}`
                              : "Soporte registrado"}
                          </small>
                        </div>
                      </div>
                      {selectedCuenta.soporte_pila_url ? (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="action-btn-outline"
                            style={{
                              cursor: "pointer",
                            }}
                            onClick={() =>
                              void handleOpenSupportUrl(
                                selectedCuenta.soporte_pila_url,
                                `Soporte de seguridad social - ${selectedCuenta.soporte_pila_numero || selectedCuenta.numero_consecutivo || selectedCuenta.id}`,
                                "PILA",
                                "preview",
                              )
                            }
                          >
                            Vista Rápida
                          </button>
                          <button
                            type="button"
                            className="action-btn-outline"
                            style={{
                              cursor: "pointer",
                            }}
                            onClick={() =>
                              void handleOpenSupportUrl(
                                selectedCuenta.soporte_pila_url,
                                `Soporte de seguridad social - ${selectedCuenta.soporte_pila_numero || selectedCuenta.numero_consecutivo || selectedCuenta.id}`,
                                "PILA",
                                "tab",
                              )
                            }
                          >
                            Ver planilla de seguridad social ↗
                          </button>
                        </div>
                      ) : (
                        <span
                          className="status-pill"
                          data-tone="safe"
                          style={{ fontSize: 10 }}
                        >
                          Verificada
                        </span>
                      )}
                    </div>
                  )}

                  {/* Otros archivos adjuntos (Fotos de asistencias / actas) */}
                  {selectedCuenta.archivos_adjuntos &&
                    selectedCuenta.archivos_adjuntos.length > 0 &&
                    selectedCuenta.archivos_adjuntos.map((arch, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: "10px 12px",
                          background: "var(--bg-surface-elevated)",
                          border: "1px solid var(--border-hairline)",
                          borderRadius: 6,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            overflow: "hidden",
                          }}
                        >
                          <div style={{ overflow: "hidden" }}>
                            <strong
                              style={{
                                fontSize: 11.5,
                                display: "block",
                                textOverflow: "ellipsis",
                                overflow: "hidden",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {arch.nombre}
                            </strong>
                            <small
                              style={{
                                color: "var(--ink-muted)",
                                fontSize: 10,
                              }}
                            >
                              {arch.tamano_kb
                                ? `${arch.tamano_kb} KB`
                                : "Comprimido"}{" "}
                              · {arch.tipo === "PILA" ? "Seguridad social" : arch.tipo}
                            </small>
                          </div>
                        </div>
                        {arch.url && (
                          <div
                            style={{ display: "flex", gap: 6, flexShrink: 0 }}
                          >
                            <button
                              type="button"
                              className="action-btn-outline"
                              style={{
                                cursor: "pointer",
                              }}
                              onClick={() =>
                                void handleOpenSupportUrl(
                                  arch.url,
                                  arch.nombre,
                                  arch.tipo,
                                  "preview",
                                )
                              }
                            >
                              Vista Rápida
                            </button>
                            <button
                              type="button"
                              className="action-btn-outline"
                              style={{
                                cursor: "pointer",
                              }}
                              onClick={() =>
                                void handleOpenSupportUrl(
                                  arch.url,
                                  arch.nombre,
                                  arch.tipo,
                                  "tab",
                                )
                              }
                            >
                              Ver ↗
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>

              {/* OBSERVACIÓN DEL REVISOR EN CASO DE DEVOLUCIÓN O RECHAZO */}
              {selectedCuenta.motivo_observacion && (
                <div
                  style={{
                    margin: "12px 0",
                    padding: "12px 14px",
                    borderRadius: 6,
                    background:
                      selectedCuenta.estado === "DEVUELTA" ||
                      selectedCuenta.estado === "REQUIERE_DETALLES"
                        ? "#fffbeb"
                        : "#fef2f2",
                    border: `1px solid ${selectedCuenta.estado === "DEVUELTA" || selectedCuenta.estado === "REQUIERE_DETALLES" ? "#fcd34d" : "#fca5a5"}`,
                    color:
                      selectedCuenta.estado === "DEVUELTA" ||
                      selectedCuenta.estado === "REQUIERE_DETALLES"
                        ? "#92400e"
                        : "#991b1b",
                    fontSize: 12.5,
                  }}
                >
                  <strong>
                    Motivo de Devolución / Observaciones de Mesa de Control:
                  </strong>
                  <p style={{ margin: "4px 0 0 0", lineHeight: 1.4 }}>
                    {selectedCuenta.motivo_observacion}
                  </p>

                  {selectedCuenta.soporte_observacion_url && (
                    <div
                      style={{
                        marginTop: 8,
                        display: "flex",
                        gap: 8,
                        alignItems: "center",
                      }}
                    >
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{
                          background: "#fff",
                          cursor: "pointer",
                        }}
                        onClick={() =>
                          void handleOpenSupportUrl(
                            selectedCuenta.soporte_observacion_url,
                            `Soporte_Devolucion_${selectedCuenta.numero_consecutivo || selectedCuenta.id}`,
                            "DEVOLUCION_OBSERVACION",
                            "preview",
                          )
                        }
                      >
                        Vista Rápida
                      </button>
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{
                          background: "#fff",
                          cursor: "pointer",
                        }}
                        onClick={() =>
                          void handleOpenSupportUrl(
                            selectedCuenta.soporte_observacion_url,
                            `Soporte_Devolucion_${selectedCuenta.numero_consecutivo || selectedCuenta.id}`,
                            "DEVOLUCION_OBSERVACION",
                            "tab",
                          )
                        }
                      >
                        Ver archivo soporte en nueva pestaña ↗
                      </button>
                    </div>
                  )}

                  {selectedCuenta.revisado_por && (
                    <small
                      style={{ display: "block", marginTop: 6, opacity: 0.85 }}
                    >
                      Emitido por: {selectedCuenta.revisado_por} (
                      {selectedCuenta.fecha_revision?.slice(0, 10)})
                    </small>
                  )}
                </div>
              )}

              {/* CUADRO DESGLOSADO DE A DÓNDE FUERON, QUÉ HICIERON Y TIEMPOS */}
              <h4 style={{ fontSize: 13, margin: "14px 0 8px 0" }}>
                Actividades Ejecutadas Incluidas ({(selectedCuenta.items || []).length})
              </h4>
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Fecha y horario de la visita</th>
                      <th>Empresa y Sede (A dónde fue)</th>
                      <th>Actividad (Qué hizo)</th>
                      <th>Tiempo liquidado</th>
                      <th>Honorarios</th>
                      <th>Soportes (Acta &amp; Foto)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedCuenta.items || []).map((item,index) => (
                      <tr key={item.id||item.technical_execution_id||item.evento_id||index}>
                        <td>
                          <span className="mono-code" style={{ fontSize: 11 }}>
                            {item.fecha}
                          </span>
                          <small
                            style={{
                              display: "block",
                              color: "var(--ink-muted)",
                              fontSize: 10,
                            }}
                          >
                            {item.hora_inicio && item.hora_fin ? item.hora_inicio+" – "+item.hora_fin : "Sin horario registrado"}
                          </small>
                        </td>
                        <td>
                          <strong>{item.empresa}</strong>
                          <small
                            style={{
                              display: "block",
                              color: "var(--ink-secondary)",
                              fontSize: 10.5,
                            }}
                          >
                            {item.ubicacion}
                          </small>
                        </td>
                        <td>
                          <div>{item.actividad_titulo}</div>
                          {item.field_revision && <>
                            <small style={{display:"block"}}>Transporte declarado · Ida {formatBillingCurrency(item.transport_outbound??0)} · Regreso {formatBillingCurrency(item.transport_return??0)}</small>
                            {item.evento_id && <FieldEvidence key={selectedCuenta.id+item.evento_id}
                              eventId={item.evento_id} worker={selectedCuenta.assigned_worker_id}
                              revision={item.field_revision} open={url=>void handleOpenSupportUrl(url,"Soporte de campo","FOTO","preview")}/>}
                          </>}
                          {item.consecutivo_siggy && (
                            <span
                              className="mono-code text-muted"
                              style={{ fontSize: 10 }}
                            >
                              {item.consecutivo_siggy}
                            </span>
                          )}
                          {technicalLink(item)}
                        </td>
                        <td>
                          <strong>{billingTime(item)}</strong>
                          {item.plan_revision!=null && <small style={{display:"block"}}>Plan v{item.plan_revision} · {formatBillingCurrency(item.tarifa_hora)}/hora</small>}
                        </td>
                        <td>{formatBillingCurrency(item.subtotal)}</td>
                        <td>
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            {item.acta_asistencia_url ? (
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{
                                  cursor: "pointer",
                                }}
                                onClick={() =>
                                  void handleOpenSupportUrl(
                                    item.acta_asistencia_url,
                                    `Acta_${item.consecutivo_siggy || item.id}.pdf`,
                                    "ACTA_ASISTENCIA",
                                    "tab",
                                  )
                                }
                              >
                                Ver Acta ↗
                              </button>
                            ) : (
                              <span
                                style={{
                                  fontSize: 10,
                                  color: "var(--ink-muted)",
                                }}
                              >
                                Acta adjunta
                              </span>
                            )}
                            {item.foto_evidencia_url && (
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{
                                  cursor: "pointer",
                                }}
                                onClick={() =>
                                  void handleOpenSupportUrl(
                                    item.foto_evidencia_url,
                                    `Foto_${item.consecutivo_siggy || item.id}`,
                                    "FOTO_CAMPO",
                                    "tab",
                                  )
                                }
                              >
                                Foto ↗
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* BALANCE FINANCIERO, RETENCIONES TRIBUTARIAS Y DATOS DE TRANSFERENCIA */}
              {(() => {
                const baseRetefuente = selectedCuenta.total_honorarios;
                const valorRetefuente = Math.round(
                  baseRetefuente * (tarifaReteFuente / 100),
                );
                const valorReteIca = Math.round(
                  baseRetefuente * (tarifaReteIca / 1000),
                );
                const totalRetenciones = valorRetefuente + valorReteIca;
                const netoTransferencia = Math.max(
                  0,
                  selectedCuenta.total_liquidado - totalRetenciones,
                );

                return (
                  <div
                    style={{
                      marginTop: 16,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-hairline)",
                      borderRadius: 10,
                      overflow: "hidden",
                      boxShadow: "var(--shadow-panel)",
                    }}
                  >
                    <div
                      style={{
                        padding: "10px 16px",
                        background: "var(--bg-surface-subtle)",
                        borderBottom: "1px solid var(--border-hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <strong
                        style={{
                          fontSize: 13,
                          color: "var(--ink-primary)",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <span>
                          Balance de Liquidación, Retenciones de Ley y Giro Neto
                        </span>
                      </strong>
                      <span
                        className="status-pill"
                        data-tone="neutral"
                        style={{ fontSize: 10.5 }}
                      >
                        Estatuto Tributario Colombia · Retenciones
                        Independientes
                      </span>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(240px, 1fr))",
                        gap: 14,
                        padding: "14px 16px",
                        fontSize: 12,
                      }}
                    >
                      {/* Columna 1: Total Bruto Radicado */}
                      <div
                        style={{
                          padding: "10px 12px",
                          background: "rgba(0,0,0,0.02)",
                          borderRadius: 8,
                          border: "1px solid var(--border-hairline)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: "var(--ink-secondary)",
                            textTransform: "uppercase",
                          }}
                        >
                          1. Liquidación Bruta ({billingHours(selectedCuenta.total_horas)})
                        </span>
                        <div
                          style={{
                            marginTop: 8,
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>Honorarios de Campo:</span>
                            <strong>
                              {formatBillingCurrency(
                                selectedCuenta.total_honorarios,
                              )}
                            </strong>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>Viáticos y movilidad (incluye {formatBillingCurrency(travelTotal(selectedCuenta))} de transporte)</span>
                            <strong>
                              {formatBillingCurrency(selectedCuenta.total_viaticos)}
                            </strong>
                          </div>
                          <div
                            style={{
                              marginTop: 6,
                              paddingTop: 6,
                              borderTop: "1px dashed var(--border-hairline)",
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: 13,
                              fontWeight: 800,
                              color: "var(--sura-blue)",
                            }}
                          >
                            <span>Total Bruto:</span>
                            <span>
                              {formatBillingCurrency(
                                selectedCuenta.total_liquidado,
                              )}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Columna 2: Deducciones Tributarias (ReteFuente & ReteICA) */}
                      <div
                        style={{
                          padding: "10px 12px",
                          background: "#fffbeb",
                          borderRadius: 8,
                          border: "1px solid #fde68a",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: "#92400e",
                              textTransform: "uppercase",
                            }}
                          >
                            2. Retenciones Practicadas
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              color: "#b45309",
                              fontWeight: 600,
                            }}
                          >
                            DIAN &amp; Alcaldía
                          </span>
                        </div>

                        <div
                          style={{
                            marginTop: 8,
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          {/* Selector Tarifa ReteFuente */}
                          <div>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: 2,
                              }}
                            >
                              <span style={{ fontSize: 11 }}>
                                ReteFuente (Base{" "}
                                {formatBillingCurrency(baseRetefuente)}):
                              </span>
                              <strong style={{ color: "#b91c1c" }}>
                                - {formatBillingCurrency(valorRetefuente)}
                              </strong>
                            </div>
                            <div style={{ display: "flex", gap: 4 }}>
                              {[
                                { pct: 0, label: "0% Exento" },
                                { pct: 4, label: "4% Serv" },
                                { pct: 10, label: "10% Decl" },
                                { pct: 11, label: "11% NoDecl" },
                              ].map((rf) => (
                                <button
                                  key={rf.pct}
                                  type="button"
                                  onClick={() => setTarifaReteFuente(rf.pct)}
                                  style={{
                                    fontSize: 9.5,
                                    padding: "2px 5px",
                                    borderRadius: 4,
                                    cursor: "pointer",
                                    border:
                                      tarifaReteFuente === rf.pct
                                        ? "1px solid #b45309"
                                        : "1px solid #e5e7eb",
                                    background:
                                      tarifaReteFuente === rf.pct
                                        ? "#fef3c7"
                                        : "#fff",
                                    fontWeight:
                                      tarifaReteFuente === rf.pct ? 700 : 500,
                                    color:
                                      tarifaReteFuente === rf.pct
                                        ? "#92400e"
                                        : "#4b5563",
                                  }}
                                >
                                  {rf.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Selector Tarifa ReteICA */}
                          <div>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: 2,
                              }}
                            >
                              <span style={{ fontSize: 11 }}>
                                ReteICA (Municipal):
                              </span>
                              <strong style={{ color: "#b91c1c" }}>
                                - {formatBillingCurrency(valorReteIca)}
                              </strong>
                            </div>
                            <div style={{ display: "flex", gap: 4 }}>
                              {[
                                { mil: 0, label: "0‰" },
                                { mil: 7, label: "7‰" },
                                { mil: 9.66, label: "9.66‰ Ctg" },
                                { mil: 10, label: "10‰" },
                              ].map((ri) => (
                                <button
                                  key={ri.mil}
                                  type="button"
                                  onClick={() => setTarifaReteIca(ri.mil)}
                                  style={{
                                    fontSize: 9.5,
                                    padding: "2px 5px",
                                    borderRadius: 4,
                                    cursor: "pointer",
                                    border:
                                      tarifaReteIca === ri.mil
                                        ? "1px solid #b45309"
                                        : "1px solid #e5e7eb",
                                    background:
                                      tarifaReteIca === ri.mil
                                        ? "#fef3c7"
                                        : "#fff",
                                    fontWeight:
                                      tarifaReteIca === ri.mil ? 700 : 500,
                                    color:
                                      tarifaReteIca === ri.mil
                                        ? "#92400e"
                                        : "#4b5563",
                                  }}
                                >
                                  {ri.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div
                            style={{
                              marginTop: 4,
                              paddingTop: 4,
                              borderTop: "1px dashed #fcd34d",
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: 12,
                              fontWeight: 700,
                              color: "#b45309",
                            }}
                          >
                            <span>Total Retenciones:</span>
                            <span>- {formatBillingCurrency(totalRetenciones)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Columna 3: Neto a Transferir y Datos Bancarios */}
                      <div
                        style={{
                          padding: "10px 12px",
                          background: "rgba(16, 185, 129, 0.06)",
                          borderRadius: 8,
                          border: "1px solid rgba(16, 185, 129, 0.25)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: "#047857",
                            textTransform: "uppercase",
                          }}
                        >
                          3. Giro Neto a Transferir (Tesorería)
                        </span>

                        <div style={{ marginTop: 6 }}>
                          <div
                            style={{
                              fontSize: 18,
                              fontWeight: 900,
                              color: "#059669",
                            }}
                          >
                            {formatBillingCurrency(netoTransferencia)}
                          </div>
                          <small
                            style={{
                              color: "var(--ink-secondary)",
                              fontSize: 10.5,
                              display: "block",
                            }}
                          >
                            Monto exacto a debitar en tesorería.
                          </small>
                        </div>

                        {(() => {
                          const linkedFac = facilitadores.find(
                            (f) => f.id === selectedCuenta.facilitador_id,
                          );
                          const bankName = selectedCuenta.banco_nombre || linkedFac?.banco_nombre || "Sin registrar";
                          const accType = selectedCuenta.tipo_cuenta || linkedFac?.tipo_cuenta_bancaria || "";
                          const accNumber = selectedCuenta.numero_cuenta || linkedFac?.numero_cuenta_bancaria || "Sin registrar";
                          const holder =
                            selectedCuenta.titular_cuenta ||
                            linkedFac?.titular_cuenta ||
                            selectedCuenta.facilitador_nombre;
                          const rut = linkedFac?.rut_numero || "";
                          const regime = linkedFac?.regimen_tributario || "";
                          const doc = selectedCuenta.facilitador_documento || linkedFac?.documento_identidad || "";
                          return (
                            <div
                              style={{
                                marginTop: 8,
                                paddingTop: 6,
                                borderTop: "1px dashed rgba(16, 185, 129, 0.3)",
                                fontSize: 11,
                                display: "grid",
                                gap: 3,
                              }}
                            >
                              <div>
                                Banco: <strong>{bankName}</strong>
                                {accType ? ` (${accType})` : ""}
                              </div>
                              <div>
                                N° Cuenta:{" "}
                                <strong className="mono-code">{accNumber}</strong>
                              </div>
                              <div
                                style={{
                                  textOverflow: "ellipsis",
                                  overflow: "hidden",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Titular: {holder}
                              </div>
                              {(rut || regime) && (
                                <div style={{ color: "var(--ink-secondary)" }}>
                                  {rut ? `RUT: ${rut}` : ""}
                                  {rut && regime ? " · " : ""}
                                  {regime ? regime.replace(/_/g, " ") : ""}
                                </div>
                              )}
                              <div style={{ marginTop: 4 }}>
                                <button
                                  type="button"
                                  className="action-btn-outline"
                                  onClick={() => {
                                    const text = [
                                      `Facilitador: ${holder}`,
                                      doc ? `Documento: ${doc}` : "",
                                      rut ? `RUT: ${rut}` : "",
                                      `Banco: ${bankName}${accType ? ` (${accType})` : ""}`,
                                      `Cuenta: ${accNumber}`,
                                      `Valor neto a transferir: ${formatBillingCurrency(netoTransferencia)}`,
                                      `Consecutivo: ${selectedCuenta.numero_consecutivo}`,
                                    ]
                                      .filter(Boolean)
                                      .join("\n");
                                    void navigator.clipboard
                                      .writeText(text)
                                      .then(() =>
                                        setFeedbackMsg(
                                          `Datos de pago de ${holder} copiados al portapapeles.`,
                                        ),
                                      )
                                      .catch(() => {});
                                  }}
                                >
                                  Copiar datos de pago
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {selectedCuenta.estado !== "BORRADOR" && <BillingScanSummary key={selectedCuenta.id} claimId={selectedCuenta.id} />}
              {["APROBADA", "PAGADA"].includes(selectedCuenta.estado) && <BillingAcknowledgment
                key={selectedCuenta.id} id={selectedCuenta.id} state={selectedCuenta.estado} />}
              {mode === "OPERACIONES" && selectedCuenta.estado === "PAGADA" && !refreshError &&
                <PaidClaimCorrections key={selectedCuenta.id} id={selectedCuenta.id} />}
              {/* ACCIONES DE OPERACIONES: APROBAR, DEVOLVER CON ARCHIVO, RECHAZAR */}
              {mode === "OPERACIONES" && !refreshError && !["PAGADA","BORRADOR"].includes(selectedCuenta.estado) && (
                <div
                  style={{
                    marginTop: 16,
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    type="button"
                    className="action-btn-primary"
                    style={{
                      background: "#059669",
                    }}
                    disabled={
                      isProcessingAction || selectedCuenta.estado === "APROBADA"
                    }
                    onClick={() => handleAprobar(selectedCuenta)}
                  >
                    Aprobar Cuenta de Cobro
                  </button>

                  <button
                    type="button"
                    className="action-btn-outline"
                    style={{
                      color: "#d97706",
                      borderColor: "#f59e0b",
                    }}
                    disabled={isProcessingAction}
                    onClick={() => {
                      setActionPromptType("DEVOLVER");
                      setMotivoInput("");
                      setArchivoDevolucion(null);
                    }}
                  >
                    Devolver con Observaciones y Archivos
                  </button>

                  <button
                    type="button"
                    className="action-btn-outline"
                    style={{
                      color: "#dc2626",
                      borderColor: "#f87171",
                    }}
                    disabled={isProcessingAction}
                    onClick={() => {
                      setActionPromptType("RECHAZO");
                      setMotivoInput("");
                      setArchivoDevolucion(null);
                    }}
                  >
                    Rechazar Cuenta de Cobro
                  </button>
                </div>
              )}
            </div>
          )}

          {/* FORMULARIO PARA CREAR O RADICAR CUENTA DE COBRO (MODO FACILITADOR) */}
          {isCreatingDraft && selectedCuenta && (
            <form
              onSubmit={handleRadicarCuentaCobro}
              style={{
                marginTop: 20,
                padding: 18,
                background: "var(--bg-surface-elevated)",
                borderRadius: "var(--radius-card)",
                border: "2px solid var(--sura-blue-light)",
              }}
            >
              <fieldset disabled={isProcessingAction} style={{minWidth:0,border:0,padding:0,margin:0}}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <h3
                  style={{
                    margin: 0,
                    fontSize: 15,
                    color: "var(--ink-primary)",
                  }}
                >
                  Radicación de Cuenta de Cobro ·{" "}
                  {selectedCuenta.numero_consecutivo} ({selectedPeriodo})
                </h3>
                <button
                  type="button"
                  className="action-btn-outline"
                  disabled={isProcessingAction}
                  onClick={() => void cancelBillDraft()}
                >
                  Cancelar
                </button>
              </div>

              <p
                style={{
                  fontSize: 12,
                  color: "var(--ink-secondary)",
                  marginBottom: 14,
                }}
              >
                Se han compilado automáticamente{" "}
                <strong>{(selectedCuenta.items || []).length} actividades</strong> de tu
                agenda con un total de{" "}
                <strong>{billingHours(selectedCuenta.total_horas)}</strong>. Verifica
                tus datos de desembolso antes de radicar.
              </p>

              <div
                className="grid-responsive-two"
                style={{ gap: 12, marginBottom: 12 }}
              >
                <div className="field-group">
                  <label className="field-label">Entidad Bancaria</label>
                  <SavedInput catalog="bank" aria-label="Entidad bancaria" maxLength={80}
                    type="text"
                    className="input-clean"
                    value={draftBanco}
                    onChange={(e) => setDraftBanco(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Tipo de Cuenta</label>
                  <select
                    className="input-clean"
                    value={draftTipoCuenta}
                    onChange={(e) => setDraftTipoCuenta(e.target.value)}
                  >
                    <option value="Ahorros">Cuenta de Ahorros</option>
                    <option value="Corriente">Cuenta Corriente</option>
                    <option value="Billetera digital">Billetera digital</option>
                    <option value="Nequi">Nequi</option>
                    <option value="Daviplata">Daviplata</option>
                  </select>
                </div>
              </div>

              <div
                className="grid-responsive-two"
                style={{ gap: 12, marginBottom: 12 }}
              >
                <div className="field-group">
                  <label className="field-label">Número de Cuenta</label>
                  <input
                    type="text"
                    className="input-clean"
                    value={draftNumeroCuenta}
                    placeholder="Ej. 123-456789-00"
                    onChange={(e) => setDraftNumeroCuenta(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">
                    Otros viáticos autorizados (COP)
                  </label>
                  <input
                    type="number"
                    className="input-clean"
                    min={0}
                    step="0.01"
                    value={draftViaticos}
                    onChange={(e) => setDraftViaticos(Number(e.target.value))}
                  />
                  <small>Ya se incluyen {formatBillingCurrency(travelTotal(selectedCuenta))} de transporte registrado en campo. No los repitas.</small>
                </div>
              </div>

              <div className="field-group" style={{ marginBottom: 14 }}>
                <label className="field-label">PDF de la cuenta para el archivo de Contabilidad
                  <input key={selectedCuenta.id} type="file" accept=".pdf,application/pdf" className="input-clean"
                    disabled={isProcessingAction} onChange={event => setClaimPdf(event.target.files?.[0] || null)} />
                </label>
              </div>

              <div className="field-group" style={{ marginBottom: 14 }}>
                <label className="field-label">
                  Observaciones adicionales para Operaciones
                </label>
                <textarea
                  rows={2}
                  className="input-clean"
                  placeholder="Información relevante sobre las actividades ejecutadas o los soportes adjuntos..."
                  value={draftObservaciones}
                  onChange={(e) => setDraftObservaciones(e.target.value)}
                />
              </div>

              <div
                style={{
                  padding: 12,
                  background: "rgba(0, 51, 160, 0.04)",
                  borderRadius: 6,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 14,
                }}
              >
                <div>
                  <span style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                    Total a Radicar:
                  </span>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 800,
                      color: "var(--sura-blue)",
                    }}
                  >
                    {formatBillingCurrency(
                      selectedCuenta.total_honorarios + travelTotal(selectedCuenta) + Number(draftViaticos),
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={isProcessingAction || !draftNumeroCuenta.trim()}
                >
                  {isProcessingAction
                    ? "Radicando..."
                    : "Radicar Cuenta de Cobro a Operaciones"}
                </button>
              </div>
              </fieldset>
            </form>
          )}

          {/* MODAL INLINE PARA DEVOLVER CON ARCHIVOS O RECHAZAR (MODO OPERACIONES) */}
          {mode === "OPERACIONES" && actionPromptType && selectedCuenta && !["PAGADA","BORRADOR"].includes(selectedCuenta.estado) && (
            <div
              style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 8,
                background:
                  actionPromptType === "DEVOLVER" ? "#fffbeb" : "#fef2f2",
                border: `1px solid ${actionPromptType === "DEVOLVER" ? "#fcd34d" : "#fca5a5"}`,
              }}
            >
              <h4
                style={{
                  margin: "0 0 6px 0",
                  fontSize: 14,
                  color:
                    actionPromptType === "DEVOLVER" ? "#92400e" : "#991b1b",
                }}
              >
                {actionPromptType === "DEVOLVER"
                  ? "Devolución de Cuenta de Cobro: Indica qué es lo que pasa y cómo pasa"
                  : "Justificación formal de rechazo de la cuenta de cobro"}
              </h4>

                {selectedCuenta && mode === "OPERACIONES" && <DailyHistory<string>
                  section={"review:" + selectedCuenta.id + ":" + actionPromptType} label="Motivo de revisión"
                  title={selectedCuenta.numero_consecutivo + " · " + actionPromptType}
                  snapshot={motivoInput || null} disabled={isProcessingAction || selectedCuenta.estado === "PAGADA"}
                  hint="Solo recupera el texto. Revisa los adjuntos y confirma la decisión por separado."
                  recover={setMotivoInput} />}
              <div className="field-group" style={{ marginBottom: 10 }}>
                <label
                  className="field-label"
                  style={{
                    color:
                      actionPromptType === "DEVOLVER" ? "#92400e" : "#991b1b",
                  }}
                >
                  Explicación detallada de las inconsistencias u observaciones:
                </label>
                <textarea
                  rows={3}
                  className="input-clean"
                  style={{ width: "100%", background: "#fff" }}
                  placeholder={
                    actionPromptType === "DEVOLVER"
                      ? "Ej: Se devuelve la cuenta de cobro porque el acta de asistencia del 18 de marzo en Tenaris TuboCaribe carece de la firma y sello de recepción. Además, las horas reportadas (6h) deben conciliarse con la orden de servicio original (4h)."
                      : "Ej: Las actividades reportadas no cuentan con orden de despacho ni autorización de coordinación."
                  }
                  disabled={isProcessingAction}
                  value={motivoInput}
                  onChange={(e) => setMotivoInput(e.target.value)}
                  autoFocus
                />
              </div>

              {/* SUBIDA DE ARCHIVO DE SOPORTE DE DEVOLUCIÓN */}
              {actionPromptType === "DEVOLVER" && (
                <div className="field-group" style={{ marginBottom: 12 }}>
                  <label
                    className="field-label"
                    style={{ color: "#92400e" }}
                  >
                    Adjuntar archivo soporte de la observación (PDF / Imagen /
                    Reporte marcado):
                  </label>
                  <input
                    disabled={isProcessingAction}
                    type="file"
                    accept=".pdf,image/*,.xlsx,.docx"
                    className="input-clean"
                    style={{ background: "#fff" }}
                    onChange={(e) =>
                      setArchivoDevolucion(e.target.files?.[0] ?? null)
                    }
                  />
                  {archivoDevolucion && (
                    <small
                      style={{
                        display: "block",
                        marginTop: 4,
                        color: "#065f46",
                      }}
                    >
                      Archivo seleccionado: {archivoDevolucion.name} (
                      {(archivoDevolucion.size / 1024).toFixed(1)} KB)
                    </small>
                  )}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button
                  type="button"
                  className="action-btn-primary"
                  style={{
                    background:
                      actionPromptType === "DEVOLVER" ? "#d97706" : "#dc2626",
                  }}
                  disabled={!motivoInput.trim() || isProcessingAction || Boolean(refreshError)}
                  onClick={handleConfirmarDevolucionORechazo}
                >
                  {isProcessingAction
                    ? "Enviando..."
                    : actionPromptType === "DEVOLVER"
                      ? "Confirmar Devolución con Archivo al Facilitador"
                      : "Confirmar Rechazo"}
                </button>
                <button
                  type="button"
                  className="action-btn-outline"
                  disabled={isProcessingAction}
                  onClick={() => {
                    setActionPromptType(null);
                    setMotivoInput("");
                    setArchivoDevolucion(null);
                  }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* MODAL DE POLÍTICA DE RETENCIÓN Y PURGA DE ALMACENAMIENTO */}
          {isPurgaModalOpen && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(15, 23, 42, 0.65)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 9999,
                padding: 16,
              }}
            >
              <div
                className="surface-card"
                style={{
                  maxHeight: "calc(100dvh - 32px)",
                  overflowY: "auto",
                  boxSizing: "border-box",
                  maxWidth: 580,
                  width: "100%",
                  borderRadius: 16,
                  padding: 24,
                  background: "var(--bg-surface)",
                  boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <span
                      className="status-pill"
                      data-tone="warning"
                      style={{ fontSize: 11, marginBottom: 6 }}
                    >
                      GESTIÓN DE ALMACENAMIENTO
                    </span>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 17,
                        color: "var(--ink-primary)",
                      }}
                    >
                      Política de Retención y Purga de Soportes
                    </h3>
                  </div>
                  <button
                    type="button"
                    className="action-btn-outline"
                    disabled={isProcessingPurga}
                    onClick={() => setIsPurgaModalOpen(false)}
                  >
                    Cerrar
                  </button>
                </div>

                <p
                  style={{
                    fontSize: 12.5,
                    color: "var(--ink-muted)",
                    lineHeight: 1.5,
                    marginBottom: 16,
                  }}
                >
                  Solo se retiran referencias y adjuntos de cuentas pagadas que superen el plazo elegido.
                  Esto no elimina archivos del almacenamiento externo ni modifica el pago.
                </p>

                <div
                  style={{
                    padding: 12,
                    background: "rgba(16, 185, 129, 0.08)",
                    border: "1px solid var(--state-safe)",
                    borderRadius: 10,
                    marginBottom: 16,
                    fontSize: 12,
                    color: "#065f46",
                  }}
                >
                  <strong>Historial de hoy · Soportes</strong>
                  <p>Solo tú puedes recuperarlos hasta la medianoche de Colombia con este mismo perfil.</p>
                  {purgeMessage && <p role="status">{purgeMessage}</p>}
                  {removed.length === 0 && !purgeMessage && <p>Sin soportes retirados hoy.</p>}
                  <div style={{maxHeight:"28dvh",overflowY:"auto"}}>
                  {removed.map(copy => <p key={copy.id}>
                    {copy.number} · {historyTime.format(Date.parse(copy.at))}{" "}
                    <button className="action-btn-outline" type="button" disabled={isProcessingPurga}
                      onClick={() => void restoreSupports(copy)}>Recuperar soportes</button>
                  </p>)}
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      display: "block",
                      marginBottom: 8,
                      color: "var(--ink-secondary)",
                    }}
                  >
                    Periodo de Retención de Soportes:
                  </label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {[
                      { dias: 30, label: "30 Días" },
                      { dias: 60, label: "60 Días" },
                      { dias: 90, label: "90 Días (Recomendado)" },
                      { dias: 180, label: "180 Días" },
                    ].map((opt) => (
                      <button
                        disabled={isProcessingPurga}
                        key={opt.dias}
                        type="button"
                        className={`preset-pill ${diasRetencion === opt.dias ? "active" : ""}`}
                        style={{ fontSize: 12, padding: "6px 12px" }}
                        onClick={() => {
                          setDiasRetencion(opt.dias);
                          setPurgaResult(null);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {purgaResult && (
                  <div
                    style={{
                      padding: 14,
                      background: purgaResult.simulacion
                        ? "rgba(0, 51, 160, 0.06)"
                        : "rgba(16, 185, 129, 0.1)",
                      border: `1px solid ${purgaResult.simulacion ? "var(--sura-blue)" : "var(--state-safe)"}`,
                      borderRadius: 10,
                      marginBottom: 16,
                    }}
                  >
                    <div
                      style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}
                    >
                      {purgaResult.simulacion
                        ? "Resultado de la Simulación (Dry-Run):"
                        : "Purga Ejecutada con Éxito:"}
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        fontSize: 12,
                        color: "var(--ink-primary)",
                      }}
                    >
                      <li>
                        Cuentas identificadas:{" "}
                        <strong>{purgaResult.cuentas_afectadas}</strong>
                      </li>
                      <li>
                        Criterio: cuentas pagadas con más de{" "}
                        {diasRetencion} días.
                      </li>
                    </ul>
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    justifyContent: "flex-end",
                  }}
                >
                  <button
                    type="button"
                    className="action-btn-outline"
                    disabled={isProcessingPurga}
                    onClick={() => handleEjecutarPurga(true)}
                  >
                    {isProcessingPurga ? "Analizando..." : "Simular Purga"}
                  </button>
                  <button
                    type="button"
                    className="action-btn-primary"
                    style={{
                      background: "var(--state-warning)",
                      color: "#000",
                      fontWeight: 700,
                    }}
                    disabled={isProcessingPurga}
                    onClick={() => handleEjecutarPurga(false)}
                  >
                    {isProcessingPurga ? "Purgando..." : "Ejecutar Purga Ahora"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VISOR RÁPIDO INTERACTIVO (LIGHTBOX MODAL CON ZOOM Y ROTACIÓN) */}
          {previewSupport && (
            <div
              role="dialog"
              aria-modal="true"
              onClick={() => setPreviewSupport(null)}
              style={{
                position: "fixed",
                inset: 0,
                backgroundColor: "rgba(15, 23, 42, 0.8)",
                backdropFilter: "blur(6px)",
                zIndex: 2000,
                display: "flex",
                flexDirection: "column",
                padding: "20px",
                boxSizing: "border-box",
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  width: "100%",
                  maxWidth: "1150px",
                  height: "92vh",
                  margin: "auto",
                  background: "#1e293b",
                  color: "#f8fafc",
                  borderRadius: "12px",
                  overflow: "hidden",
                  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.6)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                }}
              >
                {/* Barra de herramientas superior */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 18px",
                    background: "#0f172a",
                    borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: "#fff",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          maxWidth: "460px",
                        }}
                      >
                        {previewSupport.nombre}
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          textTransform: "uppercase",
                          letterSpacing: "0.5px",
                        }}
                      >
                        {previewSupport.tipo === "PILA" ? "Seguridad social" : previewSupport.tipo}
                      </span>
                    </div>
                  </div>

                  {/* Controles de imagen (zoom, rotación) y apertura externa */}
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 10 }}
                  >
                    {!isPdfPreview(previewSupport) && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                          background: "rgba(255, 255, 255, 0.08)",
                          padding: "3px 8px",
                          borderRadius: "6px",
                        }}
                      >
                        <button
                          type="button"
                          title="Alejar (-)"
                          onClick={() =>
                            setPreviewSupport((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    zoom: Math.max(
                                      0.4,
                                      Number((prev.zoom - 0.2).toFixed(1)),
                                    ),
                                  }
                                : null,
                            )
                          }
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#fff",
                            cursor: "pointer",
                            fontSize: 14,
                            fontWeight: 700,
                            padding: "2px 6px",
                          }}
                        >
                          -
                        </button>
                        <span
                          style={{
                            fontSize: 11,
                            color: "#cbd5e1",
                            minWidth: "38px",
                            textAlign: "center",
                          }}
                        >
                          {Math.round(previewSupport.zoom * 100)}%
                        </span>
                        <button
                          type="button"
                          title="Acercar (+)"
                          onClick={() =>
                            setPreviewSupport((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    zoom: Math.min(
                                      3,
                                      Number((prev.zoom + 0.2).toFixed(1)),
                                    ),
                                  }
                                : null,
                            )
                          }
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#fff",
                            cursor: "pointer",
                            fontSize: 14,
                            fontWeight: 700,
                            padding: "2px 6px",
                          }}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          title="Rotar 90°"
                          onClick={() =>
                            setPreviewSupport((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    rotation: (prev.rotation + 90) % 360,
                                  }
                                : null,
                            )
                          }
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#38bdf8",
                            cursor: "pointer",
                            fontSize: 12,
                            marginLeft: 6,
                            padding: "2px 6px",
                          }}
                        >
                          Rotar 90°
                        </button>
                        <button
                          type="button"
                          title="Restablecer"
                          onClick={() =>
                            setPreviewSupport((prev) =>
                              prev ? { ...prev, zoom: 1, rotation: 0 } : null,
                            )
                          }
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#94a3b8",
                            cursor: "pointer",
                            fontSize: 11,
                            padding: "2px 6px",
                          }}
                        >
                          Reset
                        </button>
                      </div>
                    )}

                    <a
                      href={previewSupport.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir en pestaña nueva"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 12,
                        color: "#38bdf8",
                        textDecoration: "none",
                        padding: "5px 10px",
                        background: "rgba(56, 189, 248, 0.1)",
                        borderRadius: "6px",
                        border: "1px solid rgba(56, 189, 248, 0.25)",
                      }}
                    >
                      Abrir original ↗
                    </a>

                    <button
                      type="button"
                      onClick={() => setPreviewSupport(null)}
                      title="Cerrar (Esc)"
                      style={{
                        background: "rgba(239, 68, 68, 0.15)",
                        border: "1px solid rgba(239, 68, 68, 0.3)",
                        color: "#fca5a5",
                        cursor: "pointer",
                        borderRadius: "6px",
                        padding: "5px 10px",
                        fontSize: 14,
                        fontWeight: 700,
                        lineHeight: 1,
                      }}
                    >
                      Cerrar
                    </button>
                  </div>
                </div>

                {/* Área del visor interactivo */}
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#090d16",
                    overflow: "auto",
                    position: "relative",
                    padding: 10,
                  }}
                >
                  {isPdfPreview(previewSupport) ? (
                    <iframe
                      src={previewSupport.url}
                      title={previewSupport.nombre}
                      style={{
                        width: "100%",
                        height: "100%",
                        border: "none",
                        borderRadius: 6,
                        background: "#fff",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: "100%",
                        height: "100%",
                        overflow: "auto",
                      }}
                    >
                      <img
                        src={previewSupport.url}
                        alt={previewSupport.nombre}
                        style={{
                          transform: `scale(${previewSupport.zoom}) rotate(${previewSupport.rotation}deg)`,
                          transformOrigin: "center center",
                          transition: "transform 0.15s ease-out",
                          maxWidth: "95%",
                          maxHeight: "95%",
                          objectFit: "contain",
                          boxShadow: "0 10px 25px rgba(0, 0, 0, 0.5)",
                          borderRadius: 4,
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
