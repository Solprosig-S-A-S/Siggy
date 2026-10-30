import React, { useEffect, useRef, useState } from "react";
import { App } from "../App";
import { getSupabaseClient } from "../lib/supabase";
import { setAccountScope } from "../lib/accountStorage";
import { AuthenticatedIdentity, verifyCurrentIdentity } from "../services/authService";
import { AuthGateModal } from "./AuthGateModal";

export function AuthBoundary() {
  const [identity, setIdentity] = useState<AuthenticatedIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState(() => new URLSearchParams(location.search).has("recuperar") || new URLSearchParams(location.search).has("establecer"));
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const refresh = async () => {
    const current = ++revision.current;
    try {
      let timer: ReturnType<typeof setTimeout>;
      const next = await Promise.race([verifyCurrentIdentity(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("La comprobación de acceso tardó demasiado. Revisa la conexión y vuelve a intentarlo.")), 20000); })]).finally(() => clearTimeout(timer));
      if (current !== revision.current) return;
      setAccountScope(next?.id || null, next?.role || null); setIdentity(next); setError("");
    } catch (error) { if (current === revision.current) { setAccountScope(null); setIdentity(null); setError(error instanceof Error ? error.message : "No se pudo comprobar tu acceso."); } }
    finally { if (current === revision.current) setLoading(false); }
  };
  const logout = async () => {
    const client = getSupabaseClient();
    const { error } = client ? await client.auth.signOut({ scope: "local" }) : { error: null };
    if (error) { setError("No se pudo cerrar la sesión. Intenta nuevamente."); return; }
    revision.current++; setAccountScope(null); setIdentity(null); setSetup(false); setPassword(""); setConfirmation(""); setError(""); setLoading(false);
  };
  useEffect(() => {
    let disposed = false;
    void refresh();
    const client = getSupabaseClient();
    const subscription = client?.auth.onAuthStateChange((event: string) => {
      if (event === "SIGNED_OUT") { revision.current++; setAccountScope(null); setIdentity(null); setLoading(false); return; }
      if (event === "PASSWORD_RECOVERY") setSetup(true);
      // Supabase methods must run outside its auth callback lock.
      window.setTimeout(() => { if (!disposed) void refresh(); }, 0);
    }).data.subscription;
    const onFocus = () => { if (!document.hidden) void refresh(); };
    window.addEventListener("focus", onFocus); document.addEventListener("visibilitychange", onFocus);
    const timer = window.setInterval(onFocus, 60000);
    return () => { disposed = true; revision.current++; subscription?.unsubscribe(); clearInterval(timer); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, []);
  if (loading) return <main className="auth-page"><section className="auth-access-card" role="status"><div className="auth-brand">SG <span>SOLPROSIG</span></div><h1>Comprobando tu sesión…</h1></section></main>;
  if (!identity) return <main className="auth-page"><AuthGateModal onAuthenticated={refresh} onSignOut={logout} error={error} onRetry={refresh} /></main>;
  if (setup) return <main className="auth-page"><section className="auth-access-card"><div className="auth-brand">SG <span>SOLPROSIG</span></div><h1>Establece tu contraseña</h1><p>Tu cuenta: {identity.email}</p><form onSubmit={async event => { event.preventDefault(); setError(""); if (password.length < 12) { setError("Utiliza al menos 12 caracteres."); return; } if (password !== confirmation) { setError("Las contraseñas no coinciden."); return; } setSaving(true); try { const { error } = await getSupabaseClient()!.auth.updateUser({ password }); if (error) throw new Error("No se pudo actualizar la contraseña. Solicita otro enlace si ha caducado."); setPassword(""); setConfirmation(""); history.replaceState(null, "", location.pathname); setSetup(false); await refresh(); } catch (error) { setError(error.message); } finally { setSaving(false); } }}><label htmlFor="new-password">Nueva contraseña · mínimo 12 caracteres</label><input id="new-password" type="password" required minLength={12} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /><label htmlFor="confirm-password">Repite la contraseña</label><input id="confirm-password" type="password" required autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} /><button type="submit" className="action-btn-primary" disabled={saving}>{saving ? "Guardando…" : "Guardar contraseña y entrar"}</button><button type="button" className="action-btn-outline" onClick={logout}>Cerrar sesión</button></form>{error && <p className="auth-message is-error" role="alert">{error}</p>}</section></main>;
  return <App key={identity.id + ":" + identity.role} identity={identity} onSignOut={logout} />;
}
