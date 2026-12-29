import {StaffProfiles} from "./StaffProfiles";
import { SavedInput } from "./SavedOptions";
import { errorMessage } from "../lib/errors";
import React, { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";
import { APP_ROLES, ROLE_LABELS, AppRole, ACCESS_REQUEST_LEASE_MS } from "../../supabase/functions/_shared/accessControl.ts";
import { EmailField } from "./EmailField";
import { AuthenticatedIdentity } from "../services/authService";

function formatDateTimeBogota(iso: string | null | undefined): string {
  if (!iso) return "Sin ingresos registrados";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Sin ingresos registrados";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toLocaleString("es-CO");
  }
}

function RequestReviewCard({
  request,
  facilitators,
  busy,
  onApprove,
  onReject,
}: {
  request: any;
  facilitators: any[];
  busy: boolean;
  onApprove: (id: string, role: AppRole, facilitator: string, recover: boolean) => void;
  onReject: (id: string) => void;
}) {
  const [role, setRole] = useState<AppRole>(request.assigned_role || request.requested_role);
  const [facilitator, setFacilitator] = useState(
    () => facilitators.find(person => request.user_id && person.user_id === request.user_id)?.id || "",
  );
  useEffect(() => {
    if (request.assigned_role) setRole(request.assigned_role);
  }, [request.assigned_role]);
  useEffect(() => {
    const linked = facilitators.find(person => request.user_id && person.user_id === request.user_id)?.id;
    if (linked) setFacilitator(linked);
  }, [request.user_id, facilitators]);
  const interrupted =
    request.state === "processing" &&
    (!request.processing_started_at || Date.now() - Date.parse(request.processing_started_at) >= ACCESS_REQUEST_LEASE_MS);
  const canComplete = ["pending", "error"].includes(request.state) || interrupted;
  const label =
    request.state === "pending"
      ? "Pendiente de aprobación"
      : interrupted
        ? "Operación interrumpida"
        : request.state === "error"
          ? "Requiere revisión"
          : "Procesando";
  const candidates = facilitators.filter(person => !person.user_id || (request.user_id && person.user_id === request.user_id));

  return (
    <article className="access-request-card" data-state={request.state}>
      <header>
        <div>
          <strong>{request.display_name}</strong>
          <p>{request.email}</p>
          <small className="access-request-meta">
            Solicitó: <strong>{ROLE_LABELS[request.requested_role as AppRole] || request.requested_role}</strong>
            {request.created_at ? ` · ${formatDateTimeBogota(request.created_at)}` : ""}
          </small>
        </div>
        <span className="status-pill" data-state={request.state}>
          {label}
        </span>
      </header>
      <p className="access-request-reason">{request.reason}</p>
      {request.processing_note && <p className="auth-message is-error">{request.processing_note}</p>}
      {request.state === "processing" && !interrupted && (
        <p className="auth-help">
          Actualiza para consultar el resultado. Si la operación se interrumpe, podrás recuperarla después de 15 minutos.
        </p>
      )}
      <div className="access-request-actions">
        <label>
          Perfil que se concederá
          <select
            className="input-clean"
            value={role}
            disabled={busy || !canComplete}
            onChange={event => setRole(event.target.value as AppRole)}
          >
            {APP_ROLES.map(value => (
              <option key={value} value={value}>
                {ROLE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        {role === "facilitador_externo" && (
          <label>
            Ficha del facilitador
            <select
              className="input-clean"
              value={facilitator}
              disabled={busy || !canComplete}
              onChange={event => setFacilitator(event.target.value)}
            >
              <option value="">Selecciona la ficha de esta persona</option>
              {candidates.map(person => (
                <option key={person.id} value={person.id}>
                  {person.nombre_completo}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="action-btn-primary"
          type="button"
          disabled={busy || !canComplete || (role === "facilitador_externo" && !facilitator)}
          onClick={() => onApprove(request.id, role, facilitator, request.state !== "pending")}
        >
          {request.state === "pending" ? "Aprobar y enviar invitación" : "Reintentar y completar"}
        </button>
        <button
          className="action-btn-outline"
          type="button"
          disabled={busy || !["pending", "error"].includes(request.state)}
          onClick={() => onReject(request.id)}
        >
          Rechazar solicitud
        </button>
      </div>
    </article>
  );
}

const EMPTY_FACILITATOR_FORM = {
  nombre_completo: "",
  tipo_documento: "CC",
  documento_identidad: "",
  telefono: "",
  email: "",
  especialidad: "",
  municipio_base: "",
  licencia_sst_numero: "",
  linea_operativa: "MIXTA",
  tarifa_hora: 0,
  banco_nombre: "",
  tipo_cuenta_bancaria: "",
  numero_cuenta_bancaria: "",
  titular_cuenta: "",
  rut_numero: "",
  regimen_tributario: "",
  eps_nombre: "",
  arl_nombre: "",
  afp_nombre: "",
};

function FacilitatorRegistration({ busy, onCreate }: { busy: boolean; onCreate: (values: typeof EMPTY_FACILITATOR_FORM) => Promise<boolean> }) {
  const [values, setValues] = useState(EMPTY_FACILITATOR_FORM);
  return (
    <details id="new-facilitator" className="access-request-card access-collapsible-card">
      <summary>+ Crear facilitador o consultor</summary>
      <form
        className="user-invite-form"
        onSubmit={async event => {
          event.preventDefault();
          if (await onCreate(values)) setValues(EMPTY_FACILITATOR_FORM);
        }}
      >
        <fieldset>
          <legend>Ficha del facilitador</legend>
          <label>Línea<select className="input-clean" value={values.linea_operativa} onChange={e=>setValues({...values,linea_operativa:e.target.value})}>
            <option value="MIXTA">Ambas</option><option value="LUDICA_VIVENCIAL">Lúdica</option><option value="TECNICA_HIGIENE">Técnica</option>
          </select></label>
          <div style={{ display: "grid", gap: 10 }}>
            <label>
              Nombre completo
              <input
                className="input-clean"
                maxLength={150}
                required
                value={values.nombre_completo}
                onChange={event => setValues(previous => ({ ...previous, nombre_completo: event.target.value }))}
              />
            </label>
            <div className="grid-responsive-two">
              <label>
                Tipo de documento
                <select
                  className="input-clean"
                  value={values.tipo_documento}
                  onChange={event => setValues(previous => ({ ...previous, tipo_documento: event.target.value }))}
                >
                  <option value="CC">Cédula de ciudadanía (CC)</option>
                  <option value="CE">Cédula de extranjería (CE)</option>
                  <option value="NIT">NIT</option>
                  <option value="PASAPORTE">Pasaporte</option>
                </select>
              </label>
              <label>
                Número de documento (opcional)
                <input
                  className="input-clean"
                  maxLength={20}
                  placeholder="Puedes completarlo después"
                  value={values.documento_identidad}
                  onChange={event => setValues(previous => ({ ...previous, documento_identidad: event.target.value }))}
                />
              </label>
            </div>
            <div className="grid-responsive-two">
              <label>
                Teléfono
                <input
                  className="input-clean"
                  maxLength={50}
                  required
                  value={values.telefono}
                  onChange={event => setValues(previous => ({ ...previous, telefono: event.target.value }))}
                />
              </label>
              <EmailField
                id="facilitator-email"
                label="Correo del facilitador"
                value={values.email}
                onChange={email => setValues(previous => ({ ...previous, email }))}
              />
            </div>
            <div className="grid-responsive-two">
              <label>
                Especialidad
                <SavedInput catalog="specialty"
                  className="input-clean"
                  maxLength={150}
                  required
                  value={values.especialidad}
                  onChange={event => setValues(previous => ({ ...previous, especialidad: event.target.value }))}
                />
              </label>
              <label>
                Municipio base
                <SavedInput catalog="municipality"
                  className="input-clean"
                  maxLength={100}
                  required
                  placeholder="Ej. Cartagena"
                  value={values.municipio_base}
                  onChange={event => setValues(previous => ({ ...previous, municipio_base: event.target.value }))}
                />
              </label>
            </div>
            <div className="grid-responsive-two">
              <label>
                Licencia SST (si corresponde)
                <input
                  className="input-clean"
                  maxLength={80}
                  value={values.licencia_sst_numero}
                  onChange={event => setValues(previous => ({ ...previous, licencia_sst_numero: event.target.value }))}
                />
              </label>
              <label>
                Tarifa por hora registrada (COP)
                <input
                  className="input-clean"
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={values.tarifa_hora || ""}
                  onChange={event => setValues(previous => ({ ...previous, tarifa_hora: Number(event.target.value) }))}
                />
              </label>
            </div>
          </div>
        </fieldset>

        <details><summary>Banco, datos legales y seguridad social (opcional)</summary>
        <fieldset>
          <legend>2. Datos bancarios para pagos</legend>
          <div className="grid-responsive-two" style={{ gap: 10 }}>
            <label>
              Banco o entidad
              <SavedInput catalog="bank"
                className="input-clean"
                maxLength={80}
                placeholder="Ej. Bancolombia, Davivienda, Nequi"
                value={values.banco_nombre}
                onChange={event => setValues(previous => ({ ...previous, banco_nombre: event.target.value }))}
              />
            </label>
            <label>
              Tipo de cuenta
              <select
                className="input-clean"
                value={values.tipo_cuenta_bancaria}
                onChange={event => setValues(previous => ({ ...previous, tipo_cuenta_bancaria: event.target.value }))}
              >
                <option value="">Seleccionar…</option>
                <option value="AHORROS">Cuenta de ahorros</option>
                <option value="CORRIENTE">Cuenta corriente</option>
                <option value="BILLETERA">Billetera digital (Nequi / Daviplata)</option>
              </select>
            </label>
            <label>
              Número de cuenta
              <input
                className="input-clean"
                maxLength={50}
                placeholder="Ej. 123-456789-00"
                value={values.numero_cuenta_bancaria}
                onChange={event => setValues(previous => ({ ...previous, numero_cuenta_bancaria: event.target.value }))}
              />
            </label>
            <label>
              Titular de la cuenta
              <input
                className="input-clean"
                maxLength={140}
                placeholder="Si se deja vacío, usa el nombre completo"
                value={values.titular_cuenta}
                onChange={event => setValues(previous => ({ ...previous, titular_cuenta: event.target.value }))}
              />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>3. Datos legales, tributarios y seguridad social</legend>
          <div className="grid-responsive-two" style={{ gap: 10 }}>
            <label>
              RUT / NIT
              <input
                className="input-clean"
                maxLength={40}
                placeholder="Ej. 1047123456-1"
                value={values.rut_numero}
                onChange={event => setValues(previous => ({ ...previous, rut_numero: event.target.value }))}
              />
            </label>
            <label>
              Régimen tributario
              <select
                className="input-clean"
                value={values.regimen_tributario}
                onChange={event => setValues(previous => ({ ...previous, regimen_tributario: event.target.value }))}
              >
                <option value="">Seleccionar…</option>
                <option value="NO_RESPONSABLE_IVA">Persona natural · No responsable de IVA</option>
                <option value="RESPONSABLE_IVA">Persona natural · Responsable de IVA</option>
                <option value="REGIMEN_SIMPLE">Régimen Simple de Tributación (RST)</option>
                <option value="PERSONA_JURIDICA">Persona jurídica / SAS</option>
              </select>
            </label>
            <label>
              EPS
              <input
                className="input-clean"
                maxLength={80}
                placeholder="Ej. SURA, Sanitas, Nueva EPS"
                value={values.eps_nombre}
                onChange={event => setValues(previous => ({ ...previous, eps_nombre: event.target.value }))}
              />
            </label>
            <label>
              ARL
              <input
                className="input-clean"
                maxLength={80}
                placeholder="Ej. ARL, Positiva, Colmena"
                value={values.arl_nombre}
                onChange={event => setValues(previous => ({ ...previous, arl_nombre: event.target.value }))}
              />
            </label>
            <label>
              Fondo de pensiones (AFP)
              <input
                className="input-clean"
                maxLength={80}
                placeholder="Ej. Porvenir, Protección, Colpensiones"
                value={values.afp_nombre}
                onChange={event => setValues(previous => ({ ...previous, afp_nombre: event.target.value }))}
              />
            </label>
          </div>
        </fieldset>

        </details>
        <p className="text-muted">Puedes completar los datos opcionales después. La invitación se envía por separado.</p>
        <button className="action-btn-primary" type="submit" disabled={busy}>
          Crear facilitador
        </button>
      </form>
    </details>
  );
}

export function UserAccessPanel({ identity }: { identity: AuthenticatedIdentity }) {
  const [users, setUsers] = useState<any[]>([]);
  const [facilitators, setFacilitators] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AppRole>("facilitador_externo");
  const [facilitatorId, setFacilitatorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [isErrorNotice, setIsErrorNotice] = useState(false);

  // Filters for the Users directory
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [editingFac, setEditingFac] = useState<Record<string, any> | null>(null);

  const invoke = async (body: Record<string, unknown>) => {
    const client = getSupabaseClient();
    if (!client) throw new Error("Configura Supabase antes de administrar las cuentas.");
    const { data, error } = await client.functions.invoke("manage-users", { body });
    if (error) {
      let message = "No se pudo completar la operación. Comprueba el despliegue de manage-users.";
      try {
        message = (await error.context.clone().json()).message || message;
      } catch {}
      throw new Error(message);
    }
    return data;
  };

  const load = async () => {
    const data = await invoke({ action: "list" });
    setUsers((data.users || []).map((user:{role:AppRole})=>({...user,savedRole:user.role})));
    setFacilitators(data.facilitators || []);
    setRequests(data.requests || []);
  };

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setIsErrorNotice(false);
    try {
      const data = await invoke(body);
      setNotice(data.message);
      await load();
    } catch (error) {
      setIsErrorNotice(true);
      setNotice(errorMessage(error));
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load().catch(error => {
      setIsErrorNotice(true);
      setNotice(errorMessage(error));
    });
  }, []);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter(user => {
      if (roleFilter !== "ALL" && user.role !== roleFilter) return false;
      if (statusFilter === "ACTIVE" && !user.active) return false;
      if (statusFilter === "INACTIVE" && user.active) return false;
      if (statusFilter === "INVITED" && !user.invited) return false;
      if (!q) return true;
      return (
        String(user.display_name || "").toLowerCase().includes(q) ||
        String(user.email || "").toLowerCase().includes(q) ||
        String(user.facilitator_name || "").toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const activeUsersCount = users.filter(u => u.active).length;
  const invitedUsersCount = users.filter(u => u.invited).length;
  const availableFacilitatorsCount = facilitators.filter(f => !f.user_id).length;

  return (
    <main className="module-container user-access-workspace">
      <section className="work-panel">
        <header className="panel-header">
          <div>
            <span className="panel-step-badge">DIRECCIÓN · CONTROL DE ACCESO</span>
            <h2>Usuarios, Solicitudes y Permisos</h2>
            <button type="button" className="action-btn-primary" onClick={()=>{
              const panel = document.querySelector<HTMLDetailsElement>("#new-facilitator");
              if(panel){panel.open=true;panel.scrollIntoView({block:"start"});panel.querySelector("input")?.focus();}
            }}>+ Facilitador</button>
          </div>
          <button
            className="action-btn-outline"
            disabled={busy}
            type="button"
            onClick={() => {
              setIsErrorNotice(false);
              void load().catch(error => {
                setIsErrorNotice(true);
                setNotice(errorMessage(error));
              });
            }}
          >
            {busy ? "Actualizando…" : "Actualizar"}
          </button>
        </header>

        <div className="panel-body">
          <div className="user-access-kpi-grid" aria-label="Resumen de cuentas y accesos">
            <div className="user-access-kpi-card">
              <span>Cuentas activas</span>
              <strong>
                {activeUsersCount} <small>/ {users.length} registradas</small>
              </strong>
            </div>
            <div className="user-access-kpi-card" data-highlight={requests.length > 0}>
              <span>Solicitudes por revisar</span>
              <strong>{requests.length}</strong>
            </div>
            <div className="user-access-kpi-card">
              <span>Invitaciones pendientes</span>
              <strong>{invitedUsersCount}</strong>
            </div>
            <div className="user-access-kpi-card">
              <span>Fichas de facilitador</span>
              <strong>
                {facilitators.length} <small>({availableFacilitatorsCount} sin cuenta)</small>
              </strong>
            </div>
          </div>

          <p className="user-access-intro">
            Invita a cada persona con el perfil que necesita. Suspender o bloquear una cuenta se guarda de inmediato e impide sus operaciones en el servidor y en Auth en tiempo real.
          </p>

          {notice && (
            <p className={`auth-message ${isErrorNotice ? "is-error" : ""}`} role="status">
              {notice}
            </p>
          )}

          <section className="user-access-section" aria-label="Solicitudes de acceso">
            <div className="user-access-section-header">
              <h3>Solicitudes por revisar ({requests.length})</h3>
            </div>
            {requests.length ? (
              <div className="access-requests-list">
                {requests.map(request => (
                  <RequestReviewCard
                    key={request.id}
                    request={request}
                    facilitators={facilitators}
                    busy={busy}
                    onApprove={(request_id, role, facilitator_id, recover) => {
                      void act({
                        action: recover ? "recover_request" : "approve_request",
                        request_id,
                        role,
                        facilitator_id,
                      });
                    }}
                    onReject={request_id => {
                      void act({ action: "reject_request", request_id });
                    }}
                  />
                ))}
              </div>
            ) : (
              <p className="user-access-empty">No hay solicitudes pendientes de revisión.</p>
            )}
          </section>

          <div className="user-access-drawers-grid">
            <FacilitatorRegistration
              busy={busy}
              onCreate={async facilitator => {
                setBusy(true); setIsErrorNotice(false);
                try {
                  await invoke({action:"create_facilitator",facilitator});
                  setNotice("Ficha creada. Puedes enviar la invitación desde Usuarios.");
                  await load().catch(()=>setNotice("Ficha creada. Actualiza el directorio para verla."));
                  return true;
                } catch(error) { setIsErrorNotice(true); setNotice(errorMessage(error)); return false; }
                finally { setBusy(false); }
              }}
            />

            <details className="access-request-card access-collapsible-card">
              <summary>Invitar directamente a una persona</summary>
              <form
                className="user-invite-form"
                onSubmit={async event => {
                  event.preventDefault();
                  setBusy(true);
                  setIsErrorNotice(false);
                  try {
                    const data = await invoke({
                      action: "invite",
                      email,
                      display_name: name,
                      role,
                      facilitator_id: facilitatorId,
                    });
                    setNotice(data.message);
                    setEmail("");
                    setName("");
                    setFacilitatorId("");
                    await load();
                  } catch (error) {
                    setIsErrorNotice(true);
                    setNotice(errorMessage(error));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Nombre
                  <input
                    className="input-clean"
                    value={name}
                    maxLength={150}
                    required
                    onChange={event => setName(event.target.value)}
                  />
                </label>
                <EmailField id="invite-email" label="Correo de la invitación" value={email} onChange={setEmail} />
                <label>
                  Perfil
                  <select
                    className="input-clean"
                    value={role}
                    onChange={event => setRole(event.target.value as AppRole)}
                  >
                    {APP_ROLES.map(value => (
                      <option key={value} value={value}>
                        {ROLE_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
                {role === "facilitador_externo" && (
                  <label>
                    Ficha del facilitador
                    <select
                      className="input-clean"
                      value={facilitatorId}
                      required
                      onChange={event => setFacilitatorId(event.target.value)}
                    >
                      <option value="">Selecciona una ficha sin cuenta</option>
                      {facilitators
                        .filter(person => !person.user_id)
                        .map(person => (
                          <option key={person.id} value={person.id}>
                            {person.nombre_completo}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <button type="submit" className="action-btn-primary" disabled={busy}>
                  {busy ? "Procesando…" : "Enviar invitación"}
                </button>
              </form>
            </details>
          </div>

          <section className="user-access-section" aria-label="Directorio de cuentas registradas">
            <div className="user-access-toolbar">
              <h3>Directorio de cuentas ({filteredUsers.length})</h3>
              <div className="user-access-filters">
                <input
                  type="search"
                  className="input-clean"
                  placeholder="Buscar por nombre, correo o ficha…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  aria-label="Buscar cuentas"
                />
                <select
                  className="input-clean"
                  value={roleFilter}
                  onChange={e => setRoleFilter(e.target.value)}
                  aria-label="Filtrar por perfil"
                >
                  <option value="ALL">Todos los perfiles</option>
                  {APP_ROLES.map(r => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <select
                  className="input-clean"
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  aria-label="Filtrar por estado"
                >
                  <option value="ALL">Todos los estados</option>
                  <option value="ACTIVE">Activos</option>
                  <option value="INACTIVE">Suspendidos</option>
                  <option value="INVITED">Invitación pendiente</option>
                </select>
              </div>
            </div>

            <div className="table-touch-container">
              <table className="financial-breakdown-table user-directory-table">
                <thead>
                  <tr>
                    <th>Persona y actividad</th>
                    <th>Perfil y ficha vinculada</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map(user => {
                    const isSelf = user.user_id === identity.id;
                    const availableFacilitatorsForRow = facilitators.filter(
                      person => !person.user_id || person.user_id === user.user_id,
                    );
                    return (
                      <tr key={user.user_id} data-inactive={!user.active}>
                        <td>
                          <div className="user-cell-identity">
                            <strong>{user.display_name || user.email}</strong>
                            {isSelf && <span className="user-badge-self">Tu cuenta</span>}
                            {user.invited && <span className="user-badge-pending">Invitación pendiente de completar</span>}
                          </div>
                          <p className="user-cell-email">{user.email}</p>
                          <small className="user-cell-meta">
                            Último ingreso: {formatDateTimeBogota(user.last_sign_in_at)}
                          </small>
                        </td>

                        <td>
                          <div className="user-cell-role-stack">
                            <select
                              className="input-clean"
                              value={user.role}
                              disabled={busy || isSelf}
                              onChange={event =>
                                setUsers(previous =>
                                  previous.map(row =>
                                    row.user_id === user.user_id ? { ...row, role: event.target.value } : row,
                                  ),
                                )
                              }
                            >
                              {APP_ROLES.map(value => (
                                <option key={value} value={value}>
                                  {ROLE_LABELS[value]}
                                </option>
                              ))}
                            </select>

                            {user.savedRole!==user.role && <small>Al sustituir el perfil se retiran los permisos adicionales. Guarda el cambio antes de suspender o reactivar.</small>}
                            {!isSelf && user.active && user.savedRole===user.role && <StaffProfiles refresh={load} key={user.user_id} target={user.user_id} role={user.role} disabled={busy}/>}
                            {(user.role === "facilitador_externo" || user.facilitator_id) && (
                              <select
                                className="input-clean user-facilitator-select"
                                value={user.facilitator_id || ""}
                                disabled={busy || isSelf}
                                aria-label={`Ficha de facilitador para ${user.display_name || user.email}`}
                                onChange={event =>
                                  setUsers(previous =>
                                    previous.map(row =>
                                      row.user_id === user.user_id
                                        ? { ...row, facilitator_id: event.target.value || null }
                                        : row,
                                    ),
                                  )
                                }
                              >
                                <option value="">
                                  {user.role === "facilitador_externo"
                                    ? "Selecciona ficha de facilitador…"
                                    : "Sin ficha de facilitador vinculada"}
                                </option>
                                {availableFacilitatorsForRow.map(person => (
                                  <option key={person.id} value={person.id}>
                                    Ficha: {person.nombre_completo}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </td>

                        <td>
                          <label className="user-active-toggle">
                            <input
                              type="checkbox"
                              checked={user.active}
                              title={user.savedRole!==user.role?"Guarda el cambio de perfil antes de modificar el estado.":undefined}
                              disabled={busy || isSelf || user.savedRole!==user.role}
                              onChange={event => {
                                const nextActive = event.target.checked;
                                if (nextActive && user.role === "facilitador_externo" && !user.facilitator_id) {
                                  setIsErrorNotice(true);
                                  setNotice("Selecciona primero una ficha de facilitador activa antes de reactivar esta cuenta.");
                                  return;
                                }
                                setUsers(previous =>
                                  previous.map(row =>
                                    row.user_id === user.user_id ? { ...row, active: nextActive } : row,
                                  ),
                                );
                                void act({
                                  action: "update",
                                  user_id: user.user_id,
                                  role: user.role,
                                  active: nextActive,
                                  facilitator_id: user.facilitator_id || "",
                                });
                              }}
                            />
                            <span>{user.active ? "Activo" : "Suspendido"}</span>
                          </label>
                        </td>

                        <td>
                          <div className="user-row-actions">
                            <button
                              type="button"
                              className="action-btn-outline"
                              disabled={busy || isSelf || (user.active && user.role === "facilitador_externo" && !user.facilitator_id)}
                              title={
                                user.active && user.role === "facilitador_externo" && !user.facilitator_id
                                  ? "Selecciona una ficha de facilitador antes de guardar"
                                  : undefined
                              }
                              onClick={() => {
                                void act({
                                  action: "update",
                                  user_id: user.user_id,
                                  role: user.role,
                                  active: user.active,
                                  facilitator_id: user.facilitator_id || "",
                                });
                              }}
                            >
                              {isSelf ? "Tu cuenta" : "Guardar cambios"}
                            </button>

                            {user.facilitator_id && (
                              <button
                                type="button"
                                className="action-btn-outline"
                                disabled={busy}
                                title="Editar datos bancarios, tributarios y legales de este facilitador"
                                onClick={() => {
                                  const fac = facilitators.find(f => f.id === user.facilitator_id);
                                  if (fac) setEditingFac({ ...fac });
                                }}
                              >
                                Editar ficha
                              </button>
                            )}

                            {!isSelf && (
                              <button
                                type="button"
                                className="auth-text-button"
                                disabled={busy}
                                title="Enviar correo para establecer o recuperar contraseña"
                                onClick={() => {
                                  void act({ action: "resend_access_link", user_id: user.user_id });
                                }}
                              >
                                Enviar enlace de clave
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!filteredUsers.length && (
                <p className="user-access-empty">
                  {users.length
                    ? "Ninguna cuenta coincide con los filtros seleccionados."
                    : "No hay cuentas disponibles para mostrar. Comprueba la conexión y los permisos."}
                </p>
              )}
            </div>
          </section>
        </div>
      </section>

      {editingFac && (
        <div
          className="modal-backdrop-clean"
          onClick={() => !busy && setEditingFac(null)}
        >
          <div
            className="modal-surface-clean"
            style={{ maxWidth: 680 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">FICHA DE FACILITADOR</span>
                <h3 style={{ margin: "4px 0 0" }}>
                  {editingFac.nombre_completo}{editingFac.documento_identidad && " · "+(editingFac.tipo_documento||"CC")+" "+editingFac.documento_identidad}
                </h3>
              </div>
              <button
                type="button"
                className="action-btn-outline"
                disabled={busy}
                onClick={() => setEditingFac(null)}
              >
                Cerrar
              </button>
            </div>
            <form
              className="panel-body"
              style={{ display: "grid", gap: 14 }}
              onSubmit={(e) => {
                e.preventDefault();
                void act({
                  action: "update_facilitator",
                  facilitator_id: editingFac.id,
                  facilitator: editingFac,
                }).then(() => setEditingFac(null));
              }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                  {!editingFac.documento_identidad && <label>Número de documento (opcional)
                    <input className="input-clean" maxLength={20} value={editingFac.new_document || ""}
                      onChange={e=>setEditingFac({...editingFac,new_document:e.target.value})}/>
                  </label>}
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Teléfono</span>
                  <input className="input-clean" value={editingFac.telefono || ""} onChange={e => setEditingFac({ ...editingFac, telefono: e.target.value })} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Especialidad</span>
                  <SavedInput catalog="specialty" className="input-clean" value={editingFac.especialidad || ""} onChange={e => setEditingFac({ ...editingFac, especialidad: e.target.value })} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Municipio base</span>
                  <SavedInput catalog="municipality" className="input-clean" value={editingFac.municipio_base || ""} onChange={e => setEditingFac({ ...editingFac, municipio_base: e.target.value })} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Tarifa / hora (COP)</span>
                  <input className="input-clean" type="number" min={1} value={editingFac.tarifa_hora ?? ""} onChange={e => setEditingFac({ ...editingFac, tarifa_hora: e.target.value })} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Licencia SST</span>
                  <input className="input-clean" value={editingFac.licencia_sst_numero || ""} onChange={e => setEditingFac({ ...editingFac, licencia_sst_numero: e.target.value })} />
                </label>
              </div>

              <fieldset style={{ border: "1px solid var(--border-hairline, #e2e8f0)", borderRadius: 10, padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 700, padding: "0 6px" }}>Datos bancarios y tributarios</legend>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Banco / Billetera</span>
                    <SavedInput catalog="bank" maxLength={80} className="input-clean" value={editingFac.banco_nombre || ""} onChange={e => setEditingFac({ ...editingFac, banco_nombre: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Tipo de cuenta</span>
                    <select className="input-clean" value={editingFac.tipo_cuenta_bancaria || "AHORROS"} onChange={e => setEditingFac({ ...editingFac, tipo_cuenta_bancaria: e.target.value })}>
                      <option value="AHORROS">Ahorros</option>
                      <option value="CORRIENTE">Corriente</option>
                      <option value="BILLETERA">Billetera digital</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Número de cuenta</span>
                    <input className="input-clean" value={editingFac.numero_cuenta_bancaria || ""} onChange={e => setEditingFac({ ...editingFac, numero_cuenta_bancaria: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Titular</span>
                    <input className="input-clean" value={editingFac.titular_cuenta || ""} onChange={e => setEditingFac({ ...editingFac, titular_cuenta: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>RUT</span>
                    <input className="input-clean" value={editingFac.rut_numero || ""} onChange={e => setEditingFac({ ...editingFac, rut_numero: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Régimen tributario</span>
                    <select className="input-clean" value={editingFac.regimen_tributario || "NO_RESPONSABLE_IVA"} onChange={e => setEditingFac({ ...editingFac, regimen_tributario: e.target.value })}>
                      <option value="NO_RESPONSABLE_IVA">No responsable de IVA</option>
                      <option value="RESPONSABLE_IVA">Responsable de IVA</option>
                      <option value="REGIMEN_SIMPLE">Régimen Simple (RST)</option>
                      <option value="PERSONA_JURIDICA">Persona jurídica / SAS</option>
                    </select>
                  </label>
                </div>
              </fieldset>

              <fieldset style={{ border: "1px solid var(--border-hairline, #e2e8f0)", borderRadius: 10, padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 700, padding: "0 6px" }}>Seguridad social</legend>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>EPS</span>
                    <input className="input-clean" value={editingFac.eps_nombre || ""} onChange={e => setEditingFac({ ...editingFac, eps_nombre: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>ARL</span>
                    <input className="input-clean" value={editingFac.arl_nombre || ""} onChange={e => setEditingFac({ ...editingFac, arl_nombre: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>AFP (Pensión)</span>
                    <input className="input-clean" value={editingFac.afp_nombre || ""} onChange={e => setEditingFac({ ...editingFac, afp_nombre: e.target.value })} />
                  </label>
                </div>
              </fieldset>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="action-btn-outline" disabled={busy} onClick={() => setEditingFac(null)}>
                  Cancelar
                </button>
                <button type="submit" className="action-btn-primary" disabled={busy}>
                  {busy ? "Guardando..." : "Guardar ficha"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
