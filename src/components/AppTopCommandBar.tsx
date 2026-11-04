import { canAccessModule } from "../../supabase/functions/_shared/accessControl.ts";
// ========================================================================================
// BARRA SUPERIOR DE COMANDO Y NAVEGACIÓN DE MACROPROCESOS (ENTERPRISE APP SHELL)
// ========================================================================================

import React, { useEffect, useRef } from "react";
import { RolSistema } from "../types/enterprise";
import { isLiveGeminiConfigured, isLiveSupabaseConfigured } from "../lib/supabase";

interface AppTopCommandBarProps {
  currentRole: RolSistema;
  activeModule: string;
  setActiveModule: (mod: any) => void;
  cotizacionesCount: number;
  facilitadoresBloqueadosCount: number;
  ordenesLogisticaCount: number;
  trainingDiffsCount: number;
  themeMode: "light" | "dark";
  onToggleTheme: () => void;
  onOpenAuthModal: () => void;
  onOpenCloudModal: () => void;
  onOpenMobileSheet?: () => void;
}

const ROLE_SHORT_LABELS: Record<RolSistema, string> = {
  gerencia_general: "Dirección",
  ludica_vivencial: "Lúdica",
  tecnica_higiene: "Técnica",
  admin_operaciones: "Operaciones",
  facilitador_externo: "Facilitador",
};

export const AppTopCommandBar: React.FC<AppTopCommandBarProps> = ({
  currentRole,
  activeModule,
  setActiveModule,
  cotizacionesCount,
  facilitadoresBloqueadosCount,
  ordenesLogisticaCount,
  trainingDiffsCount,
  themeMode,
  onToggleTheme,
  onOpenAuthModal,
  onOpenCloudModal,
  onOpenMobileSheet,
}) => {
  const navigationRef = useRef<HTMLElement>(null);

  useEffect(() => {
    navigationRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [activeModule]);

  return (
    <header className="top-command-bar">
      <div className="brand-cluster">
        <div className="brand-emblem">SG</div>
        <div className="brand-titles">
          <h1>
            SOLPROSIG <span className="brand-tag">v4.5 Enterprise</span>
            <button
              type="button"
              className="mobile-role-trigger"
              onClick={onOpenMobileSheet}
              title="Abrir navegacion"
            >
              <span>{ROLE_SHORT_LABELS[currentRole] || "Rol"}</span>
              <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          </h1>
        </div>
      </div>

      <nav ref={navigationRef} className="macroprocess-nav" aria-label="Navegación de Macroprocesos">
        {currentRole !== "facilitador_externo" && (
          <>
            <button
              type="button"
              className="nav-tab-btn"
              style={{ fontWeight: 800 }}
              hidden={!canAccessModule(currentRole, "MAPA_PROCESOS")}
              data-active={activeModule === "MAPA_PROCESOS"}
              onClick={() => setActiveModule("MAPA_PROCESOS")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
              <span>Mapa de Procesos</span>
            </button>
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "COTIZADOR_TRI_PANEL")}
              data-active={activeModule === "COTIZADOR_TRI_PANEL"}
              onClick={() => setActiveModule("COTIZADOR_TRI_PANEL")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
              <span title="Cotizador Tri-Panel">Cotizador</span>
              <span className="nav-badge">{cotizacionesCount}</span>
            </button>
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "BATCH_MASIVO_SURA")}
              data-active={activeModule === "BATCH_MASIVO_SURA"}
              onClick={() => setActiveModule("BATCH_MASIVO_SURA")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
              <span>Lotes Masivos</span>
            </button>
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "LUDICA_ESTUDIO_PEDAGOGICO")}
              data-active={activeModule === "LUDICA_ESTUDIO_PEDAGOGICO"}
              onClick={() => setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polygon points="19 8 18 10 16 11 18 12 19 14 20 12 22 11 20 10 19 8"/></svg>
              <span>{currentRole === "tecnica_higiene" ? "Agenda · Línea B" : "Línea A · Lúdica"}</span>
            </button>
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST")}
              data-active={activeModule === "TECNICA_CONSULTORIA_SST"}
              onClick={() => setActiveModule("TECNICA_CONSULTORIA_SST")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
              <span>Línea B · Técnica</span>
            </button>
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "OPERACIONES_PILA_AUDITORIA")}
              data-active={activeModule === "OPERACIONES_PILA_AUDITORIA"}
              onClick={() => setActiveModule("OPERACIONES_PILA_AUDITORIA")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span title="Operaciones & Auditoría">Operaciones</span>
              <span
                className="nav-badge"
                data-tone={facilitadoresBloqueadosCount > 0 ? "danger" : "safe"}
                title={
                  facilitadoresBloqueadosCount > 0
                    ? `${facilitadoresBloqueadosCount} facilitador(es) bloqueado(s) sin PILA`
                    : "Todos los facilitadores con PILA verificada"
                }
              >
                {facilitadoresBloqueadosCount > 0 ? `${facilitadoresBloqueadosCount} BLOQ` : "Sin bloqueos registrados"}
              </span>
            </button>
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "LOGISTICA_TRANSPORTE")}
              data-active={activeModule === "LOGISTICA_TRANSPORTE"}
              onClick={() => setActiveModule("LOGISTICA_TRANSPORTE")}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
              <span title="Logística a Domicilio">Logística</span>
              <span className="nav-badge">{ordenesLogisticaCount}</span>
            </button>

          </>
        )}
        <button
          type="button"
          className="nav-tab-btn"
          hidden={!canAccessModule(currentRole, "FACILITADOR_PORTAL")}
              data-active={activeModule === "FACILITADOR_PORTAL"}
          onClick={() => setActiveModule("FACILITADOR_PORTAL")}
        >
          <span>Portal Facilitador</span>
        </button>
        {currentRole !== "facilitador_externo" && (
          <button
            type="button"
            className="nav-tab-btn"
            hidden={!canAccessModule(currentRole, "DIRECCION_GOBERNANZA_RAG")}
              data-active={activeModule === "DIRECCION_GOBERNANZA_RAG"}
            onClick={() => setActiveModule("DIRECCION_GOBERNANZA_RAG")}
          >
            <span title="Gobernanza IA & RAG">Gobernanza IA</span>
            <span className="nav-badge" data-tone="safe">
              {trainingDiffsCount}
            </span>
          </button>
        )}
      </nav>

      <div className="role-switcher-bar">
        {currentRole === "gerencia_general" && <button type="button" className="action-btn-outline" onClick={() => setActiveModule("USUARIOS_ACCESOS")}>Usuarios</button>}
        <div className="telemetry-pill" title="Configuracion de Gemini" style={{ borderColor: "rgba(16, 185, 129, 0.35)", background: "rgba(16, 185, 129, 0.08)", color: "#065f46", display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 14, fontSize: 12 }}>
          
          <span style={{ fontWeight: 700 }}>Gemini</span>
        </div>
        <button
          type="button"
          className="action-btn-outline"
          hidden={currentRole !== "gerencia_general"}
          onClick={onOpenCloudModal}
          title="Configuración Cloud y API Keys"
          style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
        >
          {isLiveGeminiConfigured() || isLiveSupabaseConfigured() ? (
            <>
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>
              <span>Conexiones</span>
            </>
          ) : "API Keys"}
        </button>
        <button
          type="button"
          className="action-btn-outline"
          onClick={onOpenAuthModal}
          title="Autenticación y Permisos JWT"
          style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
        >
          Mi cuenta
        </button>
        <span className="role-selector-pill" aria-label="Perfil asignado">{ROLE_SHORT_LABELS[currentRole]}</span>
        <button
          type="button"
          className="theme-btn"
          onClick={onToggleTheme}
          title="Alternar entre Tema Claro y Oscuro"
          aria-label="Alternar tema"
          style={{ width: 34, height: 34, borderRadius: 7 }}
        >
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
        <button
          type="button"
          className="mobile-menu-trigger"
          onClick={onOpenMobileSheet}
          aria-label="Abrir menú de navegación móvil"
        >
          <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
      </div>
    </header>
  );
};

