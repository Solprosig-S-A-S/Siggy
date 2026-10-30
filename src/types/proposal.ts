import { FaseCronograma } from "./enterprise";
import type { DocumentLayout } from "./documentLayout";

export type ProposalApproach = "operativo" | "liderazgo" | "gamificacion" | "normativo" | "personalizado";
export interface ProposalGenerationFeedback { state: "loading" | "success" | "error"; message: string; }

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
}
