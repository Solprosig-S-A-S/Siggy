import { DailyHistory } from "./DailyHistory";
import { protectEditor } from "../services/moduleHistory";
import { appStorage as localStorage } from "../lib/accountStorage";
// ========================================================================================
// MÓDULO 8: GOBERNANZA ESTRATÉGICA DE LA DIRECCIÓN (MOTOR RAG, INVENTARIO TECH & LOGÍSTICA IA)
// ========================================================================================

import React, { useState, useRef } from "react";
import { AiTrainingDiffRecord, CotizacionGuardadaRecord } from "../types/enterprise";
import { ModuloInventarioTecnologico } from "./ModuloInventarioTecnologico";
import { ModuloLogisticaInsumosIA } from "./ModuloLogisticaInsumosIA";
import {
  KnowledgeDocument,
  getLocalKnowledgeBase,
  ingestExampleDocument,
} from "../services/knowledgeIngestService";

interface ModuloGobernanzaRagProps {
  trainingDiffs: AiTrainingDiffRecord[];
  onReindexAllRag: () => void;
  isReindexingRag: boolean;
  cotizacionesGuardadas?: CotizacionGuardadaRecord[];
  consecutivoActual?: string;
  onSeleccionarCotizacion?: (codigo: string) => void;
  onOpenBodega?: (quote: CotizacionGuardadaRecord) => void;
  actorName?: string | null;
}

export const ModuloGobernanzaRag: React.FC<ModuloGobernanzaRagProps> = ({
  trainingDiffs,
  onReindexAllRag,
  isReindexingRag,
  cotizacionesGuardadas = [],
  consecutivoActual,
  onSeleccionarCotizacion,
  onOpenBodega,
  actorName,
}) => {
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>(() => getLocalKnowledgeBase());
  const [isIngestingFile, setIsIngestingFile] = useState<boolean>(false);
  const [ingestStatus, setIngestStatus] = useState<{ tone: "safe" | "danger"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<"LOGISTICA_INSUMOS_IA" | "INVENTARIO_TECH" | "RAG_MEMORIA">("LOGISTICA_INSUMOS_IA");

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsIngestingFile(true);
    setIngestStatus(null);

    try {
      const res = await ingestExampleDocument(file);
      if (res.success && res.document) {
        setKnowledgeDocs(getLocalKnowledgeBase());
        setIngestStatus({
          tone: "safe",
          text: `Documento "${file.name}" ingerido y procesado con éxito. Sus patrones y terminología ahora alimentan las futuras cotizaciones.`,
        });
      } else {
        setIngestStatus({
          tone: "danger",
          text: res.error || "No se pudo interpretar el archivo de ejemplo.",
        });
      }
    } catch (err: unknown) {
      setIngestStatus({
        tone: "danger",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsIngestingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteDoc = async (id: string) => {
    try {
      const doc = getLocalKnowledgeBase().find(row => row.id === id);
      if (!doc) throw new Error("Este ejemplo ya no está disponible.");
      await protectEditor("knowledge",doc.nombreArchivo,doc);
      const filtered = getLocalKnowledgeBase().filter(row => row.id !== id);
      localStorage.setItem("siggy_sst_knowledge_base", JSON.stringify(filtered));
      setKnowledgeDocs(filtered);
      setIngestStatus({tone:"safe",text:"Ejemplo retirado. Puedes recuperarlo en Historial de hoy."});
    } catch (cause) {
      setIngestStatus({tone:"danger",text:cause instanceof Error ? cause.message : "No se pudo retirar el ejemplo."});
    }
  };

  return (
    <main className="module-container">
      {/* SELECTOR SUPERIOR DE VISTAS DE DIRECCIÓN GENERAL */}
      <nav className="module-subnav" aria-label="Secciones de Gobernanza, Logística IA e Inventario Tecnológico">
        <button
          type="button"
          className="module-subnav-btn"
          aria-pressed={activeTab === "LOGISTICA_INSUMOS_IA"}
          onClick={() => setActiveTab("LOGISTICA_INSUMOS_IA")}
        >
          <span>Plan Logístico &amp; Compras IA</span>
          <span className="module-subnav-badge">AUTO</span>
        </button>

        <button
          type="button"
          className="module-subnav-btn"
          aria-pressed={activeTab === "INVENTARIO_TECH"}
          onClick={() => setActiveTab("INVENTARIO_TECH")}
        >
          <span>Inventario Tecnológico &amp; Custodia Móvil</span>
        </button>

        <button
          type="button"
          className="module-subnav-btn"
          aria-pressed={activeTab === "RAG_MEMORIA"}
          onClick={() => setActiveTab("RAG_MEMORIA")}
        >
          <span>Gobernanza RAG &amp; Memoria IA</span>
          <span className="module-subnav-badge">{knowledgeDocs.length}</span>
        </button>
      </nav>

      {/* VISTA 1: LOGÍSTICA & COMPRAS IA */}
      {activeTab === "LOGISTICA_INSUMOS_IA" && (
        <ModuloLogisticaInsumosIA
          consecutivoSeleccionado={consecutivoActual}
          cotizaciones={cotizacionesGuardadas}
          onSeleccionarCotizacion={onSeleccionarCotizacion}
          onOpenBodega={onOpenBodega}
        />
      )}

      {/* VISTA 2: INVENTARIO TECNOLÓGICO */}
      {activeTab === "INVENTARIO_TECH" && <ModuloInventarioTecnologico actorName={actorName} />}

      {/* VISTA 3: RAG MEMORIA & ENTRENAMIENTO */}
      {activeTab === "RAG_MEMORIA" && (
        <div>
          <DailyHistory<KnowledgeDocument> section="knowledge" label="Memoria IA" disabled={isIngestingFile}
            hint="Recupera el resumen y el texto extraído del ejemplo."
            recover={doc => {
              const current = getLocalKnowledgeBase();
              if (current.some(row => row.id === doc.id)) throw new Error("El ejemplo ya está en la memoria.");
              const next = [doc,...current];
              localStorage.setItem("siggy_sst_knowledge_base",JSON.stringify(next));
              setKnowledgeDocs(next);
              setIngestStatus(null);
            }} />
          {/* TARJETAS DE MÉTRICAS KPI */}
          <div className="grid-two-columns" style={{ marginBottom: 18 }}>
            <div className="kpi-metric-box">
              <span className="kpi-eyebrow">
                DOCUMENTOS DE REFERENCIA APRENDIDOS
              </span>
              <div className="kpi-value" style={{ color: "var(--area-ink)" }}>
                {knowledgeDocs.length} ejemplos
              </div>
              <p className="kpi-caption">
                Alimentan la redacción pedagógica y cronogramas con Few-Shot Learning.
              </p>
            </div>

            <div className="kpi-metric-box">
              <span className="kpi-eyebrow">
                DIFFS COSECHADOS (LEVENSHTEIN FEW-SHOT)
              </span>
              <div className="kpi-value" style={{ color: "var(--state-safe)" }}>
                {trainingDiffs.length} registros
              </div>
              <p className="kpi-caption">
                Inyectados automáticamente en el motor cognitivo de co-creación.
              </p>
            </div>
          </div>

          {/* 1. SECCIÓN DE INGESTA DE DOCUMENTOS DE REFERENCIA (KNOWLEDGE VAULT) */}
          <section className="work-panel" style={{ marginBottom: 18 }}>
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">
                  REFERENCIAS PARA GEMINI
                </span>
                <h2 style={{ fontSize: 17, marginTop: 4 }}>
                  Documentos y plantillas
                </h2>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isIngestingFile}
                >
                  {isIngestingFile ? "Procesando con IA..." : "+ Subir documento"}
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: "none" }}
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                  onChange={handleFileUpload}
                />
              </div>
            </div>

            <div className="panel-body">
              <p className="text-muted" style={{ margin: "0 0 14px 0" }}>
                Sube documentos reales de propuestas anteriores, PDFs de cotizaciones aprobadas o fichas técnicas. La IA analiza y memoriza tu estilo de redacción, vocabulario técnico y estructura de cronogramas para usarlos como guía en cada nueva cotización.
              </p>

              {ingestStatus && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 6,
                    marginBottom: 14,
                    fontSize: 13,
                    fontWeight: 500,
                    background: ingestStatus.tone === "safe" ? "var(--state-safe-light)" : "var(--state-danger-light)",
                    color: ingestStatus.tone === "safe" ? "var(--state-safe)" : "var(--state-danger)",
                    border: `1px solid ${ingestStatus.tone === "safe" ? "var(--state-safe)" : "var(--state-danger)"}`,
                  }}
                >
                  {ingestStatus.text}
                </div>
              )}

              {knowledgeDocs.length === 0 ? (
                <div style={{ textAlign: "center", padding: "30px 10px", color: "var(--ink-muted)", border: "1px dashed var(--border-subtle)", borderRadius: 8 }}>
                  No hay documentos de ejemplo cargados. Sube una propuesta en PDF para que Gemini aprenda tu estilo.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
                  {knowledgeDocs.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        padding: "12px 14px",
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 8,
                        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                        <div>
                          <span className="status-pill" data-tone="info" style={{ fontSize: 10, textTransform: "uppercase" }}>
                            {doc.tipo}
                          </span>
                          <div style={{ fontWeight: 600, fontSize: 13, marginTop: 4, wordBreak: "break-all" }}>
                            {doc.nombreArchivo}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc.id)}
                          style={{ background: "none", border: "none", color: "var(--state-danger)", cursor: "pointer", display: "inline-flex", alignItems: "center" }}
                          title="Eliminar de la memoria"
                        >
                          <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}><line x1={18} y1={6} x2={6} y2={18}/><line x1={6} y1={6} x2={18} y2={18}/></svg>
                        </button>
                      </div>
                      <div style={{ fontSize: 12, lineHeight: 1.5, color: "var(--ink-secondary)", marginTop: 8 }}>
                        <strong>Patrón Detectado:</strong> {doc.resumenMetodologico}
                      </div>
                      {doc.textoClaveExtraido && (
                        <div style={{ marginTop: 8, padding: "6px 8px", background: "var(--bg-surface-subtle)", borderRadius: 6, fontSize: 11, fontStyle: "italic", color: "var(--ink-muted)" }}>
                          &ldquo;{doc.textoClaveExtraido.slice(0, 150)}...&rdquo;
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 2. BITÁCORA DE CORRECCIONES HUMANAS (DIFFS DE ENTRENAMIENTO CONTINUO) */}
          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">
                  APRENDIZAJE Y MEJORA
                </span>
                <h2 style={{ fontSize: 16, marginTop: 4 }}>
                  Historial de correcciones
                </h2>
              </div>
              <button
                type="button"
                className="action-btn-primary"
                onClick={onReindexAllRag}
                disabled={isReindexingRag}
              >
                {isReindexingRag
                  ? "Re-Indexando Catálogo en pgvector..."
                  : "Re-Indexar Todo el Catálogo con Embeddings Semánticos"}
              </button>
            </div>

            <div className="panel-body">
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>ID Diff / Cotización</th>
                      <th>Línea / Autor</th>
                      <th>Salida Original IA</th>
                      <th>Salida Corregida por Líder</th>
                      <th>Distancia Levenshtein</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trainingDiffs.map((d) => (
                      <tr key={d.id}>
                        <td className="mono-code">
                          <strong>{d.id}</strong>
                          <div>{d.cotizacion_codigo}</div>
                        </td>
                        <td>
                          <span className="status-pill" data-tone="safe">
                            {d.cambios_realizados_por}
                          </span>
                        </td>
                        <td style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                          {d.salida_original_ia}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <strong>{d.salida_corregida_humano}</strong>
                        </td>
                        <td className="mono-code">{d.distancia_edicion} ops</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-scroll-hint">
                <span>↔ Desliza horizontalmente para consultar bitácora de correcciones RAG</span>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
};
