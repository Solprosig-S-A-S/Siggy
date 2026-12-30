import {ActivityFiles} from "../IntakeActivities";
import {ActivityMaterials,materialsOf,withMaterials} from "../ActivityMaterials";
import { ModalityField } from "../SavedOptions";
import { receiptSlot,visitEnd,visitSlot } from "../../services/visitSlot";
import { ArlSummary, arlNotes, type ArlReceipt } from "../ArlInbox";
import { getSupabaseClient } from "../../lib/supabase";
import { SavedInput } from "../SavedOptions";
import { DailyHistory } from "../DailyHistory";
import type { TechnicalReport } from "../../services/technicalWorkflowService";
import { canManageTechnical, technicalReportTeam, weeklyVisits } from "../../services/technicalWorkflowService";
import { useTechnicalDialog } from "./useTechnicalDialog";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import { TechnicalOperationalRecordEditor } from "./TechnicalOperationalRecordEditor";
import { TechnicalCompanies } from "./TechnicalCompanyEditor";
import type { TechnicalRecordValues, TechnicalRecordRows } from "../../../supabase/functions/_shared/technicalRecordData";
import { canReceiveTechnicalQuote, technicalQuotationSource } from "../../../supabase/functions/_shared/technicalQuotationSource.ts";
import React, { useEffect, useRef, useState } from "react";
import { CoordinateLocationPicker } from "../CoordinateLocationPicker";
import { formatCOPCurrency } from "../../lib/supabase";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { storeAndUploadFile } from "../../services/fileUploadService";
import { directFixedProject } from "../../../supabase/functions/_shared/technicalWorkflow";
import { technicalActivityDateRange, technicalMovementOrderId } from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalCore,
  TechnicalDirectoryPerson,
  TechnicalWorkspace,
  TechnicalAttachment,
  TechnicalQuotationEntry,
} from "../../services/technicalWorkflowService";
import { hasCoordinates, type MapLocation } from "../../../supabase/functions/_shared/location.ts";
import { buildTechnicalVisits } from "../../../supabase/functions/_shared/technicalScheduling.ts";
import type { TechnicalAssignment } from "../../services/technicalWorkflowService";
import { useTechnicalFormDraft } from "./forms/useTechnicalFormDraft";

import { fieldsFor, isSupportingField } from "./forms/formFields";
import { today, localDateTime } from "./forms/formModel";
import type { TechnicalFormKind } from "./forms/formModel";
import {
  defaultTemplateForDocumentType,
  GPS_FOR_005_DELAY_CAUSES,
} from "../../services/technicalOfficialFormats";
interface Props {
  kind: TechnicalFormKind;
  initial: Record<string, unknown>;
  data: TechnicalWorkspace | null;
  actor: TechnicalActor;
  people: TechnicalDirectoryPerson[];
  quotes: TechnicalQuotationEntry[];
  onSave: (command: TechnicalCommand) => Promise<void>;
  onCancel: () => void;
  draftScope?: string;
}
export function TechnicalRecordForm({
  kind,
  initial,
  data,
  actor,
  people,
  quotes,
  onSave,
  onCancel,
  draftScope,
}: Props) {
  const [item, setItem] = useState(() => {
    if (kind === "finance" && data && initial.assignmentId && !initial.orderId) {
      return { ...initial, orderId: technicalMovementOrderId(data, { assignmentId: String(initial.assignmentId) }) };
    }
    if (kind !== "document" || !["visit_record", "weekly_report"].includes(String(initial.type))) return initial;
    const existing = data?.documents.some((d) => d.id === initial.id);
    const execution = data?.executions.find((e) => e.id === initial.executionId);
    const assignment = data?.assignments.find((a) => a.id === (initial.assignmentId || execution?.assignmentId));
    const activity = data?.activities.find((a) => a.id === (assignment?.activityId || initial.activityId));
    return {
      ...initial,
      ...(!existing ? { summary: "", results: "", commitments: "" } : {}),
      recordData: initial.recordData || { clientRepresentative: data?.core.contactName || "", clientEmail: data?.core.contactEmail || "", ...(initial.type === "visit_record" ? { clientPosition: data?.core.contactPosition || "", clientPhone: data?.core.contactPhone || "", date: execution?.date || today(), duration: execution?.actualHours ?? "", place: assignment?.location?.label || "", topics: execution?.result || "" } : { monthYear: String(initial.period || "") }) },
      recordRows: initial.recordRows || (initial.type === "visit_record" && activity ? { services: [{ activityId: activity.id, description: activity.title, status: execution?.outcome || activity.status, owner: assignment?.personName || "", attendedBy: data?.core.contactName || "", observation: execution?.result || "" }] } : {}),
    };
  }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [uploading, setUploading] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState(""),
    [weekdays, setWeekdays] = useState<number[]>([]);
  const [companyPending, setCompanyPending] = useState(false);
  const showCompanies = kind === "create" && canManageTechnical(actor);
  const ref = useTechnicalDialog(() => {
      if (!busy && !uploading) onCancel();
    }),
    alive = useRef(true);
  const existing =
    kind === "details" ||
    Boolean(
      data &&
        [
          data.orders,
          data.periods,
          data.activities,
          data.assignments,
          data.executions,
          data.documents,
          data.issues,
          data.reports,
          data.finance,
        ].some((rows) => rows.some((row) => row.id === initial.id)),
    );
  const draftKey = `technical-form:${actor.id}:${actor.role}:${data?.core.id || "standalone"}:${kind}:${draftScope || (existing ? String(initial.id) : String((kind==="activity" ? initial.orderId : kind==="assignment" ? initial.facilitatorId ? [initial.activityId,initial.facilitatorId].join(":") : initial.activityId : null) || initial.quoteId || "new"))}`;
  const sourceFingerprint = JSON.stringify(existing ? initial : { ...initial, id: undefined });
  const draft = useTechnicalFormDraft(
    draftKey,
    {
      item,
      repeatUntil,
      weekdays,
      sourceFingerprint,
    },
    (value) => {
      setItem(value.item);
      setRepeatUntil(value.repeatUntil);
      setWeekdays(value.weekdays);
    },
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const set = (key: string, value: unknown) =>
    setItem(previous => {
      const next = { ...previous, [key]: value };
      if(kind==="assignment"&&!existing&&(key==="hours"||key==="start")){
        const endFor=(row:Record<string,unknown>)=>{
          const [day,clock]=localDateTime(row.start).split("T");
          const end=clock&&visitEnd(clock,Math.round(Number(row.hours)*60));
          return end?day+"T"+end:"";
        };
        if(!previous.end||localDateTime(previous.end)===endFor(previous))next.end=endFor(next);
      }
      if (kind === "finance" && data && key === "assignmentId" && value) {
        next.orderId = technicalMovementOrderId(data, { assignmentId: String(value) });
      }
      if (kind === "create" && key === "origin" && (previous.origin === "quotation" || value === "quotation")) {
        Object.assign(next, {
          quoteId: null, quoteReference: "", sourceTechnical: undefined, servicePayerId: undefined,
          company: "", companyNit: "", contactEmail: "", contactName: "", contactPhone: "", contactPosition: "", arl: "",
        });
      }
      if (kind === "document" && data && !existing && ["activityId", "executionId", "assignmentId"].includes(key)) {
        const execution = key === "executionId" ? data.executions.find(e => e.id === value) : undefined;
        const assignment = data.assignments.find(a => a.id === (execution?.assignmentId || (key === "assignmentId" ? value : null)));
        const activity = data.activities.find(a => a.id === (assignment?.activityId || (key === "activityId" ? value : null)));
        if (key === "assignmentId" || key === "activityId") next.executionId = null;
        if (key !== "activityId") next.assignmentId = assignment?.id || null;
        else next.assignmentId = null;
        next.coveredAssignmentIds = undefined;
        next.activityId = activity?.id || null;
        if (next.type === "visit_record") {
          const values = (next.recordData || {}) as TechnicalRecordValues;
          next.recordData = { ...values, ...(execution ? {date:execution.date, duration:execution.actualHours, topics:execution.result} : {}) };
          const rows = (next.recordRows || {}) as TechnicalRecordRows;
          if (activity && !rows.services?.some(r => r.activityId === activity.id)) {
            next.recordRows = {...rows,services:[...(rows.services || []),{activityId:activity.id, description:activity.action || activity.title,
              owner:assignment?.personName || "", attendedBy:data.core.contactName || "", observation:execution?.result || ""}]};
          }
        }
      }
      if (kind === "report" && data && ["from", "to"].includes(key)) {
        const team = technicalReportTeam(data, String(next.from), String(next.to));
        const contributors = (next.contributors || []) as TechnicalReport["contributors"];
        next.contributors = [...contributors.filter(c => c.submitted || team.some(p => p.facilitatorId === c.facilitatorId)),
          ...team.filter(p => !contributors.some(c => c.facilitatorId === p.facilitatorId)).map(p => ({ facilitatorId:p.facilitatorId, name:p.personName, text:"", submitted:false, authorId:null }))];
      }
      return next;
    });
  const operationalKind = kind === "document" && (item.type === "visit_record" || item.type === "weekly_report") ? item.type : kind === "report" ? "progress_report" : null;
  const fields = fieldsFor(kind, data, people)
    .filter(field => !showCompanies || !["company", "companyNit"].includes(field.key))
    .filter(f => f.key !== "netAmount" || item.type === "client_invoice" || item.type === "expense").filter((field) => !operationalKind || kind === "report" || !["summary", "results", "commitments", "templateName"].includes(field.key));
  const sourceOrder=kind==="assignment"?data?.activities.find(a=>a.id===item.activityId)?.orderId:
    kind==="activity"?item.orderId:null;
  const [sourceRow,setSourceRow]=useState<ArlReceipt>();
  const [sourceError,setSourceError]=useState(false);
  const projectId=data?.core.id;
  const internal=canManageTechnical(actor);
  useEffect(()=>{
    setSourceRow(undefined);
    setSourceError(false);
    if(!internal||technicalSimulation||!projectId||!sourceOrder)return;
    let active=true;
    getSupabaseClient()?.from("arl_intake").select("*").eq("project_id",projectId)
      .eq("order_id",String(sourceOrder)).eq("needs_review",false).maybeSingle()
      .then(({data:row,error})=>{if(active){setSourceError(!!error);setSourceRow(row??undefined);}});
    return ()=>{active=false;};
  },[internal,projectId,sourceOrder]);
  const source=internal&&sourceRow?.order_id===sourceOrder&&sourceRow?.project_id===projectId?sourceRow:undefined;
  const quoteId=data?.core.quoteId;
  useEffect(()=>{
    if(kind!=="assignment" || !internal || technicalSimulation || !projectId)return;
    let active=true;
    function suggest(slot:ReturnType<typeof visitSlot>){
      if(!slot || !active || slot.date<today())return;
      setItem(prev=>{
        if(prev.start || prev.end || prev.activityId!==item.activityId)return prev;
        const end=visitEnd(slot.time,Math.round(Number(prev.hours)*60));
        return {...prev,start:slot.date+"T"+slot.time,end:end?slot.date+"T"+end:""};
      });
    }
    if(source){
      const alreadyScheduled=data?.assignments.some(v=>v.status!=="cancelled" && v.start && v.id!==item.id &&
        data.activities.some(a=>a.id===v.activityId && a.orderId===sourceOrder));
      if(!alreadyScheduled)suggest(receiptSlot(source));
    }
    else if(quoteId&&!sourceOrder)getSupabaseClient()?.from("activity_scheduling_requests")
      .select("payload").eq("state","pending").eq("payload->>quoteId",quoteId).maybeSingle()
      .then(({data:request})=>suggest(visitSlot(request?.payload?.visitAt)));
    return ()=>{active=false;};
  },[projectId,internal,kind,source,sourceOrder,quoteId,item.activityId]);
  const executionAssignment = kind === "execution" ? data?.assignments.find(row => row.id === item.assignmentId) : undefined;
  const scheduledDate = localDateTime(executionAssignment?.start).slice(0, 10);
  const needsExecutionReason = kind === "execution" && (item.outcome !== "completed" ||
    (executionAssignment && (executionAssignment.hours !== item.actualHours || (scheduledDate && scheduledDate !== item.date))));
  const assigning=kind==="assignment"&&!existing;
  const assignedActivity=data?.activities.find(a=>a.id===item.activityId);
  const assignedPerson=people.find(p=>p.id===item.facilitatorId);
  const isDetail = (field: (typeof fields)[number]) => kind==="activity"&&!existing&&!!initial.orderId&&
    ["orderId","status","reason"].includes(field.key)&&item.status==="planned" ? true : assigning&&(
    (field.key==="activityId"&&!!assignedActivity&&!!initial.activityId)||
    (field.key==="status"&&item.status==="planned")||
    (field.key==="reason"&&item.status==="planned")) ? true : field.key === "justification" && kind === "execution"
    ? !needsExecutionReason && !initial.justification
    : isSupportingField(kind, field, item);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.ready || draft.candidate || busy || uploading || companyPending) return;
    if (showCompanies && !item.company) { setError("Selecciona la empresa usuaria."); return; }
    if (!technicalSimulation && kind==="activity" && !item.orderId && !data?.core.quoteId && !(data && (directFixedProject(data) || (existing && data.core.kind==="project" && data.core.origin==="provisional" && !initial.orderId)))) { setError("Elige la orden de esta actividad."); return; }
    draft.beginSubmit();
    setBusy(true);
    setError("");
    try {
      const next = { ...item };
      if (kind === "finance" && next.type !== "client_invoice" && next.type !== "expense") delete next.netAmount;
      if (kind === "assignment") {
        const person = people.find(
          (person) => person.id === next.facilitatorId,
        );
        if (person) {
          next.personName = person.name;
          next.userId = person.userId || null;
        }
        for (const key of ["start", "end"])
          if (next[key] && !String(next[key]).match(/(Z|[+-]\d{2}:\d{2})$/))
            next[key] = `${next[key]}:00-05:00`;
      }
      if (kind === "document") {
        if (next.type === "arl_attachment" && next.arlFormat) {
          next.templateName = String(next.templateName || next.arlFormat);
          next.attachments = (next.attachments as TechnicalAttachment[]).filter(f => !f.url.startsWith("/_siggy/files/official/"));
        }
        if (next.executionId) {
          const execution = data?.executions.find(
            (row) => row.id === next.executionId,
          );
          if (execution) next.assignmentId = execution.assignmentId;
        }
        if (next.assignmentId) {
          const assignment = data?.assignments.find(
            (row) => row.id === next.assignmentId,
          );
          if (assignment) next.activityId = assignment.activityId;
        }
      }
      if (kind === "create" || kind === "details")
        await onSave({
          type: kind === "create" ? "create" : "details",
          core: next as unknown as TechnicalCore,
        });
      else if (kind === "assignment" && repeatUntil)
        await onSave({
          type: "visits",
          items: buildTechnicalVisits(
            next as unknown as TechnicalAssignment,
            repeatUntil,
            weekdays,
          ),
        });
      else
        await onSave({ type: kind, item: next } as unknown as TechnicalCommand);
      await draft.saved();
    } catch (error) {
      draft.failed();
      if (alive.current)
        setError(
          error instanceof Error ? error.message : "No se pudo guardar.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const attach = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    setUploading(true);
    setError("");
    try {
      const additions: TechnicalAttachment[] = [];
      for (const file of files) {
        if (file.size > 20 * 1024 * 1024)
          throw new Error("Cada archivo admite hasta 20 MB.");
        const saved = await storeAndUploadFile(
          "auditoria-operaciones",
          `technical/${data?.core.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w. -]/g, "_")}`,
          file,
        );
        additions.push({ name: file.name, url: saved.url });
      }
      if (alive.current)
        setItem((previous) => ({
          ...previous,
          attachments: [
            ...((previous.attachments as TechnicalAttachment[]) || []),
            ...additions,
          ],
        }));
    } catch (error) {
      if (alive.current)
        setError(
          error instanceof Error
            ? error.message
            : "No se pudieron conservar los archivos.",
        );
    } finally {
      if (alive.current) setUploading(false);
    }
  };
  const activityDates = kind === "activity" && data && item.status !== "cancelled"
    ? technicalActivityDateRange(data, String(item.month || ""), String(item.orderId || ""))
    : undefined;
  const cancellingMovement = kind === "finance" && item.status === "cancelled";
  const linkedOrder = kind === "finance" && item.assignmentId && data
    ? data.orders.find(order => order.id === item.orderId) : undefined;
  const renderField = (field: (typeof fields)[number]) => {
    if (field.key==="kind" && (kind==="create" || kind==="details")) {
      return <ModalityField key={field.key} kind={item.kind==="single"?"single":"project"}
        name={typeof item.modality==="string"?item.modality:undefined}
        change={(next,label)=>setItem(previous=>({...previous,kind:next,modality:label}))}/>;
    }
    const amount = kind === "finance" && field.key === "amount" && !cancellingMovement;
    const scheduled = field.key === "scheduledDate" && activityDates;
    const value = item[field.key],
      name = `technical-${field.key}`,
      required = Boolean(field.required || amount ||
          (kind === "execution" && field.key === "result" && item.outcome !== "cancelled") ||
          (field.key === "justification" && needsExecutionReason) ||
          (field.key === "reason" && !isDetail(field)) ||
          (kind === "issue" && field.key === "resolution" && item.status === "closed") ||
        (field.type === "select" && !field.nullable && !["directorId", "category"].includes(field.key)) ||
        ((kind === "create" || kind === "details") && field.key === "arl" && item.origin === "arl") ||
        (kind === "document" && field.key === "activityId" && actor.role === "facilitador_externo") ||
        (kind === "order" && field.key === "authorizedHours" && item.status === "active" && data?.orders.some(order => order.id === item.id && order.status === "provisional")) ||
        (kind === "assignment" && field.key === "hours") ||
        (kind === "finance" && field.key === "assignmentId" && item.type === "consultant_payment" && item.status !== "cancelled")),
      disabled = (!technicalSimulation && existing && ((kind==="activity" && field.key==="orderId") || (kind==="assignment" && field.key==="activityId"))) || (cancellingMovement && !["status", "notes"].includes(field.key)) ||
        (kind === "finance" && field.key === "orderId" && Boolean(item.assignmentId)) ||
        (kind === "report" && existing && ["from", "to"].includes(field.key) &&
        (item.contributors as TechnicalReport["contributors"]).some(person => person.submitted)) ||
        (kind === "document" && field.key === "type" && existing) || (
        kind === "period" &&
        field.key === "approved" &&
        !["gerencia_general", "admin_operaciones"].includes(
          actor.role,
        ));
    if(kind==="activity"&&field.key==="requiredFiles"){
      return <div className="technical-field-wide" key={field.key}>
        <ActivityFiles value={String(value??"")} disabled={disabled} onChange={next=>set(field.key,next)}/>
      </div>;
    }
    if(kind==="activity"&&field.key==="description"){
      const description=String(value??"");
      const {text,materials}=materialsOf(description);
      return <div key={field.key} className="technical-field-wide">
        <label htmlFor={name}>{field.label}
          <textarea id={name} rows={3} disabled={disabled} value={text}
            maxLength={Math.max(0,10000-description.length+text.length)}
            onChange={e=>set(field.key,withMaterials(e.target.value,materials))}/>
        </label>
        <ActivityMaterials value={description} disabled={disabled} limit={10000}
          onChange={next=>set(field.key,next)}/>
      </div>;
    }
    return (
      <label
        key={field.key}
        htmlFor={name}
        className={
          field.type === "textarea" ? "technical-field-wide" : ""
        }
      >
        <span>{field.label}{required && <TechnicalRequiredMark />}</span>
        {field.type === "select" ? (
          <select
            id={name}
            value={String(value ?? "")}
            required={required}
            disabled={disabled}
            onChange={(event) => {
              const nextVal =
                event.target.value || (field.nullable ? null : "");
              if (kind === "assignment" && field.key === "facilitatorId") {
                const nextPerson = people.find(
                  (person) => person.id === nextVal,
                );
                setItem((previous) => {
                  return {
                    ...previous,
                    facilitatorId: nextVal,
                    personName: nextPerson?.name || "",
                    userId: nextPerson?.userId || null,
                    hourlyPay: nextPerson?.hourlyRate ?? null,
                    travelEstimate: null,
                  };
                });
                return;
              }
              if (kind === "document" && field.key === "type") {
                const nextCode = defaultTemplateForDocumentType(
                  String(nextVal || "visit_record"),
                );
                setItem((previous) => ({
                  ...previous,
                  type: nextVal,
                  coveredAssignmentIds: undefined,
                  arlFormat: undefined,
                  attachments: (previous.attachments as TechnicalAttachment[]).filter(f => !f.url.startsWith("/_siggy/files/official/")),
                  templateName: nextCode,
                  officialTemplatePending: false,
                  recordData: nextVal === "visit_record" || nextVal === "weekly_report" ? {} : undefined,
                  recordRows: nextVal === "visit_record" || nextVal === "weekly_report" ? {} : undefined,
                }));
                return;
              }
              set(field.key, nextVal);
            }}
          >
            <option value="">
              {kind==="activity" && field.key==="orderId" && !technicalSimulation ? (data?.core.quoteId ? "Orden de cotización · "+data.core.quoteReference : data && (directFixedProject(data) || (existing && !initial.orderId && data.core.kind==="project")) ? "Proyecto fijo · sin orden" : "Seleccionar orden") : field.nullable ? "Sin relacionar" : "Seleccionar"}
            </option>
            {field.options
              ?.filter(
                (option) =>
                  !(kind === "finance" && field.key === "status" && !existing && option.value === "cancelled") &&
                  !(kind === "document" && field.key === "type" && !existing && option.value === "final_report") &&
                  !(
                    field.key === "parentId" &&
                    option.value === item.id
                  ),
              )
              .map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))}
          </select>
        ) : field.type === "textarea" ? (
          <textarea
            id={name}
            rows={3}
            maxLength={10000}
            required={required}
            value={String(value ?? "")}
            onChange={(event) => set(field.key, event.target.value)}
          />
        ) : field.type === "checkbox" ? (
          <input
            id={name}
            type="checkbox"
            checked={Boolean(value)}
            disabled={disabled}
            onChange={(event) => set(field.key, event.target.checked)}
          />
        ) : field.key === "serviceType" || field.key === "arl" ? (
          <SavedInput catalog={field.key === "arl" ? "agreement" : "service-type"}
            id={name} disabled={disabled} required={required} maxLength={field.key === "arl" ? 150 : 200}
            value={String(value ?? "")} onChange={event => set(field.key, event.target.value)} />
        ) : (
          <input
            id={name}
            type={field.type || "text"}
            disabled={disabled}
            list={field.key === "owner" ? "technical-people-datalist" : undefined}
            placeholder={field.key === "owner" ? "Selecciona un facilitador o escribe un nombre…" : undefined}
            required={required}
            maxLength={
              field.type === "email"
                ? 254
                : field.type
                  ? undefined
                  : 200
            }
            min={
              scheduled ? scheduled.start : amount ? 0.01 : field.type === "number"
                ? 0
                : kind === "assignment" &&
                    field.type === "datetime-local" &&
                    value !== initial[field.key]
                  ? `${today()}T00:00`
                  : kind === "assignment" &&
                      field.type === "datetime-local" &&
                      !initial[field.key]
                    ? `${today()}T00:00`
                    : undefined
            }
            max={scheduled ? scheduled.end : field.key === "reportedProgress" ? 100 : undefined}
            step={field.type === "number" ? "any" : undefined}
            value={
              field.type === "datetime-local"
                ? localDateTime(value)
                : String(value ?? "")
            }
            onChange={(event) =>
              set(
                field.key,
                field.type === "number"
                  ? event.target.value === ""
                    ? field.nullable
                      ? null
                      : 0
                    : Number(event.target.value)
                  : event.target.value,
              )
            }
          />
        )}{" "}
        {field.key === "owner" && (
          <datalist id="technical-people-datalist">
            {Array.from(
              new Set([
                ...people.filter((p) => p.active).map((p) => p.name),
                ...(data?.assignments || []).map((a) => a.personName).filter(Boolean),
                ...(data?.core.contactName ? [data.core.contactName] : []),
              ]),
            ).map((personName) => (
              <option key={personName} value={personName} />
            ))}
          </datalist>
        )}
        {field.hint && <small>{field.hint}</small>}
        {field.key === "assignmentId" && kind === "finance" && Boolean(item.assignmentId) && (
          <small>{linkedOrder ? "Orden del movimiento · " + linkedOrder.reference : "Movimiento del proyecto sin orden"}</small>
        )}
        {field.key === "status" && cancellingMovement && (
          <small>La anulación conserva los datos originales del movimiento. Puedes añadir el motivo en observaciones.</small>
        )}
      </label>
    );
  };
  return (
    <div
      className="technical-form-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && !uploading)
          onCancel();
      }}
    >
      <div
        className="technical-form" data-intake={kind === "create" || undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby="technical-form-title"
        ref={ref}
      >
        <header>
          <div>
            <small>Línea B · Registro operativo</small>
            <h3 id="technical-form-title">
              {
                {
                  create: "Crear proyecto o servicio",
                  details: "Datos y alcance",
                  order: "Orden de servicio",
                  period: "Presupuesto mensual",
                  activity: "Actividad",
                  assignment: "Asignar facilitador",
                  execution: "Registrar ejecución real",
                  document: "Servicio o seguimiento del proyecto",
                  issue: "Compromiso, riesgo u observación",
                  report: "Avance del proyecto",
                  finance: "Movimiento económico",
                }[kind]
              }
            </h3>
          </div>
          <button
            type="button"
            disabled={busy || uploading}
            onClick={onCancel}
            aria-label="Cerrar formulario"
          >
            ×
          </button>
        </header>
        <form onSubmit={submit} onChange={()=>{if(error)setError("")}} onInvalidCapture={(event) => {
          let details = (event.target as HTMLElement).closest("details");
          while (details) {
            details.open = true;
            details = details.parentElement?.closest("details") ?? null;
          }
        }}>
          {sourceError&&<p role="alert">No se pudo consultar la orden ARL. Verifica los datos antes de asignar.</p>}
          {assigning&&assignedActivity&&<div className="ia-overview"><small>{data?.core.company}</small><strong>{assignedActivity.title}</strong></div>}
          {source&&<details className="ia-options">
            <summary>Ver orden completa · {source.reference}</summary>
            <ArlSummary row={source} readOnly/>
            {kind==="assignment"&&arlNotes(source)&&!String(item.notes||"").includes(arlNotes(source))&&
              <button type="button" onClick={()=>set("notes",[item.notes,arlNotes(source)].filter(Boolean).join("\n"))}>Añadir indicaciones de la orden</button>}
          </details>}
          <div className="technical-form-draft" role="status">
            <p>{draft.message}</p>
            <DailyHistory section={draftKey} label="Formulario técnico"
              title={String(item.title || item.reference || item.company || "Registro técnico")}
              disabled={!draft.ready || !!draft.candidate || busy || uploading}
              snapshot={draft.ready && !draft.candidate ? {item,repeatUntil,weekdays,sourceFingerprint} : null}
              hint="Abre la información como borrador del mismo formulario. Revisa los soportes y los datos antes de guardar."
              recover={copy => {
                if (copy.sourceFingerprint !== sourceFingerprint) throw new Error("El registro de origen cambió. Revisa la versión actual.");
                setItem({...copy.item,id:initial.id});
                setRepeatUntil(copy.repeatUntil); setWeekdays(copy.weekdays);
              }} />
            {draft.candidate && (
              <>
                {draft.choices.length > 1 && (
                  <label>
                    Elegir borrador
                    <select
                      value={draft.candidateKey}
                      disabled={draft.discarding}
                      onChange={(event) => draft.choose(event.target.value)}
                    >
                      {draft.choices.map((row, index) => (
                        <option key={row.key} value={row.key}>
                          {index + 1}.{" "}
                          {new Date(row.value.savedAt).toLocaleString("es-CO", {
                            timeZone: "America/Bogota",
                          })}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  Conservado:{" "}
                  {new Date(draft.candidate.savedAt).toLocaleString("es-CO", {
                    timeZone: "America/Bogota",
                  })}
                  .
                  {draft.sourceChanged
                    ? " El registro de origen cambió; revisa el contenido antes de guardarlo."
                    : ""}
                </p>
                <div className="technical-actions">
                  <button type="button" disabled={draft.discarding} onClick={draft.restore}>
                    Recuperar mi borrador
                  </button>
                  <button type="button" disabled={draft.discarding} onClick={() => void draft.discard()}>
                    {draft.discarding ? "Conservando copia…" : "Descartar borrador anterior"}
                  </button>
                </div>
              </>
            )}
          </div>
          <fieldset
            className="technical-form-fields"
            disabled={!draft.ready || Boolean(draft.candidate) || busy || uploading}
          >
            {kind === "issue" && !data && (
              <label className="technical-field-wide">
                Empresa relacionada (opcional)
                <input
                  maxLength={200}
                  value={String(item.company || "")}
                  onChange={(event) => set("company", event.target.value)}
                />
                <small>
                  Este seguimiento se registra sin crear un proyecto.
                </small>
              </label>
            )}
            {kind === "create" && item.origin === "quotation" && (
              <label className="technical-field-wide">
                <span>Cotización técnica aprobada<TechnicalRequiredMark /></span>
                <select
                  required
                  value={String(item.quoteId || "")}
                  onChange={(event) => {
                    const quote = quotes.find(
                      (row) => row.id === event.target.value,
                    );
                    if (!quote) {
                      set("origin", "quotation");
                      return;
                    }
                    const source = technicalQuotationSource(
                      quote.propuesta_tecnica_payload,
                      quote.duracion_horas,
                      quote.activity_location,
                      quote.subtotal_operativo,
                      quote.matriz_operativa,
                    );
                    setItem((previous) => ({
                      ...previous,
                      sourceTechnical: source,
                      ...(technicalSimulation ? { kind: quote.propuesta_tecnica_payload.modalidad_simulada === "single" ? "single" : "project" } : {}),
                      quoteId: quote.id,
                      servicePayerId: undefined,
                      quoteReference: quote.codigo_consecutivo,
                      company: quote.empresa_nombre,
                      companyNit: quote.empresa_nit,
                      contactEmail: quote.contacto_email,
                      contactName: "",
                      contactPosition: "",
                      contactPhone: "",
                      title: source.title || quote.tematica,
                      scope: [source.objective, source.methodology]
                        .filter(Boolean)
                        .join("\n\n"),
                      arl: quote.nombre_arl || "",
                    }));
                  }}
                >
                  <option value="">Seleccionar cotización aprobada</option>
                  {quotes
                    .filter(canReceiveTechnicalQuote)
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.codigo_consecutivo} · {row.empresa_nombre}
                      </option>
                    ))}
                </select>
                <small>
                  El expediente recibe el alcance, los entregables y el recurso operativo registrado en la cotización aprobada.
                </small>
              </label>
            )}
            {showCompanies && (item.origin !== "quotation" || Boolean(item.quoteId)) && (
              <TechnicalCompanies key={String(item.quoteId || "direct")} item={item} setItem={setItem}
                disabled={busy || uploading} setPending={setCompanyPending} />
            )}
            {fields.filter(field => !isDetail(field)).map(renderField)}
            {assigning&&assignedActivity?.requiredFiles&&<div className="technical-field-wide" style={{whiteSpace:"pre-line"}}>
              <strong>Archivos por persona</strong>{"\n"}{assignedActivity.requiredFiles}
            </div>}
            {fields.some(isDetail) && (
              <details className="technical-field-wide technical-form-details">
                <summary>{assigning?"Actividad, documentos e indicaciones":kind==="activity"?"Orden, descripción y entregables":"Datos adicionales"}</summary>
                <div className="technical-form-fields">
                  {fields.filter(isDetail).map(renderField)}
                </div>
              </details>
            )}
            {operationalKind && <TechnicalOperationalRecordEditor kind={operationalKind} data={data}
              values={(item[kind === "report" ? "reportData" : "recordData"] || {}) as TechnicalRecordValues}
              rows={(item[kind === "report" ? "reportRows" : "recordRows"] || {}) as TechnicalRecordRows}
              onValues={(value) => set(kind === "report" ? "reportData" : "recordData", value)}
              onRows={(value) => set(kind === "report" ? "reportRows" : "recordRows", value)} />}
            {kind === "document" && item.type === "weekly_report" && data && Boolean(item.assignmentId) && <fieldset className="technical-field-wide"><legend>Visitas incluidas en este reporte semanal</legend>
              {weeklyVisits(data, String(item.assignmentId)).map(v => <label key={v.id} className="technical-check"><input type="checkbox"
                checked={v.id === item.assignmentId || ((item.coveredAssignmentIds || []) as string[]).includes(v.id)} disabled={v.id === item.assignmentId}
                onChange={e => { const ids = (item.coveredAssignmentIds || []) as string[]; set("coveredAssignmentIds", e.target.checked ? [...ids,v.id] : ids.filter(id => id !== v.id)); }} />
                {localDateTime(v.start).slice(0,10)} · {data.activities.find(a => a.id === v.activityId)?.title}</label>)}
              </fieldset>}
            {kind === "document" && item.type === "arl_attachment" && <label>Formato de la aseguradora
              <SavedInput catalog="insurer-format" maxLength={200} value={String(item.arlFormat || "")}
                options={["Acta SURA", "Formato Colmena", "Informe tipo A", "Informe tipo B", "AT28", "Otro formato ARL"]}
                onChange={e => setItem(prev => ({ ...prev, arlFormat: e.target.value, templateName: e.target.value || prev.templateName }))} />
            </label>}
            {operationalKind && kind === "document" && Boolean(item.summary || item.results || item.commitments) && <details className="technical-field-wide"><summary>Contenido anterior conservado</summary>{["summary", "results", "commitments"].map((key) => <label key={key}>{key === "summary" ? "Resumen anterior" : key === "results" ? "Resultados anteriores" : "Compromisos anteriores"}<textarea value={String(item[key] || "")} onChange={(e) => set(key, e.target.value)} /></label>)}</details>}
            {kind === "order" && (
              <div className="technical-field-wide technical-notice">
                <strong>Cálculo económico de la orden:</strong>{" "}
                Valor total autorizado:{" "}
                {item.authorizedHours != null &&
                item.authorizedHourlyValue != null
                  ? formatCOPCurrency(
                      Number(item.authorizedHours) *
                        Number(item.authorizedHourlyValue),
                    )
                  : "Pendiente"}
                {" · "}
                Tope máximo de consultoría:{" "}
                {item.authorizedHours != null && item.paymentCeiling != null
                  ? formatCOPCurrency(
                      Number(item.authorizedHours) * Number(item.paymentCeiling),
                    )
                  : "Sin tope definido"}
              </div>
            )}
            {kind === "assignment" && (
              <div className="technical-field-wide technical-notice">
                {(() => {
                  const selectedPerson = people.find(
                    (person) => person.id === item.facilitatorId,
                  );
                  const selectedActivity = data?.activities.find(
                    (act) => act.id === item.activityId,
                  );
                  const relatedOrder = data?.orders.find(
                    (ord) => ord.id === selectedActivity?.orderId,
                  );
                  const hours = Number(item.hours || 0);
                  const payRate =
                    item.hourlyPay === null || item.hourlyPay === ""
                      ? null
                      : Number(item.hourlyPay);
                  const totalPay = payRate === null ? null : hours * payRate;
                  const exceedsCeiling =
                    relatedOrder?.paymentCeiling != null &&
                    payRate !== null &&
                    payRate > relatedOrder.paymentCeiling;
                  return (
                    <>
                      Total para {selectedPerson?.name||"el facilitador"} · <strong>
                        {totalPay===null?"Tarifa pendiente":formatCOPCurrency(totalPay+Number(item.travelEstimate||0))}
                      </strong>
                      {relatedOrder?.paymentCeiling!=null&&<small> · Tope por hora {formatCOPCurrency(relatedOrder.paymentCeiling)}</small>}
                      {exceedsCeiling && (
                        <span>
                          {" "}
                          (Supera el máximo de pago por hora de la orden.)
                        </span>
                      )}

                    </>
                  );
                })()}
              </div>
            )}
            {kind === "assignment" && (
              <div className="technical-field-wide">
                <label>Transporte estimado (COP)
                  <input type="number" min={0} step={1} max={1e12} placeholder="Por definir" value={String(item.travelEstimate??"")}
                    onChange={e=>set("travelEstimate",e.target.value===""?null:Number(e.target.value))}/>
                  <small>El encargado autoriza el transporte para el cobro.</small>
                </label>
                <details className="technical-form-details" open={!!item.start&&!hasCoordinates(item.location)||undefined}>
                  <summary>Ubicación · {(item.location as MapLocation|null)?.label||"Elegir en el mapa"}</summary>
                <CoordinateLocationPicker focusCartagena
                  value={item.location as MapLocation | null}
                  onChange={(point) => set("location", point)}
                />
                </details>
                {!data?.assignments.some((row) => row.id === item.id) && (
                  <details className="technical-form-details">
                    <summary>Repetir visita{repeatUntil?" hasta "+repeatUntil:""}</summary>
                    <label>
                      Repetir hasta
                      <input
                        type="date"
                        value={repeatUntil}
                        onChange={(event) => setRepeatUntil(event.target.value)}
                      />
                    </label>
                    <p>
                      Elige días y horario. Se guardan visitas individuales y se
                      verifica el total de horas antes de confirmar todo el
                      grupo.
                    </p>
                    <div className="technical-actions">
                      {[
                        [1, "Lun"],
                        [2, "Mar"],
                        [3, "Mié"],
                        [4, "Jue"],
                        [5, "Vie"],
                        [6, "Sáb"],
                        [0, "Dom"],
                      ].map(([day, label]) => (
                        <label key={day} className="technical-check">
                          <input
                            type="checkbox"
                            checked={weekdays.includes(Number(day))}
                            onChange={(event) =>
                              setWeekdays((previous) =>
                                event.target.checked
                                  ? [...previous, Number(day)]
                                  : previous.filter((value) => value !== day),
                              )
                            }
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </details>
                )}
                {assigning&&item.status==="planned"&&<small role="status">
                  {!assignedPerson?.userId?"Elige una persona con cuenta vinculada para enviar la visita a su calendario.":!item.start||!item.end?"Sin horario completo quedará pendiente de agendar.":!hasCoordinates(item.location)?"Marca el lugar en el mapa para agendar.":"Se enviará al calendario de "+assignedPerson.name+" al sincronizar."}
                </small>}
              </div>
            )}
            {kind === "document" && (
              <div className="technical-field-wide">
                <label>
                  Archivos reales
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xlsx,.xls,.jpg,.jpeg,.png,.webp"
                    disabled={uploading}
                    onChange={(event) => void attach(event)}
                  />
                </label>
                <small>
                  {uploading
                    ? "Conservando archivos…"
                    : "Los archivos locales se distinguen de los ya sincronizados en línea."}
                </small>
                {((item.attachments as TechnicalAttachment[]) || []).map(
                  (file, index) => (
                    <div
                      key={`${file.url}-${index}`}
                      className="technical-file"
                    >
                      <span>{file.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          set(
                            "attachments",
                            (item.attachments as TechnicalAttachment[]).filter(
                              (_, i) => i !== index,
                            ),
                          )
                        }
                      >
                        Quitar del documento
                      </button>
                    </div>
                  ),
                )}
              </div>
            )}
            {(kind === "issue" || kind === "report") && (
              <div className="technical-field-wide technical-notice">
                <small style={{ display: "block", marginBottom: 6 }}>
                  Causas de atraso / puntos críticos tipificados en GPS-FOR-005
                  (clic para añadir):
                </small>
                <div className="technical-actions" style={{ flexWrap: "wrap" }}>
                  {GPS_FOR_005_DELAY_CAUSES.map((cause) => (
                    <button
                      key={cause}
                      type="button"
                      onClick={() => {
                        if (kind === "issue") {
                          set(
                            "description",
                            [
                              String(item.description || "").trim(),
                              `Causa tipificada (GPS-FOR-005): ${cause}.`,
                            ]
                              .filter(Boolean)
                              .join("\n"),
                          );
                        } else {
                          set(
                            "obstacles",
                            [
                              String(item.obstacles || "").trim(),
                              `• [${cause}]: `,
                            ]
                              .filter(Boolean)
                              .join("\n"),
                          );
                        }
                      }}
                    >
                      + {cause}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {kind === "report" && (
              <fieldset className="technical-field-wide">
                <legend>Aportantes de este corte</legend>
                <p>
                  Un integrante: avance bimestral; varios: mensual. Confirma el
                  corte aplicable. No se finalizará hasta recibir los aportes
                  seleccionados.
                </p>
                {Array.from(
                  new Map(
                    (data?.assignments || []).map((person) => [
                      person.facilitatorId,
                      person,
                    ]),
                  ).values(),
                ).map((person) => {
                  const contributors = item.contributors as Array<{
                    facilitatorId: string;
                    name: string;
                    text: string;
                    submitted: boolean;
                    authorId: string | null;
                  }>;
                  return (
                    <label
                      key={person.facilitatorId}
                      className="technical-check"
                    >
                      <input
                        type="checkbox"
                        disabled={Boolean(data && technicalReportTeam(data, String(item.from), String(item.to)).some(p => p.facilitatorId === person.facilitatorId))}
                        checked={contributors.some(
                          (row) => row.facilitatorId === person.facilitatorId,
                        )}
                        onChange={(event) =>
                          set(
                            "contributors",
                            event.target.checked
                              ? [
                                  ...contributors,
                                  {
                                    facilitatorId: person.facilitatorId,
                                    name: person.personName,
                                    text: "",
                                    submitted: false,
                                    authorId: null,
                                  },
                                ]
                              : contributors.filter(
                                  (row) =>
                                    row.facilitatorId !== person.facilitatorId,
                                ),
                          )
                        }
                      />
                      {person.personName}
                    </label>
                  );
                })}
              </fieldset>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="technical-error">
              {error}
            </p>
          )}
          <footer>
            <button
              type="button"
              disabled={busy || uploading}
              onClick={onCancel}
            >
              Cerrar y conservar borrador
            </button>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={
                busy || uploading || companyPending || !draft.ready || Boolean(draft.candidate)
              }
            >
              {busy ? "Guardando…" : assigning&&item.status==="planned" ? item.start&&item.end&&assignedPerson?.userId?"Asignar y agendar":"Guardar asignación" : "Guardar registro"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
