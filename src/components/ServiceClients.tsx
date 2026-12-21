import React, { useEffect, useState } from "react";
import { DailyHistory } from "./DailyHistory";
import { getSupabaseClient } from "../lib/supabase";
import { practiceServices, technicalSimulation } from "../lib/technicalSimulationMode";
import { captureAccountGuard } from "../lib/accountStorage";
import type { CotizacionGuardadaRecord } from "../types/enterprise";
import type { TechnicalCore } from "../services/technicalWorkflowService";
import { roundServiceAmount as round, servicePercentage } from "../services/serviceAmounts";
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
  payer: string;
  beneficiary: string;
  kind: "project" | "single";
  service_type: string;
  description: string;
  hours: number;
  resource: number;
  base?: number;
  vat?: number;
  withholding_pct?: number;
};
type Scope = Pick<Brief, "payer" | "beneficiary" | "service_type" | "kind" | "description"> & {
  revision: number;
};
const kinds = ["Empresa", "ARL", "Aseguradora", "Caja de compensación", "Intermediario"];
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
        PDF, imágenes JPG o PNG, Word y Excel · hasta 25 MB por archivo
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

export function ClientSheet({
  quote,
  code,
  core,
  finance,
  onUse,
  onSaved,
  nit,
  onDirectory,
  onPayer,
  onSimulate,
}: {
  quote?: CotizacionGuardadaRecord;
  code: string;
  core?: TechnicalCore & { servicePayerId?: string };
  finance: boolean;
  nit: string;
  onUse?: (company: Company) => void;
  onSaved?: (value: Brief) => void;
  onDirectory?: (rows: Company[]) => void;
  onPayer?: (company?: Company) => void;
  onSimulate?: (brief: Brief, user: Company, duration: number) => Promise<void>;
}) {
  const preparing = technicalSimulation && Boolean(onSimulate);
  const [open, setOpen] = useState(preparing);
  const [list, setList] = useState<Company[]>([]);
  const [saved, setSaved] = useState<Brief | null>(null);
  const [revision, setRevision] = useState(0);
  const [types, setTypes] = useState(serviceTypes);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [payer, setPayer] = useState("");
  const [indirect, setIndirect] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<"payer" | "user" | Company>();
  const [name, setName] = useState("");
  const [contact, setContact] = useState<Company>();
  const [details, setDetails] = useState<CompanyDetails>({});
  const [newNit, setNewNit] = useState("");
  const [email, setEmail] = useState("");
  const [type, setType] = useState("");
  const [kind, setKind] = useState(core?.kind || "single");
  const [service, setService] = useState(core?.title || "");
  const [description, setDescription] = useState(core?.scope || quote?.tematica || "");
  const [hours, setHours] = useState("");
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
  const user = list.find((c) => (saved ? c.id === saved.beneficiary : c.nit === nit));
  const customer = indirect ? list.find((c) => c.id === payer) : user;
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
  const filter = search.trim().toLowerCase();
  const options = list.filter(
    (c) =>
      [payer, user?.id].includes(c.id) ||
      (c.name + " " + c.nit + " " + c.kind).toLowerCase().includes(filter),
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
    if (preparing) void run(load);
  }, [preparing]);
  async function load() {
    const [rows, record, scope, options] = await Promise.all([
      companies(),
      getBrief(code, workspace),
      code && !core ? rpc<Scope | null>("quotation_service_scope", { p_code: code }) : null,
      rpc<string[]>("service_type_options"),
    ]);
    setTypes(Array.from(new Set([...serviceTypes, ...options])));
    setList(rows);
    onDirectory?.(rows);
    setSaved(record);
    const initial = record || scope;
    if (initial) {
      setPayer(initial.payer);
      setIndirect(initial.payer !== initial.beneficiary);
      setKind(initial.kind);
      setService(initial.service_type);
      setDescription(initial.description);
    } else if (core?.servicePayerId) {
      setPayer(core.servicePayerId);
      setIndirect(core.servicePayerId !== rows.find((c) => c.nit === nit)?.id);
    }
    setRevision(scope?.revision || 0);
    setReady(true);
  }
  function choose(c?: Company) {
    if (c && !frozen) onUse?.(c);
  }
  function edit(value: typeof editing) {
    setMessage("");
    setDetails({});
    setEditing(value);
    setName("");
    setNewNit("");
    setEmail("");
    if (value === "user" && frozen) setNewNit(nit);
    setType(typeof value === "object" && value.kind !== "Sin clasificar" ? value.kind : "");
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
    if (editing === "payer") setPayer(id);
    if (editing === "user") choose(rows.find((c) => c.id === id));
    if (contact) setMessage("Datos de la empresa actualizados.");
    setContact(undefined);
    setEditing(undefined);
    setSearch("");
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
        kind,
        service_type: service.trim(),
        description: description.trim(),
        revision,
      },
    });
    setRevision(scope.revision);
    setMessage("Clientes y alcance guardados en la cotización. Pendiente de autorización comercial.");
  }
  async function authorize() {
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
          " h del equipo. Paga " +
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
      kind,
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
      <button
        type="button"
        className="sheet-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open && !ready) void run(load);
        }}
      >
        Clientes y alcance del servicio <span>{open ? "Cerrar" : "Abrir directorio"}</span>
      </button>
      {open && (
        <Directory title="Clientes y alcance del servicio" busy={busy} onDismiss={() => setOpen(false)}>
          <div className="sheet-body">
            {ready && (
              <fieldset disabled={busy}>
                <div className="sheet-fields">
                  <label>
                    Buscar empresa
                    <input
                      type="search"
                      placeholder="Razón social, NIT o tipo"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <label>
                    Origen
                    <select
                      disabled={Boolean(saved)}
                      value={indirect ? "other" : "own"}
                      onChange={(e) => setIndirect(e.target.value === "other")}
                    >
                      <option value="own">Cliente directo</option>
                      <option value="other">A través de otra empresa</option>
                    </select>
                  </label>
                  {indirect && (
                    <label>
                      Empresa cliente · paga
                      <select
                        disabled={Boolean(saved)}
                        value={payer}
                        onChange={(e) => setPayer(e.target.value)}
                      >
                        <option value="">Elegir pagador</option>
                        {options.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · {c.kind} · {c.nit}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Empresa usuaria · recibe
                    <select
                      disabled={frozen}
                      value={user?.id || ""}
                      onChange={(e) => choose(list.find((c) => c.id === e.target.value))}
                    >
                      <option value="">Seleccionar empresa</option>
                      {options.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.nit}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!saved && (
                  <div className="sheet-tools">
                    {indirect && (
                      <button type="button" onClick={() => edit("payer")}>
                        + Crear pagador
                      </button>
                    )}
                    {(!frozen || !user) && (
                      <button type="button" onClick={() => edit("user")}>
                        + Crear empresa usuaria
                      </button>
                    )}
                  </div>
                )}
                {(editing || contact) && (
                  <SheetDialog
                    title={
                      contact
                        ? "Ficha de " + contact.name
                        : editing === "user"
                          ? "Crear empresa usuaria"
                          : editing === "payer"
                            ? "Crear pagador"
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
                            <input
                              list="company-kinds"
                              placeholder="Elige o escribe otro"
                              value={type}
                              onChange={(e) => setType(e.target.value)}
                            />
                          </label>
                          <datalist id="company-kinds">
                            {Array.from(new Set([...kinds, ...list.map((c) => c.kind)]))
                              .filter((k) => k !== "Sin clasificar")
                              .map((k) => (
                                <option key={k}>{k}</option>
                              ))}
                          </datalist>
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
                {list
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
                      {saved.kind === "project" ? "Proyecto fijo" : "Servicio puntual"} · {saved.service_type}
                    </strong>
                    <span>{saved.description}</span>
                    <span>
                      {saved.hours} h · {money(saved.resource)} autorizados
                    </span>
                  </div>
                ) : (
                  ((!core && !onPayer) || (direct && finance)) && (
                    <>
                      <h3>Alcance y recursos para Técnica</h3>
                      <DailyHistory section={"brief:" + JSON.stringify([core?.id,code,nit,finance])}
                        label="Alcance y recursos" title={service || description || "Alcance"}
                        disabled={busy} snapshot={{service,description,kind,hours,duration,baseInput,taxInput,retention,amount}}
                        hint="Comprueba las horas y los valores antes de guardar. Se conserva el pagador actual."
                        recover={copy => {
                          setService(copy.service); setDescription(copy.description);
                          if (!core) setKind(copy.kind);
                          if (finance) {
                            setHours(copy.hours); setDuration(copy.duration); setRetention(copy.retention); setAmount(copy.amount);
                            if (direct) { setBaseInput(copy.baseInput); setTaxInput(copy.taxInput); }
                          }
                        }} />
                      <div className="sheet-fields">
                        <label>
                          Modalidad
                          <select
                            value={kind}
                            disabled={!!core}
                            onChange={(e) => setKind(e.target.value as Brief["kind"])}
                          >
                            <option value="project">Proyecto fijo</option>
                            <option value="single">Servicio puntual</option>
                          </select>
                        </label>
                        <label>
                          Tipo de servicio
                          <input
                            list="service-types"
                            value={service}
                            onChange={(e) => setService(e.target.value)}
                            placeholder="Selecciona o escribe otro"
                          />
                        </label>
                        <datalist id="service-types">
                          {types.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </datalist>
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
                        {finance && (
                          <>
                            <label>
                              Retención sobre la base (%)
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
                                value={hours}
                                onChange={(e) => setHours(e.target.value)}
                              />
                            </label>
                            <label>
                              Recurso para Técnica (COP)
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
                    <span>Base {money(base)}</span>
                    <span>IVA {money(vat)}</span>
                    <span>Retención {retention || saved ? money(withheld) : "pendiente"}</span>
                    <span>Cobro neto {retention || saved ? money(base + vat - withheld) : "pendiente"}</span>
                    {!saved && <strong>Máximo operativo {retention ? money(limit) : "pendiente"}</strong>}
                  </div>
                )}
                {finance && !onPayer && !saved && (!core || direct) && (
                  <>
                    {quote && (quote.requires_financial_review || quote.estado === "BORRADOR_IA") && (
                      <p>
                        Completa la revisión financiera y la aprobación de la cotización antes de confirmar el
                        pase.
                      </p>
                    )}
                    <button
                      type="button"
                      className="sheet-primary"
                      disabled={
                        !direct &&
                        (!quote ||
                          quote.requires_financial_review ||
                          !["APROBADO_LIDER", "DESPACHADO"].includes(quote.estado))
                      }
                      onClick={() => void run(authorize)}
                    >
                      Confirmar pase comercial de esta versión
                    </button>
                  </>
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
