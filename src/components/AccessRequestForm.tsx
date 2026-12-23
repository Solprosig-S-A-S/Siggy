import React, { useState } from "react";
import { getRuntimeConfig } from "../lib/supabase";
import { APP_ROLES, AppRole, ROLE_LABELS } from "../../supabase/functions/_shared/accessControl.ts";
import { emailError } from "../../supabase/functions/_shared/inputConstraints.ts";

const ROLE_DESCRIPTIONS: Record<Exclude<AppRole, "gerencia_general">, string> = {
  admin_operaciones: "Coordinación general, despacho, seguridad social y auditorías.",
  ludica_vivencial: "Catálogo pedagógico y propuestas de Línea A · Lúdica.",
  tecnica_higiene: "Línea B · Consultoría Técnica: órdenes de servicio, proyectos y seguimiento técnico.",
  facilitador_externo: "Agenda asignada, soporte de seguridad social y actas de campo.",
};

export function AccessRequestForm({ onBack }: { onBack: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [role, setRole] = useState<Exclude<AppRole, "gerencia_general">>("facilitador_externo");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  return (
    <div className="access-request-shell">
      {!sent ? (
        <form
          onSubmit={async event => {
            event.preventDefault();
            setBusy(true);
            setMessage("");
            try {
              const format = emailError(email, true);
              if (format) throw new Error(format);
              const config = getRuntimeConfig();
              const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/functions/v1/request-access`, {
                method: "POST",
                headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey },
                body: JSON.stringify({ display_name: name.trim(), email: email.trim(), requested_role: role, reason: reason.trim() }),
                signal: AbortSignal.timeout(15000),
              });
              const data = await response.json().catch(() => null);
              if (!response.ok) throw new Error(data?.message || "El servicio de solicitudes todavía no está disponible. Contacta con la administración.");
              setMessage(data.message);
              setSent(true);
            } catch (error) {
              setMessage(error instanceof Error ? error.message : "No se pudo enviar la solicitud.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="auth-grid-2col">
            <div className="auth-field-block">
              <label htmlFor="request-name">Nombre</label>
              <input
                id="request-name"
                required
                maxLength={150}
                autoComplete="name"
                placeholder="Tu nombre"
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </div>

            <div className="auth-field-block">
              <label htmlFor="request-email">Correo</label>
              <input
                id="request-email"
                type="email"
                required
                maxLength={150}
                autoComplete="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="nombre@empresa.com"
              />
            </div>
          </div>

          <div className="auth-field-block">
            <label htmlFor="request-role">Área de trabajo</label>
            <select
              id="request-role"
              className="input-clean"
              value={role}
              onChange={event => setRole(event.target.value as Exclude<AppRole, "gerencia_general">)}
            >
              {APP_ROLES.filter((value): value is Exclude<AppRole, "gerencia_general"> => value !== "gerencia_general").map(value => (
                <option key={value} value={value}>{ROLE_LABELS[value]}</option>
              ))}
            </select>
            <small className="auth-role-hint">{ROLE_DESCRIPTIONS[role]}</small>
          </div>

          <div className="auth-field-block">
            <label htmlFor="request-reason">
              <span>Motivo</span>
              <span className="auth-char-counter">{reason.length}/1000</span>
            </label>
            <textarea
              id="request-reason"
              required
              maxLength={1000}
              rows={2}
              placeholder="Cargo o actividad asignada en SOLPROSIG…"
              value={reason}
              onChange={event => setReason(event.target.value)}
            />
          </div>

          <button type="submit" className="auth-submit-btn" disabled={busy}>
            {busy ? "Enviando…" : "Enviar solicitud"}
          </button>
        </form>
      ) : (
        <div className="auth-success-box" role="status">
          <strong>Solicitud registrada</strong>
          <p>{message}</p>
        </div>
      )}

      {message && !sent && (
        <p className="auth-message is-error" role="alert">
          {message}
        </p>
      )}

      <div className="auth-footer-bar">
        <button className="auth-inline-link" type="button" onClick={onBack}>
          ← Volver a iniciar sesión
        </button>
      </div>
    </div>
  );
}
