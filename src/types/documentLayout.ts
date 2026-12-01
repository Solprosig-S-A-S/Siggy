export type DocumentVariant = "technical" | "commercial";
export interface DocumentTextStyle {
  x?: number; y?: number; page?: number; width?: number;
  fontSize?: number; lineHeight?: number;
  align?: "left" | "center" | "right";
  fontFamily?: "sans" | "serif";
  bold?: boolean; color?: string; hidden?: boolean; locked?: boolean;
}
export interface DocumentCustomText {
  id: string; text: string; style: DocumentTextStyle;
}
export interface DocumentImagePosition { x: number; y: number; page: number; width: number; locked?: boolean; }
export interface DocumentVariantLayout {
  detail?: "detailed" | "summary";
  publicScope?: string;
  blocks: Record<string, DocumentTextStyle>;
  customTexts: DocumentCustomText[];
  images: Record<string, DocumentImagePosition>;
}
export interface DocumentLayout {
  version: 1;
  orientation: "portrait" | "landscape";
  technical: DocumentVariantLayout;
  commercial: DocumentVariantLayout;
}
