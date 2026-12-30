import { WorkspaceIcon } from "./WorkspaceIcon";
import React from "react";

const MODULE_ICONS: Record<string, string[]> = {
  COTIZADOR_TRI_PANEL: ["M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z", "M8 7h8M8 11h2m4 0h2M8 15h2m4 0h2M8 18h2m4 0h2"],
  RECEPCION_ORDENES: ["M4 4h16l2 10v6H2v-6L4 4Z", "M2 14h6l2 3h4l2-3h6"],
  BATCH_MASIVO_SURA: ["m12 3 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5M3 16l9 5 9-5"],
  LUDICA_ESTUDIO_PEDAGOGICO: ["m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z"],
  TECNICA_CONSULTORIA_SST: ["m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z", "m8 12 3 3 5-6"],
  OPERACIONES_PILA_AUDITORIA: ["M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3", "M9 2h6v4H9zM8 11h8M8 15h5"],
  LOGISTICA_TRANSPORTE: ["M3 6h11v12H3zM14 10h4l3 4v4h-7", "M7 18a2 2 0 1 0 0 .1M18 18a2 2 0 1 0 0 .1"],
  FACILITADOR_PORTAL: ["M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z", "M5 21v-2a7 7 0 0 1 14 0v2"],
  DIRECCION_GOBERNANZA_RAG: ["M12 5C8 2 3 3 3 3v16s5-1 9 2c4-3 9-2 9-2V3s-5-1-9 2ZM12 5v16"],
  USUARIOS_ACCESOS: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
};

const MODULE_PRESENTATION: Record<string, { section: string; title: string; description: string; mark: string }> = {
  COTIZADOR_TRI_PANEL: { section: "Gestión comercial", title: "Cotizador de servicios", description: "Define el servicio, calcula el presupuesto y prepara la propuesta.", mark: "01" },
  RECEPCION_ORDENES: { section: "Coordinación", title: "Recepción de órdenes", description: "Registra la orden y envíala a Lúdica o Técnica. Las cotizaciones aprobadas llegan directamente a su línea.", mark: "ARL" },
  BATCH_MASIVO_SURA: { section: "Gestión comercial", title: "Lotes masivos ARL", description: "Importa solicitudes, revisa los datos y procesa tus cotizaciones en un solo lugar.", mark: "02" },
  LUDICA_ESTUDIO_PEDAGOGICO: { section: "Línea A · Lúdica", title: "Experiencias y agenda", description: "Organiza las actividades, el equipo y la agenda de Lúdica.", mark: "A" },
  TECNICA_CONSULTORIA_SST: { section: "Línea B · Consultoría", title: "Operación técnica y proyectos", description: "Organiza órdenes, presupuesto, planificación, consultores, entregables y seguimiento del proyecto.", mark: "B" },
  OPERACIONES_PILA_AUDITORIA: { section: "Control operativo", title: "Operaciones y auditoría", description: "Revisa documentos, valida evidencias y da seguimiento a la operación.", mark: "03" },
  LOGISTICA_TRANSPORTE: { section: "Recursos y entregas", title: "Logística y transporte", description: "Organiza los despachos de materiales, los insumos y las tarifas de transporte.", mark: "04" },
  FACILITADOR_PORTAL: { section: "Equipo de campo", title: "Portal del facilitador", description: "Consulta tus asignaciones, entrega soportes y revisa tus cuentas de cobro.", mark: "05" },
  DIRECCION_GOBERNANZA_RAG: { section: "Conocimiento y mejora", title: "Centro de conocimiento", description: "Reúne documentos de referencia y mejoras para las propuestas de Gemini.", mark: "06" },
  USUARIOS_ACCESOS: { section: "Dirección y seguridad", title: "Usuarios y accesos", description: "Administra cuentas activas, invitaciones, perfiles de rol y fichas de facilitadores.", mark: "07" },
};

export function ModuleHeading({ module, currentRole, onNavigateToMap }: { module: string; currentRole?: string; onNavigateToMap?: () => void }) {
  const basePresentation = MODULE_PRESENTATION[module];
  if (!basePresentation) return null;
  const presentation =
    module === "LUDICA_ESTUDIO_PEDAGOGICO" && currentRole === "tecnica_higiene"
      ? {
          section: "Línea B · Consultoría",
          title: "Agenda de actividades",
          description: "Administra el calendario y programa las capacitaciones técnicas de Línea B.",
          mark: "B",
        }
      : basePresentation;
  return (
    <section className="module-heading" aria-label={presentation.title}>
      <div className="module-heading-copy">
        <span className="module-heading-section"><span className="module-heading-index">{presentation.mark}</span>{presentation.section}</span>
        <span className="module-heading-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            {MODULE_ICONS[module]?.map((path, index) => <path key={index} d={path} />)}
          </svg>
        </span>
        <h2>{presentation.title}</h2>
        <p>{presentation.description}</p>
      </div>
      {onNavigateToMap && (
        <button type="button" className="action-btn-outline module-heading-action" onClick={onNavigateToMap}>
          <WorkspaceIcon name="map"/>Mapa de procesos
        </button>
      )}
    </section>
  );
}
