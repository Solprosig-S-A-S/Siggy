// ========================================================================================
// SUPABASE EDGE FUNCTIONS - ZOD SCHEMAS & STRICT DOMAIN TYPES
// ========================================================================================

import { z } from "https://esm.sh/zod@4.6.7";

export const CanalClienteSchema = z.enum(["ARL_SURA", "PARTICULAR"]);
export type CanalCliente = z.infer<typeof CanalClienteSchema>;

export const TipoActividadSchema = z.enum(["LUDICA", "NO_LUDICA", "MIXTA"]);
export type TipoActividad = z.infer<typeof TipoActividadSchema>;

export const TipoEspacioSchema = z.enum([
  "ABIERTO",
  "CERRADO",
  "MIXTO",
  "CANCHA",
  "AUDITORIO",
]);
export type TipoEspacio = z.infer<typeof TipoEspacioSchema>;

// Matriz de Entrada Estructurada (Sección III.1 de la Especificación)
export const QuoteInputMatrixSchema = z.object({
  cliente: z.object({
    canal: CanalClienteSchema,
    nombre_arl: z.string().max(150).optional(),
    empresa_usuaria_nombre: z.string().min(2).max(255),
    nit: z.string().min(5).max(25),
    contacto_email: z.string().trim().email().max(150),
    contacto_nombre: z.string().optional().default("Coordinador SST"),
    gestor_sura_email: z.string().trim().email().max(150).optional(),
    gestor_sura_nombre: z.string().optional(),
  }),
  parametros_evento: z.object({
    tipo_actividad: TipoActividadSchema,
    tematica_sst: z.string().min(3).max(200),
    aforo_personas: z.number().int().min(1).max(2000),
    espacio: TipoEspacioSchema,
    municipio_zona: z.string().min(2).max(120),
    duracion_horas: z.number().min(0.5).max(40),
    requiere_insumos: z.boolean(),
    insumos_sugeridos: z.array(z.string()).default([]),
    presupuesto_limite: z.number().positive().optional(),
    facilitador_id: z.string().uuid().optional(),
  }),
});

export type QuoteInputMatrix = z.infer<typeof QuoteInputMatrixSchema>;

// Esquema de Cronograma Minuto a Minuto (Sin Precios)
export const FaseCronogramaSchema = z.object({
  minuto_inicio: z.number().int().nonnegative(),
  minuto_fin: z.number().int().positive(),
  fase: z.string().min(3),
  objetivo_momento: z.string().min(3),
  descripcion_vivencial: z.string().min(10),
});

// Esquema de Insumos Pedagógicos (Sin Precios en Salida 1A)
export const InsumoTecnicoSinPrecioSchema = z.object({
  sku: z.string(),
  nombre_insumo: z.string(),
  cantidad: z.number().int().positive(),
  unidad_medida: z.string(),
  modalidad_logistica: z.literal("DESPACHO_DOMICILIO_PROVEEDOR_HOMOLOGADO"),
});

// Salida 1A: Payload Técnico-Pedagógico para la Empresa Usuaria (CERO PRECIOS)
export const PropuestaTecnicaPayloadSchema = z.object({
  version_esquema: z.literal("4.5-SURA-FIREWALL-SAFE"),
  sello_seguridad: z.literal("FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS"),
  nombre_arl: z.string().max(150).optional(),
  linea_misional: z.enum(["LUDICA_VIVENCIAL", "TECNICA_HIGIENE", "MIXTA"]),
  responsable_operativo: z.string(),
  empresa_usuaria: z.object({
    razon_social: z.string(),
    nit: z.string(),
    municipio_ejecucion: z.string(),
    espacio_intervenido: TipoEspacioSchema,
    aforo_estimado: z.number().int(),
    duracion_total_horas: z.number(),
  }),
  ficha_metodologica: z.object({
    titulo_intervencion: z.string(),
    tematica_sst: z.string(),
    marco_normativo_sst: z.string(),
    objetivo_general_pedagogico: z.string(),
    objetivos_especificos: z.array(z.string()).min(2),
    metodologia_vivencial_detalle: z.string(),
    impacto_esperado_indicadores: z.string(),
  }),
  cronograma_minutos: z.array(FaseCronogramaSchema).min(2),
  logistica_sin_compras_manuales: z.object({
    directriz_operativa: z.literal(
      "CERO COMPRAS EN TIENDA - KIT DESPACHADO A DOMICILIO POR PROVEEDOR HOMOLOGADO",
    ),
    insumos_incluidos_sin_valor: z.array(InsumoTecnicoSinPrecioSchema),
    requerimientos_locativos_empresa_usuaria: z.array(z.string()),
  }),
  galeria_referencia_storage: z.array(z.string()),
  entregables_auditoria_operaciones: z.array(z.string()),
});

export type PropuestaTecnicaPayload = z.infer<
  typeof PropuestaTecnicaPayloadSchema
>;

// Salida 1B / Caso 2: Payload Económico Desglosado (Exclusivo Gestor SURA o Cliente Particular)
export const PropuestaEconomicaPayloadSchema = z.object({
  version_esquema: z.literal("4.5-FINANCIAL-CORE"),
  canal_comercial: CanalClienteSchema,
  nombre_arl: z.string().max(150).optional(),
  regimen_tributario_aplicado: z.enum([
    "CONVENIO_INTERMEDIACION_ARL_SURA_SIN_IVA_0_PCT",
    "REGIMEN_COMUN_PARTICULAR_CON_IVA_19_PCT",
  ]),
  moneda: z.literal("COP"),
  desglose_honorarios: z.object({
    linea: z.enum(["LUDICA_VIVENCIAL", "TECNICA_HIGIENE", "MIXTA"]),
    horas_cotizadas: z.number(),
    tarifa_hora_aplicada: z.number(),
    factor_aforo_aplicado: z.number().positive().optional(),
    subtotal_honorarios: z.number(),
  }),
  desglose_insumos_domicilio: z.object({
    proveedor_homologado: z.string(),
    items_valorizados: z.array(
      z.object({
        sku: z.string(),
        nombre_insumo: z.string(),
        cantidad: z.number(),
        costo_unitario: z.number(),
        subtotal_item: z.number(),
      }),
    ),
    subtotal_insumos: z.number(),
  }),
  desglose_transporte_parametrico: z.object({
    codigo_zona: z.string(),
    nombre_zona: z.string(),
    municipio_destino: z.string(),
    proveedor_transporte: z.string(),
    tarifa_fija_base: z.number(),
    peajes_y_viaticos: z.number(),
    costo_total_transporte: z.number(),
  }),
  liquidacion_final: z.object({
    subtotal_operativo: z.number(),
    margen_comercial_porcentaje: z.number(),
    valor_margen_comercial: z.number(),
    base_gravable: z.number(),
    iva_porcentaje: z.number(),
    valor_iva: z.number(),
    total_neto_pagar: z.number(),
  }),
});

export type PropuestaEconomicaPayload = z.infer<
  typeof PropuestaEconomicaPayloadSchema
>;

