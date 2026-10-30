import React, { useState } from "react";
import { getSupabaseClient, isLiveSupabaseConfigured, saveRuntimeConfig } from "../lib/supabase";
import { AuthenticatedIdentity } from "../services/authService";
import { emailError } from "../../supabase/functions/_shared/inputConstraints.ts";
import { ROLE_LABELS } from "../../supabase/functions/_shared/accessControl.ts";
import { AccessRequestForm } from "./AccessRequestForm";

interface Props { identity?: AuthenticatedIdentity | null; onAuthenticated?: () => Promise<void>; onSignOut: () => Promise<void>; onClose?: () => void; error?: string; onRetry?: () => void }
export const AuthGateModal: React.FC<Props> = ({ identity, onAuthenticated, onSignOut, onClose, error: externalError, onRetry }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);
  const [projectUrl, setProjectUrl] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const configured = isLiveSupabaseConfigured();
  const [requesting, setRequesting] = useState(false);
  const login = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage(""); setFailure(false);
    try {
      const format = emailError(email, true); if (format) throw new Error(format);
      if (!password) throw new Error("Escribe tu contraseña para iniciar sesión.");
      const client = getSupabaseClient(); if (!client) throw new Error("Configura primero la conexión pública con Supabase.");
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.code === "email_not_confirmed" ? "Confirma tu correo desde el mensaje de invitación antes de entrar." : error.status === 429 ? "Se alcanzó el límite de intentos. Espera unos minutos y vuelve a intentarlo." : "No se pudo iniciar sesión. Comprueba tu correo y contraseña.");
      setPassword(""); await onAuthenticated?.();
    } catch (error) { setFailure(true); setMessage(error instanceof Error ? error.message : "No se pudo iniciar sesión."); }
    finally { setBusy(false); }
  };
  return <section className={`auth-access-card ${identity ? "auth-account-card" : ""}`} aria-label={identity ? "Mi cuenta" : "Acceso a SOLPROSIG"}>
    <div className="auth-brand">SG <span>SOLPROSIG</span></div>
    <h1>{identity ? "Mi cuenta" : requesting ? "Solicita tu acceso" : "Accede a tu espacio de trabajo"}</h1>
    {identity ? <><p>{identity.displayName}</p><dl><dt>Correo</dt><dd>{identity.email}</dd><dt>Perfil asignado</dt><dd>{ROLE_LABELS[identity.role]}</dd></dl><p className="auth-help">Los permisos los asigna la administración. Cambiar de pantalla no cambia tu perfil.</p><div className="auth-actions"><button className="action-btn-outline" type="button" onClick={onSignOut}>Cerrar sesión</button>{onClose && <button className="action-btn-primary" type="button" onClick={onClose}>Volver al trabajo</button>}</div></> : requesting ? <AccessRequestForm onBack={() => setRequesting(false)} /> : <>
      <p>Solo pueden entrar las cuentas habilitadas por la administración.</p>
      {!configured ? <form onSubmit={event => { event.preventDefault(); try { const url = new URL(projectUrl.trim()); if (url.protocol !== "https:") throw new Error("La URL de Supabase debe comenzar por https://."); saveRuntimeConfig({ supabaseUrl: url.origin, supabaseAnonKey: publicKey.trim() }); location.reload(); } catch (error) { setFailure(true); setMessage(error instanceof Error ? error.message : "No se pudo configurar la conexión."); } }}><label htmlFor="auth-project">URL del proyecto Supabase</label><input id="auth-project" type="url" required value={projectUrl} onChange={event => setProjectUrl(event.target.value)} placeholder="https://tu-proyecto.supabase.co" /><label htmlFor="auth-public-key">Clave pública de conexión</label><input id="auth-public-key" type="password" required value={publicKey} onChange={event => setPublicKey(event.target.value)} autoComplete="off" /><button className="action-btn-primary" type="submit">Guardar conexión</button><small>La clave pública identifica el proyecto. El acceso lo valida tu sesión.</small></form> : <form onSubmit={login}><label htmlFor="auth-email">Correo</label><input id="auth-email" type="email" inputMode="email" maxLength={150} required autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} placeholder="nombre@empresa.com" /><label htmlFor="auth-password">Contraseña</label><input id="auth-password" type="password" required autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /><button className="action-btn-primary" disabled={busy} type="submit">{busy ? "Comprobando acceso…" : "Iniciar sesión"}</button><button type="button" className="auth-text-button" disabled={busy} onClick={async () => { const format = emailError(email, true); if (format) { setFailure(true); setMessage(format); return; } setBusy(true); try { const { error } = await getSupabaseClient()!.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/?recuperar=1` }); if (error) throw new Error("No se pudo solicitar la recuperación. Intenta nuevamente."); setFailure(false); setMessage("Si la cuenta está registrada, recibirás un enlace para recuperar tu contraseña."); } catch (error) { setFailure(true); setMessage(error.message); } finally { setBusy(false); } }}>Olvidé mi contraseña</button></form>}
      {(externalError || message) && <p className={externalError || failure ? "auth-message is-error" : "auth-message"} role="alert">{externalError || message}</p>}
      {externalError && <div className="auth-actions">{onRetry && <button className="action-btn-outline" type="button" onClick={onRetry}>Volver a comprobar</button>}<button className="action-btn-outline" type="button" onClick={onSignOut}>Salir de esta sesión</button></div>}
      <p className="auth-help">¿Todavía no tienes cuenta? <button type="button" className="auth-text-button" disabled={!configured} onClick={() => setRequesting(true)}>Solicitar acceso</button></p>
    </>}
  </section>;
};
