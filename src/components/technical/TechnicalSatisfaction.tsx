import React, { useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import { getSupabaseClient } from "../../lib/supabase";
import type { TechnicalWorkspace } from "../../services/technicalWorkflowService";

type Result = { responded_at: string | null; response: { quality: number; usefulness: number; complaint: boolean; comment: string } | null; resolution: string | null } | null;

type Summary = { issued: number; responses: number; quality: number | null; usefulness: number | null; openComplaints: number };
export function TechnicalSatisfaction({ data, internal, focusAssignment }: { data: TechnicalWorkspace; internal: boolean; focusAssignment?: string }) {
  const [assignment, setAssignment] = useState(focusAssignment || "");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [checked, setChecked] = useState(false);
  const [link, setLink] = useState("");
  const [resolution, setResolution] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const eligible = data.assignments.filter(item => data.executions.some(execution => execution.assignmentId === item.id &&
    ["completed", "partial"].includes(execution.outcome)));
  if (!eligible.length) return null;
  const run = async (action: "view" | "issue" | "resolve" | "summary") => {
    if (!assignment && action !== "summary") return;
    setPending(true);
    setMessage("");
    try {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY a Supabase para abrir la encuesta.");
      if (action === "summary") {
        const response = await client.rpc("technical_satisfaction_summary", { p_workspace: data.core.id });
        guard();
        if (response.error) throw new Error(response.error.message);
        setSummary(response.data);
        return;
      }
      let value = resolution.trim(), token = "";
      const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      if (action === "issue") {
        token = hex(crypto.getRandomValues(new Uint8Array(32)));
        value = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
      }
      guard();
      const response = await client.rpc("manage_technical_satisfaction", {
        p_workspace: data.core.id, p_assignment: assignment, p_action: action, p_value: value,
      });
      guard();
      if (response.error) throw new Error(response.error.message);
      setChecked(true);
      setResult(response.data);
      if (token) setLink(location.origin + "/#encuesta-satisfaccion=" + token);
      if (action !== "view") setSummary(null);
      if (action === "resolve") setResolution("");
    } catch (failure) { setMessage(failure instanceof Error ? failure.message : "No se pudo procesar la encuesta."); }
    finally { setPending(false); }
  };
  return <section className="technical-surface" aria-label="Encuestas de satisfacción">
    <h3>Encuesta de satisfacción</h3>
    <div className="technical-actions">
      <select aria-label="Asignación para encuesta" disabled={pending} value={assignment} onChange={event => {
        setAssignment(event.target.value); setResult(null); setChecked(false); setLink(""); setResolution(""); setMessage("");
      }}>
        <option value="">Seleccionar asignación ejecutada</option>
        {eligible.map(item => <option key={item.id} value={item.id}>{data.activities.find(activity => activity.id === item.activityId)?.title} · {item.personName}</option>)}
      </select>
      <button type="button" className="action-btn-outline" disabled={!assignment || pending} onClick={() => void run("view")}>Ver resultados</button>
      {!result?.response && <button type="button" className="action-btn-outline" disabled={!assignment || pending} onClick={() => void run("issue")}>{link || result ? "Generar nuevo enlace" : "Generar enlace"}</button>}
    </div>
    {internal && <button type="button" className="action-btn-outline" disabled={pending} onClick={() => void run("summary")}>Ver resumen del proyecto</button>}
    {summary && <dl aria-live="polite">
      <dt>Encuestas contestadas</dt><dd>{summary.responses} de {summary.issued}</dd>
      <dt>Calidad del servicio, promedio</dt><dd>{summary.quality === null ? "Sin respuestas" : summary.quality.toLocaleString("es-CO") + " / 5"}</dd>
      <dt>Utilidad para el equipo, promedio</dt><dd>{summary.usefulness === null ? "Sin respuestas" : summary.usefulness.toLocaleString("es-CO") + " / 5"}</dd>
      <dt>Quejas abiertas</dt><dd>{summary.openComplaints}</dd>
    </dl>}
    {message && <p role="status">{message}</p>}
    {link && <div className="technical-actions"><input readOnly value={link} aria-label="Enlace de encuesta" onFocus={event => event.target.select()} />
      <button type="button" className="action-btn-outline" onClick={() => void navigator.clipboard.writeText(link).then(() => setMessage("Enlace copiado.")).catch(() => setMessage("Selecciona el campo para copiar el enlace."))}>Copiar enlace</button>
    </div>}
    {checked && !result?.response && <p>{result ? "El cliente aún no ha respondido." : "Todavía no hay una encuesta para esta asignación."}</p>}
    {result?.response && <>
      <dl><dt>Calidad del servicio</dt><dd>{result.response.quality} / 5</dd><dt>Utilidad para el equipo</dt><dd>{result.response.usefulness} / 5</dd></dl>
      {result.response.comment && <p>{result.response.comment}</p>}
      {result.response.complaint && <p>{result.resolution ? "Acción registrada: " + result.resolution : "Queja pendiente de atención"}</p>}
      {internal && result.response.complaint && !result.resolution && <>
        <label>Acción tomada <textarea maxLength={2000} value={resolution} onChange={event => setResolution(event.target.value)} /></label>
        <button type="button" className="action-btn-outline" disabled={pending || !resolution.trim()} onClick={() => void run("resolve")}>Cerrar queja</button>
      </>}
    </>}
  </section>;
}
