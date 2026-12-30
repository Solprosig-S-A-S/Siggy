
import type { ActiveModule } from "../lib/moduleNavigation";
import { canAccessModule } from "../../supabase/functions/_shared/accessControl.ts";
// ========================================================================================
// BARRA SUPERIOR DE COMANDO Y NAVEGACIÓN DE MACROPROCESOS (ENTERPRISE APP SHELL)
// ========================================================================================

import React, { useEffect, useRef, useState } from "react";
import { WorkspaceIcon } from "./WorkspaceIcon";
import { RolSistema } from "../types/enterprise";

interface AppTopCommandBarProps {
  currentRole: RolSistema;
  accesses?: RolSistema[];
  activeModule: ActiveModule;
  setActiveModule: (mod: ActiveModule) => void;
  cotizacionesCount: number;
  facilitadoresBloqueadosCount: number;
  ordenesLogisticaCount: number;
  trainingDiffsCount: number;
  onOpenSearch: () => void;
  onToggleTheme: () => void;
  onOpenAuthModal: () => void;
  onOpenCloudModal: () => void;
  onOpenMobileSheet?: () => void;
  extraActions?: React.ReactNode;
}

const ROLE_SHORT_LABELS: Record<RolSistema, string> = {
  gerencia_general: "Dirección",
  ludica_vivencial: "Lúdica",
  tecnica_higiene: "Técnica",
  admin_operaciones: "Operaciones",
  facilitador_externo: "Facilitador",
};

export const AppTopCommandBar: React.FC<AppTopCommandBarProps> = ({
  currentRole, accesses,
  activeModule,
  setActiveModule,
  cotizacionesCount,
  facilitadoresBloqueadosCount,
  ordenesLogisticaCount,
  trainingDiffsCount,
  onOpenSearch,
  onToggleTheme,
  onOpenAuthModal,
  onOpenCloudModal,
  onOpenMobileSheet,
  extraActions,
}) => {
  const navigationRef = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const nav = navigationRef.current;
    if (!nav) return;
    const measure = () => {
      const start = nav.scrollLeft > 1;
      const end = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
      setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    for (const tab of nav.children) observer.observe(tab);
    nav.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      nav.removeEventListener("scroll", measure);
    };
  }, [currentRole]);

  function scrollModules(direction: number) {
    const nav = navigationRef.current;
    if (nav) nav.scrollBy({ left: direction * nav.clientWidth * .75 });
  }

  useEffect(() => {
    navigationRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [activeModule]);

  return (
    <header className="top-command-bar">
      <div className="brand-cluster">
        <div className="brand-emblem"><img className="solprosig-brand-image" src="/solprosig-logo.svg" alt="SOLPROSIG" width="32" height="32" /></div>
        <div className="brand-titles">
          <h1>
            SOLPROSIG <span className="brand-tag">SIGGY · v4.5 Enterprise</span>
            <button
              type="button"
              className="mobile-role-trigger"
              onClick={onOpenMobileSheet}
              title="Abrir navegación"
            >
              <span>{ROLE_SHORT_LABELS[currentRole] || "Rol"}</span>
              <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          </h1>
        </div>
      </div>

      <button type="button" className="quick-search-trigger" aria-label="Buscar en SIGGY"
        aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
        title="Buscar en SIGGY (Ctrl o ⌘ + K)" onClick={onOpenSearch}>
        <WorkspaceIcon name="search" /><span>Buscar en SIGGY</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>

      <div className="module-navigation">
        {edges.start && <button className="nav-scroll is-start" type="button" aria-label="Mostrar módulos anteriores"
          onClick={() => scrollModules(-1)}><WorkspaceIcon name="left" /></button>}
        <nav ref={navigationRef} className="macroprocess-nav" aria-label="Navegación de Macroprocesos">
          {currentRole !== "facilitador_externo" && (
            <>
              <button
                type="button"
                className="nav-tab-btn"
                hidden={!canAccessModule(currentRole, "MAPA_PROCESOS")}
                data-active={activeModule === "MAPA_PROCESOS"}
                aria-current={activeModule === "MAPA_PROCESOS" ? "page" : undefined}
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
                aria-current={activeModule === "COTIZADOR_TRI_PANEL" ? "page" : undefined}
                onClick={() => setActiveModule("COTIZADOR_TRI_PANEL")}
              >
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                <span title="Cotizaciones y propuestas">Cotizador</span>
                {cotizacionesCount > 0 && <span className="nav-badge">{cotizacionesCount}</span>}
              </button>
              <button type="button" className="nav-tab-btn"
                hidden={!canAccessModule(currentRole, "RECEPCION_ORDENES")}
                data-active={activeModule === "RECEPCION_ORDENES"}
                aria-current={activeModule === "RECEPCION_ORDENES" ? "page" : undefined}
                onClick={() => setActiveModule("RECEPCION_ORDENES")}>
                <WorkspaceIcon name="inbox"/><span>Recepción de órdenes</span>
              </button>
              <button
                type="button"
                className="nav-tab-btn"
                hidden={!canAccessModule(currentRole, "BATCH_MASIVO_SURA")}
                data-active={activeModule === "BATCH_MASIVO_SURA"}
                aria-current={activeModule === "BATCH_MASIVO_SURA" ? "page" : undefined}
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
                aria-current={activeModule === "LUDICA_ESTUDIO_PEDAGOGICO" ? "page" : undefined}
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
                aria-current={activeModule === "TECNICA_CONSULTORIA_SST" ? "page" : undefined}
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
                aria-current={activeModule === "OPERACIONES_PILA_AUDITORIA" ? "page" : undefined}
                onClick={() => setActiveModule("OPERACIONES_PILA_AUDITORIA")}
              >
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                <span title="Operaciones y Auditoría">Operaciones</span>
                {facilitadoresBloqueadosCount > 0 && (
                  <span
                    className="nav-badge"
                    data-tone="danger"
                    title={`${facilitadoresBloqueadosCount} facilitador(es) con seguridad social por verificar`}
                  >
                    {facilitadoresBloqueadosCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                className="nav-tab-btn"
                hidden={!canAccessModule(currentRole, "LOGISTICA_TRANSPORTE")}
                data-active={activeModule === "LOGISTICA_TRANSPORTE"}
                aria-current={activeModule === "LOGISTICA_TRANSPORTE" ? "page" : undefined}
                onClick={() => setActiveModule("LOGISTICA_TRANSPORTE")}
              >
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
                <span title="Logística y bodega">Logística</span>
                {ordenesLogisticaCount > 0 && <span className="nav-badge">{ordenesLogisticaCount}</span>}
              </button>

            </>
          )}
          <button
            type="button"
            className="nav-tab-btn"
            hidden={!canAccessModule(currentRole, "FACILITADOR_PORTAL")}
                data-active={activeModule === "FACILITADOR_PORTAL"}
                aria-current={activeModule === "FACILITADOR_PORTAL" ? "page" : undefined}
            onClick={() => setActiveModule("FACILITADOR_PORTAL")}
          >
            <WorkspaceIcon name="person" /><span>Portal Facilitador</span>
          </button>
          {currentRole !== "facilitador_externo" && (
            <button
              type="button"
              className="nav-tab-btn"
              hidden={!canAccessModule(currentRole, "DIRECCION_GOBERNANZA_RAG")}
                data-active={activeModule === "DIRECCION_GOBERNANZA_RAG"}
                aria-current={activeModule === "DIRECCION_GOBERNANZA_RAG" ? "page" : undefined}
              onClick={() => setActiveModule("DIRECCION_GOBERNANZA_RAG")}
            >
              <WorkspaceIcon name="ideas" /><span title="Catálogo, IA e indicadores">Gobernanza IA</span>
              {trainingDiffsCount > 0 && <span className="nav-badge">{trainingDiffsCount}</span>}
            </button>
          )}
        </nav>
        {edges.end && <button className="nav-scroll is-end" type="button" aria-label="Mostrar módulos siguientes"
          onClick={() => scrollModules(1)}><WorkspaceIcon name="right" /></button>}
      </div>

      <div className="role-switcher-bar">
        {extraActions}
        {currentRole === "gerencia_general" && (
          <button type="button" className="action-btn-outline command-users" aria-label="Usuarios" title="Usuarios"
            aria-current={activeModule === "USUARIOS_ACCESOS" ? "page" : undefined} onClick={() => setActiveModule("USUARIOS_ACCESOS")}>
            <WorkspaceIcon name="users" /><span>Usuarios</span>
          </button>
        )}
        <button type="button" className="action-btn-outline command-sync" onClick={onOpenCloudModal}
          aria-label="Sincronización" title="Estado de servicios y sincronización">
          <WorkspaceIcon name="cloud" /><span>Sincronización</span>
        </button>
        <button type="button" className="action-btn-outline command-account" onClick={onOpenAuthModal}
          aria-label={`Mi cuenta (${(accesses??[currentRole]).map(r=>ROLE_SHORT_LABELS[r]).join(", ")})`} title={(accesses??[currentRole]).map(r=>ROLE_SHORT_LABELS[r]).join(" · ")}>
          <WorkspaceIcon name="person" />
          <span>Mi cuenta<small>{accesses && accesses.length>1 ? accesses.length+" accesos" : ROLE_SHORT_LABELS[currentRole]}</small></span>
        </button>
        <button
          type="button"
          className="theme-btn"
          onClick={onToggleTheme}
          title="Cambiar tema"
          aria-label="Alternar tema"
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

