import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — TIPOS ESTRICTOS, FIREWALL CLIENT-SIDE Y CATÁLOGOS BASE
// ========================================================================================

import type { DocumentImage } from "./proposal.ts";

export type CanalCliente = "ARL_SURA" | "PARTICULAR";

export const ARL_OPTIONS_COLOMBIA = [
  "ARL SURA",
  "ARL Positiva",
  "ARL Seguros Bolívar",
  "ARL AXA Colpatria",
  "ARL Colmena Seguros",
  "ARL La Equidad",
  "ARL Aurora",
] as const;

export type TipoActividad = "LUDICA" | "NO_LUDICA" | "MIXTA";
export type TipoLineaMisional =
  | "LUDICA_VIVENCIAL"
  | "TECNICA_HIGIENE"
  | "MIXTA";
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

export interface ServicioTecnicoHigiene {
  codigo: string;
  titulo: string;
  norma: string;
  perfilProfesional: string;
  horasMinimas: number;
  tarifaHoraSura?: number;
  tarifaHoraParticular?: number;
  requiereEquiposOnac: boolean;
  certificadoOnacLab: string;
  entregables: string[];
  tematica_sst?: string;
  alcanceMetodologico?: string;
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
  municipio_base?: string;
  activo?: boolean;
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
  tipo_documento?: string;
  rut_numero?: string;
  regimen_tributario?: string;
  banco_nombre?: string;
  tipo_cuenta_bancaria?: string;
  numero_cuenta_bancaria?: string;
  titular_cuenta?: string;
  eps_nombre?: string;
  arl_nombre?: string;
  afp_nombre?: string;
  puntuacion_actual?: number;
  nivel_desempeno?: string;
  ultima_evaluacion_at?: string;
}

export interface CotizacionGuardadaRecord {
  /** Local pending action. Cleared after the server confirms the revision. */
  quantitiesOnly?: boolean;
  actualizado_en?: string;
  activity_location?: MapLocation | null;
  requires_financial_review?: boolean;
  document_images?: DocumentImage[];
  id: string;
  codigo_consecutivo: string;
  empresa_nombre: string;
  empresa_nit: string;
  contacto_email: string;
  gestor_sura_email?: string;
  nombre_arl?: string;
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
  requiere_equipos_tech?: boolean;
  tipo_equipo_tech?: TipoTecnologia;
  cantidad_equipos_tech?: number;
  acta_asistencia_url?: string;
  fotos_campo_urls?: string[];
  creado_en: string;
}

export type FacilitatorAgendaItem = Pick<
  CotizacionGuardadaRecord,
  | "id"
  | "codigo_consecutivo"
  | "facilitador_id"
  | "facilitador_nombre"
  | "empresa_nombre"
  | "tematica"
  | "aforo"
  | "duracion_horas"
  | "municipio_destino"
  | "activity_location"
>;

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

// ========================================================================================
// CUENTAS DE COBRO Y NOTIFICACIONES DE FACILITADORES (LIQUIDACIÓN DE SERVICIOS)
// ========================================================================================
export type EstadoCuentaCobro =
  | "BORRADOR"
  | "RADICADA"
  | "EN_REVISION"
  | "APROBADA"
  | "DEVUELTA"
  | "REQUIERE_DETALLES"
  | "RECHAZADA"
  | "PAGADA";

export interface ItemCuentaCobro {
  technical_execution_id?: string;
  technical_workspace_id?: string;
  technical_assignment_id?: string;
  id: string;
  evento_id?: string;
  consecutivo_siggy?: string;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  horas: number;
  empresa: string;
  ubicacion: string;
  actividad_titulo: string;
  categoria?: string;
  requiere_equipos_tech?: boolean;
  tipo_equipo_tech?: TipoTecnologia;
  cantidad_equipos_tech?: number;
  acta_asistencia_url?: string;
  foto_evidencia_url?: string;
  transport_amount?: number;
  transport_outbound?: number;
  transport_return?: number;
  transport_payer?: string;
  field_revision?: number;
  plan_revision?: number;
  tarifa_hora: number;
  subtotal: number;
}

export interface ArchivoAdjuntoSoporte {
  nombre: string;
  url: string;
  tipo:
    | "CUENTA_COBRO"
    | "ACTA_ASISTENCIA"
    | "FOTO_CAMPO"
    | "PILA"
    | "DEVOLUCION_OBSERVACION"
    | "OTRO";
  tamano_kb?: number;
  subido_en?: string;
}

export interface CuentaCobroFacilitador {
  assigned_worker_id?: string | null;
  id: string;
  numero_consecutivo: string;
  consecutivo?: string;
  facilitador_id: string;
  facilitador_nombre: string;
  facilitador_documento?: string;
  periodo_mes_anio: string;
  fecha_radicacion: string;
  banco_nombre: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular_cuenta?: string;
  total_horas: number;
  total_honorarios: number;
  total_viaticos: number;
  total_liquidado: number;
  soporte_cuenta_cobro_url?: string;
  soporte_pila_url?: string;
  soporte_pila_numero?: string;
  soporte_observacion_url?: string;
  archivos_adjuntos?: ArchivoAdjuntoSoporte[];
  archivos_purgados?: boolean;
  fecha_purga?: string;
  estado: EstadoCuentaCobro;
  motivo_observacion?: string;
  observaciones_facilitador?: string;
  revisado_por?: string;
  fecha_revision?: string;
  actualizado_en?: string;
  items: ItemCuentaCobro[];
}

export interface NotificacionFacilitador {
  id: string;
  facilitador_id: string;
  cuenta_cobro_id?: string;
  tipo: "APROBADA" | "REQUIERE_DETALLES" | "RECHAZADA" | "INFO";
  titulo: string;
  mensaje: string;
  fecha: string;
  leida: boolean;
}

export { scanPayloadForMonetaryLeakage } from "../../supabase/functions/_shared/proposalGuard.ts";
export type { FirewallScanResult } from "../../supabase/functions/_shared/proposalGuard.ts";

// Catálogos operacionales de transporte e insumos (sin datos ficticios pre-cargados)
export const ZONAS_TRANSPORTE_SEED: ZonaTransporte[] = [];

export const INSUMOS_CATALOGO_SEED: InsumoHomologado[] = [];
export const FACILITADORES_PILA_SEED: FacilitadorConPila[] = [];

// ========================================================================================
// INVENTARIO TECNOLÓGICO Y CUSTODIA DE ACTIVOS FIJOS (FLUTTER APP + SIGGY WEB)
// ========================================================================================
export type TipoTecnologia =
  | "REALIDAD_VIRTUAL"
  | "TABLET_EVALUACION"
  | "EQUIPO_MEDICION_ONAC"
  | "SIMULADOR_BIOMECANICO"
  | "AUDIOVISUAL_PROYECTOR"
  | "OTRO";

export type EstadoOperativoActivo =
  | "DISPONIBLE"
  | "RESERVADO"
  | "EN_CUSTODIA_CAMPO"
  | "EN_MANTENIMIENTO"
  | "DE_BAJA";

export interface DispositivoTecnologico {
  id: string;
  codigo_activo: string;
  nombre_dispositivo: string;
  tipo_tecnologia: TipoTecnologia;
  marca_modelo: string;
  serial: string;
  codigo_qr: string;
  estado_operativo: EstadoOperativoActivo;
  nivel_bateria_pct: number;
  custodio_actual_id?: string | null;
  custodio_actual_nombre?: string | null;
  ubicacion_actual: string;
  ultimo_check_in: string;
  especificaciones?: Record<string, unknown>;
  foto_activo_url?: string;
  creado_por?: string;
  creado_en?: string;
  actualizado_en?: string;
}

export type EstadoCustodiaPrestamo =
  | "RESERVADO"
  | "DESPACHADO"
  | "EN_USO"
  | "RETORNADO"
  | "INCIDENCIA";

export interface CustodiaDispositivo {
  id: string;
  dispositivo_id: string;
  consecutivo_siggy?: string;
  evento_calendario_id?: string;
  empresa_cliente: string;
  facilitador_id?: string;
  assigned_worker_id?: string;
  facilitador_nombre: string;
  fecha_prestamo: string;
  fecha_devolucion_esperada?: string;
  fecha_devolucion_real?: string;
  estado_prestamo: EstadoCustodiaPrestamo;
  bateria_salida_pct?: number;
  bateria_retorno_pct?: number;
  acta_entrega_firma_url?: string;
  foto_estado_salida_url?: string;
  foto_estado_retorno_url?: string;
  observaciones_salida?: string;
  observaciones_retorno?: string;
  autorizado_por?: string;
  creado_en?: string;
  actualizado_en?: string;
}

export const INVENTARIO_TECNOLOGICO_SEED: DispositivoTecnologico[] = [];
