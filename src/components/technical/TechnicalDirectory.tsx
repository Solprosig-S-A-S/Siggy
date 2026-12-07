import React, { useEffect, useMemo, useState } from "react";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import type { AuthenticatedIdentity } from "../../services/authService";
import { captureAccountGuard } from "../../lib/accountStorage";
import { formatCOPCurrency } from "../../lib/supabase";
import {
  saveTechnicalConsultant,
  technicalDirectory,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalConsultantPaymentProfile,
  TechnicalDirectoryPerson,
} from "../../../supabase/functions/_shared/technicalWorkflow.ts";
import { TechnicalEmpty, TechnicalStatus } from "./TechnicalSections";

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  AHORROS: "Cuenta de ahorros",
  CORRIENTE: "Cuenta corriente",
  BILLETERA: "Billetera digital (Nequi / Daviplata)",
};

const TAX_REGIME_LABELS: Record<string, string> = {
  NO_RESPONSABLE_IVA: "Persona natural · No responsable de IVA",
  RESPONSABLE_IVA: "Persona natural · Responsable de IVA",
  REGIMEN_SIMPLE: "Régimen Simple de Tributación (RST)",
  PERSONA_JURIDICA: "Persona jurídica / SAS",
};

const EMPTY_PROFILE: TechnicalConsultantPaymentProfile = {
  documentType: "CC",
  documentNumber: "",
  rutNumber: "",
  taxRegime: "",
  sstLicense: "",
  bankName: "",
  accountType: "",
  accountNumber: "",
  accountHolder: "",
  eps: "",
  arl: "",
  afp: "",
};

export function TechnicalDirectory({
  identity,
}: {
  identity: AuthenticatedIdentity;
}) {
  const [rows, setRows] = useState<TechnicalDirectoryPerson[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [editing, setEditing] = useState<TechnicalDirectoryPerson | null>(null),
    [level, setLevel] = useState(""),
    [rate, setRate] = useState(""),
    [active, setActive] = useState(true),
    [reason, setReason] = useState(""),
    [profile, setProfile] = useState<TechnicalConsultantPaymentProfile>(EMPTY_PROFILE);

  const guard = useMemo(
      () => captureAccountGuard(),
      [identity.id, identity.role],
    ),
    canEdit = ["gerencia_general", "admin_operaciones"].includes(identity.role);

  useEffect(() => {
    let stopped = false;
    void technicalDirectory()
      .then((rows) => {
        guard();
        if (!stopped) setRows(rows);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error
              ? error.message
              : "No se pudo cargar el directorio.",
          );
      })
      .finally(() => {
        if (!stopped) setLoading(false);
      });
    return () => {
      stopped = true;
    };
  }, [guard]);

  const updateProfile = (patch: Partial<TechnicalConsultantPaymentProfile>) =>
    setProfile((prev) => ({ ...prev, ...patch }));

  const copyPaymentSummary = async (person: TechnicalDirectoryPerson) => {
    const p = person.paymentProfile;
    if (!p) return;
    const lines = [
      `Consultor: ${person.name}`,
      `Documento: ${p.documentType || "CC"} ${p.documentNumber || "Sin registrar"}`,
      p.rutNumber ? `RUT / NIT: ${p.rutNumber}` : "",
      p.taxRegime ? `Régimen: ${TAX_REGIME_LABELS[p.taxRegime] || p.taxRegime}` : "",
      `Banco: ${p.bankName || "Sin registrar"}`,
      `Tipo de cuenta: ${ACCOUNT_TYPE_LABELS[p.accountType || ""] || p.accountType || "Sin registrar"}`,
      `Número de cuenta: ${p.accountNumber || "Sin registrar"}`,
      p.accountHolder ? `Titular: ${p.accountHolder}` : "",
      person.hourlyRate != null ? `Tarifa referencia: ${formatCOPCurrency(person.hourlyRate)}/h` : "",
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setNotice(`Datos de pago de ${person.name} copiados al portapapeles.`);
    } catch {
      setError("No se pudieron copiar los datos al portapapeles.");
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await saveTechnicalConsultant(
        editing.id,
        active,
        level,
        rate === "" ? null : Number(rate),
        reason,
        profile,
      );
      guard();
      setRows(await technicalDirectory());
      guard();
      setNotice(`Ficha de ${editing.name} actualizada correctamente.`);
      setEditing(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  };

  const consultants = rows.filter(
    (person) =>
      person.role === "consultant" &&
      person.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );

  return (
    <section className="technical-workspace">
      <div className="technical-workspace-heading">
        <div>
          <span className="technical-eyebrow">Personas, pagos y condiciones</span>
          <h2>Consultores técnicos</h2>
          <p>
            Administra nivel, tarifa de referencia, datos bancarios para pagos y
            soporte legal/tributario de cada consultor. Cambiar la ficha no
            altera tarifas pactadas en órdenes o asignaciones anteriores.
          </p>
        </div>
      </div>

      <label style={{ display: "block", maxWidth: 380 }}>
        Buscar consultor
        <input
          type="search"
          placeholder="Escribe el nombre del consultor…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {notice && (
        <p className="technical-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p>Consultando directorio…</p>
      ) : consultants.length ? (
        <div className="technical-card-list" style={{ marginTop: 18 }}>
          {consultants.map((person) => {
            const p = person.paymentProfile;
            const hasBank = Boolean(p?.bankName || p?.accountNumber);
            const hasLegal = Boolean(p?.documentNumber || p?.rutNumber || p?.taxRegime || p?.sstLicense);
            const hasSocial = Boolean(p?.eps || p?.arl || p?.afp);
            return (
              <article className="technical-surface" key={person.id}>
                <header>
                  <div>
                    <small>
                      {person.userId
                        ? "Cuenta vinculada para asignaciones"
                        : "Pendiente de vincular cuenta en Usuarios"}
                    </small>
                    <h3 style={{ marginTop: 2 }}>{person.name}</h3>
                  </div>
                  <TechnicalStatus value={person.active ? "active" : "inactive"} />
                </header>

                <dl>
                  <div className="technical-detail">
                    <dt>Nivel registrado</dt>
                    <dd>{person.level || "Pendiente"}</dd>
                  </div>
                  <div className="technical-detail">
                    <dt>Tarifa de referencia</dt>
                    <dd>
                      {person.hourlyRate == null
                        ? "Pendiente"
                        : `${formatCOPCurrency(person.hourlyRate)} / h`}
                    </dd>
                  </div>
                  {p && (
                    <>
                      <div className="technical-detail">
                        <dt>Datos bancarios (pagos)</dt>
                        <dd>
                          {hasBank
                            ? `${p.bankName || "Banco pendiente"} · ${ACCOUNT_TYPE_LABELS[p.accountType || ""] || p.accountType || "Tipo pendiente"}\nNo. ${p.accountNumber || "Sin número"}${p.accountHolder ? ` · Titular: ${p.accountHolder}` : ""}`
                            : "Pendiente por registrar"}
                        </dd>
                      </div>
                      <div className="technical-detail">
                        <dt>Datos legales y tributarios</dt>
                        <dd>
                          {hasLegal
                            ? `${p.documentType || "CC"} ${p.documentNumber || "Sin doc"}${p.rutNumber ? ` · RUT: ${p.rutNumber}` : ""}${p.taxRegime ? `\n${TAX_REGIME_LABELS[p.taxRegime] || p.taxRegime}` : ""}${p.sstLicense ? `\nLicencia SST: ${p.sstLicense}` : ""}`
                            : "Pendiente por registrar"}
                        </dd>
                      </div>
                      <div className="technical-detail">
                        <dt>Seguridad social (EPS / ARL / AFP)</dt>
                        <dd>
                          {hasSocial
                            ? [
                                p.eps ? `EPS: ${p.eps}` : "",
                                p.arl ? `ARL: ${p.arl}` : "",
                                p.afp ? `AFP: ${p.afp}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : "Pendiente por registrar"}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>

                <div
                  className="technical-actions"
                  style={{
                    marginTop: 12,
                    paddingTop: 10,
                    borderTop: "1px solid var(--technical-line)",
                  }}
                >
                  {canEdit && (
                    <button
                      type="button"
                      className="action-btn-primary"
                      onClick={() => {
                        setEditing(person);
                        setLevel(person.level || "");
                        setRate(
                          person.hourlyRate == null ? "" : String(person.hourlyRate),
                        );
                        setActive(person.active);
                        setReason("");
                        setProfile({
                          ...EMPTY_PROFILE,
                          ...(person.paymentProfile || {}),
                          accountHolder:
                            person.paymentProfile?.accountHolder || person.name,
                        });
                      }}
                    >
                      Administrar ficha y pagos
                    </button>
                  )}
                  {p && hasBank && (
                    <button
                      type="button"
                      onClick={() => void copyPaymentSummary(person)}
                    >
                      Copiar datos de pago
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <TechnicalEmpty>
          No hay fichas técnicas registradas. Dirección crea las fichas reales
          desde Usuarios y accesos.
        </TechnicalEmpty>
      )}

      {editing && (
        <div className="technical-form-backdrop">
          <div
            className="technical-form technical-review-form"
            style={{ width: "min(760px, 100%)", maxHeight: "90vh", overflowY: "auto" }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="technical-person-title"
          >
            <header>
              <div>
                <small>FICHA DE CONSULTOR · PAGOS Y LEGAL</small>
                <h3 id="technical-person-title" style={{ marginTop: 2 }}>
                  {editing.name}
                </h3>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cerrar
              </button>
            </header>
            <form onSubmit={save}>
              <div className="technical-review-body" style={{ display: "grid", gap: 14 }}>
                <div className="technical-subcard">
                  <h5>1. Condiciones técnicas y tarifa</h5>
                  <div className="technical-inline-grid" style={{ margin: 0 }}>
                    <label>
                      <span>Nivel registrado</span>
                      <input
                        autoFocus
                        maxLength={120}
                        value={level}
                        onChange={(event) => setLevel(event.target.value)}
                      />
                    </label>
                    <label>
                      <span>Tarifa de referencia por hora (COP)</span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={rate}
                        onChange={(event) => setRate(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="technical-actions" style={{ flexWrap: "wrap" }}>
                    <small style={{ width: "100%" }}>
                      Bandas reales GPS-FOR-009 (Hoja TARIFA CONSULTOR):
                    </small>
                    {[
                      ["JUNIOR / BASE SST", "20000", "$20.000 SST Base"],
                      ["INTERMEDIO", "25000", "$25.000 Semanal / Capacitaciones"],
                      ["INTERMEDIO", "27000", "$27.000 Especializada"],
                      ["INTERMEDIO AVANZADO", "29000", "$29.000 HSEQ"],
                      ["SENIOR", "30500", "$30.500 Senior"],
                      ["ESPECIALISTA / LÍDER", "35000", "$35.000 Dirección / Revisión"],
                    ].map(([lvl, val, text]) => (
                      <button
                        key={`${lvl}-${val}`}
                        type="button"
                        onClick={() => {
                          setRate(val);
                          if (!level.trim() || level === "Pendiente")
                            setLevel(lvl);
                        }}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                  <label className="technical-check">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(event) => setActive(event.target.checked)}
                    />
                    Ficha activa para nuevas asignaciones
                  </label>
                </div>

                <div className="technical-subcard">
                  <h5>2. Datos bancarios para pagos</h5>
                  <div className="technical-inline-grid" style={{ margin: 0 }}>
                    <label>
                      <span>Banco o entidad</span>
                      <input
                        maxLength={80}
                        placeholder="Ej. Bancolombia, Davivienda, Nequi"
                        value={profile.bankName || ""}
                        onChange={(e) => updateProfile({ bankName: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Tipo de cuenta</span>
                      <select
                        value={profile.accountType || ""}
                        onChange={(e) => updateProfile({ accountType: e.target.value })}
                      >
                        <option value="">Seleccionar…</option>
                        <option value="AHORROS">Cuenta de ahorros</option>
                        <option value="CORRIENTE">Cuenta corriente</option>
                        <option value="BILLETERA">Billetera digital (Nequi / Daviplata)</option>
                      </select>
                    </label>
                    <label>
                      <span>Número de cuenta</span>
                      <input
                        maxLength={50}
                        placeholder="Ej. 123-456789-00"
                        value={profile.accountNumber || ""}
                        onChange={(e) => updateProfile({ accountNumber: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Titular de la cuenta</span>
                      <input
                        maxLength={140}
                        placeholder="Nombre del titular"
                        value={profile.accountHolder || ""}
                        onChange={(e) => updateProfile({ accountHolder: e.target.value })}
                      />
                    </label>
                  </div>
                </div>

                <div className="technical-subcard">
                  <h5>3. Datos legales, tributarios y seguridad social</h5>
                  <div className="technical-inline-grid" style={{ margin: 0 }}>
                    <label>
                      <span>Tipo de documento</span>
                      <select
                        value={profile.documentType || "CC"}
                        onChange={(e) => updateProfile({ documentType: e.target.value })}
                      >
                        <option value="CC">Cédula de ciudadanía (CC)</option>
                        <option value="CE">Cédula de extranjería (CE)</option>
                        <option value="NIT">NIT</option>
                        <option value="PASAPORTE">Pasaporte</option>
                      </select>
                    </label>
                    <label>
                      <span>Número de documento</span>
                      <input
                        maxLength={40}
                        placeholder="Ej. 1047123456"
                        value={profile.documentNumber || ""}
                        onChange={(e) => updateProfile({ documentNumber: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>RUT / NIT</span>
                      <input
                        maxLength={40}
                        placeholder="Ej. 1047123456-1"
                        value={profile.rutNumber || ""}
                        onChange={(e) => updateProfile({ rutNumber: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Régimen tributario</span>
                      <select
                        value={profile.taxRegime || ""}
                        onChange={(e) => updateProfile({ taxRegime: e.target.value })}
                      >
                        <option value="">Seleccionar…</option>
                        <option value="NO_RESPONSABLE_IVA">Persona natural · No responsable de IVA</option>
                        <option value="RESPONSABLE_IVA">Persona natural · Responsable de IVA</option>
                        <option value="REGIMEN_SIMPLE">Régimen Simple de Tributación (RST)</option>
                        <option value="PERSONA_JURIDICA">Persona jurídica / SAS</option>
                      </select>
                    </label>
                    <label>
                      <span>Licencia SST</span>
                      <input
                        maxLength={80}
                        placeholder="Resolución / número de licencia"
                        value={profile.sstLicense || ""}
                        onChange={(e) => updateProfile({ sstLicense: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>EPS</span>
                      <input
                        maxLength={80}
                        placeholder="Ej. SURA, Sanitas, Nueva EPS"
                        value={profile.eps || ""}
                        onChange={(e) => updateProfile({ eps: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>ARL</span>
                      <input
                        maxLength={80}
                        placeholder="Ej. ARL SURA, Positiva, Colmena"
                        value={profile.arl || ""}
                        onChange={(e) => updateProfile({ arl: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Fondo de pensiones (AFP)</span>
                      <input
                        maxLength={80}
                        placeholder="Ej. Porvenir, Protección, Colpensiones"
                        value={profile.afp || ""}
                        onChange={(e) => updateProfile({ afp: e.target.value })}
                      />
                    </label>
                  </div>
                </div>

                <label>
                  <span>Motivo del cambio<TechnicalRequiredMark /></span>
                  <textarea
                    required
                    rows={2}
                    maxLength={10000}
                    placeholder="Ej. Actualización de cuenta bancaria y RUT para pagos"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <p className="technical-muted" style={{ margin: 0 }}>
                  Desactivar conserva el historial. La habilitación PILA y el
                  acceso a la cuenta se administran por sus propios controles.
                </p>
              </div>
              <footer>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={busy}
                >
                  {busy ? "Guardando…" : "Guardar ficha"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
