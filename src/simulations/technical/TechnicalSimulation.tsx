import React, { useEffect, useRef, useState } from "react";
import { TechnicalLineModule } from "../../components/technical/TechnicalLineModule";
import type { TechnicalWorkspaceFocus } from "../../components/technical/TechnicalWorkspace";
import { setAccountScope } from "../../lib/accountStorage";
import { errorMessage } from "../../lib/errors";
import { readLocalRecords, writeLocalRecord } from "../../services/localPersistence";
import type { TechnicalEnvelope, TechnicalQuotationEntry } from "../../services/technicalWorkflowService";
import { simulateArlOrder, simulateQuote, simulationIdentity, type QuoteScenario } from "./fixtures";

const quotePrefix = "simulation-entries:";
const dateFormat = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

export function initializeSimulation() {
  setAccountScope(simulationIdentity.id, simulationIdentity.role);
}

export function TechnicalSimulation() {
  const [quotes, setQuotes] = useState<TechnicalQuotationEntry[]>([]);
  const [focus, setFocus] = useState<TechnicalWorkspaceFocus>();
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ title: string; details: Array<{ label: string; value: string }> }>();
  const previewRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    void readLocalRecords<TechnicalQuotationEntry>(quotePrefix)
      .then(records => { if (active) setQuotes(records); })
      .catch(cause => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (preview) {
      previewRef.current?.focus({ preventScroll: true });
      previewRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [preview]);

  async function receiveExample(scenario: QuoteScenario) {
    const quote = simulateQuote(scenario);
    setPreview(undefined);
    setError("");
    try {
      await writeLocalRecord(quotePrefix + quote.id, quote);
      setQuotes(previous => [...previous, quote]);
      setFocus({ id: "", quoteId: quote.id, request: quote.id, tab: "operation" });
      setNotice(`Entrada ${quote.codigo_consecutivo} generada en la bandeja.`);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function receiveArl() {
    const request = crypto.randomUUID();
    setPreview(undefined);
    setError("");
    setNotice("Orden ARL de prueba cargada en el formulario.");
    setFocus({ id: "", request, tab: "operation", newProject: {
      ...simulateArlOrder(),
      onOpened: () => setFocus(current => current?.request === request ? undefined : current),
    } });
  }

  async function openAgenda(id: string) {
    setError("");
    try {
      const records = await readLocalRecords<TechnicalEnvelope>("technical-workspace:");
      const workspace = records.find(row => row.data.assignments.some(assignment => assignment.id === id))?.data;
      const assignment = workspace?.assignments.find(row => row.id === id);
      if (!workspace || !assignment || !assignment.start || !assignment.end) {
        throw new Error("La asignación aún no tiene un horario completo para Agenda.");
      }
      const activity = workspace.activities.find(row => row.id === assignment.activityId);
      setPreview({ title: "Vista previa en Agenda", details: [
        { label: "Actividad", value: activity?.title ?? workspace.core.title },
        { label: "Responsable", value: assignment.personName },
        { label: "Horario", value: `${dateFormat.format(new Date(assignment.start))} → ${dateFormat.format(new Date(assignment.end))}` },
        { label: "Lugar", value: assignment.location?.label || "Pendiente de ubicación" },
      ] });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <main className="technical-simulation" data-area="technical">
      <header className="simulation-header">
        <div className="simulation-brand"><img src="/solprosig-logo.svg" width="32" height="32" alt="" /> SIGGY</div>
        <h1>Simulador de Línea Técnica</h1>
        <p>Recibe casos ficticios y trabájalos con los formularios, cálculos y validaciones de SIGGY. El avance se guarda en este navegador.</p>
      </header>
      <section className="simulation-intake" aria-labelledby="simulation-intake-title">
        <h2>Simular una entrada</h2>
        <div className="simulation-actions">
          <button type="button" disabled={loading} onClick={() => void receiveExample("technical")}>Cotización técnica aprobada</button>
          <button type="button" disabled={loading} onClick={() => void receiveExample("agenda")}>Pase de Línea A desde Agenda</button>
          <button type="button" disabled={loading} onClick={receiveArl}>Orden de servicio ARL</button>
        </div>
        {notice && <p className="simulation-notice" role="status">{notice}</p>}
        {error && <p className="simulation-error" role="alert">{error}</p>}
        {preview && <section className="simulation-preview" tabIndex={-1} ref={previewRef} aria-label={preview.title}>
          <h3>{preview.title}</h3>
          <dl>{preview.details.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <button type="button" onClick={() => setPreview(undefined)}>Cerrar vista previa</button>
        </section>}
      </section>
      <TechnicalLineModule
        identity={simulationIdentity}
        quotes={quotes}
        focusWorkspace={focus}
        onOpenCalendar={id => void openAgenda(id)}
        onRequestBodega={target => setPreview({ title: "Vista previa de solicitud a Bodega", details: [
          { label: "Referencia", value: target.consecutivoSiggy || "Proyecto sin cotización" },
          { label: "Empresa", value: target.empresaNombre || "Por definir" },
          { label: "Actividad", value: target.actividadTitulo || "Por definir" },
          { label: "Responsable", value: target.facilitadorNombre || "Por definir" },
        ] })}
      />
    </main>
  );
}
