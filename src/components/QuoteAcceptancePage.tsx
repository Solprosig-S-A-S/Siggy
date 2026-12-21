import React, { useEffect, useState } from "react";
import { getRuntimeConfig } from "../lib/supabase";
import "../styles/technical-workflow.css";

type DocumentKind = "technical" | "economic";
interface QuoteReview { code: string; version: number; kind: "empresa" | "arl"; company: string; accepted: boolean; documents?: DocumentKind[]; }

function requestReview(action: "view" | "accept", signal: AbortSignal): Promise<QuoteReview>;
function requestReview(action: "document", signal: AbortSignal, kind: DocumentKind): Promise<{ url: string }>;
function requestReview(action:"inquiry",signal:AbortSignal,kind:undefined,inquiry:{subject:string;body:string}):Promise<{ticket:string}>;
async function requestReview(action: "view" | "accept" | "document" | "inquiry", signal: AbortSignal, kind?: DocumentKind,inquiry?:{subject:string;body:string}) {
  const token = location.hash.slice("#aceptar-cotizacion=".length);
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("El enlace no es válido.");
  const config = getRuntimeConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) throw new Error("El servicio de aprobación no está disponible.");
  const response = await fetch(config.supabaseUrl + "/functions/v1/quote-acceptance", {
    method: "POST", headers: { apikey: config.supabaseAnonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ token, action, kind,...inquiry }), cache: "no-store", referrerPolicy: "no-referrer", signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "No se pudo consultar la propuesta.");
  return result;
}

export function QuoteAcceptancePage() {
  const [review, setReview] = useState<QuoteReview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void requestReview("view", AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then(setReview)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);
  const [opening, setOpening] = useState(false);
  const [subject,choose]=useState("Consulta");
  const [body,write]=useState("");
  const [receipt,confirm]=useState("");
  const openDocument = async (kind: DocumentKind) => {
    setOpening(true);
    setError("");
    // Open synchronously in the click handler so the browser keeps the tab available.
    const pdf = window.open("about:blank", "_blank");
    try {
      if (!pdf) throw new Error("El navegador bloqueó la apertura del PDF.");
      pdf.opener = null;
      const { url } = await requestReview("document", AbortSignal.timeout(15000), kind);
      pdf.location.replace(url);
    } catch (failure) {
      pdf?.close();
      setError(failure instanceof Error ? failure.message : "No se pudo abrir el PDF.");
    } finally { setOpening(false); }
  };
  return <main className="technical-workspace technical-public-review">
    <h1>Aceptar cotización</h1>
    {error && <p role="alert">{error}</p>}
    {!review && !error && <p role="status">Consultando cotización…</p>}
    {review && <>
      <p><strong>{review.company}</strong> · {review.code} · Versión {review.version}</p>
      <p>Aceptación de {review.kind === "arl" ? "la ARL" : "la empresa"}.</p>
      {review.documents?.map(kind => <button key={kind} type="button" className="action-btn-outline"
        disabled={opening || pending} onClick={() => void openDocument(kind)}>
        {kind === "technical" ? "Abrir propuesta metodológica" : "Abrir propuesta económica"}
      </button>)}
      {review.accepted ? <p role="status">La aceptación de esta versión quedó registrada.</p> : <button type="button" className="action-btn-primary" disabled={pending || opening}
        onClick={() => {
          setError(""); setPending(true);
          void requestReview("accept", AbortSignal.timeout(15000)).then(result => setReview({ ...result, documents: review.documents })).catch(error => setError(error.message)).finally(() => setPending(false));
        }}>{pending ? "Registrando…" : "Aceptar esta versión"}</button>}
      <details style={{marginTop:24}}>
        <summary>Consultas, cambios y nuevos servicios</summary>
        <form style={{display:"grid",gap:12,marginTop:14}} onSubmit={async event=>{
          event.preventDefault();
          setPending(true);setError("");confirm("");
          try{
            const answer=await requestReview("inquiry",AbortSignal.timeout(15000),undefined,{subject,body});
            if(!answer.ticket)throw new Error("Falta la confirmación. Revisa el envío.");
            confirm(answer.ticket);write("");
          }catch(e){setError((e as Error).message);}finally{setPending(false);}
        }}>
          <p>El equipo recibirá el mensaje asociado a esta versión. El envío conserva el estado de aceptación. Evita incluir datos sensibles.</p>
          <select aria-label="Tipo de solicitud" disabled={pending} value={subject} onChange={e=>choose(e.target.value)}>
            {["Consulta","Cambio solicitado","Nuevo servicio","Reclamación"].map(k=><option key={k}>{k}</option>)}
          </select>
          <textarea aria-label="Mensaje" rows={4} minLength={5} maxLength={1200} required disabled={pending} value={body} onChange={e=>write(e.target.value)}/>
          <button type="submit" className="action-btn-outline" disabled={pending||opening||body.trim().length<5}>Enviar solicitud</button>
          {receipt&&<p role="status">Solicitud registrada · {receipt}</p>}
        </form>
      </details>
    </>}
  </main>;
}
