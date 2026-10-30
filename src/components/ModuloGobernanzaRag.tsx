import { appStorage as localStorage } from "../lib/accountStorage";
// ========================================================================================
// MÓDULO 8: GOBERNANZA ESTRATÉGICA DE LA DIRECCIÓN (MOTOR RAG & MEMORIA DE PROPUESTAS SST)
// ========================================================================================

import React, { useState, useRef } from "react";
import { AiTrainingDiffRecord } from "../types/enterprise";
import {
  KnowledgeDocument,
  getLocalKnowledgeBase,
  ingestExampleDocument,
} from "../services/knowledgeIngestService";

interface ModuloGobernanzaRagProps {
  trainingDiffs: AiTrainingDiffRecord[];
  onReindexAllRag: () => void;
  isReindexingRag: boolean;
}

export const ModuloGobernanzaRag: React.FC<ModuloGobernanzaRagProps> = ({
  trainingDiffs,
  onReindexAllRag,
  isReindexingRag,
}) => {
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>(() => getLocalKnowledgeBase());
  const [isIngestingFile, setIsIngestingFile] = useState<boolean>(false);
  const [ingestStatus, setIngestStatus] = useState<{ tone: "safe" | "danger"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const handleDeleteDoc = (id: string) => {
    try {
      const filtered = knowledgeDocs.filter((d) => d.id !== id);
      localStorage.setItem("siggy_sst_knowledge_base", JSON.stringify(filtered));
      setKnowledgeDocs(filtered);
    } catch {
      // Ignore
    }
  };

  return (
    <main className="module-container">
      {/* TARJETAS DE MÉTRICAS KPI */}
      <div className="grid-three-cards" style={{ marginBottom: 18 }}>
        <div className="kpi-metric-box">
          <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
            SEGUIMIENTO OPERATIVO
          </span>
          <div className="kpi-value">Sin medicion</div>
          <p className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
            Los indicadores operativos requieren registros reales para su calculo.
          </p>
        </div>

        <div className="kpi-metric-box">
          <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
            DOCUMENTOS DE REFERENCIA APRENDIDOS
          </span>
          <div className="kpi-value" style={{ color: "var(--sura-blue)" }}>
            {knowledgeDocs.length} ejemplos
          </div>
          <p className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
            Alimentan la redacción pedagógica y cronogramas con Few-Shot Learning.
          </p>
        </div>

        <div className="kpi-metric-box">
          <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
            DIFFS COSECHADOS (LEVENSHTEIN FEW-SHOT)
          </span>
          <div className="kpi-value" style={{ color: "var(--state-safe)" }}>
            {trainingDiffs.length} registros
          </div>
          <p className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
            Inyectados automáticamente en el motor cognitivo de co-creación.
          </p>
        </div>
      </div>

      {/* 1. SECCIÓN DE INGESTA DE DOCUMENTOS DE REFERENCIA (KNOWLEDGE VAULT) */}
      <section className="work-panel" style={{ marginBottom: 18, border: "1px solid var(--sura-blue-light)" }}>
        <div className="panel-header" style={{ background: "var(--bg-surface-subtle)" }}>
          <div>
            <span className="panel-step-badge" style={{ background: "var(--sura-blue)", color: "#fff" }}>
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
              style={{ height: 38 }}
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
                fontSize: 12.5,
                background: ingestStatus.tone === "safe" ? "var(--surface-primary)" : "#fef2f2",
                border: `1px solid ${ingestStatus.tone === "safe" ? "var(--state-safe)" : "#fca5a5"}`,
                color: ingestStatus.tone === "safe" ? "var(--state-safe)" : "#991b1b",
              }}
            >
              {ingestStatus.text}
            </div>
          )}

          {knowledgeDocs.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", background: "var(--surface-primary)", borderRadius: 8, border: "1px dashed var(--border-subtle)" }}>
              <p style={{ margin: 0, fontWeight: 700, color: "var(--ink-secondary)" }}>
                No hay documentos de ejemplo cargados todavía.
              </p>
              <small className="text-muted">
                Haz clic en &quot;+ Subir documento&quot; o en &quot;Precargar Plantilla Ejemplo&quot; para enseñarle tu estilo a la IA.
              </small>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 14 }}>
              {knowledgeDocs.map((doc) => (
                <div
                  key={doc.id}
                  style={{
                    padding: 14,
                    background: "var(--surface-primary)",
                    borderRadius: 8,
                    border: "1px solid var(--border-subtle)",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                    <div>
                      <span className="status-pill" data-tone="safe" style={{ fontSize: 10, padding: "2px 6px" }}>
                        {doc.tipo}
                      </span>
                      <h4 style={{ fontSize: 14, margin: "6px 0 2px 0", wordBreak: "break-all" }}>
                        {doc.nombreArchivo}
                      </h4>
                      <small className="text-muted">Ingerido: {doc.fechaIngesta}</small>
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
    </main>
  );
};
