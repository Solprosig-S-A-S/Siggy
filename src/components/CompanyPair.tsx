import React, { useState } from "react";
import type { Company } from "./ServiceClients";
import "./CompanyPair.css";

type Party = Pick<Company, "name" | "nit">;
export type CompanyRole = "user" | "payer";

function caption(company: Party) {
  return [company.name, company.nit].filter(Boolean).join(" · ");
}

export function ApprovedCompanies({ user, payer, pending }: {
  user: Party;
  payer?: Party;
  pending?: boolean;
}) {
  return (
    <div className="company-pair">
      <label>Empresa usuaria<input readOnly value={caption(user)} /></label>
      <label>Empresa cliente<input readOnly value={payer ? caption(payer) : pending ? "Consultando…" : "Sin identificar en el pase"} /></label>
    </div>
  );
}

export function CompanyPair({ rows, user, snapshot, payerId, lockUser, locked, onUser, onPayer, onCreate }: {
  rows: Company[];
  user?: Company;
  snapshot?: Party;
  payerId: string;
  lockUser?: boolean;
  locked?: boolean;
  onUser: (company: Company) => void;
  onPayer: (id: string) => void;
  onCreate: (role: CompanyRole) => void;
}) {
  const [query, setQuery] = useState("");
  const filter = query.trim().toLocaleLowerCase();
  const options = rows.filter(c => c.id === user?.id || c.id === payerId ||
    [c.name, c.nit, c.kind].join(" ").toLocaleLowerCase().includes(filter));
  const current = !user && snapshot?.name ? snapshot : undefined;
  const otherId = payerId === user?.id ? "" : payerId;
  return (
    <div className="company-pair">
      {rows.length > 10 && !locked && <input className="company-filter" type="search" aria-label="Buscar empresa"
        placeholder="Buscar por razón social, NIT o tipo" value={query} onChange={e => setQuery(e.target.value)} />}
      <div>
        <label>Empresa usuaria
          <select aria-label="Empresa usuaria" disabled={locked || lockUser} value={user?.id || (current ? "snapshot" : "")}
            onChange={e => {
              const next = rows.find(c => c.id === e.target.value);
              if (next) onUser(next);
              setQuery("");
            }}>
            <option value="" disabled>Seleccionar empresa</option>
            {current && <option value="snapshot" disabled>{caption(current)}</option>}
            {options.map(c => <option key={c.id} value={c.id}>{caption(c)}</option>)}
          </select>
        </label>
        <small>Recibe el servicio</small>
        {!locked && (!lockUser || !user) && <button type="button" onClick={() => onCreate("user")}>+ Crear empresa usuaria</button>}
      </div>
      <div>
        <label>Empresa cliente
          <select aria-label="Empresa cliente" disabled={locked} value={otherId}
            onChange={e => { onPayer(e.target.value); setQuery(""); }}>
            <option value="">Misma empresa usuaria</option>
            {otherId && !rows.some(c => c.id === otherId) && <option disabled value={otherId}>Empresa no disponible</option>}
            {options.filter(c => c.id !== user?.id).map(c =>
              <option key={c.id} value={c.id}>{caption(c)} · {c.kind}</option>)}
          </select>
        </label>
        <small>Paga el servicio</small>
        {!locked && <button type="button" onClick={() => onCreate("payer")}>+ Crear empresa cliente</button>}
      </div>
    </div>
  );
}
