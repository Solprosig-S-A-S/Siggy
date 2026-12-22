import { SavedInput, companyKinds } from "../SavedOptions";
import { DailyHistory } from "../DailyHistory";
import React, { useEffect, useState } from "react";
import {
  companies, companyDetailFields, getBrief, getCompanyDetails, normalizeCompanyNit, saveCompanyDetails,
  type Company, type CompanyInput,
} from "../ServiceClients";
import { ApprovedCompanies, CompanyPair, type CompanyRole } from "../CompanyPair";

type Item = Record<string, unknown>;

export function TechnicalCompanies({ item, setItem, disabled, setPending }: {
  item: Item;
  setItem: React.Dispatch<React.SetStateAction<Item>>;
  disabled: boolean;
  setPending: (value: boolean) => void;
}) {
  const linked = item.origin === "quotation";
  const code = linked ? String(item.quoteReference || "") : "";
  const [rows, setRows] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState<CompanyRole | "details">();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const snapshot = { name: String(item.company || ""), nit: String(item.companyNit || "") };
  const nit = normalizeCompanyNit(snapshot.nit);
  const user = nit ? rows.find(c => normalizeCompanyNit(c.nit) === nit) : undefined;
  const payerId = String(item.servicePayerId || "");
  const payer = rows.find(c => c.id === payerId);
  const missingPayer = !linked && Boolean(payerId) && !payer && !loading;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([companies(), code ? getBrief(code) : null]).then(([directory, brief]) => {
      if (!active) return;
      setRows(directory);
      if (code) setItem(prev => prev.quoteReference === code
        ? { ...prev, servicePayerId: brief?.payer } : prev);
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : "No se pudo consultar el directorio.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [code, retry, setItem]);

  useEffect(() => {
    setPending(loading || Boolean(editing) || Boolean(error) || missingPayer);
    return () => setPending(false);
  }, [loading, editing, error, missingPayer, setPending]);

  function edit(role?: CompanyRole | "details") {
    setEditing(role);
    setMessage("");
  }
  function choosePayer(next?: Company) {
    const client = next || user;
    setItem(prev => ({
      ...prev, servicePayerId: client?.id,
      arl: client?.kind === "ARL" ? client.name : payer?.kind === "ARL" && prev.arl === payer.name ? "" : prev.arl,
    }));
  }
  function chooseUser(company: Company) {
    const client = payerId && payerId !== user?.id ? payer : company;
    setItem(prev => ({
      ...prev, company: linked ? prev.company : company.name, companyNit: linked ? prev.companyNit : company.nit,
      servicePayerId: linked ? prev.servicePayerId : client?.id || payerId || undefined,
      arl: !linked && client?.kind === "ARL" ? client.name
        : !linked && payer?.kind === "ARL" && prev.arl === payer.name ? "" : prev.arl,
      contactEmail: company.email, contactName: company.details?.contactName || "",
      contactPosition: company.details?.contactPosition || "", contactPhone: company.details?.contactPhone || "",
    }));
  }
  async function select(company: Company) {
    setMessage("");
    setLoading(true);
    try {
      chooseUser({ ...company, details: await getCompanyDetails(company.id) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo consultar la empresa.");
    } finally {
      setLoading(false);
    }
  }
  const initial: CompanyInput = editing === "details" ? {
    ...snapshot,
    email: String(item.contactEmail || ""), kind: "Empresa",
    contactName: String(item.contactName || ""), contactPosition: String(item.contactPosition || ""),
    contactPhone: String(item.contactPhone || ""),
  } : { name: "", nit: "", email: "", kind: "Empresa" };

  return <div className="technical-field-wide">
    {linked ? <ApprovedCompanies user={snapshot}
      payer={payer} pending={loading} /> :
      <fieldset disabled={disabled || loading || Boolean(editing) || Boolean(error)}>
        <CompanyPair rows={rows} user={user} snapshot={snapshot} payerId={payerId} onUser={select}
          onPayer={id => { setMessage(""); choosePayer(rows.find(c => c.id === id)); }} onCreate={edit} />
      </fieldset>}
    {loading && <p role="status">Consultando empresas…</p>}
    {missingPayer && <p role="alert">Selecciona otra empresa cliente. La anterior ya no está disponible.</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(n => n + 1)}>Reintentar</button></p>}
    {message && <p role="status">{message}</p>}
    {!editing && Boolean(item.company) && !loading && !error &&
      <button type="button" onClick={() => edit("details")}>Completar datos de la empresa</button>}
    {editing && <TechnicalCompanyEditor initial={initial} existing={editing === "details" ? user : undefined}
      linked={linked} disabled={disabled} onCancel={() => edit()} onUse={company => {
        setRows(previous => [...previous.filter(row => row.id !== company.id), company]);
        if (editing === "payer") choosePayer(company);
        else chooseUser(company);
        edit();
        setMessage("Empresa guardada en el directorio y vinculada a este formulario.");
      }} />}
  </div>;
}

function TechnicalCompanyEditor({ initial, existing, linked, disabled, onUse, onCancel }: {
  initial: CompanyInput;
  existing?: Company;
  linked: boolean;
  disabled: boolean;
  onUse: (company: Company) => void;
  onCancel: () => void;
}) {
  const id = existing?.id;
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(Boolean(existing));
  const [ready, setReady] = useState(!existing);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!existing) return;
    let active = true;
    void getCompanyDetails(existing.id).then(details => {
      if (!active) return;
      setDraft({ name: existing.name, nit: existing.nit, email: existing.email, kind: existing.kind, ...details });
      setReady(true);
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "No se pudo consultar la empresa.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [existing]);

  async function run(action: () => Promise<void>) {
    setMessage("");
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar la empresa.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const fields = Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()])) as CompanyInput;
    const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    if (!fields.name || !/^[0-9][0-9.-]{2,19}$/.test(fields.nit) || !isEmail(fields.email) || !fields.kind) {
      throw new Error("Completa la razón social, el NIT, el tipo de empresa y un correo válido.");
    }
    if (fields.billingEmail && !isEmail(fields.billingEmail)) throw new Error("Revisa el correo de facturación.");
    const company = await saveCompanyDetails(id || null, fields);
    onUse(company);
  }

  return (
    <fieldset className="technical-form-details" disabled={disabled || busy}
      onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
      {ready && <DailyHistory section={"technical-company:" + (id || (linked ? initial.nit : "new"))}
        label="Ficha de empresa" disabled={busy || disabled} title={draft.name || "Empresa"} snapshot={draft}
        recover={copy => setDraft({...copy, ...(id || linked ? {name:draft.name,nit:draft.nit} : {}),
          ...(id ? {kind:draft.kind,email:draft.email} : {})})} />}
      {ready && <div className="technical-form-fields">
        {([
          ["name", "Razón social", 255],
          ["nit", "NIT de la empresa", 20],
          ["kind", "Tipo de empresa", 100],
          ["email", "Correo principal", 150],
          ...companyDetailFields,
        ] as const).map(([key, label, maxLength]) => (
          <label key={key}>{label}
            {key === "kind" ? <SavedInput catalog="company-kind" options={companyKinds} maxLength={maxLength}
              readOnly={Boolean(id)} value={draft.kind || ""}
              onChange={event => setDraft(previous => ({...previous,kind:event.target.value}))} /> :
            <input type={key === "email" || key === "billingEmail" ? "email" : key === "contactPhone" ? "tel" : "text"}
              maxLength={maxLength} value={draft[key] || ""}
              readOnly={(linked && (key === "name" || key === "nit")) || (Boolean(id) && ["name", "nit", "kind", "email"].includes(key))}
              onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />}
          </label>
        ))}
      </div>}
      <button type="button" onClick={onCancel}>Cancelar</button>
      <button type="button" disabled={!ready} onClick={() => void run(save)}>{id ? "Actualizar empresa y usar sus datos" : "Guardar empresa y usar sus datos"}</button>
      {busy && <p role="status">Consultando directorio…</p>}
      {message && <p role="alert">{message}</p>}
    </fieldset>
  );
}
