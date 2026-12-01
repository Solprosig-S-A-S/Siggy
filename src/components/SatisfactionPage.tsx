import React, { useEffect, useState } from "react";
import { getRuntimeConfig } from "../lib/supabase";
import "../styles/technical-workflow.css";

export const satisfactionQuestions = [
  { key: "quality", label: "¿Cómo califica la calidad del servicio?" },
  { key: "usefulness", label: "¿Qué tan útil fue para su equipo?" },
] as const;
interface Survey { title: string; company: string; answered: boolean; }
interface SurveyResponse { quality: number; usefulness: number; complaint: boolean; comment: string; }
async function request(action: "view" | "submit", response?: SurveyResponse): Promise<Survey> {
  const config = getRuntimeConfig();
  const token = location.hash.slice("#encuesta-satisfaccion=".length);
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("El enlace no es válido.");
  if (!config.supabaseUrl || !config.supabaseAnonKey) throw new Error("El servicio de encuestas no está disponible.");
  const result = await fetch(config.supabaseUrl + "/functions/v1/technical-satisfaction", {
    method: "POST", headers: { apikey: config.supabaseAnonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ action, token, response }), cache: "no-store", referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15000),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.message || "No se pudo consultar la encuesta.");
  return data;
}

export function SatisfactionPage() {
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [response, setResponse] = useState<SurveyResponse>({ quality: 0, usefulness: 0, complaint: false, comment: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void request("view").then(value => { if (active) setSurvey(value); }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);
  return <main className="technical-workspace technical-public-review">
    <h1>Encuesta de satisfacción</h1>
    {error && <p role="alert">{error}</p>}
    {!survey && !error && <p role="status">Cargando encuesta…</p>}
    {survey && <section className="technical-surface">
      <h2>{survey.title}</h2><p>{survey.company}</p>
      {survey.answered ? <p role="status">La respuesta quedó registrada. Gracias por su tiempo.</p> :
        <form className="technical-form-grid" onSubmit={event => {
          event.preventDefault();
          setBusy(true);
          setError("");
          void request("submit", response).then(setSurvey).catch(failure => setError(failure.message)).finally(() => setBusy(false));
        }}>
          {satisfactionQuestions.map(question => <label key={question.key}>{question.label}
            <select required value={response[question.key] || ""} onChange={event => setResponse({ ...response, [question.key]: Number(event.target.value) })}>
              <option value="">Seleccionar de 1 a 5</option>
              {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value}</option>)}
            </select></label>)}
          <label><input type="checkbox" checked={response.complaint} onChange={event => setResponse({ ...response, complaint: event.target.checked })} /> Quiero reportar una queja</label>
          <label className="technical-field-wide">Comentarios <textarea maxLength={2000} required={response.complaint} value={response.comment}
            onChange={event => setResponse({ ...response, comment: event.target.value })} /></label>
          <button type="submit" className="action-btn-primary" disabled={busy || (response.complaint && !response.comment.trim())}>{busy ? "Enviando…" : "Enviar respuesta"}</button>
        </form>}
    </section>}
  </main>;
}
