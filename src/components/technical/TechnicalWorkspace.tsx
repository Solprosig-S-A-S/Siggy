import ServiceWorkbook from "../ServiceWorkbook";
import { LinePlanning } from "../LinePlanning";
import { canLeaveLinePlan } from "../../services/linePlanning";

function QuotationExpenses({ quoteId, people, team }: {
  quoteId: string; people: FacilitadorConPila[]; team: import("../../services/linePlanning").TeamCommitment;
}) {
  const [opened, setOpened] = useState(false);
  return <details className="tech-expenses" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary>Gastos y reembolsos de esta cotización</summary>
    {opened && <LinePlanning fixedQuote={quoteId} technical people={people} projectTeam={team}/>}
  </details>;
}
import { TechnicalReviewerSettings, loadTechnicalReviewSettings } from "./TechnicalReviewControls";
import type { TechnicalReviewSettings } from "../../../supabase/functions/_shared/technicalReviewRouting.ts";
import { useTechnicalDialog } from "./useTechnicalDialog";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import { useTechnicalCollection } from "./useTechnicalCollection";
import { TechnicalPagination } from "./TechnicalPagination";
import { TechnicalConflictReview } from "./TechnicalConflictReview";
import { technicalLocalPage } from "../../../supabase/functions/_shared/technicalCollections.ts";
import type {
  TechnicalListQuery,
  TechnicalPage,
} from "../../services/technicalWorkflowService";
import { canReceiveTechnicalQuote, technicalQuotationSource } from "../../../supabase/functions/_shared/technicalQuotationSource.ts";
import { exportTechnicalCompliance } from "../../services/technicalExportService";
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import type { AuthenticatedIdentity } from "../../services/authService";
import type {
  FacilitadorConPila,
} from "../../types/enterprise";
import { appStorage, captureAccountGuard } from "../../lib/accountStorage";
import { isLiveSupabaseConfigured } from "../../lib/supabase";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import {
  canManageTechnical,
  canManageTechnicalFinance,
  commitTechnicalCommand,
  exportTechnicalWorkspace,
  loadTechnicalWorkspaces,
  synchronizeTechnicalWorkspace,
  technicalAlerts,
  technicalDirectory,
  technicalSummary,
  loadTechnicalEntries,
  loadLocalTechnicalQuoteIds,
  loadTechnicalBackups,
  getTechnicalWorkspace,
  getTechnicalWorkspaceForQuote,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalDirectoryPerson,
  TechnicalEnvelope,
  TechnicalQuotationEntry,
} from "../../services/technicalWorkflowService";
import { TechnicalRecordForm } from "./TechnicalRecordForm";
import {
  emptyTechnicalItem,
  TECHNICAL_LABELS,
  TECHNICAL_SECTIONS,
} from "./forms/formModel";
import type {
  TechnicalFormKind,
  TechnicalSection,
} from "./forms/formModel";
import {
  TechnicalEmpty,
  TechnicalSections,
  TechnicalStatus,
} from "./TechnicalSections";
import { TechnicalClientReviews } from "./TechnicalClientReviews";
import { TechnicalProjectPending, type TechnicalProjectDestination } from "./TechnicalProjectPending";
import type { TechnicalReviewFilter } from "./TechnicalReviewFilters";
import "../../styles/technical-workflow.css";

const projectNavigation: { label: string; sections: TechnicalSection[] }[] = [
  { label: "Proyecto", sections: ["overview", "plan", "assignments", "execution"] },
  { label: "Seguimiento", sections: ["documents", "issues", "reports"] },
  { label: "Administración", sections: ["orders", "budget", "finance", "history"] },
];
const addLabels: Partial<Record<TechnicalSection, string>> = {
  orders: "Registrar orden",
  budget: "Añadir presupuesto mensual",
  assignments: "Añadir asignación",
  execution: "Registrar ejecución",
  documents: "Registrar otro documento",
  issues: "Añadir riesgo o compromiso",
  reports: "Crear informe de avance",
  finance: "Registrar movimiento",
};

export interface TechnicalWorkspaceFocus {
  arl?:import("../ArlInbox").ArlReceipt;
  id: string;
  request: string;
  tab?: "operation" | "observations";
  quoteId?: string;
  newProject?: { title: string; company: string; companyNit?: string; arl: string; endDate: string; scope: string; onOpened?: () => void };
  observationId?: string;
  assignmentId?: string;
  reviewSection?: "execution" | "documents";
  reviewRecordId?: string;
}

interface Props {
  integrated?: boolean;
  directoryOpen?: boolean;
  initialEntry?: TechnicalQuotationEntry;
  identity: AuthenticatedIdentity;
  quotes?: TechnicalQuotationEntry[];
  facilitators?: FacilitadorConPila[];
  onOpenCalendar?: (id: string, related?: boolean) => void;
  onRequestBodega?: (target: {
    consecutivoSiggy?: string;
    empresaNombre?: string;
    actividadTitulo?: string;
    facilitadorNombre?: string;
  }) => void;
  focusWorkspace?: TechnicalWorkspaceFocus | null;
}
const EMPTY_QUOTES: TechnicalQuotationEntry[] = [],
  EMPTY_FACILITATORS: FacilitadorConPila[] = [];
const lastProjectKey = "siggy_technical_last_project";

function readLastProject(): { id: string; section: TechnicalSection } | null {
  try {
    const saved = JSON.parse(appStorage.getItem(lastProjectKey) || "null");
    return typeof saved?.id === "string" && TECHNICAL_SECTIONS.some(item => item.id === saved.section) ? saved : null;
  } catch { return null; }
}
export function TechnicalWorkspace({
  integrated = false,
  directoryOpen = false,
  initialEntry,
  identity,
  quotes = EMPTY_QUOTES,
  facilitators = EMPTY_FACILITATORS,
  onOpenCalendar,
  onRequestBodega,
  focusWorkspace,
}: Props) {
  const [reviewSettings, setReviewSettings] = useState<TechnicalReviewSettings | null>(null);
  const actor: TechnicalActor = useMemo(
    () => ({
      id: identity.id,
      name: identity.displayName,
      role: identity.role as TechnicalActor["role"],
      facilitatorId: identity.facilitatorId,
      reviewSettings: reviewSettings || undefined,
    }),
    [identity.id, identity.displayName, identity.role, identity.facilitatorId, reviewSettings],
  );
  const guard = useMemo(
    () => captureAccountGuard(),
    [identity.id, identity.role],
  );
  useEffect(() => {
    if (identity.role === "facilitador_externo" || !isLiveSupabaseConfigured()) return;
    let active = true;
    void loadTechnicalReviewSettings().then(settings => { if (active) setReviewSettings(settings); }).catch(() => {});
    return () => { active = false; };
  }, [identity.id, identity.role]);
  const [sectionQuery, setSectionQuery] = useState(""),
    [sectionMonth, setSectionMonth] = useState(""),
    [sectionReviewFilter, setSectionReviewFilter] = useState<TechnicalReviewFilter>("all");
  const resetSectionFilters = () => {
    setSectionQuery("");
    setSectionMonth("");
    setSectionReviewFilter("all");
  };
  const [panel, setPanel] = useState(false);
  useEffect(() => {
    if (initialEntry) setPanel(false);
  }, [initialEntry?.id]);
  const [selected, setSelected] = useState(""),
    [section, setSection] = useState<TechnicalSection>("overview"),
    [people, setPeople] = useState<TechnicalDirectoryPerson[]>([]);
  const [destination, setDestination] = useState<TechnicalProjectDestination & { projectId: string }>();
  useEffect(() => {
    if (focusWorkspace) {
      setPanel(Boolean(focusWorkspace.assignmentId || focusWorkspace.reviewSection));
      const targetSection = focusWorkspace.reviewSection || (focusWorkspace.assignmentId ? "assignments" : "overview");
      setSelected(focusWorkspace.id);
      setSection(targetSection);
      resetSectionFilters();
      setDestination(focusWorkspace.id ? {
        section: targetSection,
        recordId: focusWorkspace.reviewSection ? focusWorkspace.reviewRecordId : focusWorkspace.assignmentId,
        projectId: focusWorkspace.id,
      } : undefined);
    }
  }, [focusWorkspace?.request]);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [localOnly, setLocalOnly] = useState(Boolean(technicalSimulation)),
    [query, setQuery] = useState(""),
    [statusFilter, setStatusFilter] = useState(""),
    [kindFilter, setKindFilter] = useState("");
  const internal = canManageTechnical(actor),
    financial = canManageTechnicalFinance(actor);
  const sheetEnabled = integrated && internal && (technicalSimulation || (!localOnly && isLiveSupabaseConfigured()));
  const projects = useTechnicalCollection(
    loadTechnicalWorkspaces,
    (row: TechnicalEnvelope) => row.data.core.id,
    localOnly,
    // The integrated inbox filters its own view below. Never replace the shared
    // sheet selection or project list with the results of a temporary filter.
    sheetEnabled ? {} : { search: query, status: statusFilter, kind: kindFilter },
    guard,
  );
  const {
    rows: records,
    setRows: setRecords,
    warning,
    error,
    setError,
    loading,
  } = projects;
  useEffect(() => {
    if (sheetEnabled && projects.nextCursor && !loading && !projects.loadingMore && !error && !busy) {
      void projects.loadMore();
    }
  }, [sheetEnabled, projects.nextCursor, loading, projects.loadingMore, error, busy]);
  const [incomingOpen, setIncomingOpen] = useState(false),
    [incomingQuery, setIncomingQuery] = useState("");
  useEffect(() => {
    if (technicalSimulation && focusWorkspace?.quoteId) setIncomingQuery("");
  }, [focusWorkspace?.request]);
  const entriesLoader = useCallback(
    async (
      local: boolean,
      input: TechnicalListQuery,
    ): Promise<TechnicalPage<TechnicalQuotationEntry>> => {
      if (!internal)
        return { records: [], nextCursor: null, warning: "", source: "local" };
      if (local || !isLiveSupabaseConfigured()) {
        const received = technicalSimulation ? await loadLocalTechnicalQuoteIds() : null;
        return {
          ...technicalLocalPage(
            "entries",
            quotes.filter(quote => canReceiveTechnicalQuote(quote) && !received?.has(quote.id)),
            input,
            row => technicalSimulation && row.creado_en ? row.creado_en : "1970-01-01T00:00:00Z",
            (row) => row.id,
          ),
          warning: "Bandeja disponible en este navegador.",
          source: "local",
        };
      }
      return loadTechnicalEntries(input);
    },
    [quotes, internal],
  );
  const incomingPage = useTechnicalCollection(
    entriesLoader,
    (row: TechnicalQuotationEntry) => row.id,
    localOnly,
    { search: incomingQuery },
    guard,
  );
  const { rows: entries, setRows: setEntries } = incomingPage,
    entryWarning = incomingPage.error || incomingPage.warning;
  const refresh = async () => {
    if (!selected) {
      await Promise.all([projects.refresh(), incomingPage.refresh()]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated =
        localOnly || !isLiveSupabaseConfigured()
          ? (await loadTechnicalWorkspaces(true, { id: selected, pageSize: 1 }))
              .records[0]
          : await getTechnicalWorkspace(selected);
      guard();
      if (!updated)
        throw new Error(
          "No se encontró la copia del proyecto en este navegador.",
        );
      if (mounted.current)
        setRecords((previous) => [
          updated,
          ...previous.filter(
            (row) => row.data.core.id !== updated.data.core.id,
          ),
        ]);
    } catch (error) {
      if (mounted.current)
        setError(
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el proyecto.",
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const [form, setForm] = useState<{
      kind: TechnicalFormKind;
      initial: Record<string, unknown>;
    } | null>(null),
    [review, setReview] = useState<{
      type: "execution" | "document" | "close" | "activity";
      id: string;
    } | null>(null);
  const [reviewNotes, setReviewNotes] = useState(""),
    [recognizedHours, setRecognizedHours] = useState(""),
    [verifiedProgress, setVerifiedProgress] = useState(""),
    [reviewError, setReviewError] = useState("");
  const [backups, setBackups] = useState<TechnicalEnvelope[]>([]);
  const [comparing, setComparing] = useState(false);
  useEffect(() => {
    if (!internal || !focusWorkspace?.newProject) return;
    const { onOpened, ...project } = focusWorkspace.newProject;
    setForm({ kind: "create", initial: {
      ...emptyTechnicalItem("create", null, actor),
      ...project,
      directorId: actor.id,
    } });
    onOpened?.();
  }, [focusWorkspace?.request]);
  const handledQuoteFocus = useRef("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const record = records.find((row) => row.data.core.id === selected) || null,
    data = record?.data || null;
  const projectContent = useRef<HTMLDivElement>(null);
  const projectId = data?.core.id;
  useEffect(() => {
    if (!projectId) return;
    try {
      guard();
      appStorage.setItem(lastProjectKey, JSON.stringify({ id: projectId, section }));
    } catch { /* Browsing does not require local storage. */ }
  }, [projectId, section, guard]);
  useEffect(() => {
    if (!projectContent.current || !destination || destination.projectId !== projectId || destination.section !== section || sectionQuery || sectionMonth || sectionReviewFilter !== "all") return;
    const targetId = destination.recordId && `technical-record-${section}-${destination.recordId}`;
    const recordTarget = targetId ? document.getElementById(targetId) : null;
    const found = recordTarget && projectContent.current?.contains(recordTarget);
    const target = found ? recordTarget : projectContent.current?.querySelector<HTMLElement>("h3");
    if (targetId && !found) setNotice("El registro no está disponible en esta vista del expediente.");
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    }
    setDestination(undefined);
  }, [destination, projectId, section, sectionQuery, sectionMonth, sectionReviewFilter]);
  const latestRecordRef = useRef<TechnicalEnvelope | null>(record);
  const busyRef = useRef(false);
  latestRecordRef.current = record;
  useEffect(() => {
    resetSectionFilters();
  }, [selected, section]);
  useEffect(() => {
    if (!selected || record || loading || localOnly) return;
    let stopped = false;
    void getTechnicalWorkspace(selected)
      .then((result) => {
        guard();
        if (!stopped)
          setRecords((previous) => [
            result,
            ...previous.filter(
              (row) => row.data.core.id !== result.data.core.id,
            ),
          ]);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error
              ? error.message
              : "El proyecto no está disponible para tu cuenta.",
          );
      });
    return () => {
      stopped = true;
    };
  }, [selected, loading, localOnly, guard]);
  useEffect(() => {
    if (!selected || localOnly || !isLiveSupabaseConfigured()) return;
    let stopped = false;
    const syncRemote = () => {
      if (busy) return;
      void getTechnicalWorkspace(selected)
        .then((result) => {
          guard();
          if (stopped) return;
          setRecords((previous) => {
            const current = previous.find(
              (row) => row.data.core.id === result.data.core.id,
            );
            if (current && current.cloudRevision >= result.cloudRevision)
              return previous;
            return [
              result,
              ...previous.filter(
                (row) => row.data.core.id !== result.data.core.id,
              ),
            ];
          });
        })
        .catch(() => {});
    };
    window.addEventListener("siggy_calendar_updated", syncRemote);
    window.addEventListener("online", syncRemote);
    return () => {
      stopped = true;
      window.removeEventListener("siggy_calendar_updated", syncRemote);
      window.removeEventListener("online", syncRemote);
    };
  }, [selected, localOnly, busy, guard]);
  const fallback = useMemo<TechnicalDirectoryPerson[]>(
    () => [
      { id: actor.id, name: actor.name, role: actor.role, active: true },
      ...facilitators
        .filter((person) =>
          ["TECNICA_HIGIENE", "MIXTA"].includes(person.linea_operativa),
        )
        .map((person) => ({
          id: person.id,
          name: person.nombre_completo,
          role: "consultant",
          active: person.activo !== false,
          hourlyRate: person.tarifa_hora ?? null,
          facilitatorId: person.id,
          userId: person.user_id || undefined,
        })),
    ],
    [actor, facilitators],
  );
  useEffect(() => {
    setPeople(fallback);
  }, [fallback]);
  useEffect(() => {
    if (directoryOpen || !internal || (!technicalSimulation && !isLiveSupabaseConfigured())) return;
    let cancelled = false;
    void technicalDirectory()
      .then((rows) => {
        guard();
        if (!cancelled) setPeople(rows);
      })
      .catch(() => {
        /* Existing real directory remains available; server rechecks active status on assignment. */
      });
    return () => {
      cancelled = true;
    };
  }, [internal, fallback, guard, directoryOpen]);
  const command = async (value: TechnicalCommand, intakeSteps:Extract<TechnicalCommand,{type:"order"|"planning_batch"}>[] = []) => {
    if (busyRef.current)
      throw new Error("Espera a que termine el guardado actual.");
    busyRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await commitTechnicalCommand(
        value.type === "create" ? null : latestRecordRef.current,
        value,
        actor,
        localOnly,
        intakeSteps,
      );
      guard();
      latestRecordRef.current = saved;
      if (mounted.current) {
        if (value.type === "create") {
          setPanel(false);
          setSection("overview");
          setDestination(undefined);
        }
        if (value.type === "create" && saved.data.core.quoteId) {
          setEntries(previous => previous.filter(row => row.id !== saved.data.core.quoteId));
        }
        setRecords((previous) => [
          saved,
          ...previous.filter((row) => row.data.core.id !== saved.data.core.id),
        ]);
        setSelected(saved.data.core.id);
        setNotice(
          saved.source === "cloud"
            ? intakeSteps.length?"Asignaciones guardadas. Las visitas programadas se sincronizaron con la agenda.":"Proyecto guardado y agenda sincronizada."
            : technicalSimulation ? "Guardado en el simulador de este navegador."
              : "Guardado en este equipo; pendiente de sincronizar con otros dispositivos.",
        );
        window.dispatchEvent(new CustomEvent("siggy_technical_updated", { detail: { workspaceId: saved.data.core.id } }));
      }
    } catch (error) {
      if (mounted.current)
        setError(
          error instanceof Error ? error.message : "No se pudo guardar.",
        );
      throw error;
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (!selected) {
      setBackups([]);
      return;
    }
    let stopped = false;
    void loadTechnicalBackups(selected)
      .then((rows) => {
        guard();
        if (!stopped) setBackups(rows);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [selected, record?.revision, guard]);
  const openForm = (
    kind: TechnicalFormKind,
    item?: Record<string, unknown>,
  ) => {
    setForm({ kind, initial: item || emptyTechnicalItem(kind, data, actor) });
    setError("");
  };
  const sync = async () => {
    if (!record) return;
    setBusy(true);
    setError("");
    try {
      const saved = await synchronizeTechnicalWorkspace(record);
      guard();
      if (mounted.current) {
        setRecords((previous) =>
          previous.map((row) =>
            row.data.core.id === saved.data.core.id ? saved : row,
          ),
        );
        setNotice(
          "Cambios sincronizados. La agenda ya refleja las mismas asignaciones.",
        );
        window.dispatchEvent(new CustomEvent("siggy_technical_updated", { detail: { workspaceId: saved.data.core.id } }));
      }
    } catch (error) {
      if (mounted.current)
        setError(
          error instanceof Error ? error.message : "No se pudo sincronizar.",
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const reviewDialog = useTechnicalDialog(() => {
    if (!busy) setReview(null);
  }, Boolean(review));
  const openReview = (
    type: "execution" | "document" | "close" | "activity",
    id: string,
  ) => {
    setReview({ type, id });
    setReviewNotes("");
    setRecognizedHours("");
    setVerifiedProgress("");
    setReviewError("");
  };
  const receive = (quote: TechnicalQuotationEntry) => {
    const source = technicalQuotationSource(
      quote.propuesta_tecnica_payload,
      quote.duracion_horas,
      quote.activity_location,
      quote.subtotal_operativo,
      quote.matriz_operativa,
    );
    setForm({
      kind: "create",
      initial: {
        ...emptyTechnicalItem("create", null, actor),
        origin: "quotation",
        ...(technicalSimulation && quote.propuesta_tecnica_payload.modalidad_simulada === "single" ? { kind: "single" } : {}),
        quoteId: quote.id,
        quoteReference: quote.codigo_consecutivo,
        company: quote.empresa_nombre,
        companyNit: quote.empresa_nit,
        contactEmail: quote.contacto_email,
        title: source.title || quote.tematica,
        scope: [source.objective, source.methodology]
          .filter(Boolean)
          .join("\n\n"),
        arl: quote.nombre_arl || "",
        sourceTechnical: source,
      },
    });
  };
  const sendReview = async (approved: boolean) => {
    if (!review) return;
    setReviewError("");
    try {
      if (review.type === "activity") {
        if (
          verifiedProgress === "" ||
          !Number.isFinite(Number(verifiedProgress))
        )
          throw new Error("Indica el avance verificado entre 0 y 100.");
        await command({
          type: "review_activity",
          id: review.id,
          percentage: Number(verifiedProgress),
          notes: reviewNotes,
        });
      } else if (review.type === "execution") {
        const hours = recognizedHours.trim() ? Number(recognizedHours) : NaN;
        if (approved && (!Number.isFinite(hours) || hours < 0))
          throw new Error(
            "Indica las horas reconocidas con un valor válido de cero o más.",
          );
        await command({
          type: "review_execution",
          id: review.id,
          approved,
          recognizedHours: approved ? hours : 0,
          notes: reviewNotes,
        });
      } else if (review.type === "document")
        await command({
          type: "review_document",
          id: review.id,
          approved,
          notes: reviewNotes,
        });
      else await command({ type: "close", notes: reviewNotes });
      setReview(null);
    } catch (error) {
      setReviewError(
        error instanceof Error
          ? error.message
          : "No se pudo registrar la revisión.",
      );
    }
  };
  const reviewExecution = review?.type === "execution" ? data?.executions.find(item => item.id === review.id) : undefined;
  const reviewDocument = review?.type === "document" ? data?.documents.find(item => item.id === review.id) : undefined;
  const allowedSections = TECHNICAL_SECTIONS.filter(
    (item) =>
      internal || !["orders", "budget", "finance", "history"].includes(item.id),
  );
  const openSection = ({ section: next, recordId }: TechnicalProjectDestination) => {
    if (!projectId || !allowedSections.some(item => item.id === next)) return;
    setPanel(true);
    resetSectionFilters();
    setSection(next);
    setError("");
    setDestination({ section: next, recordId, projectId });
  };
  const openProject = (id: string, next: TechnicalSection = "overview") => {
    const section = allowedSections.some(item => item.id === next) ? next : "overview";
    resetSectionFilters();
    setPanel(section !== "overview");
    setSelected(id);
    setSection(section);
    setNotice("");
    setError("");
    setDestination(sheetEnabled && section === "overview" ? undefined : { section, projectId: id });
  };
  const filtered = records.filter(
    (row) =>
      (!statusFilter || row.data.state === statusFilter) &&
      (!kindFilter || row.data.core.kind === kindFilter) &&
      [
        row.data.core.title,
        row.data.core.company,
        row.data.core.quoteReference,
        row.data.core.arl,
        ...row.data.orders.map((order) => order.reference),
      ]
        .join(" ")
        .toLocaleLowerCase("es")
        .includes(query.trim().toLocaleLowerCase("es")),
  );
  const incoming = entries.filter(
    (quote) =>
      canReceiveTechnicalQuote(quote) &&
      !records.some((row) => row.data.core.quoteId === quote.id),
  );
  const lastProject = selected ? null : readLastProject();
  const resumable = lastProject && filtered.find(row => row.data.core.id === lastProject.id && row.data.state !== "closed");
  const incomingVisible = incoming.filter((quote) =>
    `${quote.codigo_consecutivo} ${quote.empresa_nombre} ${quote.tematica}`
      .toLocaleLowerCase("es")
      .includes(incomingQuery.trim().toLocaleLowerCase("es")),
  );
  useEffect(() => {
    if (
      !focusWorkspace?.quoteId ||
      handledQuoteFocus.current === focusWorkspace.request ||
      loading
    )
      return;
    setIncomingOpen(true);
    const existing = records.find(
      (row) => row.data.core.quoteId === focusWorkspace.quoteId,
    );
    if (existing) {
      handledQuoteFocus.current = focusWorkspace.request;
      setPanel(false);
      setSelected(existing.data.core.id);
      return;
    }
    const quote = entries.find((row) => row.id === focusWorkspace.quoteId);
    if (quote) {
      handledQuoteFocus.current = focusWorkspace.request;
      setPanel(false);setSelected("");
      setIncomingQuery("");
      if(sheetEnabled)return;
      setNotice(
        `Entrada comercial seleccionada: ${quote.codigo_consecutivo}. Revisa el alcance y recibe la planificación.`,
      );
      requestAnimationFrame(() =>
        document
          .getElementById(`technical-quote-${quote.id}`)
          ?.scrollIntoView({ block: "center" }),
      );
    }
  }, [focusWorkspace?.request, entries, loading, records.length]);
  useEffect(() => {
    if (
      !focusWorkspace?.quoteId ||
      entries.some((row) => row.id === focusWorkspace.quoteId) ||
      incomingPage.loading ||
      localOnly ||
      !isLiveSupabaseConfigured()
    )
      return;
    let stopped = false;
    void loadTechnicalEntries({ id: focusWorkspace.quoteId, pageSize: 1 })
      .then(async (result) => {
        guard();
        if (stopped) return;
        if (result.records.length)
          setEntries((previous) => [...result.records, ...previous]);
        else {
          const record = await getTechnicalWorkspaceForQuote(
            focusWorkspace.quoteId!,
          );
          guard();
          if (!stopped) {
            setRecords((previous) => [
              record,
              ...previous.filter(
                (row) => row.data.core.id !== record.data.core.id,
              ),
            ]);
            setPanel(false);
            setSelected(record.data.core.id);
          }
        }
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error
              ? error.message
              : "No se pudo abrir la entrada.",
          );
      });
    return () => {
      stopped = true;
    };
  }, [focusWorkspace?.request, incomingPage.loading, localOnly]);
  const selectedSection = TECHNICAL_SECTIONS.find(
    (item) => item.id === section,
  )!;
  const addKind: Partial<Record<TechnicalSection, TechnicalFormKind>> = {
    orders: technicalSimulation?"order":undefined,
    budget: "period",
    assignments: "assignment",
    execution: "execution",
    documents: "document",
    issues: "issue",
    reports: "report",
    finance: "finance",
  };
  const canAdd =
    data &&
    data.state !== "closed" &&
    Boolean(addKind[section]) &&
    (internal || ["execution", "documents", "issues"].includes(section)) &&
    (section !== "finance" || financial);
  const showProjectTools = !sheetEnabled || !data || section === "overview";
  const goToCalendar = onOpenCalendar && (technicalSimulation || (record?.source === "cloud" && !record.pending.length))
    ? (id: string, related?:boolean) => {
        setPanel(false);
        onOpenCalendar(id,related);
      }
    : undefined;
  const closePanel = () => {
    if (!busy) setPanel(false);
  };
  const detailOpen = sheetEnabled && panel && !!data;
  const panelRef = useTechnicalDialog(closePanel, Boolean(detailOpen && !form && !review && !comparing));
  const sheetNavigation = useRef<((id:string)=>void)|null>(null);
  const selectSheet = async (id: string) => {
    if (id !== selected && !canLeaveLinePlan()) return;
    if (busy || busyRef.current) return;
    if(!id){
      setPanel(false);setSelected("");setSection("overview");setDestination(undefined);setNotice("");setError("");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await getTechnicalWorkspace(id);
      guard();
      if (!mounted.current) return;
      setRecords(previous => [updated, ...previous.filter(row => row.data.core.id !== id)]);
      openProject(id);
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "No se pudo abrir el proyecto.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <>
    {sheetEnabled && (
      <ServiceWorkbook agendaOrder={focusWorkspace?.arl}
        actor={actor}
        records={records}
        team={people.map(p=>({...p,specialty:facilitators.find(f=>f.id===p.facilitatorId)?.especialidad||undefined}))}
        selected={selected}
        initialEntry={initialEntry??(!selected&&focusWorkspace?.quoteId?entries.find(e=>e.id===focusWorkspace.quoteId):undefined)}
        busy={busy || loading}
        notice={notice}
        warning={warning}
        saveError={error}
        onClearError={() => setError("")}
        onRefresh={refresh}
        onSelect={selectSheet}
        onCommand={command}
        onMore={projects.nextCursor && !projects.loadingMore ? projects.loadMore : undefined}
        resume={!selected&&resumable&&lastProject?<button type="button" disabled={busy||loading}
          onClick={()=>openProject(resumable.data.core.id,lastProject.section)}>Retomar {resumable.data.core.title}</button>:undefined}
        settings={!technicalSimulation?<div className="technical-workspace">
          {identity.role==="gerencia_general"&&!reviewSettings&&<button type="button" disabled={busy} onClick={async()=>{
            try{const next=await loadTechnicalReviewSettings();guard();setReviewSettings(next)}
            catch{setError("No se pudieron consultar las reglas de revisión y cobro.")}
          }}>Consultar reglas de revisión y cobro</button>}
          {identity.role==="gerencia_general"&&reviewSettings&&<TechnicalReviewerSettings
            people={people} settings={reviewSettings} onSave={setReviewSettings}/>}
          <label className="technical-check">
            <input type="checkbox" checked={localOnly} disabled={busy||!!form}
              onChange={e=>{if(canLeaveLinePlan()){setPanel(false);setLocalOnly(e.target.checked)}}}/>
            Trabajar en este navegador
          </label>
        </div>:undefined}
        quotationExpenses={!technicalSimulation && data?.core.quoteId ? team => <QuotationExpenses
          key={data.core.quoteId} quoteId={data.core.quoteId!} people={facilitators} team={team}/> : undefined}
        operations={{
          sheetNavigation,
          open: (next, recordId) => openSection({ section: next, recordId }),
          edit: openForm,
          review: openReview,
          calendar: goToCalendar,
        }}
      />
    )}
    <section
      className="technical-workspace"
      aria-label="Operación técnica de proyectos"
      data-accent={selectedSection.accent}
    >
      {(!sheetEnabled || detailOpen) && (
      <div
        className={sheetEnabled ? "technical-dock" : "technical-standalone"}
        role={sheetEnabled && !form && !review ? "dialog" : undefined}
        aria-modal={sheetEnabled && !form && !review || undefined}
        aria-label={sheetEnabled ? data ? selectedSection.title : "Gestión de proyectos" : undefined}
        ref={panelRef}
      >
      {sheetEnabled && (
        <div className="technical-dock-bar">
          <strong>{data ? data.core.company + " · " + selectedSection.title : "Proyectos y servicios"}</strong>
          <button type="button" disabled={busy} onClick={closePanel}>Cerrar detalle</button>
        </div>
      )}
      {showProjectTools && <>
      <div className="technical-workspace-heading">
        <div>
          <span className="technical-eyebrow">Línea B · Operación técnica</span>
          <h2>{data ? data.core.title : "Proyectos y servicios"}</h2>
          <p>
            {data
              ? `${data.core.company} · ${data.core.startDate} → ${data.core.endDate}`
              : "Desde la entrada comercial o ARL hasta la ejecución, los entregables y el cierre."}
          </p>
        </div>
        <div className="technical-actions">
          {selected ? (
            <button
              type="button"
              disabled={busy || Boolean(form)}
              onClick={() => {
                if(!canLeaveLinePlan())return;
                setPanel(false);setSelected("");setDestination(undefined);
                setSection("overview");
              }}
            >
              ← Todos los proyectos
            </button>
          ) : (
            internal && (
              <button
                type="button"
                className="action-btn-primary"
                disabled={loading || busy}
                onClick={() => openForm("create")}
              >
                + Crear proyecto o servicio
              </button>
            )
          )}
          <button
            type="button"
            disabled={loading || busy || Boolean(form)}
            onClick={() => void refresh()}
          >
            {loading ? "Consultando…" : "Actualizar"}
          </button>
        </div>
      </div>
      {!sheetEnabled && !selected && identity.role === "gerencia_general" && reviewSettings && <TechnicalReviewerSettings
        people={people} settings={reviewSettings} onSave={setReviewSettings} />}
      <div className="technical-connection">
        <span>
          {record
            ? record.source === "cloud"
              ? "Sincronizado en línea"
              : `${record.pending.length} cambio(s) en este equipo`
            : "Datos operativos registrados"}
        </span>
        {!sheetEnabled&&<label className="technical-check">
          <input
            type="checkbox"
            checked={localOnly}
            disabled={technicalSimulation || busy || Boolean(form)}
            onChange={(event) => setLocalOnly(event.target.checked)}
          />
          Trabajar en este navegador
        </label>}
        {!technicalSimulation && record && record.pending.length > 0 && (
          <button
            type="button"
            disabled={busy || localOnly}
            onClick={() => void sync()}
          >
            Sincronizar cambios
          </button>
        )}
        {!technicalSimulation && record && record.pending.length > 0 && (
          <button
            type="button"
            disabled={busy || localOnly}
            onClick={() => setComparing(true)}
          >
            Comparar y recuperar cambios
          </button>
        )}
        {record && (
          <>
            <button
              type="button"
              onClick={() => exportTechnicalWorkspace(record)}
            >
              Exportar respaldo (.json)
            </button>
            <button
              type="button"
              onClick={() => exportTechnicalCompliance(record.data)}
            >
              Exportar cumplimiento CSV
            </button>
          </>
        )}
      </div>
      </>}
      {comparing && record && (
        <TechnicalConflictReview
          record={record}
          actor={actor}
          onClose={() => setComparing(false)}
          onPrepared={(saved) => {
            setRecords((previous) => [
              saved,
              ...previous.filter(
                (row) =>
                  row.data.core.id !== record.data.core.id &&
                  row.data.core.id !== saved.data.core.id,
              ),
            ]);
            setSelected(saved.data.core.id);
            setBackups((previous) => [...previous, record]);
            setComparing(false);
            setNotice(
              saved.pending.length
                ? "Se conservaron los cambios seleccionados sobre la versión actual. Revisa el proyecto y sincroniza cuando esté listo. Los demás cambios permanecen en la copia local."
                : "Se conservó la copia local y se recuperó la versión compartida.",
            );
          }}
        />
      )}
      {warning && (
        <div className="technical-notice" role="status">
          {warning}
        </div>
      )}
      {notice && (
        <div className="technical-feedback" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="technical-error" role="alert">
          {error}
        </div>
      )}
      {!data ? (
        <>
          {resumable && lastProject && (
            <div className="technical-resume">
              <button type="button" disabled={loading || busy}
                onClick={() => openProject(resumable.data.core.id, lastProject.section)}>
                Retomar {resumable.data.core.title}
              </button>
            </div>
          )}
          {internal && (
            <details
              className="technical-surface technical-incoming"
              open={incomingOpen}
              onToggle={(event) => setIncomingOpen(event.currentTarget.open)}
            >
              <summary>Entradas comerciales por recibir{!incomingPage.loading && incomingVisible.length > 0 && ` · ${incomingVisible.length}${incomingPage.nextCursor ? "+" : ""}`}</summary>
              <header>
                <div>
                  <p className="technical-muted">
                    Cotizaciones disponibles para recibir y planificar en un expediente.
                  </p>
                </div>
              </header>
              {entryWarning && (
                <p className="technical-notice">{entryWarning}</p>
              )}
              <label>
                Filtrar entradas comerciales
                <input
                  type="search"
                  maxLength={160}
                  value={incomingQuery}
                  onChange={(event) => setIncomingQuery(event.target.value)}
                  placeholder="Referencia, empresa o servicio"
                />
              </label>
              {incomingPage.loading && (
                <p role="status">Consultando entradas…</p>
              )}
              {!incomingPage.loading && !entryWarning && !incomingVisible.length && (
                <p className="technical-muted">{incomingQuery.trim() ? "No hay entradas que coincidan con la búsqueda." : "No hay entradas por recibir."}</p>
              )}
              <div className="technical-incoming-list">
                {incomingVisible.map((quote) => (
                  <article
                    key={quote.id}
                    id={`technical-quote-${quote.id}`}
                    data-focused={quote.id === focusWorkspace?.quoteId}
                  >
                    <div>
                      <strong>
                        {quote.codigo_consecutivo} · {quote.empresa_nombre}
                      </strong>
                      <p>{quote.tematica}</p>
                    </div>
                    <button type="button" onClick={() => receive(quote)}>
                      Recibir y planificar →
                    </button>
                  </article>
                ))}
              </div>
              <TechnicalPagination
                count={incomingVisible.length}
                hasMore={Boolean(incomingPage.nextCursor)}
                busy={incomingPage.loading || incomingPage.loadingMore}
                onMore={() => void incomingPage.loadMore()}
              />
            </details>
          )}
          <div className="technical-board-toolbar">
            <label>
              Buscar empresa, proyecto u orden
              <input
                type="search"
                maxLength={160}
                placeholder={technicalSimulation ? "Buscar en casos de prueba" : "Buscar en registros reales"}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label>
              Estado
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">Todos</option>
                {["planning", "active", "closed"].map((value) => (
                  <option key={value} value={value}>
                    {TECHNICAL_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo de expediente
              <select
                value={kindFilter}
                onChange={(event) => setKindFilter(event.target.value)}
              >
                <option value="">Todos</option>
                <option value="project">Proyectos</option>
                <option value="single">Servicios puntuales</option>
              </select>
            </label>
          </div>
          {loading ? (
            <p className="technical-muted" role="status">
              Recuperando los proyectos de tu cuenta…
            </p>
          ) : filtered.length ? (
            <div className="technical-project-grid">
              {filtered.map((item) => {
                const project = item.data,
                  totals = technicalSummary(project),
                  alerts = technicalAlerts(project).length;
                return (
                  <button
                    key={project.core.id}
                    type="button"
                    className="technical-project-card"
                    onClick={() => openProject(project.core.id)}
                  >
                    <span className="technical-project-card-header">
                      <small>
                        {project.core.modality || TECHNICAL_LABELS[project.core.kind]} ·{" "}
                        {project.core.arl ||
                          TECHNICAL_LABELS[project.core.origin]}
                      </small>
                      <TechnicalStatus value={project.state} />
                    </span>
                    <strong className="technical-project-card-title">{project.core.title}</strong>
                    <span className="technical-project-card-company">{project.core.company}</span>
                    <span className="technical-project-card-dates">
                      {project.core.startDate} → {project.core.endDate}
                    </span>
                    <span className="technical-project-card-footer">
                      <span>{totals.plannedHours} h planificadas</span>
                      <span>
                        {alerts
                          ? `${alerts} pendiente(s) de atención`
                          : "Abrir expediente →"}
                      </span>
                    </span>
                    {item.pending.length > 0 && (
                      <small>Cambios locales pendientes</small>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <TechnicalEmpty>
              {query.trim() || statusFilter || kindFilter
                ? <>No hay proyectos con esos filtros. <button type="button" onClick={() => {
                    setQuery("");
                    setStatusFilter("");
                    setKindFilter("");
                  }}>Limpiar filtros</button></>
                : internal
                  ? "Todavía no hay proyectos o servicios técnicos registrados. Crea el primero con sus datos reales o desde una cotización aprobada."
                  : "No tienes proyectos técnicos asignados. Las asignaciones compartidas aparecerán aquí."}
            </TechnicalEmpty>
          )}
          <TechnicalPagination
            count={filtered.length}
            hasMore={Boolean(projects.nextCursor)}
            busy={loading || projects.loadingMore}
            onMore={() => void projects.loadMore()}
          />
        </>
      ) : (
        <>
          {showProjectTools && <div className="technical-project-context">
            <TechnicalStatus value={data.state} />
            <span>{data.core.modality || TECHNICAL_LABELS[data.core.kind]}</span>
            <span>
              Director:{" "}
              {people.find((person) => person.id === data.core.directorId)
                ?.name ||
                (data.core.directorId === actor.id
                  ? actor.name
                  : data.core.directorId
                    ? "Cuenta designada"
                    : "Pendiente de asignar")}
            </span>
            <span>{data.orders.length} orden(es) vinculadas</span>
          </div>}
          <div className={sheetEnabled ? "technical-dock-section" : "technical-project-layout"}>
            {!sheetEnabled && <nav
              className="technical-project-nav"
              aria-label="Secciones del proyecto"
            >
              {projectNavigation.map((group, index) => {
                const items = group.sections.flatMap(id => allowedSections.filter(item => item.id === id));
                if (!items.length) return null;
                const buttons = items.map(item => (
                  <button key={item.id} type="button"
                    aria-current={section === item.id ? "page" : undefined}
                    onClick={() => openSection({ section: item.id })}
                  >{item.title}</button>
                ));
                if (index === 0) return <div key={group.label} className="technical-nav-group">{buttons}</div>;
                const active = group.sections.includes(section);
                return (
                  <details key={`${group.label}:${active}`} open={active}>
                    <summary>{group.label}</summary>
                    <div className="technical-nav-group">{buttons}</div>
                  </details>
                );
              })}
            </nav>}
            <div className="technical-project-content" key={section} ref={projectContent}>
              <div className="technical-section-heading">
                <div>
                  <h3 tabIndex={-1}>{selectedSection.title}</h3>
                  <p>{selectedSection.description}</p>
                </div>
                {canAdd && (
                  <button
                    type="button"
                    className="action-btn-primary"
                    disabled={busy}
                    onClick={() => openForm(addKind[section]!)}
                  >
                    {addLabels[section]}
                  </button>
                )}
              </div>
              {section !== "overview" && (
                <details className="technical-section-filters" open={sectionQuery || sectionMonth ? true : undefined}>
                  <summary>{sectionQuery || sectionMonth ? "Filtros activos" : "Filtrar registros"}</summary>
                  <div className="technical-project-filters">
                  <label>
                    Buscar en esta sección
                    <input
                      type="search"
                      maxLength={160}
                      value={sectionQuery}
                      onChange={(event) => setSectionQuery(event.target.value)}
                      placeholder="Actividad, persona, referencia o contenido"
                    />
                  </label>
                  <label>
                    Mes
                    <input
                      type="month"
                      value={sectionMonth}
                      onChange={(event) => setSectionMonth(event.target.value)}
                    />
                  </label>
                  {(sectionQuery || sectionMonth) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSectionQuery("");
                        setSectionMonth("");
                      }}
                    >
                      Limpiar filtros
                    </button>
                  )}
                  </div>
                </details>
              )}
              {section === "overview" && <TechnicalProjectPending data={data} actor={actor} busy={busy} onOpen={openSection}
                onModule={sheetEnabled ? id=>{closePanel();sheetNavigation.current?.(id);} : undefined} />}
              {!sheetEnabled && <nav
                aria-label="Conexiones del flujo del proyecto"
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 6,
                  marginBottom: 14,
                  padding: "8px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--technical-line)",
                  background: "var(--bg-surface, #fff)",
                  fontSize: 12,
                }}
              >
                <span style={{ fontWeight: 700, color: "var(--ink-muted)", marginRight: 4 }}>
                  Flujo:
                </span>
                {(
                  [
                    ["plan", "1. Plan (003/011)", data.activities.filter((a) => a.status !== "cancelled").length],
                    ["assignments", "2. Equipo y agenda", data.assignments.filter((a) => a.status !== "cancelled").length],
                    ["execution", "3. Ejecución", data.executions.length],
                    ["documents", "4. Actas (001/004)", data.documents.length],
                    ["issues", "5. Compromisos", data.issues.length],
                    ["reports", "6. Avance (005)", data.reports.length],
                    ["finance", "7. Facturación y cierre", data.state === "closed" ? 1 : 0],
                  ] as Array<[TechnicalSection, string, number]>
                ).map(([sec, label, count], idx, arr) => (
                  <React.Fragment key={sec}>
                    <button
                      type="button"
                      onClick={() => openSection({ section: sec })}
                      aria-current={section === sec ? "step" : undefined}
                      style={{
                        padding: "4px 10px",
                        minHeight: 28,
                        fontSize: 12,
                        borderRadius: 999,
                        border:
                          section === sec
                            ? "1px solid var(--technical-accent)"
                            : "1px solid var(--technical-line)",
                        background:
                          section === sec
                            ? "var(--technical-accent)"
                            : "var(--technical-soft)",
                        color: section === sec ? "#fff" : "var(--technical-ink)",
                        fontWeight: section === sec ? 650 : 500,
                      }}
                    >
                      {label}
                      {count > 0 ? ` (${count})` : ""}
                    </button>
                    {idx < arr.length - 1 && (
                      <span aria-hidden="true" style={{ color: "var(--ink-muted)" }}>
                        →
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </nav>}
              <TechnicalSections
                focusAssignment={focusWorkspace?.id === data.core.id && focusWorkspace.assignmentId ? { id: focusWorkspace.assignmentId, request: focusWorkspace.request } : undefined}
                reviewRevision={record?.cloudRevision}
                revealReviewRecordId={destination?.section === section && destination.projectId === projectId ? destination.recordId : undefined}
                clientReviewsEnabled={record?.source === "cloud" && !localOnly && !record.pending.length}
                filterText={sectionQuery}
                filterMonth={sectionMonth}
                reviewFilter={sectionReviewFilter}
                onReviewFilter={setSectionReviewFilter}
                onResetFilters={resetSectionFilters}
                data={data}
                people={people}
                section={section}
                actor={actor}
                busy={busy}
                onEdit={openForm}
                onCommand={command}
                onReview={openReview}
                onSection={(section, recordId) => openSection({ section, recordId })}
                onOpenCalendar={goToCalendar}
                onRequestBodega={onRequestBodega && ((target) => {
                  setPanel(false);
                  onRequestBodega(target);
                })}
              />
              {section === "documents" &&
                internal &&
                record?.source === "cloud" && (
                  <TechnicalClientReviews data={data} actor={actor} />
                )}
            </div>
          </div>
        </>
      )}
      {data && backups.length > 0 && (
        <details className="technical-surface">
          <summary>
            Copias locales conservadas al recuperar el servidor (
            {backups.length})
          </summary>
          <p className="technical-muted">
            Se conservan para revisar o conciliar cambios; descargarlas no
            reemplaza el proyecto compartido.
          </p>
          {backups.map((backup, index) => (
            <button
              key={index}
              type="button"
              onClick={() => exportTechnicalWorkspace(backup)}
            >
              Descargar copia {index + 1} · revisión {backup.revision}
            </button>
          ))}
        </details>
      )}
      </div>
      )}
      {form && (
        <TechnicalRecordForm
          key={`${form.kind}:${form.initial.id}`}
          kind={form.kind}
          initial={form.initial}
          draftScope={!sheetEnabled || panel ? undefined : form.kind === "execution" && !data?.executions.some(row => row.id === form.initial.id)
            ? form.initial.assignmentId ? "assignment-" + form.initial.assignmentId : undefined
            : form.kind === "document" && form.initial.executionId && !data?.documents.some(row => row.id === form.initial.id)
              ? "execution-" + form.initial.executionId + "-" + form.initial.type : undefined}
          data={data}
          actor={actor}
          people={people}
          quotes={entries}
          onCancel={() => setForm(null)}
          onSave={async (value) => {
            await command(value);
            if (!sheetEnabled && value.type === "create" && value.core.origin === "quotation") setSection("plan");
            if (value.type === "execution") setSection("execution");
            setForm(null);
          }}
        />
      )}
      {review && (
        <div className="technical-form-backdrop">
          <div
            ref={reviewDialog}
            className="technical-form technical-review-form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="technical-review-title"
          >
            <header>
              <h3 id="technical-review-title">
                {review.type === "close"
                  ? "Liquidación y cierre"
                  : reviewDocument ? "Revisar documento" : reviewExecution ? "Revisar ejecución" : "Verificar avance técnico"}
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => setReview(null)}
                aria-label="Cerrar revisión"
              >
                ×
              </button>
            </header>
            <div className="technical-review-body">
              {reviewDocument && <p className="technical-prose"><strong>{reviewDocument.title}</strong> · versión {reviewDocument.version} · {reviewDocument.period}</p>}
              {reviewExecution && <p className="technical-prose"><strong>{data?.assignments.find(item => item.id === reviewExecution.assignmentId)?.personName || "Ejecución"}</strong> · {reviewExecution.date} · {reviewExecution.actualHours} h reportadas</p>}
              {reviewExecution && (
                <div className="technical-prose">
                  <p>{reviewExecution.result}</p>
                  {reviewExecution.justification && <p>{reviewExecution.justification}</p>}
                </div>
              )}
              {review.type === "activity" && (
                <p><strong>{data?.activities.find(item => item.id === review.id)?.title}</strong></p>
              )}
              {review.type === "activity" && (
                <label>
                  <span>Avance técnico verificado (%)<TechnicalRequiredMark /></span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={verifiedProgress}
                    onChange={(event) =>
                      setVerifiedProgress(event.target.value)
                    }
                  />
                  <small>
                    Resultado de la revisión del director, independiente de las
                    horas reportadas.
                  </small>
                </label>
              )}
              {review.type === "execution" && (
                <label>
                  <span>Horas reconocidas por el entregable<TechnicalRequiredMark /></span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={recognizedHours}
                    onChange={(event) => setRecognizedHours(event.target.value)}
                  />
                  <small>
                    Se registran expresamente; no se copian de las horas de
                    reloj.
                  </small>
                </label>
              )}
              <label>
                <span>{review.type === "close"
                  ? "Resultado de la liquidación, saldos y decisiones autorizadas"
                  : "Resultado de la revisión / motivo de devolución"}
                <TechnicalRequiredMark /></span>
                <textarea
                  autoFocus
                  rows={5}
                  maxLength={10000}
                  required
                  value={reviewNotes}
                  onChange={(event) => setReviewNotes(event.target.value)}
                />
              </label>
              {reviewError && (
                <p className="technical-error" role="alert">
                  {reviewError}
                </p>
              )}
              <div className="technical-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setReview(null)}
                >
                  Cancelar
                </button>
                {review.type !== "close" && review.type !== "activity" && (
                  <button
                    type="button"
                    disabled={busy || !reviewNotes.trim()}
                    onClick={() => void sendReview(false)}
                  >
                    Devolver para corregir
                  </button>
                )}
                <button
                  type="button"
                  className="action-btn-primary"
                  disabled={busy || !reviewNotes.trim()}
                  onClick={() => void sendReview(true)}
                >
                  {busy
                    ? "Guardando…"
                    : review.type === "close"
                      ? "Confirmar cierre"
                      : "Aceptar con revisión"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
    </>
  );
}
