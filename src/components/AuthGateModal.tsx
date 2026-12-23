import { errorMessage } from "../lib/errors";
import React, { useState } from "react";
import { getRuntimeConfig, getSupabaseClient, isLiveSupabaseConfigured, saveRuntimeConfig } from "../lib/supabase";
import { emailError } from "../../supabase/functions/_shared/inputConstraints.ts";
import { AccessRequestForm } from "./AccessRequestForm";

interface Props {
  onAuthenticated?: () => Promise<void>;
  onSignOut: () => Promise<void>;
  error?: string;
  onRetry?: () => void;
}

type AuthTabMode = "login" | "request" | "connection";

export const AuthGateModal: React.FC<Props> = ({
  onAuthenticated,
  onSignOut,
  error: externalError,
  onRetry,
}) => {
  const configured = isLiveSupabaseConfigured();
  const runtimeCfg = getRuntimeConfig();

  const [tabMode, setTabMode] = useState<AuthTabMode>(() => (configured ? "login" : "connection"));
  const effectiveTabMode: AuthTabMode = configured ? tabMode : "connection";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);

  const [projectUrl, setProjectUrl] = useState(runtimeCfg.supabaseUrl || "");
  const [publicKey, setPublicKey] = useState(runtimeCfg.supabaseAnonKey || "");

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setFailure(false);
    try {
      const format = emailError(email, true);
      if (format) throw new Error(format);
      if (!password) throw new Error("Escribe tu contraseña para iniciar sesión.");
      const client = getSupabaseClient();
      if (!client) throw new Error("Configura primero la conexión pública con Supabase.");
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        throw new Error(
          error.code === "email_not_confirmed"
            ? "Confirma tu correo desde el mensaje de invitación antes de entrar."
            : error.status === 429
              ? "Se alcanzó el límite de intentos. Espera unos minutos y vuelve a intentarlo."
              : "No se pudo iniciar sesión. Comprueba tu correo y contraseña.",
        );
      }
      setPassword("");
      await onAuthenticated?.();
    } catch (error) {
      setFailure(true);
      setMessage(error instanceof Error ? errorMessage(error) : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPasswordRecovery = async () => {
    const format = emailError(email, true);
    if (format) {
      setFailure(true);
      setMessage(`Para recuperar tu clave, escribe primero tu correo arriba: ${format}`);
      return;
    }
    setBusy(true);
    setMessage("");
    setFailure(false);
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error("Configura primero la conexión pública con Supabase.");
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${location.origin}/?recuperar=1`,
      });
      if (error) throw new Error("No se pudo solicitar la recuperación. Intenta nuevamente.");
      setFailure(false);
      setMessage("Si la cuenta está registrada, recibirás un enlace en tu correo para establecer una nueva contraseña.");
    } catch (error) {
      setFailure(true);
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConnection = (event: React.FormEvent) => {
    event.preventDefault();
    setFailure(false);
    setMessage("");
    try {
      const url = new URL(projectUrl.trim());
      if (url.protocol !== "https:") throw new Error("La URL de Supabase debe comenzar por https://.");
      saveRuntimeConfig({ supabaseUrl: url.origin, supabaseAnonKey: publicKey.trim() });
      location.reload();
    } catch (error) {
      setFailure(true);
      setMessage(error instanceof Error ? errorMessage(error) : "No se pudo configurar la conexión.");
    }
  };

  return (
    <div className="auth-minimal-stage">
      {/* Encabezado flotante minimalista (estilo GitHub) */}
      <header className="auth-minimal-header">
        <div className="auth-minimal-monogram" aria-hidden="true">
          <img className="solprosig-brand-image" src="/solprosig-logo.svg" alt="" width="40" height="40" />
        </div>
        <span className="auth-minimal-kicker">SOLPROSIG · CARTAGENA</span>
        <h1>
          {effectiveTabMode === "request"
            ? "Solicitar acceso"
            : effectiveTabMode === "connection"
              ? "Conexión con el servidor"
              : "Iniciar sesión en SIGGY"}
        </h1>
      </header>

      {/* Única superficie central minimalista */}
      <section className="auth-access-card auth-minimal-card" aria-label="Acceso a SOLPROSIG">
        {effectiveTabMode === "request" ? (
          <AccessRequestForm onBack={() => setTabMode("login")} />
        ) : effectiveTabMode === "connection" ? (
          <form onSubmit={handleSaveConnection}>
            <div className="auth-field-block">
              <label htmlFor="auth-project">URL del proyecto Supabase</label>
              <input
                id="auth-project"
                type="url"
                required
                value={projectUrl}
                onChange={event => setProjectUrl(event.target.value)}
                placeholder="https://tu-proyecto.supabase.co"
              />
            </div>
            <div className="auth-field-block">
              <label htmlFor="auth-public-key">Clave pública (anon)</label>
              <input
                id="auth-public-key"
                type="password"
                required
                value={publicKey}
                onChange={event => setPublicKey(event.target.value)}
                autoComplete="off"
                placeholder="eyJhbGciOiJIUzI1NiIs..."
              />
            </div>
            <button className="auth-submit-btn" type="submit">
              Guardar conexión
            </button>
            {configured && (
              <div className="auth-footer-bar">
                <button className="auth-inline-link" type="button" onClick={() => setTabMode("login")}>
                  ← Volver a iniciar sesión
                </button>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={login}>
            <div className="auth-field-block">
              <label htmlFor="auth-email">Correo electrónico</label>
              <input
                id="auth-email"
                type="email"
                inputMode="email"
                maxLength={150}
                required
                autoComplete="username"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="nombre@solprosig.com"
              />
            </div>

            <div className="auth-field-block">
              <div className="auth-label-split">
                <label htmlFor="auth-password">Contraseña</label>
                <button
                  type="button"
                  className="auth-inline-link"
                  disabled={busy}
                  onClick={handleRequestPasswordRecovery}
                >
                  ¿Olvidaste tu clave?
                </button>
              </div>
              <div className="auth-password-field">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(prev => !prev)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? "Ocultar" : "Ver"}
                </button>
              </div>
            </div>

            <button className="auth-submit-btn" disabled={busy} type="submit">
              <span>{busy ? "Verificando…" : "Continuar"}</span>
              {!busy && (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              )}
            </button>
          </form>
        )}

        {(externalError || message) && (
          <div className={externalError || failure ? "auth-message is-error" : "auth-message"} role="alert">
            <p>{externalError || message}</p>
            {externalError && (
              <div className="auth-actions">
                {onRetry && (
                  <button className="action-btn-outline" type="button" onClick={onRetry}>
                    Reintentar
                  </button>
                )}
                <button className="action-btn-outline" type="button" onClick={onSignOut}>
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Píldora inferior minimalista estilo GitHub */}
      {effectiveTabMode === "login" && (
        <div className="auth-minimal-callout">
          <span>¿No tienes cuenta activa?</span>
          <button
            type="button"
            className="auth-inline-link"
            disabled={!configured || busy}
            onClick={() => {
              setTabMode("request");
              setMessage("");
              setFailure(false);
            }}
          >
            Solicitar acceso a Dirección
          </button>
        </div>
      )}

      {/* Pie técnico minimalista en línea con la estética interna de SIGGY */}
      <footer className="auth-minimal-footer">
        <span className="auth-minimal-status" data-configured={configured}>
          <span className="auth-conn-dot" aria-hidden="true" />
          <span>{configured ? "Cloud conectado" : "Sin conexión"}</span>
        </span>
        <span className="auth-minimal-sep" aria-hidden="true">·</span>
        <span>Sede El Nuevo Bosque</span>
        <span className="auth-minimal-sep" aria-hidden="true">·</span>
        <button
          type="button"
          className="auth-minimal-ghost-link"
          onClick={() => {
            setTabMode(effectiveTabMode === "connection" && configured ? "login" : "connection");
            setMessage("");
            setFailure(false);
          }}
        >
          {effectiveTabMode === "connection" && configured ? "Acceso" : "Parámetros Cloud"}
        </button>
      </footer>
    </div>
  );
};
