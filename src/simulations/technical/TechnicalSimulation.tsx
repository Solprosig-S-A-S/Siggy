import { SavedOptionsProvider } from "../../components/SavedOptions";
import React, { useEffect, useRef, useState } from "react";
import { TechnicalLineModule } from "../../components/technical/TechnicalLineModule";

import { ClientSheet, type Company } from "../../components/ServiceClients";
import type { TechnicalWorkspaceFocus } from "../../components/technical/TechnicalWorkspace";
import { setAccountScope } from "../../lib/accountStorage";
import { errorMessage } from "../../lib/errors";
import { readLocalRecords, writeLocalRecord } from "../../services/localPersistence";
import type { TechnicalEnvelope, TechnicalQuotationEntry } from "../../services/technicalWorkflowService";
import { simulateArlOrder, simulateQuote, simulationIdentity, type QuoteScenario } from "./fixtures";
import * as services from "./services";
import { installPracticeServices } from "../../lib/technicalSimulationMode";

const dateFormat = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "medium",
  timeStyle: "short",
});

export function initializeSimulation() {
  setAccountScope(simulationIdentity.id, simulationIdentity.role);
  installPracticeServices(services);
}

export function TechnicalSimulation() {
  const [quotes, setQuotes] = useState<TechnicalQuotationEntry[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [company, setCompany] = useState<Company>();
  const [incoming, setIncoming] = useState<TechnicalQuotationEntry>();
  const [focus, setFocus] = useState<TechnicalWorkspaceFocus>();
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{
    title: string;
    details: Array<{ label: string; value: string }>;
  }>();
  const previewRef = useRef<HTMLDialogElement>(null);

  function openOperation(next: TechnicalWorkspaceFocus) {
    setIncoming(undefined);
    setFocus(next);
  }

  useEffect(() => {
    let active = true;
    void services
      .simulationEntries()
      .then((records) => {
        if (active) setQuotes(records);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (preview && !previewRef.current?.open) previewRef.current?.showModal();
  }, [preview]);

  async function receiveExample(scenario: QuoteScenario) {
    const quote = simulateQuote(scenario);
    setLoading(true);
    setPreview(undefined);
    setError("");
    try {
      await writeLocalRecord(services.quotePrefix + quote.id, quote);
      setPreparing(false);
      setQuotes((previous) => [...previous, quote]);
      if (scenario === "intermediary") {
        setIncoming(quote);
        setFocus(undefined);
        setNotice(
          `${quote.codigo_consecutivo} · Paga la caja de compensación y recibe ${quote.empresa_nombre}. El pase incluye 8 horas de equipo y $1.000.000 de prueba.`,
        );
        return;
      }
      openOperation({ id: "", quoteId: quote.id, request: quote.id, tab: "operation" });
      setNotice(`Entrada ${quote.codigo_consecutivo} generada en la bandeja.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  function receiveArl() {
    const request = crypto.randomUUID();
    setPreparing(false);
    setPreview(undefined);
    setError("");
    setNotice("Orden ARL de prueba cargada en el formulario.");
    openOperation({
      id: "",
      request,
      tab: "operation",
      newProject: {
        ...simulateArlOrder(),
        onOpened: () => setFocus((current) => (current?.request === request ? undefined : current)),
      },
    });
  }

  async function openAgenda(id: string) {
    setError("");
    try {
      const records = await readLocalRecords<TechnicalEnvelope>("technical-workspace:");
      const workspace = records.find((row) =>
        row.data.assignments.some((assignment) => assignment.id === id),
      )?.data;
      const assignment = workspace?.assignments.find((row) => row.id === id);
      if (!workspace || !assignment || !assignment.start || !assignment.end) {
        throw new Error("La asignación aún no tiene un horario completo para Agenda.");
      }
      const activity = workspace.activities.find((row) => row.id === assignment.activityId);
      setPreview({
        title: "Vista previa en Agenda",
        details: [
          { label: "Actividad", value: activity?.title ?? workspace.core.title },
          { label: "Responsable", value: assignment.personName },
          {
            label: "Horario",
            value: `${dateFormat.format(new Date(assignment.start))} → ${dateFormat.format(new Date(assignment.end))}`,
          },
          { label: "Lugar", value: assignment.location?.label || "Pendiente de ubicación" },
        ],
      });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <SavedOptionsProvider><main className="technical-simulation" data-area="technical">
      <header className="simulation-header">
        <div className="simulation-brand">
          <img src="/solprosig-logo.svg" width="32" height="32" alt="" /> SIGGY
        </div>
        <h1>Simulador de Línea Técnica</h1>
        <p>
          Usa solo datos y archivos ficticios. Todo se guarda en este navegador. Las solicitudes de correo se
          simulan sin enviar mensajes.
        </p>
      </header>
      <section className="simulation-intake" aria-labelledby="simulation-intake-title">
        <h2>Simular una entrada</h2>
        <div className="simulation-actions">
          <button type="button" disabled={loading} onClick={() => void receiveExample("technical")}>
            Cotización técnica aprobada
          </button>
          <button type="button" disabled={loading} onClick={() => void receiveExample("agenda")}>
            Pase de Línea A desde Agenda
          </button>
          <button type="button" disabled={loading} onClick={receiveArl}>
            Orden de servicio ARL
          </button>
          <button
            className="simulation-case"
            type="button"
            disabled={loading}
            onClick={() => void receiveExample("intermediary")}
          >
            Caja de compensación y usuaria
          </button>
        <button
          type="button"
          aria-expanded={preparing}
          aria-controls="simulation-commercial"
          onClick={() => {
            setPreparing((value) => !value);
          }}
        >
          Preparar pase de Línea A
        </button>
        </div>
        {notice && (
          <p className="simulation-notice" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="simulation-error" role="alert">
            {error}
          </p>
        )}
        {preview && (
          <dialog className="simulation-preview" ref={previewRef} aria-label={preview.title}
            onCancel={() => setPreview(undefined)}>
            <h3>{preview.title}</h3>
            <dl>
              {preview.details.map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <button type="button" onClick={() => setPreview(undefined)}>
              Cerrar vista previa
            </button>
          </dialog>
        )}
      </section>
        <section id="simulation-commercial" aria-label="Preparar pase de Línea A" hidden={!preparing}>
          <h2>Pase comercial de prueba</h2>
          <p>
            Elige las empresas y calcula cuánto recibe Técnica. Al confirmar, se simulan la aprobación
            comercial y la aceptación del cliente.
          </p>
          <ClientSheet
            code=""
            nit={company?.nit ?? ""}
            finance
            onUse={setCompany}
            onSimulate={async (brief, user, duration) => {
              const entry = await services.prepareEntry(brief, user, duration);
              setQuotes((previous) => [...previous, entry]);
              setPreparing(false);
              setFocus(undefined);
              setIncoming(entry);
              setNotice(
                `${entry.codigo_consecutivo} · Pase simulado para ${user.name}. La aceptación es ficticia.`,
              );
            }}
          />
        </section>
        <TechnicalLineModule
          initialEntry={incoming}
          identity={simulationIdentity}
          quotes={quotes}
          focusWorkspace={focus}
          onOpenCalendar={(id) => void openAgenda(id)}
          onRequestBodega={(target) =>
            setPreview({
              title: "Vista previa de solicitud a Bodega",
              details: [
                { label: "Referencia", value: target.consecutivoSiggy || "Proyecto sin cotización" },
                { label: "Empresa", value: target.empresaNombre || "Por definir" },
                { label: "Actividad", value: target.actividadTitulo || "Por definir" },
                { label: "Responsable", value: target.facilitadorNombre || "Por definir" },
              ],
            })
          }
        />
    </main></SavedOptionsProvider>
  );
}
