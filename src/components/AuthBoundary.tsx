import { SavedOptionsProvider } from "./SavedOptions";
import { errorMessage } from "../lib/errors";
import React, { useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";
import { setAccountScope } from "../lib/accountStorage";
import { AuthenticatedIdentity, getCurrentSessionEmail, verifyCurrentIdentity } from "../services/authService";
import { passwordComposition } from "../services/accountProfile";
import { AuthGateModal } from "./AuthGateModal";
import { ROLE_LABELS } from "../../supabase/functions/_shared/accessControl.ts";

const App = React.lazy(() => import("../App").then(({ App }) => ({ default: App })));

function hasAuthSetupParams(): boolean {
  const params = new URLSearchParams(location.search);
  return params.has("recuperar") || params.has("establecer");
}

function hasPendingUrlToken(): boolean {
  const hash = location.hash || "";
  const search = location.search || "";
  return hash.includes("access_token=") || search.includes("code=") || search.includes("token_hash=");
}

function consumeUrlAuthError(): string | null {
  const hashParams = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  const searchParams = new URLSearchParams(location.search);
  const errorCode = hashParams.get("error_code") || searchParams.get("error_code");
  const errorDesc = hashParams.get("error_description") || searchParams.get("error_description");
  if (!errorCode && !errorDesc) return null;
  history.replaceState(null, "", location.pathname);
  if (errorCode === "otp_expired") {
    return "El enlace de correo ha caducado o ya fue utilizado. Solicita uno nuevo desde «Olvidé mi contraseña» o pide a Dirección reenviar el enlace.";
  }
  return "El enlace de autenticación no es válido o ha caducado. Solicita un nuevo enlace para continuar.";
}

export function AuthBoundary() {
  const [identity, setIdentity] = useState<AuthenticatedIdentity | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState(hasAuthSetupParams);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);

  const refresh = async () => {
    const current = ++revision.current;
    try {
      let timer: ReturnType<typeof setTimeout>;
      const next = await Promise.race([
        verifyCurrentIdentity(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("La comprobación de acceso tardó demasiado. Revisa la conexión y vuelve a intentarlo.")),
            20000,
          );
        }),
      ]).finally(() => clearTimeout(timer));
      if (current !== revision.current) return;
      setAccountScope(next?.id || null, next?.role || null);
      setIdentity(next);
      setSessionEmail(next?.email || null);
      if (!next && hasAuthSetupParams() && !hasPendingUrlToken()) {
        history.replaceState(null, "", location.pathname);
        setSetup(false);
        setError("Para establecer o recuperar tu contraseña, abre el enlace vigente enviado a tu correo.");
      } else {
        setError("");
      }
    } catch (err) {
      if (current === revision.current) {
        setAccountScope(null);
        setIdentity(null);
        const fallbackEmail = hasAuthSetupParams() ? await getCurrentSessionEmail() : null;
        if (current !== revision.current) return;
        setSessionEmail(fallbackEmail);
        if (!fallbackEmail && hasAuthSetupParams() && !hasPendingUrlToken()) {
          history.replaceState(null, "", location.pathname);
          setSetup(false);
        }
        setError(err instanceof Error ? errorMessage(err) : "No se pudo comprobar tu acceso.");
      }
    } finally {
      if (current === revision.current) setLoading(false);
    }
  };

  const logout = async () => {
    const client = getSupabaseClient();
    const { error } = client ? await client.auth.signOut({ scope: "local" }) : { error: null };
    if (error) {
      setError("No se pudo cerrar la sesión. Intenta nuevamente.");
      return;
    }
    revision.current++;
    if (hasAuthSetupParams()) history.replaceState(null, "", location.pathname);
    setAccountScope(null);
    setIdentity(null);
    setSessionEmail(null);
    setSetup(false);
    setPassword("");
    setConfirmation("");
    setError("");
    setLoading(false);
  };

  useEffect(() => {
    let disposed = false;
    const urlError = consumeUrlAuthError();
    if (urlError) {
      setSetup(false);
      setError(urlError);
    }
    void refresh();
    const client = getSupabaseClient();
    const subscription = client?.auth.onAuthStateChange((event: string) => {
      if (event === "SIGNED_OUT") {
        revision.current++;
        setAccountScope(null);
        setIdentity(null);
        setSessionEmail(null);
        setLoading(false);
        return;
      }
      if (event === "PASSWORD_RECOVERY") setSetup(true);
      // Supabase methods must run outside its auth callback lock.
      window.setTimeout(() => {
        if (!disposed) void refresh();
      }, 0);
    }).data.subscription;
    const onFocus = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const timer = window.setInterval(onFocus, 60000);
    return () => {
      disposed = true;
      revision.current++;
      subscription?.unsubscribe();
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    const userId = identity?.id;
    if (!client || !userId) return;
    const channel = client
      .channel(`siggy-access-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_user_access",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void refresh();
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [identity?.id]);

  if (loading) {
    return (
      <main className="auth-page">
        <section className="auth-access-card auth-loading-card" role="status">
          <div className="auth-brand">
            <span className="auth-brand-badge"><img className="solprosig-brand-image" src="/solprosig-logo.svg" alt="SOLPROSIG" width="28" height="28" /></span>
            <span>SOLPROSIG · SST ENTERPRISE</span>
          </div>
          <h1>Comprobando tu sesión…</h1>
          <p className="auth-lead-text">
            Verificando identidad autenticada y permisos activos en el servidor.
          </p>
        </section>
      </main>
    );
  }

  if (setup && (identity || sessionEmail)) {
    const hasMinLength = password.length >= 8;
    const hasLettersAndDigits = passwordComposition(password);
    const matchesConfirmation = password.length > 0 && password === confirmation;
    const activeEmail = identity?.email || sessionEmail || "";

    return (
      <main className="auth-page">
        <section className="auth-access-card">
          <div className="auth-brand">
            <span className="auth-brand-badge"><img className="solprosig-brand-image" src="/solprosig-logo.svg" alt="SOLPROSIG" width="28" height="28" /></span>
            <span>SOLPROSIG · ACTIVACIÓN DE CREDENCIALES</span>
          </div>
          <h1>Establece tu contraseña personal</h1>
          <p className="auth-lead-text">
            Cuenta verificada: <strong>{activeEmail}</strong>
            {identity ? ` (${ROLE_LABELS[identity.role]})` : ""}
          </p>

          <ul className="auth-password-checklist" aria-label="Requisitos de contraseña">
            <li data-ok={hasMinLength}>
              <span>{hasMinLength ? "Cumple" : "Pendiente"}</span>
              <span>Mínimo 8 caracteres ({password.length}/8)</span>
            </li>
            <li data-ok={hasLettersAndDigits}>
              <span>{hasLettersAndDigits ? "Cumple" : "Pendiente"}</span>
              <span>Incluye mayúsculas, minúsculas y números</span>
            </li>
            <li data-ok={matchesConfirmation}>
              <span>{matchesConfirmation ? "Coincide" : "Pendiente"}</span>
              <span>Ambas contraseñas coinciden exactamente</span>
            </li>
          </ul>

          <form
            onSubmit={async event => {
              event.preventDefault();
              setError("");
              if (password.length < 8) {
                setError("Utiliza al menos 8 caracteres.");
                return;
              }
              if (!hasLettersAndDigits) {
                setError("Incluye mayúsculas, minúsculas y números.");
                return;
              }
              if (password !== confirmation) {
                setError("Las contraseñas no coinciden.");
                return;
              }
              setSaving(true);
              try {
                const { error } = await getSupabaseClient()!.auth.updateUser({ password });
                if (error) throw new Error("No se pudo actualizar la contraseña. Solicita otro enlace si ha caducado.");
                setPassword("");
                setConfirmation("");
                history.replaceState(null, "", location.pathname);
                setSetup(false);
                await refresh();
              } catch (error) {
                setError(errorMessage(error));
              } finally {
                setSaving(false);
              }
            }}
          >
            <div className="auth-field-block">
              <label htmlFor="new-password">Nueva contraseña · mínimo 8 caracteres</label>
              <div className="auth-password-field">
                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(prev => !prev)}
                >
                  {showPassword ? "Ocultar" : "Mostrar"}
                </button>
              </div>
            </div>

            <div className="auth-field-block">
              <label htmlFor="confirm-password">Repite la contraseña</label>
              <input
                id="confirm-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmation}
                onChange={event => setConfirmation(event.target.value)}
              />
            </div>

            <button type="submit" className="action-btn-primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar contraseña y entrar"}
            </button>
            <button type="button" className="action-btn-outline" onClick={logout}>
              Cerrar sesión
            </button>
          </form>
          {error && (
            <p className="auth-message is-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </main>
    );
  }

  if (!identity) {
    return (
      <main className="auth-page">
        <AuthGateModal onAuthenticated={refresh} onSignOut={logout} error={error} onRetry={refresh} />
      </main>
    );
  }

  return (
    <React.Suspense fallback={
      <main className="auth-page">
        <p className="auth-access-card auth-loading-card" role="status">Cargando tu espacio de trabajo…</p>
      </main>
    }>
      <SavedOptionsProvider key={identity.id + ":" + identity.role}>
        <App identity={identity} onSignOut={logout} onProfileName={name=>setIdentity(old=>old?.id===identity.id?{...old,displayName:name}:old)} />
      </SavedOptionsProvider>
    </React.Suspense>
  );
}
