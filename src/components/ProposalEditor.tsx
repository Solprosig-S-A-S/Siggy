import React from "react";
import { StructuredProposalDraft } from "../types/proposal";
import { normalizeProposalTimeline, totalProposalMinutes } from "../services/proposalStructure";

interface ProposalEditorProps {
  draft: StructuredProposalDraft;
  onChange: (patch: Partial<StructuredProposalDraft>) => void;
}

export function ProposalEditor({ draft, onChange }: ProposalEditorProps) {
  const move=(from:number,to:number,copy=false)=>{
    const phases=[...draft.phases];
    const [phase]=copy?[{...phases[from]}]:phases.splice(from,1);
    phases.splice(to,0,phase);
    onChange({phases:normalizeProposalTimeline(phases,totalProposalMinutes(phases))});
  };
  const editPhase = (index: number, field: string, value: string | number) => {
    const phases = draft.phases.map((phase, i) => i === index
      ? field === "duration"
        ? { ...phase, minuto_fin: phase.minuto_inicio + Math.max(1, Number(value) || 1) }
        : { ...phase, [field]: value }
      : { ...phase });
    onChange({ phases: normalizeProposalTimeline(phases, totalProposalMinutes(phases)) });
  };
  return (
    <div className="proposal-editor">
      <p className="proposal-editor-help">Edita el contenido completo. La vista previa y el PDF usan estos mismos datos.</p>
      <div className="field-group">
        <label htmlFor="draft-title">Título de la intervención</label>
        <input id="draft-title" maxLength={200} value={draft.title} onChange={(e) => onChange({ title: e.target.value })} />
        <small className="field-constraint-hint">Hasta 200 caracteres.</small>
      </div>
      <div className="field-group">
        <label htmlFor="draft-objective">Objetivo general</label>
        <textarea id="draft-objective" rows={3} value={draft.objective} onChange={(e) => onChange({ objective: e.target.value })} />
      </div>
      <div className="field-group">
        <label htmlFor="draft-objectives">Objetivos específicos · uno por línea</label>
        <textarea id="draft-objectives" rows={3} value={draft.specificObjectives.join("\n")} onChange={(e) => onChange({ specificObjectives: e.target.value.split("\n") })} />
      </div>
      <div className="field-group">
        <label htmlFor="draft-methodology">Metodología · qué se hará y cómo</label>
        <textarea id="draft-methodology" rows={5} value={draft.methodology} onChange={(e) => onChange({ methodology: e.target.value })} />
      </div>
      <div className="field-group">
        <label htmlFor="draft-impact">Resultados e impacto esperado</label>
        <textarea id="draft-impact" rows={3} value={draft.expectedImpact} onChange={(e) => onChange({ expectedImpact: e.target.value })} />
      </div>
      <div className="field-group">
        <label htmlFor="draft-legal">Marco de referencia</label>
        <textarea id="draft-legal" rows={2} value={draft.legalReference} onChange={(e) => onChange({ legalReference: e.target.value })} />
      </div>
      <div className="field-group">
        <label htmlFor="draft-requirements">Requerimientos de la empresa · uno por línea</label>
        <textarea id="draft-requirements" rows={3} value={draft.requirements.join("\n")} onChange={(e) => onChange({ requirements: e.target.value.split("\n") })} />
      </div>
      <div className="proposal-editor-section">
        <h3 id="draft-timeline" tabIndex={-1}>Actividades y tiempos</h3>
        <span>{totalProposalMinutes(draft.phases)} minutos en total</span>
      </div>
      <p className="proposal-editor-help">Al editar minutos, se actualiza la duración total del servicio. Las actividades quedan consecutivas.</p>
      {draft.phases.map((phase, index) => (
        <fieldset key={index} className="proposal-phase-editor">
          <legend>Actividad {index + 1} · {phase.minuto_inicio}–{phase.minuto_fin} min</legend>
          <label htmlFor={`phase-name-${index}`}>Actividad</label>
          <input id={`phase-name-${index}`} value={phase.fase} onChange={(e) => editPhase(index, "fase", e.target.value)} />
          <label htmlFor={`phase-goal-${index}`}>Objetivo de este momento</label>
          <textarea id={`phase-goal-${index}`} rows={2} value={phase.objetivo_momento ?? ""} onChange={(e) => editPhase(index, "objetivo_momento", e.target.value)} />
          <label htmlFor={`phase-description-${index}`}>Cómo se realizará</label>
          <textarea id={`phase-description-${index}`} rows={3} value={phase.descripcion_vivencial} onChange={(e) => editPhase(index, "descripcion_vivencial", e.target.value)} />
          <div className="proposal-phase-footer">
            <button type="button" className="action-btn-outline" disabled={!index} onClick={()=>move(index,index-1)}>Subir</button>
            <button type="button" className="action-btn-outline" disabled={index===draft.phases.length-1} onClick={()=>move(index,index+1)}>Bajar</button>
            <button type="button" className="action-btn-outline" disabled={draft.phases.length>=200} onClick={()=>move(index,index+1,true)}>Duplicar</button>
            <label htmlFor={`phase-duration-${index}`}>Duración en minutos</label>
            <input id={`phase-duration-${index}`} type="number" min={1} max={1440} step={1} value={phase.minuto_fin - phase.minuto_inicio} onChange={(e) => editPhase(index, "duration", e.target.value)} />
            <button type="button" className="action-btn-outline" disabled={draft.phases.length < 2} onClick={() => {
              const phases = draft.phases.filter((_, i) => i !== index);
              onChange({ phases: normalizeProposalTimeline(phases, totalProposalMinutes(phases)) });
            }}>Quitar actividad</button>
          </div>
        </fieldset>
      ))}
      <button type="button" className="action-btn-outline" disabled={draft.phases.length >= 200} onClick={() => {
        const start = totalProposalMinutes(draft.phases);
        onChange({ phases: [...draft.phases, { minuto_inicio: start, minuto_fin: start + 10, fase: "Nueva actividad", objetivo_momento: "", descripcion_vivencial: "" }] });
      }}>+ Añadir actividad</button>
    </div>
  );
}

export function ProposalSummary({ draft }: { draft: StructuredProposalDraft }) {
  return (
    <div className="proposal-summary">
      <h3>{draft.title}</h3>
      <section><h4>Objetivo de la intervención</h4><p>{draft.objective}</p></section>
      {draft.specificObjectives.some(Boolean) && <section><h4>Objetivos específicos</h4><ul>{draft.specificObjectives.filter(Boolean).map((objective, index) => <li key={index}>{objective}</li>)}</ul></section>}
      <section><h4>Qué se hará y cómo</h4><p>{draft.methodology}</p></section>
      {draft.expectedImpact && <section><h4>Resultado esperado</h4><p>{draft.expectedImpact}</p></section>}
      <section>
        <div className="proposal-editor-section"><h4>Cronograma de actividades</h4><span>{totalProposalMinutes(draft.phases)} min</span></div>
        {draft.phases.map((phase, index) => (
          <div className="timeline-card" key={index}>
            <div className="flex-between"><strong>{phase.fase}</strong><span className="minute-pill">{phase.minuto_inicio}–{phase.minuto_fin} min</span></div>
            <p>{phase.objetivo_momento}</p><p>{phase.descripcion_vivencial}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
