import type { FaseCronograma } from "./enterprise.ts";
import type { DocumentLayout } from "./documentLayout.ts";

export type ProposalApproach = "operativo" | "liderazgo" | "gamificacion" | "normativo" | "personalizado";
export type ProposalSourceMode = "nuevo" | "catalogo_existente" | "mejorar_actual";
export type ProposalStrictness = "strict_params" | "ai_flexible";
export type ProposalEditorTarget = "draft-title" | "draft-objective" | "draft-objectives" | "draft-methodology" |
  "draft-impact" | "draft-legal" | "draft-requirements" | "draft-timeline";

export type ProposalGenerationFeedback =
  | { state: "loading" | "success"; message: string }
  | { state: "error"; message: string; reason?: "incomplete" | "connection" | "quota"; editorTarget?: ProposalEditorTarget };

export type DocumentImageAnchor = "header" | "objective" | "methodology" | "timeline" | "logistics" | "compliance" | "appendix";
export interface DocumentImage {
  id: string;
  name: string;
  src: string;
  pixelWidth: number;
  pixelHeight: number;
  anchor: DocumentImageAnchor;
  /** Coordinates and width relative to the document's content width. */
  x: number;
  y: number;
  width: number;
}

export interface ProposalGenerationOptions {
  approach?: ProposalApproach;
  instructions?: string;
  sourceMode?: ProposalSourceMode;
  strictness?: ProposalStrictness;
  baseDinamicaId?: string;
  experienceIds?: string[];
  currentDraft?: {
    title: string;
    objective: string;
    specificObjectives: string[];
    methodology: string;
    expectedImpact: string;
    legalReference?: string;
    requirements?: string[];
    phases?: FaseCronograma[];
  };
}

export interface StructuredProposalDraft {
  layout?: DocumentLayout;
  title: string;
  objective: string;
  specificObjectives: string[];
  methodology: string;
  expectedImpact: string;
  legalReference: string;
  requirements: string[];
  phases: FaseCronograma[];
  images?: DocumentImage[];
  materialesSugeridosIA?: Array<{
    nombre_insumo: string;
    categoria?: string;
    cantidad_sugerida?: number;
    justificacion?: string;
    costo_unitario_estimado?: number;
  }>;
  presupuestoGastos?: {
    itemsGastos: any[];
    totalGastoMateriales: number;
    totalBrutoFacilitador: number;
    gastoTransporteEfectivo: number;
    totalGastosDirectos: number;
    margenNetoSolprosig: number;
    porcentajeMargenSolprosig: number;
    tarifaReteFuente: number;
    tarifaReteIca: number;
    netoGiroFacilitador: number;
  };
}
