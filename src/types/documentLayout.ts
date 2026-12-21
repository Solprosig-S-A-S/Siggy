export type DocumentVariant = "technical" | "commercial";
export type DocumentGraphic = "table"|"flow"|"card"|"arrow"|"metric";
export type InlineMark={start:number;end:number;kind:"bold"|"color"|"highlight"|"underline";color:string};
export interface DocumentTextStyle {
  marks?:InlineMark[];
  graphic?: DocumentGraphic;
  emphasis?: {start:number;end:number;color:string};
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
  pageOrder?:number[];
  accent?:string;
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
