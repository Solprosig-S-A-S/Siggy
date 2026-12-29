import React from "react";
import { errorMessage } from "../lib/errors";

interface AppErrorBoundaryState {
  hasError: boolean;
  errorTitle: string;
  errorDetail: string;
  errorCode: string;
  currentPath: string;
  copied: boolean;
}

function isUnknownRoute(pathname: string): boolean {
  const normalized = (pathname || "/").replace(/\/+$/, "") || "/";
  return normalized !== "/" && normalized !== "/index.html";
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    const path = typeof window !== "undefined" ? window.location.pathname : "/";
    const notFound = isUnknownRoute(path);
    this.state = {
      hasError: notFound,
      errorTitle: notFound ? "Página no encontrada (Error 404)" : "",
      errorDetail: notFound
        ? `La ruta «${path}» no existe en la plataforma SOLPROSIG SST.`
        : "",
      errorCode: notFound ? "HTTP_404_NOT_FOUND" : "",
      currentPath: path,
      copied: false,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    const moduleFailed = error instanceof Error && /dynamically imported module|module script|loading chunk|preload css/i.test(error.message);
    return {
      hasError: true,
      errorTitle: moduleFailed ? "No se pudo cargar esta parte de SIGGY" : "Se produjo una interrupción inesperada en la pantalla",
      errorDetail: moduleFailed ? "Comprueba la conexión y pulsa Recargar aplicación para obtener la versión actual." : errorMessage(error, "Error de ejecución en el navegador."),
      errorCode: error instanceof Error && error.name ? error.name : "RUNTIME_BOUNDARY_ERROR",
      currentPath: typeof window !== "undefined" ? window.location.pathname : "/",
      copied: false,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("[AppErrorBoundary] Error capturado:", error, errorInfo);
  }

  handleGoHome = (): void => {
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/");
    }
    this.setState({
      hasError: false,
      errorTitle: "",
      errorDetail: "",
      errorCode: "",
      currentPath: "/",
      copied: false,
    });
  };

  handleReload = (): void => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (isUnknownRoute(url.pathname)) {
        window.location.assign("/");
        return;
      }
      url.searchParams.set("_siggy_reload", String(Date.now()));
      window.location.replace(url.href);
    }
  };

  handleCopyDiagnostic = async (): Promise<void> => {
    const report = [
      `Código: ${this.state.errorCode}`,
      `Ruta: ${this.state.currentPath}`,
      `Detalle: ${this.state.errorDetail}`,
      `Fecha: ${new Date().toISOString()}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(report);
      this.setState({ copied: true });
    } catch {
      // Ignore clipboard permission errors
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const is404 = this.state.errorCode === "HTTP_404_NOT_FOUND";

    return (
      <main className="auth-page" role="alert" aria-live="assertive">
        <section className="auth-access-card" style={{ maxWidth: 560 }}>
          <div className="auth-brand">
            <span className="auth-brand-badge"><img className="solprosig-brand-image" src="/solprosig-logo.svg" alt="SOLPROSIG" width="28" height="28" /></span>
            <span>SOLPROSIG · SISTEMA DE PROTECCIÓN Y DIAGNÓSTICO</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
            <span
              className="status-pill"
              data-tone={is404 ? "warning" : "danger"}
              style={{ fontSize: 11, fontWeight: 700 }}
            >
              {is404 ? "ERROR 404 · RUTA NO ENCONTRADA" : `ERROR · ${this.state.errorCode}`}
            </span>
          </div>

          <h1 style={{ marginTop: 10 }}>{this.state.errorTitle}</h1>
          <p className="auth-lead-text">
            {is404
              ? "La dirección web que abriste no corresponde a ningún módulo activo. Tus datos y tu sesión siguen protegidos."
              : "La barrera de seguridad (Error Boundary) detuvo un fallo inesperado para evitar que la pantalla quede en blanco. Tus borradores y tu sesión están a salvo."}
          </p>

          <div
            className="surface-card"
            style={{
              padding: "12px 14px",
              marginTop: 12,
              marginBottom: 16,
              background: "var(--bg-canvas)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12.5,
            }}
          >
            <strong style={{ display: "block", marginBottom: 4 }}>
              Diagnóstico técnico:
            </strong>
            <code
              className="mono-code"
              style={{
                display: "block",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                color: "var(--ink-secondary)",
              }}
            >
              {this.state.errorDetail}
            </code>
          </div>

          <div className="flex-row-wrap" style={{ gap: 10 }}>
            <button
              type="button"
              className="action-btn-primary"
              onClick={this.handleGoHome}
            >
              Volver al panel principal
            </button>
            <button
              type="button"
              className="action-btn-outline"
              onClick={this.handleReload}
            >
              Recargar aplicación
            </button>
            <button
              type="button"
              className="action-btn-outline"
              onClick={() => void this.handleCopyDiagnostic()}
            >
              {this.state.copied ? "Diagnóstico copiado" : "Copiar diagnóstico"}
            </button>
          </div>
        </section>
      </main>
    );
  }
}

