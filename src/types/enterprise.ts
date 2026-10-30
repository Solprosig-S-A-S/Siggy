import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — TIPOS ESTRICTOS, FIREWALL CLIENT-SIDE Y CATÁLOGOS BASE
// ========================================================================================

import type { DocumentImage } from "./proposal";

export type CanalCliente = "ARL_SURA" | "PARTICULAR";
export type TipoActividad = "LUDICA" | "NO_LUDICA" | "MIXTA";
export type TipoLineaMisional = "LUDICA_VIVENCIAL" | "TECNICA_HIGIENE" | "MIXTA";
export type TipoEspacio =
  | "ABIERTO"
  | "CERRADO"
  | "MIXTO"
  | "CANCHA"
  | "AUDITORIO";

export type RolSistema =
  | "gerencia_general"
  | "ludica_vivencial"
  | "tecnica_higiene"
  | "admin_operaciones"
  | "facilitador_externo";

export interface ZonaTransporte {
  id: string;
  codigo_zona: string;
  nombre_zona: string;
  municipios_incluidos: string[];
  tarifa_base_transporte: number;
  peajes_estimados: number;
  viaticos_alimentacion: number;
  tiempo_desplazamiento_min: number;
  proveedor_transporte_nombre: string;
  proveedor_telefono: string;
}

export interface InsumoHomologado {
  id: string;
  sku: string;
  nombre_insumo: string;
  categoria: string;
  unidad_medida: string;
  costo_unitario: number;
  proveedor_principal: string;
  proveedor_contacto_pedido: string;
  sla_entrega_horas: number;
  entrega_a_domicilio: true;
  cantidad?: number;
  proveedor_nombre?: string;
}

export interface FaseCronograma {
  minuto_inicio: number;
  minuto_fin: number;
  fase: string;
  objetivo_momento: string;
  descripcion_vivencial: string;
}

export interface DinamicaRagItem {
  id: string;
  codigo_dinamica: string;
  linea: TipoLineaMisional;
  titulo: string;
  tematica_sst?: string;
  tematica?: string;
  normativa_sst_referencia?: string;
  duracion_sugerida_min?: number;
  duracion_minutos?: number;
  espacio_requerido?: TipoEspacio;
  espacio_recomendado?: TipoEspacio | string;
  aforo_minimo?: number;
  aforo_min?: number;
  aforo_maximo?: number;
  aforo_max?: number;
  descripcion_metodologica: string;
  objetivo_pedagogico: string;
  fases_cronograma?: FaseCronograma[];
  requerimientos_empresa?: string[];
  insumos_skus?: string[];
  materiales_incluidos?: string[];
  fotos_referencia_urls?: string[];
  fotos_referencia?: string[];
  tarifa_hora_sura?: number;
  tarifa_hora_particular?: number;
  riesgo_asociado?: string;
  perfil_profesional_requerido?: string;
  entregables_documentales?: string[];
  requiere_equipos_calibrados?: boolean;
  costo_alquiler_equipos?: number;
  embedding?: number[];
}

export interface FacilitadorConPila {
  id: string;
  user_id?: string | null;
  documento_identidad: string;
  nombre_completo: string;
  linea_operativa: TipoLineaMisional;
  especialidad: string;
  licencia_sst_numero: string;
  telefono: string;
  email: string;
  tarifa_hora: number;
  pila_periodo: string;
  numero_planilla_pila: string;
  arl_afiliada: string;
  riesgo_arl?: string;
  eps_afiliada: string;
  soporte_pago_url: string;
  verificado_por_operaciones: boolean;
  bloqueado_para_servicio: boolean;
}

export interface CotizacionGuardadaRecord {
  activity_location?: MapLocation | null;
  requires_financial_review?: boolean;
  document_images?: DocumentImage[];
  id: string;
  codigo_consecutivo: string;
  empresa_nombre: string;
  empresa_nit: string;
  contacto_email: string;
  gestor_sura_email?: string;
  canal: CanalCliente;
  linea_operativa: TipoLineaMisional;
  tematica: string;
  espacio: TipoEspacio;
  aforo: number;
  duracion_horas: number;
  municipio_destino: string;
  facilitador_id: string;
  facilitador_nombre: string;
  propuesta_tecnica_payload: Record<string, unknown>;
  propuesta_economica_payload: Record<string, unknown>;
  subtotal_honorarios: number;
  subtotal_insumos: number;
  costo_transporte: number;
  iva_porcentaje: number;
  total_propuesta: number;
  firewall_precios_verificado: boolean;
  hash_integridad_firewall: string;
  estado:
    | "BORRADOR_IA"
    | "APROBADO_LIDER"
    | "DESPACHADO"
    | "EJECUTADO_AUDITADO";
  acta_asistencia_url?: string;
  fotos_campo_urls?: string[];
  creado_en: string;
}

export type FacilitatorAgendaItem = Pick<CotizacionGuardadaRecord, "id" | "codigo_consecutivo" | "facilitador_id" | "facilitador_nombre" | "empresa_nombre" | "tematica" | "aforo" | "duracion_horas" | "municipio_destino" | "activity_location">;

export interface OrdenLogisticaRecord {
  id: string;
  codigo_orden: string;
  cotizacion_codigo: string;
  empresa_destino: string;
  municipio_destino: string;
  proveedor_insumos: string;
  items_solicitados: Array<{
    sku: string;
    nombre: string;
    cantidad: number;
    subtotal: number;
  }>;
  costo_total_insumos: number;
  proveedor_transporte: string;
  costo_transporte_pactado: number;
  estado_logistica:
    | "DESPACHO_DOMICILIO_PROGRAMADO"
    | "SOLICITADO_PROVEEDOR"
    | "EN_RUTA_DOMICILIO"
    | "ENTREGADO_EN_PLANTA";
  creado_en: string;
}

export interface PaqueteAuditoriaSuraRecord {
  id?: string;
  radicado: string;
  consecutivo: string;
  empresa: string;
  facilitador: string;
  planillaPila: string;
  aprobacionEmailId: string;
  actaAsistenciaUrl?: string;
  fecha: string;
  estado?: string;
  fechaRadicacion?: string;
}

export interface AiTrainingDiffRecord {
  id: string;
  cotizacion_codigo: string;
  linea_operativa: TipoLineaMisional;
  cambios_realizados_por: RolSistema;
  salida_original_ia: string;
  salida_corregida_humano: string;
  distancia_edicion: number;
  incorporado_en_finetuning: boolean;
  creado_en: string;
}

export { scanPayloadForMonetaryLeakage } from "../../supabase/functions/_shared/proposalGuard.ts";
export type { FirewallScanResult } from "../../supabase/functions/_shared/proposalGuard.ts";

// Operational data starts empty; load actual records from storage or Supabase.
export const ZONAS_TRANSPORTE_SEED: ZonaTransporte[] = [];
export const INSUMOS_CATALOGO_SEED: InsumoHomologado[] = [];
export const BANCO_RAG_SEED: DinamicaRagItem[] = [];
export const FACILITADORES_PILA_SEED: FacilitadorConPila[] = [];
