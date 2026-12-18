import { DailyHistory } from "../DailyHistory";
import React, { useEffect, useState } from "react";
import {
  companies, companyDetailFields, getCompanyDetails, normalizeCompanyNit, saveCompanyDetails,
  type Company, type CompanyInput,
} from "../ServiceClients";
import { captureAccountGuard } from "../../lib/accountStorage";

export function TechnicalCompanyEditor({ initial, linked, disabled, onUse }: {
  initial: CompanyInput;
  linked: boolean;
  disabled: boolean;
  onUse: (company: Company) => void;
}) {
  const [rows, setRows] = useState<Company[]>([]);
  const [id, setId] = useState("");
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);

  async function select(row?: Company) {
    const details = row ? await getCompanyDetails(row.id) : {};
    setId(row?.id || "");
    setDraft(row ? { name: row.name, nit: row.nit, email: row.email, kind: row.kind, ...details } : initial);
  }

  useEffect(() => {
    let active = true;
    const guard = captureAccountGuard();
    void (async () => {
      try {
        const directory = await companies();
        const nit = normalizeCompanyNit(initial.nit);
        const match = nit ? directory.find(row => normalizeCompanyNit(row.nit) === nit) : undefined;
        const details = match ? await getCompanyDetails(match.id) : {};
        guard();
        if (!active) return;
        setRows(directory);
        if (match) {
          setId(match.id);
          setDraft({ name: match.name, nit: match.nit, email: match.email, kind: match.kind, ...details });
        }
        setReady(true);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "No se pudo consultar el directorio.");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<void>) {
    setMessage("");
    setFailure(false);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setFailure(true);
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
    setRows(previous => [...previous.filter(row => row.id !== company.id), company]);
    setId(company.id);
    onUse(company);
    setMessage("Empresa guardada en el directorio y vinculada a este formulario.");
  }

  return (
    <fieldset className="technical-form-details" disabled={disabled || busy || !ready}
      onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
      {!linked && <label>Empresa del directorio
        <select value={id} onChange={event => {
          const row = rows.find(company => company.id === event.target.value);
          void run(() => select(row));
        }}>
          <option value="">Registrar otra empresa</option>
          {rows.map(company => <option key={company.id} value={company.id}>{company.name} · {company.nit}</option>)}
        </select>
      </label>}
      {ready && <DailyHistory section={"technical-company:" + (id || (linked ? initial.nit : "new"))}
        label="Ficha de empresa" disabled={busy || disabled} title={draft.name || "Empresa"} snapshot={draft}
        recover={copy => setDraft({...copy, ...(id || linked ? {name:draft.name,nit:draft.nit} : {}),
          ...(id ? {kind:draft.kind,email:draft.email} : {})})} />}
      <div className="technical-form-fields">
        {([
          ["name", "Razón social", 255],
          ["nit", "NIT de la empresa", 20],
          ["kind", "Tipo de empresa", 100],
          ["email", "Correo principal", 150],
          ...companyDetailFields,
        ] as const).map(([key, label, maxLength]) => (
          <label key={key}>{label}
            <input type={key === "email" || key === "billingEmail" ? "email" : key === "contactPhone" ? "tel" : "text"}
              maxLength={maxLength} value={draft[key] || ""}
              readOnly={(linked && (key === "name" || key === "nit")) || (Boolean(id) && ["name", "nit", "kind", "email"].includes(key))}
              onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />
          </label>
        ))}
      </div>
      <button type="button" onClick={() => void run(save)}>{id ? "Actualizar empresa y usar sus datos" : "Guardar empresa y usar sus datos"}</button>
      {busy && <p role="status">Consultando directorio…</p>}
      {message && <p role={failure || !ready ? "alert" : "status"}>{message}</p>}
    </fieldset>
  );
}
