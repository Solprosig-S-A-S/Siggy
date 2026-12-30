import { ModalityField, SavedInput, companyKinds } from "./SavedOptions";
import {splitContact} from "../services/orderParts";
import type {ArlReceipt} from "./ArlInbox";
import { CompanyPair } from "./CompanyPair";
import React, { useEffect, useState } from "react";
import { DailyHistory } from "./DailyHistory";
import { getSupabaseClient } from "../lib/supabase";
import { practiceServices, technicalSimulation } from "../lib/technicalSimulationMode";
import { captureAccountGuard } from "../lib/accountStorage";
import type { CotizacionGuardadaRecord } from "../types/enterprise";
import type { TechnicalCore } from "../services/technicalWorkflowService";
import { roundServiceAmount as round, servicePercentage, teamAllocation } from "../services/serviceAmounts";
import "./ServiceSheet.css";
import { SheetDialog } from "./SheetDialog";

export type Company = {
  id: string;
  name: string;
  nit: string;
  email: string;
  kind: string;
  approved: boolean;
  sent: boolean;
  details?: CompanyDetails;
};
export const companyDetailFields = [
  ["municipality", "Municipio", 100],
  ["address", "Dirección", 255],
  ["contactName", "Nombre del contacto", 150],
  ["contactPosition", "Cargo del contacto", 150],
  ["contactPhone", "Teléfono del contacto", 50],
  ["billingEmail", "Correo de facturación", 150],
] as const;
export type CompanyDetails = Partial<Record<(typeof companyDetailFields)[number][0], string>>;
export type CompanyInput = Pick<Company, "name" | "nit" | "email" | "kind"> & CompanyDetails;
export function normalizeCompanyNit(value: string) {
  return value.replace(/\D/g, "");
}
export type Brief = {
  total?:number; net?:number;
  payer: string;
  beneficiary: string;
  kind: "project" | "single";
  modality?: string | null;
  service_type: string;
  description: string;
  hours: number;
  resource: number;
  base?: number;
  vat?: number;
  withholding_pct?: number;
};
type Scope = Pick<Brief, "payer" | "beneficiary" | "service_type" | "kind" | "modality" | "description"> & {
  revision: number;
};
export const serviceTypes = ["Auditoría", "Capacitación", "Formación", "Diagnóstico", "Consultoría"];
export const money = (value: number) =>
  value.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 });
const bucket = "service-company-files";
function client() {
  const db = getSupabaseClient();
  if (!db) throw new Error("Conéctate a SIGGY para consultar las empresas.");
  return db;
}
async function rpc<T>(name: string, args = {}): Promise<T> {
  const guard = captureAccountGuard();
  if (technicalSimulation) {
    const result = await practiceServices().serviceOperation(name, args);
    guard();
    return result as T;
  }
  const { data, error } = await client().rpc(name, args);
  guard();
  if (error)
    throw new Error(
      error.code === "PGRST202"
        ? "El directorio de servicios está pendiente de activación en el servidor."
        : error.message,
    );
  return data;
}
export async function companies() {
  if (technicalSimulation) return rpc<Company[]>("service_companies");
  const rows: Company[] = [];
  const guard = captureAccountGuard();
  for (let start = 0; ; start += 500) {
    const { data, error } = await client()
      .rpc("service_companies")
      .range(start, start + 499);
    guard();
    if (error)
      throw new Error(
        error.code === "PGRST202"
          ? "El directorio está pendiente de activación en el servidor."
          : error.message,
      );
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
export const getBrief = (code: string, workspace?: string) =>
  rpc<Brief | null>("get_service_brief", { p_code: code, p_workspace: workspace || null });
export const getCompanyDetails = (id: string) =>
  rpc<CompanyDetails>("technical_company_details", { p_id: id });
export const saveCompanyDetails = (id: string | null, fields: CompanyInput) =>
  rpc<Company>("save_technical_company", { p_id: id, p_fields: fields });

export function Documents({ company }: { company: Company }) {
  const [files, setFiles] = useState<string[]>([]);
  const [filter,search]=useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const guard = captureAccountGuard();
    if (technicalSimulation) {
      const names = await practiceServices().listCompanyFiles(company.id);
      guard();
      setFiles(names);
      return;
    }
    const names: string[] = [];
    for (let offset = 0; ; offset += 100) {
      const result = await client().storage.from(bucket).list(company.id, { limit: 100, offset });
      guard();
      if (result.error) throw result.error;
      names.push(...result.data.map((file) => file.name));
      if (result.data.length < 100) break;
    }
    setFiles(names);
  }
  useEffect(() => {
    void refresh().catch(() => setStatus("No se pudieron consultar los archivos."));
  }, [company.id]);
  async function upload(selected: File[]) {
    const guard = captureAccountGuard();
    setBusy(true);
    const failed: string[] = [];
    try {
      for (const file of selected) {
        guard();
        if (!file.size || file.size > 25 * 1024 * 1024 || !/\.(pdf|docx|xlsx|png|jpe?g)$/i.test(file.name)) {
          failed.push(file.name);
          continue;
        }
        const name = crypto.randomUUID() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        if (technicalSimulation) {
          await practiceServices()
            .saveCompanyFile(company.id, name, file)
            .catch(() => failed.push(file.name));
          continue;
        }
        const result = await client()
          .storage.from(bucket)
          .upload(company.id + "/" + name, file);
        if (result.error) failed.push(file.name);
      }
      await refresh();
      setStatus(failed.length ? "No se guardaron " + failed.join(", ") : "Documentos guardados.");
    } catch {
      setStatus("No se pudo comprobar la carga. Actualiza la lista antes de reintentar.");
    } finally {
      setBusy(false);
    }
  }
  async function open(name: string) {
    const guard = captureAccountGuard();
    try {
      if (technicalSimulation) {
        const file = await practiceServices().companyFile(company.id, name);
        guard();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = name.slice(37);
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        return;
      }
      const result = await client()
        .storage.from(bucket)
        .createSignedUrl(company.id + "/" + name, 60, { download: name.slice(37) });
      guard();
      if (result.error) throw result.error;
      const link = document.createElement("a");
      link.href = result.data.signedUrl;
      link.referrerPolicy = "no-referrer";
      link.click();
    } catch {
      setStatus("No se pudo descargar el documento.");
    }
  }
  return (
    <SheetDialog
      title={"Documentos de " + company.name}
      busy={busy}
      trigger={`Documentos de ${company.name} (${files.length})`}
    >
      <p>
        {technicalSimulation
          ? "Solo en este navegador de prueba. Usa archivos ficticios."
          : "Archivos privados de la empresa."}
      </p>
      <label>
        PDF, JPG, PNG, DOCX o XLSX · hasta 25 MB por archivo
        <input
          type="file"
          multiple
          disabled={busy}
          accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png"
          onChange={(e) => {
            const selected = Array.from(e.target.files || []);
            if (selected.length) void upload(selected);
            e.target.value = "";
          }}
        />
      </label>
      <label>Buscar por nombre o extensión<input type="search" value={filter} onChange={e=>search(e.target.value)}/></label>
      {files.filter(f=>f.slice(37).toLowerCase().includes(filter.toLowerCase().trim())).map((file) => (
        <button key={file} type="button" onClick={() => void open(file)}>
          {file.slice(37)}
        </button>
      ))}
      <p role="status">{busy ? "Subiendo documentos…" : status}</p>
    </SheetDialog>
  );
}

function InlineDirectory({
  children,
}: {
  children: React.ReactNode;
  title: string;
  busy: boolean;
  onDismiss: () => void;
}) {
  return <>{children}</>;
}

// Temporary selector keys stay in the UI. Only real directory IDs go to the server.
export function receiptCompanies(order:ArlReceipt,rows:Company[]){
  const key=(name:string)=>name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const digits=(nit:string)=>nit.replace(/\D/g,"");
  const contact=splitContact({...order.details,contact:order.contact});
  const direct=order.details.origin==="direct";
  const client=order.details.client?.trim()||order.issuer.trim();
  function resolve(name:string,nit:string,id:string,kind:string,email=""){
    const match=rows.filter(c=>digits(nit)?digits(c.nit)===digits(nit):!!key(name)&&key(c.name)===key(name));
    return match.length===1?match[0]:{name,nit,email,kind,id,approved:false,sent:false};
  }
  const user=resolve(order.company,order.nit||"","order-user","Empresa usuaria",contact.email);
  const payer=!client||key(client)===key(order.company)?user:resolve(client,"","order-payer",direct?"Cliente":"ARL");
  const options=[...new Set([user,payer])].filter(c=>c.id.startsWith("order-")&&c.name);
  return {user,payer,options,contact};
}

export function ClientSheet({
  route,
  quote,
  code,
  core,
  finance,
  onUse,
  onSaved,
  nit,
  onDirectory,
  intakeOrder,
  onPayer,
  onSimulate,
}: {
  route?: "Lúdica" | "Técnica";
  quote?: CotizacionGuardadaRecord;
  code: string;
  core?: TechnicalCore;
  finance: boolean;
  nit: string;
  onUse?: (company: Company) => void;
  onSaved?: (value: Brief) => void;
  onDirectory?: (rows: Company[]) => void;
  intakeOrder?: ArlReceipt;
  onPayer?: (company?: Company) => void;
  onSimulate?: (brief: Brief, user: Company, duration: number) => Promise<void>;
}) {
  const destination = core || technicalSimulation ? "Técnica" : route || (quote?.linea_operativa === "LUDICA_VIVENCIAL" ? "Lúdica" : quote ? "Técnica" : "la línea");
  const routeChanged=!!quote && !!route && (quote.linea_operativa==="LUDICA_VIVENCIAL")!==(route==="Lúdica");
  const preparing = technicalSimulation && Boolean(onSimulate);
  const intake = preparing || Boolean(onPayer);
  const [open, setOpen] = useState(intake);
  const [list, setList] = useState<Company[]>([]);
  const [saved, setSaved] = useState<Brief | null>(null);
  const [revision, setRevision] = useState(0);
  const [types, setTypes] = useState(serviceTypes);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [payer, setPayer] = useState("");
  const [indirect, setIndirect] = useState(false);
  const [editing, setEditing] = useState<"payer" | "user" | Company>();
  const [name, setName] = useState("");
  const [contact, setContact] = useState<Company>();
  const [details, setDetails] = useState<CompanyDetails>({});
  const [newNit, setNewNit] = useState("");
  const [email, setEmail] = useState("");
  const [type, setType] = useState("");
  const [modality, setModality] = useState<string | undefined>(core?.modality);
  const [kind, setKind] = useState(core?.kind || "single");
  const [service, setService] = useState(core?.title || "");
  const [description, setDescription] = useState(core?.scope || quote?.tematica || "");
  const matrix=quote?.propuesta_economica_payload?.matriz_presupuesto as {reviewed?:boolean;rows?:unknown}|undefined;
  const allocation=finance&&!preparing&&!core&&matrix?.reviewed===true&&quote?.requires_financial_review===false
    ?teamAllocation(matrix.rows):null;
  const [hoursInput, setHours] = useState<string>();
  const hours=hoursInput??(allocation?String(allocation.hours):"");
  const [amount, setAmount] = useState("");
  const [baseInput, setBaseInput] = useState("");
  const [taxInput, setTaxInput] = useState("");
  const [retention, setRetention] = useState("");
  const [duration, setDuration] = useState("");
  const direct = preparing || Boolean(core && !core.quoteId);
  const workspace = direct ? core?.id : undefined;
  const frozen = Boolean(
    core || quote?.estado === "DESPACHADO" || quote?.estado === "EJECUTADO_AUDITADO" || saved,
  );
  const [pickedUser,pickUser]=useState("");
  const received=React.useMemo(()=>intakeOrder?receiptCompanies(intakeOrder,list):undefined,[intakeOrder,list]);
  const choices=received?[...received.options,...list]:list;
  const user = received ? choices.find(c=>c.id===pickedUser) : list.find((c) => (saved ? c.id === saved.beneficiary : c.nit === nit));
  const customer = indirect ? choices.find((c) => c.id === payer) : user;
  useEffect(() => {
    onPayer?.(indirect && customer?.id === user?.id ? undefined : customer);
  }, [onPayer, indirect, customer, user]);
  const financial = quote?.propuesta_economica_payload?.liquidacion_final as
    | { base_gravable?: number; valor_iva?: number }
    | undefined;
  const synced = quote as
    | (CotizacionGuardadaRecord & { base_gravable?: number; valor_iva?: number })
    | undefined;
  const base =
    saved?.base ??
    (direct
      ? Number(baseInput)
      : Number(
          synced?.base_gravable ??
            financial?.base_gravable ??
            round((quote?.total_propuesta || 0) / (1 + (quote?.iva_porcentaje || 0) / 100)),
        ));
  const vat =
    saved?.vat ??
    (direct
      ? servicePercentage(base, Number(taxInput))
      : Number(synced?.valor_iva ?? financial?.valor_iva ?? round((quote?.total_propuesta || 0) - base)));
  const withheld = servicePercentage(base, Number(saved?.withholding_pct ?? retention));
  const limit = direct
    ? round(base - withheld)
    : Math.min(
        round(base - withheld),
        quote ? quote.subtotal_honorarios + quote.subtotal_insumos + quote.costo_transporte : 0,
      );
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "No se pudo completar el cambio.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (intake) void run(load);
  }, [intake]);
  async function load() {
    const [rows, record, scope, options] = await Promise.all([
      companies(),
      intake ? null : getBrief(code, workspace),
      code && !core ? rpc<Scope | null>("quotation_service_scope", { p_code: code }) : null,
      onPayer ? [] : rpc<string[]>("service_type_options"),
    ]);
    setTypes(Array.from(new Set([...serviceTypes, ...options])));
    setList(rows);
    onDirectory?.(rows);
    setSaved(record);
    const initial = record || scope;
    if (initial) {
      setPayer(initial.payer);
      setIndirect(initial.payer !== initial.beneficiary);
      setKind(initial.kind); setModality(initial.modality ?? undefined);
      setService(initial.service_type);
      setDescription(initial.description);
    } else if (intakeOrder) {
      const pair=receiptCompanies(intakeOrder,rows);
      if(pair.user.name){pickUser(pair.user.id);onUse?.(pair.user);}
      setIndirect(pair.user.id!==pair.payer.id);
      setPayer(pair.user.id===pair.payer.id?"":pair.payer.id);
    } else if (core?.servicePayerId) {
      setPayer(core.servicePayerId);
      setIndirect(core.servicePayerId !== rows.find((c) => c.nit === nit)?.id);
    }
    setRevision(scope?.revision || 0);
    setReady(true);
  }
  function choose(c?: Company) {
    if (!c || frozen) return;
    if (c.id === payer) choosePayer("");
    if(intakeOrder)pickUser(c.id);
    onUse?.(c);
  }
  function choosePayer(id: string) {
    setPayer(id);
    setIndirect(Boolean(id) && id !== user?.id);
  }
  function edit(value: typeof editing) {
    setMessage("");
    setDetails({});
    setEditing(value);
    setName(value==="user" ? intakeOrder?.company || "" : value==="payer" ? received?.payer.name || "" : "");
    setNewNit(value==="user" ? intakeOrder?.nit || "" : "");
    setEmail(value==="user"?received?.contact.email||"":"");
    if(value==="user"&&received)setDetails({contactName:received.contact.contact,contactPhone:received.contact.phone});
    if (value === "user" && frozen) setNewNit(nit);
    setType(typeof value === "object" && value.kind !== "Sin clasificar" ? value.kind : value==="payer"&&received?.payer.kind==="ARL"?"ARL":"");
  }
  async function showContact(company: Company) {
    const savedDetails = await getCompanyDetails(company.id);
    setDetails(savedDetails);
    setContact(company);
  }
  async function register() {
    if (editing === "user" && frozen && nit !== newNit.trim()) {
      throw new Error("El NIT debe coincidir con el de la empresa usuaria del servicio.");
    }
    if (!contact && typeof editing !== "object") {
      const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
      if (!name.trim() || !type.trim() || !/^[0-9][0-9.-]{2,19}$/.test(newNit.trim()) || !validEmail(email))
        throw new Error("Completa la razón social, el NIT, el tipo de empresa y un correo válido.");
      if (details.billingEmail?.trim() && !validEmail(details.billingEmail))
        throw new Error("Revisa el correo de facturación.");
    }
    const id = contact
      ? (
          await saveCompanyDetails(contact.id, {
            name: contact.name,
            nit: contact.nit,
            email: contact.email,
            kind: contact.kind,
            ...details,
          })
        ).id
      : typeof editing === "object"
        ? await rpc<string>("register_service_company", {
            p_id: editing.id,
            p_name: name.trim(),
            p_email: email.trim(),
            p_nit: newNit.trim(),
            p_kind: type.trim(),
          })
        : (
            await saveCompanyDetails(null, {
              name: name.trim(),
              email: email.trim(),
              nit: newNit.trim(),
              kind: type.trim(),
              ...details,
            })
          ).id;
    const rows = await companies();
    setList(rows);
    onDirectory?.(rows);
    if (editing === "payer") choosePayer(id);
    if (editing === "user") choose(rows.find((c) => c.id === id));
    if (contact) setMessage("Datos de la empresa actualizados.");
    setContact(undefined);
    setEditing(undefined);
  }
  async function saveScope() {
    if (
      !user ||
      !customer ||
      (indirect && user.id === customer.id) ||
      !service.trim() ||
      !description.trim()
    ) {
      throw new Error("Elige las empresas y completa el tipo y la descripción.");
    }
    const scope = await rpc<Scope>("quotation_service_scope", {
      p_code: code,
      p_change: {
        payer: customer.id,
        beneficiary: user.id,
        kind, modality: modality?.trim() || null,
        service_type: service.trim(),
        description: description.trim(),
        revision,
      },
    });
    setRevision(scope.revision);
    setMessage("Clientes y alcance guardados en la cotización. Pendiente de autorización comercial.");
  }
  async function authorize() {
    if(routeChanged) throw new Error("Guarda la nueva línea y vuelve a revisar el presupuesto antes de autorizar.");
    if(allocation&&Number(hours)>allocation.hours)
      throw new Error("Las horas del pase superan las horas de personal de la matriz aprobada. Revisa el alcance antes de confirmar.");
    if (!user || !customer || user.nit !== nit || (indirect && customer.id === user.id))
      throw new Error("Verifica el pagador y el NIT de la empresa usuaria.");
    if (![base, vat, withheld, Number(amount), Number(hours)].every(Number.isFinite) ||
      (direct && round(base) !== base) || round(Number(amount)) !== Number(amount) ||
      Number(Number(retention).toFixed(3)) !== Number(retention) || Number(Number(hours).toFixed(4)) !== Number(hours))
      throw new Error("Usa hasta dos decimales en los importes, tres en la retención y cuatro en las horas.");
    if (
      !service.trim() ||
      !description.trim() ||
      !(Number(hours) > 0) ||
      !(Number(amount) > 0) ||
      Number(amount) > limit + 0.001 ||
      !retention ||
      Number(retention) < 0 ||
      Number(retention) > 100 ||
      (direct && (!baseInput || !taxInput || Number(taxInput) < 0 || Number(taxInput) > 100))
    )
      throw new Error("Completa el alcance, los porcentajes, las horas y el recurso dentro del disponible.");
    if (preparing && (!(Number(duration) > 0) || Number(duration) > Number(hours)))
      throw new Error("Indica una duración positiva que no supere las horas del equipo.");
    if (
      !window.confirm(
        "Confirmar " +
          money(Number(amount)) +
          " para " +
          hours +
          " h del equipo"+(allocation&&Number(hours)<allocation.hours?" de "+allocation.hours+" h presupuestadas":"")+". Paga " +
          customer.name +
          " y recibe " +
          user.name +
          ". Los recursos de este pase quedarán fijos.",
      )
    )
      return;
    const brief: Brief = {
      payer: customer.id,
      beneficiary: user.id,
      kind, modality: modality?.trim() || null,
      service_type: service.trim(),
      description: description.trim(),
      hours: Number(hours),
      resource: Number(amount),
      base,
      vat,
      withholding_pct: Number(retention),
    };
    if (preparing && onSimulate) return onSimulate(brief, user, Number(duration));
    const result = await rpc<Brief>("authorize_service_brief", {
      p_code: code,
      p_workspace: workspace || null,
      p_input: { ...brief, vatPct: Number(taxInput), revision },
    });
    setSaved(result);
    if (workspace) window.dispatchEvent(new CustomEvent("siggy:brief-approved", { detail: workspace }));
    onSaved?.(result);
    setMessage("Pase comercial registrado. La aceptación del cliente se consulta por separado.");
  }
  async function approve(c: Company) {
    await rpc("approve_service_company", { p_id: c.id, p_email: c.email });
    setList(await companies());
    setMessage(
      technicalSimulation
        ? "Empresa aprobada en la simulación. Puedes ensayar la solicitud de datos."
        : "Empresa aprobada. Ya puedes solicitar sus datos por correo.",
    );
  }
  async function send(c: Company) {
    if (technicalSimulation) {
      await rpc("simulate_company_request", { p_id: c.id, p_email: c.email });
      setList(await companies());
      setMessage(`Solicitud simulada para ${c.email}. No se envió ningún correo.`);
      return;
    }
    const guard = captureAccountGuard();
    const { data, error } = await client().functions.invoke("quotation-logistics-mail", {
      body: { action: "request_company_details", id: c.id },
    });
    guard();
    if (error || !data?.sent) throw new Error(data?.message || "No se pudo confirmar el correo.");
    setList(await companies());
    setMessage("El proveedor de correo confirmó el envío a " + c.email);
  }
  const Directory = core ? SheetDialog : InlineDirectory;
  return (
    <section className="service-sheet">
      {!intake && <button
        type="button"
        className="sheet-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open && !ready) void run(load);
        }}
      >
        Clientes y alcance del servicio{finance && route ? " · Presupuesto y horas para "+route : ""} <span>{open ? "Cerrar" : "Abrir ficha"}</span>
      </button>}
      {open && (
        <Directory title="Clientes y alcance del servicio" busy={busy} onDismiss={() => setOpen(false)}>
          <div className="sheet-body">
            {ready && (
              <fieldset disabled={busy}>
                <CompanyPair
                  rows={choices}
                  user={user}
                  payerId={indirect ? payer : ""}
                  lockUser={frozen}
                  locked={Boolean(saved)}
                  onUser={choose}
                  onPayer={choosePayer}
                  onCreate={edit}
                />
                {(editing || contact) && (
                  <SheetDialog
                    title={
                      contact
                        ? "Ficha de " + contact.name
                        : editing === "user"
                          ? "Crear empresa usuaria"
                          : editing === "payer"
                            ? "Crear empresa cliente"
                            : "Editar tipo de empresa"
                    }
                    busy={busy}
                    onDismiss={() => {
                      setContact(undefined);
                      edit(undefined);
                    }}
                  >
                    <div className="sheet-fields sheet-edit">
                      <DailyHistory
                        section={"company:" + (contact?.id ? "contact:" + contact.id : typeof editing === "object"
                          ? "kind:" + editing.id : editing === "user" && frozen ? "user:" + nit : editing)}
                        label="Ficha de empresa" title={contact?.name || name || newNit || "Empresa"}
                        disabled={busy} snapshot={{name,newNit,email,type,details}}
                        recover={copy => {
                          if (editing === "user" && frozen && copy.newNit !== nit)
                            throw new Error("Esta copia pertenece a otra empresa.");
                          if (!contact) {
                            setName(copy.name); setNewNit(copy.newNit); setEmail(copy.email); setType(copy.type);
                          }
                          setDetails(copy.details);
                        }} />
                      {contact ? (
                        <strong className="sheet-wide">
                          {contact.nit} · {contact.kind} · {contact.email}
                        </strong>
                      ) : (
                        <>
                          {typeof editing === "object" ? (
                            <strong>{editing.name}</strong>
                          ) : (
                            <>
                              <label>
                                Razón social
                                <input value={name} onChange={(e) => setName(e.target.value)} />
                              </label>
                              <label>
                                NIT
                                <input
                                  readOnly={editing === "user" && frozen}
                                  value={newNit}
                                  onChange={(e) => setNewNit(e.target.value)}
                                />
                              </label>
                              <label>
                                Correo de contacto
                                <input
                                  type="email"
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                />
                              </label>
                            </>
                          )}
                          <label>
                            Tipo de empresa
                            <SavedInput catalog="company-kind" maxLength={100}
                              options={[...companyKinds, ...list.map(c => c.kind)].filter(k => k !== "Sin clasificar")}
                              placeholder="Elige o escribe otro"
                              value={type}
                              onChange={(e) => setType(e.target.value)}
                            />
                          </label>
                        </>
                      )}
                      {typeof editing !== "object" &&
                        companyDetailFields.map(([key, label, maxLength]) => (
                          <label key={key}>
                            {label}
                            <input
                              maxLength={maxLength}
                              type={
                                key === "billingEmail" ? "email" : key === "contactPhone" ? "tel" : "text"
                              }
                              value={details[key] || ""}
                              onChange={(e) => setDetails({ ...details, [key]: e.target.value })}
                            />
                          </label>
                        ))}
                      <button type="button" className="sheet-primary" onClick={() => void run(register)}>
                        {contact ? "Actualizar ficha" : "Guardar empresa"}
                      </button>
                    </div>
                    {message && <p role="alert">{message}</p>}
                  </SheetDialog>
                )}
                {!onPayer && list
                  .filter((c) => c.id === user?.id || c.id === customer?.id)
                  .map((c) => (
                    <div className="sheet-party" key={c.id}>
                      <strong>{c.name}</strong> · {c.kind} · {c.nit} · {c.email}
                      <button type="button" onClick={() => void run(() => showContact(c))}>
                        Ver ficha
                      </button>
                      {(finance || c.kind === "Sin clasificar") && (
                        <button type="button" onClick={() => edit(c)}>
                          Editar tipo
                        </button>
                      )}
                      {finance && (
                        <>
                          {c.sent ? (
                            <span>{technicalSimulation ? "Solicitud simulada" : "Solicitud enviada"}</span>
                          ) : c.approved ? (
                            <button type="button" onClick={() => void run(() => send(c))}>
                              {technicalSimulation
                                ? "Simular solicitud de datos a"
                                : "Solicitar datos por correo a"}{" "}
                              {c.email}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={c.kind === "Sin clasificar"}
                              onClick={() => void run(() => approve(c))}
                            >
                              Aprobar empresa
                            </button>
                          )}
                          <Documents company={c} />
                        </>
                      )}
                    </div>
                  ))}
                {saved ? (
                  <div className="sheet-summary">
                    <strong>
                      {saved.modality || (saved.kind === "project" ? "Proyecto fijo" : "Servicio puntual")} · {saved.service_type}
                    </strong>
                    <span>{saved.description}</span>
                    <span>
                      {saved.hours} h · {money(saved.resource)} autorizados
                    </span>
                  </div>
                ) : (
                  ((!core && !onPayer) || (direct && finance)) && (
                    <>
                      <h3>Alcance y recursos del servicio</h3>
                      <DailyHistory section={"brief:" + JSON.stringify([core?.id,code,nit,finance])}
                        label="Alcance y recursos" title={service || description || "Alcance"}
                        disabled={busy} snapshot={{service,description,kind,modality,hours,duration,baseInput,taxInput,retention,amount}}
                        hint="Comprueba las horas y los valores antes de guardar. Se conserva el pagador actual."
                        recover={copy => {
                          setService(copy.service); setDescription(copy.description);
                          if (!core) { setKind(copy.kind); setModality(copy.modality); }
                          if (finance) {
                            setHours(copy.hours); setDuration(copy.duration); setRetention(copy.retention); setAmount(copy.amount);
                            if (direct) { setBaseInput(copy.baseInput); setTaxInput(copy.taxInput); }
                          }
                        }} />
                      <div className="sheet-fields">
                        <ModalityField kind={kind} name={modality} disabled={!!core}
                          change={(next,label)=>{setKind(next);setModality(label);}} />
                        <label>
                          Tipo de servicio
                          <SavedInput catalog="service-type" maxLength={160} options={types}
                            value={service}
                            onChange={(e) => setService(e.target.value)}
                            placeholder="Selecciona o escribe otro"
                          />
                        </label>
                        <label className="sheet-wide">
                          Descripción y alcance
                          <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
                        </label>
                        {direct && (
                          <>
                            <label>
                              Base antes de IVA
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={baseInput}
                                onChange={(e) => setBaseInput(e.target.value)}
                              />
                            </label>
                            <label>
                              IVA (%)
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max="100"
                                value={taxInput}
                                onChange={(e) => setTaxInput(e.target.value)}
                              />
                            </label>
                          </>
                        )}
                        {finance && direct && (
                          <>
                            <label>
                              Retención comercial sin IVA (%)
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.001"
                                value={retention}
                                onChange={(e) => setRetention(e.target.value)}
                              />
                            </label>
                            {preparing && (
                              <label>
                                Duración de la actividad (h)
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  value={duration}
                                  onChange={(e) => setDuration(e.target.value)}
                                />
                              </label>
                            )}
                            <label>
                              Horas del equipo
                              <input
                                type="number"
                                min="0"
                                step="0.0001"
                                max={allocation?.hours}
                                value={hours}
                                onChange={(e) => setHours(e.target.value)}
                              />
                            </label>
                            {allocation&&<div className="sheet-summary" role="status">
                              <span>Personal de la matriz · {allocation.positions} plazas · {allocation.minutes} min en total</span>
                              <strong>{allocation.hours} h de equipo presupuestadas</strong>
                              {Number(hours)>allocation.hours&&<span role="alert">Supera el tiempo presupuestado.</span>}
                              {hours!==String(allocation.hours)&&<button type="button" onClick={()=>setHours(undefined)}>Usar horas de la matriz</button>}
                            </div>}
                            {!direct&&!allocation&&quote&&<small>Confirma las horas del equipo. Falta una matriz revisada con minutos para todo el personal.</small>}
                            <label>
                              Presupuesto para {destination} (COP)
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                max={limit}
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                              />
                            </label>
                          </>
                        )}
                      </div>
                      {!direct && !quote && <p>Guarda la cotización para vincular el pase a esa versión.</p>}
                      {!core && quote && (
                        <button type="button" onClick={() => void run(saveScope)}>
                          Guardar clientes y alcance
                        </button>
                      )}
                    </>
                  )
                )}
                {finance && (saved || direct || quote) && (
                  <div className="sheet-summary">
                    <span>Total con IVA {money(round(Number(base)+Number(vat)))}</span>
                    <strong>Total sin IVA {money(base)}</strong>
                    <span>IVA {money(vat)}</span>
                    {(direct || saved?.withholding_pct!=null) && <span>Retención {retention || saved ? money(withheld) : "pendiente"}</span>}
                    {direct && !saved && <strong>Máximo operativo {retention ? money(limit) : "pendiente"}</strong>}
                    {!direct && !saved && <span>Al finalizar y aprobar, {destination} recibe el total sin IVA para planificar.</span>}
                  </div>
                )}
                {finance && !onPayer && !saved && direct && (
                  <button type="button" className="sheet-primary" onClick={()=>void run(authorize)}>
                    Autorizar presupuesto y horas para {destination}
                  </button>
                )}
              </fieldset>
            )}
            {busy && <p role="status">Consultando SIGGY…</p>}
            {!editing && !contact && message && <p role="status">{message}</p>}
            {!busy && !ready && (
              <button type="button" onClick={() => void run(load)}>
                Reintentar
              </button>
            )}
          </div>
        </Directory>
      )}
    </section>
  );
}
