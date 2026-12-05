import type { CanalCliente, FaseCronograma, TipoActividad, TipoEspacio } from "./enterprise";
import type { DocumentImage, ProposalGenerationOptions } from "./proposal";
import type { DocumentLayout } from "./documentLayout";
import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import type { QuoteBudget, RequestedQuoteRow } from "../services/quoteBudget";
export interface WorkspaceParameters {
  canal: CanalCliente; nombreArl?: string; empresaNombre: string; empresaNit: string; contactoEmail: string; gestorSuraEmail: string;
  tipoActividad: TipoActividad; tematicaSst: string; aforoPersonas: number; espacio: TipoEspacio; municipioZona: string;
  activityLocation: MapLocation | null; costoTransporteCustom: number | null; duracionHoras: number; requiereInsumos: boolean;
  quoteBudget?: QuoteBudget | null;
  requestedQuoteRows?: RequestedQuoteRow[];
  selectedFacilitadorId: string; consecutivoActual: string; generationOptions: ProposalGenerationOptions;
}
export interface WorkspaceProposal {
  aiSynthesizedDinamicaId: string | null; aiSynthesizedTitle: string | null; aiSynthesizedObjective: string | null;
  aiSynthesizedTimeline: FaseCronograma[] | null; proposalImages: DocumentImage[]; documentLayout: DocumentLayout;
  proposalSpecificObjectives: string[]; proposalImpact: string; proposalLegalReference: string | null;
  proposalRequirements: string[] | null; customMethodologicalNotes: string;
}
export interface WorkspaceDraft { version: 1; savedAt: string; parameters: WorkspaceParameters; proposal: WorkspaceProposal; }
