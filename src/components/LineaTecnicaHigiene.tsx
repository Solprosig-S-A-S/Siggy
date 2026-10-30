import { appStorage as localStorage } from "../lib/accountStorage";
// ========================================================================================
// LÍNEA MISIONAL B: CONSULTORÍA TÉCNICA NORMATIVA E HIGIENE INDUSTRIAL (DIRECCIÓN TÉCNICA SST)
// ========================================================================================
// Alcance estanco separado de las actividades lúdicas:
// - Consultoría Decreto 1072 de 2015 y Evaluación de los 60 Estándares Mínimos (Res. 0312).
// - Mediciones Higiénicas Ambientales (Luxometría / Dosimetría de Ruido con calibración ONAC).
// - Batería Formal de Riesgo Psicosocial (Res. 2646 / Res. 2764 bajo custodia psicológica).
// - Capacitación técnica de Brigadas de Emergencia y Plan de Prevención, Preparación y Respuesta.
// ========================================================================================

import React, { useState } from "react";
import { formatCOPCurrency } from "../lib/supabase";
import { DinamicaRagItem } from "../types/enterprise";

export interface ServicioTecnicoHigiene {
  codigo: string;
  titulo: string;
  norma: string;
  perfilProfesional: string;
  horasMinimas: number;
  tarifaHoraSura: number;
  tarifaHoraParticular: number;
  requiereEquiposOnac: boolean;
  certificadoOnacLab: string;
  entregables: string[];
  tematica_sst?: string;
}

export const CATALOGO_TECNICO_HIGIENE: ServicioTecnicoHigiene[] = [];

interface LineaTecnicaHigieneProps {
  catalogoDinamicas?: DinamicaRagItem[];
  onSelectForCotizador?: (servicio: ServicioTecnicoHigiene) => void;
}

export const LineaTecnicaHigiene: React.FC<LineaTecnicaHigieneProps> = ({
  onSelectForCotizador,
  catalogoDinamicas = [],
}) => {
  const servicios: ServicioTecnicoHigiene[] = catalogoDinamicas.filter(row => row.linea === "TECNICA_HIGIENE").map(row => {
    const technical = row as DinamicaRagItem & { perfil_profesional_requerido?: string; entregables_documentales?: string[]; requiere_equipos_calibrados?: boolean };
    return { codigo: row.codigo_dinamica, titulo: row.titulo, norma: row.normativa_sst_referencia ?? "Por registrar",
      perfilProfesional: technical.perfil_profesional_requerido ?? "Por registrar", horasMinimas: (row.duracion_sugerida_min ?? row.duracion_minutos ?? 0) / 60,
      tarifaHoraSura: row.tarifa_hora_sura, tarifaHoraParticular: row.tarifa_hora_particular,
      requiereEquiposOnac: Boolean(technical.requiere_equipos_calibrados), certificadoOnacLab: "", entregables: technical.entregables_documentales ?? [], tematica_sst: row.tematica_sst };
  });
  const [estandarCumplidos, setEstandarCumplidos] = useState<number | null>(() => {
    const saved = localStorage.getItem("siggy_v45_tecnica_res0312");
    return saved !== null && Number.isFinite(Number(saved)) ? Number(saved) : null;
  });

  const handleSliderChange = (val: number) => {
    setEstandarCumplidos(val);
    try {
      localStorage.setItem("siggy_v45_tecnica_res0312", String(val));
    } catch {
      // Ignore storage error
    }
  };

  const puntajeRes0312 = Math.round((estandarCumplidos / 60) * 100);

  const valoracionRes0312 =
    puntajeRes0312 >= 86
      ? { nivel: "ACEPTABLE (>85%)", tone: "safe" as const }
      : puntajeRes0312 >= 61
        ? {
            nivel: "MODERADAMENTE ACEPTABLE (61% - 85%)",
            tone: "warning" as const,
          }
        : {
            nivel: "CRÍTICO (<60% - Plan Inmediato Mintrabajo)",
            tone: "danger" as const,
          };

  return (
    <div className="module-container">
      <div className="grid-two-columns">
        {/* Portafolio Técnico No Lúdico */}
        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                CATÁLOGO · LÍNEA B
              </span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>
                Portafolio técnico
              </h2>
            </div>
            <span className="status-pill" data-tone="safe">
              Sin certificaciones verificadas
            </span>
          </div>

          <div className="panel-body">
            {servicios.length === 0 && <p>No hay servicios registrados en el portafolio.</p>}
            {servicios.map((srv) => (
              <div
                key={srv.codigo}
                className="timeline-card"
                style={{ borderLeftColor: "var(--sura-blue)", gap: 6 }}
              >
                <div className="flex-between">
                  <span
                    className="mono-code"
                    style={{ fontWeight: 700, color: "var(--sura-blue)" }}
                  >
                    {srv.codigo} · Mínimo {srv.horasMinimas} horas
                  </span>
                  <div className="flex-row-wrap">
                    <span
                      className="status-pill"
                      data-tone={srv.requiereEquiposOnac ? "warning" : "safe"}
                    >
                      {srv.requiereEquiposOnac
                        ? "Requiere equipos calibrados"
                        : "Consultoría Documental"}
                    </span>
                    {onSelectForCotizador && (
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ padding: "3px 8px", fontSize: 11 }}
                        onClick={() => onSelectForCotizador(srv)}
                      >
                        Cotizar Servicio
                      </button>
                    )}
                  </div>
                </div>
                <strong style={{ fontSize: 13.5 }}>{srv.titulo}</strong>
                <p className="text-muted" style={{ fontSize: 12 }}>
                  <strong>Norma:</strong> {srv.norma} | <strong>Perfil:</strong>{" "}
                  {srv.perfilProfesional}
                </p>
                <div
                  className="flex-between"
                  style={{ fontSize: 12, marginTop: 4 }}
                >
                  <span>
                    Tarifa SURA (0% IVA):{" "}
                    <strong>{srv.tarifaHoraSura ? `${formatCOPCurrency(srv.tarifaHoraSura)}/h` : "Pendiente de registrar"}</strong>
                  </span>
                  <span>
                    Tarifa Particular (+19% IVA):{" "}
                    <strong>
                      {srv.tarifaHoraParticular ? `${formatCOPCurrency(srv.tarifaHoraParticular)}/h` : "Pendiente de registrar"}
                    </strong>
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: "var(--ink-muted)",
                    marginTop: 4,
                  }}
                >
                  <strong>Entregables Formales:</strong>{" "}
                  {srv.entregables.join(" · ")}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Calculadora Técnica de Estándares Mínimos Res. 0312 y Control ONAC */}
        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                SIMULADOR TÉCNICO · RESOLUCIÓN 0312 DE 2019
              </span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>
                Diagnóstico de estándares mínimos
              </h2>
            </div>
          </div>

          <div className="panel-body">
            <div className="field-group">
              <div className="field-label">
                <span>
                  Estándares Cumplidos por la Empresa Cliente (De 60 ítems)
                </span>
                <strong style={{ fontSize: 14, color: "var(--sura-blue)" }}>
                  {estandarCumplidos === null ? "Sin datos ingresados" : `${estandarCumplidos} / 60 (${puntajeRes0312}%)`}
                </strong>
              </div>
              <input
                type="range"
                className="ergonomic-slider"
                min={0}
                max={60}
                value={estandarCumplidos ?? 0}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
              />
            </div>

            <div className="doc-section">
              <h4>Dictamen Normativo Automático (Resolución 0312 Art. 27)</h4>
              <div className="flex-between" style={{ marginTop: 8 }}>
                <span>Valoración del SG-SST:</span>
                <span
                  className="status-pill"
                  data-tone={estandarCumplidos === null ? "warning" : valoracionRes0312.tone}
                >
                  {estandarCumplidos === null ? "Pendiente de ingresar datos" : valoracionRes0312.nivel}
                </span>
              </div>
              <p className="text-muted" style={{ fontSize: 12, marginTop: 8 }}>
                {estandarCumplidos === null ? "Ingresa los resultados de tu evaluación. Este simulador no contiene una evaluación de ejemplo." : puntajeRes0312 < 60
                  ? "Plan de Mejoramiento Inmediato a disposición del Ministerio del Trabajo y envío de seguimiento a la ARL en máximo 3 meses."
                  : puntajeRes0312 <= 85
                    ? "Plan de Mejoramiento a presentar a la ARL en un término máximo de 6 meses."
                    : "Mantener la calificación y evidencias a disposición del Ministerio del Trabajo e incluir mejoras en el Plan Anual de Trabajo."}
              </p>
            </div>

            <div className="doc-section">
              <h4>Control de Equipos de Higiene Industrial Calibrados (ONAC)</h4>
              <div className="table-touch-container" tabIndex={0} role="region" aria-label="Equipos de higiene industrial">
              <table className="financial-breakdown-table">
                <thead>
                  <tr>
                    <th>Equipo de Medición</th>
                    <th>Serial / Certificado ONAC</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody><tr><td colSpan={3}>No hay equipos ni certificados registrados.</td></tr></tbody>
              </table>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

