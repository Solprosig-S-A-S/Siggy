import { readPages } from "./readPages";
import { priceFromDirectCost } from "../../supabase/functions/_shared/quotationBudgetGate.ts";
import { scanPayloadForMonetaryLeakage } from "../types/enterprise";
import { normalizeMapLocation } from "../../supabase/functions/_shared/location.ts";
import { toStorageReference } from "../../supabase/functions/_shared/storageReferences.ts";
import { socialSecurityMessage } from "../lib/errors";
import { captureAccountGuard } from "../lib/accountStorage";
import type { AuthenticatedIdentity } from "./authService";
import type { FacilitatorAgendaItem } from "../types/enterprise";
import { getAccountScope } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
import { storeAndUploadFile, resolveStoredFileUrl } from "./fileUploadService";
import { assertQuoteFields } from "../../supabase/functions/_shared/inputConstraints.ts";
import { isLocalFileUrl } from "./localPersistence";
import { deleteLocalRecord } from "./localPersistence";
import { queuePendingAction } from "./pendingChangesService";
import { requestGeminiJson } from "./geminiClient";
import { forgetQuotationDrafts, isDispatchedBudgetQuote, markQuoteSynced, mergeSavedQuotes, saveQuoteLocally } from "./quoteDraftService";
import { bogotaDate, bogotaTime } from "./ludicaCalendarService";
import { isDemoRecord } from "../lib/demoDataCleanup";
// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — REPOSITORIO TRANSACCIONAL 100% CONECTADO A SUPABASE CLOUD
// ========================================================================================
// Conecta cada módulo de la plataforma con PostgreSQL, Supabase Storage, RPCs y las 7
// Supabase Edge Functions (`generate-quote`, `render-pdf`, `dispatch-quote`,
// `harvest-training-diff`, `verify-pila-compliance`, `ingest-rag-dinamica`, `batch-quote-sura`),
// manteniendo además persistencia transaccional en LocalStorage (Cero SPOF).
// ========================================================================================

import {
  getRuntimeConfig,
  getSupabaseClient,
  isLiveSupabaseConfigured,
  hasCloudSession,
} from "../lib/supabase";
import {
  AiTrainingDiffRecord,
  CanalCliente,
  CotizacionGuardadaRecord,
  DinamicaRagItem,
  FacilitadorConPila,
  InsumoHomologado,
  OrdenLogisticaRecord,
  PaqueteAuditoriaSuraRecord,
  ZonaTransporte,
} from "../types/enterprise";
import { BANCO_RAG_SEED, refreshCatalogReferences } from "../data/catalogSeed";
import { generateRealOrDeterministicEmbedding768 } from "./geminiMultiAgentEngine";

export type { CotizacionGuardadaRecord, OrdenLogisticaRecord, PaqueteAuditoriaSuraRecord };

export interface BandejaCorreoOperacionesRecord {
  id: string;
  consecutivo_cotizacion: string;
  canal: CanalCliente;
  empresa_usuaria: string;
  destinatario_1a_empresa: string;
  destinatario_1b_gestor_sura?: string;
  asunto: string;
  sello_firewall_1a: "VERIFICADO_CERO_PRECIOS";
  estado_aprobacion_cliente: "ENVIADO_ESPERANDO_FIRMA" | "APROBADO_POR_CLIENTE";
  aprobacion_email_id: string;
  fecha_despacho: string;
}

const STORAGE_KEYS = {
  COTIZACIONES: "siggy_v45_cotizaciones",
  FACILITADORES: "siggy_v45_facilitadores_pila",
  BANCO_RAG: "siggy_v45_banco_rag",
  ORDENES_LOGISTICA: "siggy_v45_ordenes_logistica",
  TRAINING_DIFFS: "siggy_v45_ai_training_diffs",
  ZONAS: "siggy_v45_zonas_transporte",
  INSUMOS: "siggy_v45_insumos_catalogo",
  BANDEJA_OPERACIONES: "siggy_v45_bandeja_correos_operaciones",
  PAQUETES_SURA: "siggy_v45_paquetes_auditoria_sura",
};

export const facilitatorDirectoryColumns = "id,user_id,nombre_completo,linea_operativa,especialidad,licencia_sst_numero,telefono,email,municipio_base,tarifa_hora,calificacion_promedio,activo,creado_en,technical_level";
const facilitatorPaymentColumns = ["documento_identidad", "tipo_documento", "rut_numero", "regimen_tributario",
  "banco_nombre", "tipo_cuenta_bancaria", "numero_cuenta_bancaria", "titular_cuenta", "eps_nombre", "arl_nombre", "afp_nombre"] as const;

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return (Array.isArray(parsed) ? parsed.filter(row => !isDemoRecord(row)) : parsed) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

async function edgeErrorMessage(error: any, fallback: string): Promise<string> {
  const assertAccount = captureAccountGuard();
  try {
    const data = await error?.context?.clone().json();
    assertAccount(); return socialSecurityMessage(String(data?.message || fallback));
  } catch {
    assertAccount(); return socialSecurityMessage(String(error?.message || fallback));
  }
}

export function fileToBase64(file: File): Promise<string> {
  if (!file.size || file.size > 10 * 1024 * 1024) return Promise.reject(new Error("Selecciona un archivo válido de hasta 10 MB para el análisis con IA."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      resolve(res.replace(/^data:[^;]+;base64,/, ""));
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

const DEFAULT_ORDENES_SEED: OrdenLogisticaRecord[] = [];
const DEFAULT_BANDEJA_OPERACIONES_SEED: BandejaCorreoOperacionesRecord[] = [];
const DEFAULT_COTIZACIONES_SEED: CotizacionGuardadaRecord[] = [];
const DEFAULT_PAQUETES_SURA_SEED: PaqueteAuditoriaSuraRecord[] = [];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SupabaseEnterpriseRepository = {
  async deleteQuotationDraft(code: string): Promise<void> {
    const guard = captureAccountGuard();
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.rpc("delete_quotation_draft", { p_code: code });
      guard();
      if (error) throw new Error(error.message);
    }
    forgetQuotationDrafts([code]);
  },

  async recoverDispatchedBudgetQuote(code: string): Promise<CotizacionGuardadaRecord | null> {
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.rpc("open_quotation_version", { p_code: code });
    assertAccount();
    if (error || !data || !isDispatchedBudgetQuote(data)) return null;
    saveQuoteLocally(data);
    markQuoteSynced(code, data);
    return data;
  },

  async openDispatchedBudgetPdf(code: string, variant: "1A" | "1B", download: boolean): Promise<string> {
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) throw new Error("Conecta SIGGY a Supabase para abrir el PDF archivado.");
    const { data: row, error } = await client.from("cotizaciones").select("id").eq("codigo_consecutivo", code).maybeSingle();
    assertAccount();
    if (error || !row?.id) throw new Error("No se encontró la versión despachada.");
    const result = await client.functions.invoke("render-pdf", { body: { cotizacion_id: row.id, variant, download } });
    assertAccount();
    if (result.error || result.data?.status !== "ARCHIVED_PDF" || typeof result.data.url !== "string") {
      throw new Error(await edgeErrorMessage(result.error, result.data?.message || "No se pudo abrir el PDF archivado."));
    }
    return result.data.url;
  },

  async saveCurrentQuote(quote: CotizacionGuardadaRecord): Promise<{ savedInCloud: boolean; confirmedQuote?: CotizacionGuardadaRecord }> {
    const assertAccount = captureAccountGuard();
    assertQuoteFields({ company: quote.empresa_nombre, nit: quote.empresa_nit, email: quote.contacto_email, managerEmail: quote.canal === "ARL_SURA" ? quote.gestor_sura_email : "", location: quote.municipio_destino, participants: quote.aforo, hours: quote.duracion_horas });
    saveQuoteLocally(quote);
    if (!isLiveSupabaseConfigured() || !await hasCloudSession()) return { savedInCloud: false };
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("No hay conexión con Supabase.");
    const companyFields = {
      nit: quote.empresa_nit,
      nombre_razon_social: quote.empresa_nombre, canal: quote.canal, municipio_predeterminado: quote.municipio_destino,
      contacto_email: quote.contacto_email.trim(), gestor_sura_email: quote.gestor_sura_email?.trim() || null
    };
    const liquidacion = (quote.propuesta_economica_payload?.liquidacion_final ?? {}) as Record<string, any>;
    const finiteOr = (val: unknown, fallback: number) => {
      const n = Number(val);
      return val !== null && val !== undefined && val !== "" && Number.isFinite(n) ? n : fallback;
    };
    const subtotalHonorarios = finiteOr(quote.subtotal_honorarios, 0);
    const subtotalInsumos = finiteOr(quote.subtotal_insumos, 0);
    const costoTransporte = finiteOr(quote.costo_transporte, 0);
    const subtotalOperativo = finiteOr(
      quote.propuesta_economica_payload?.subtotalOperativo ?? liquidacion.subtotal_operativo,
      subtotalHonorarios + subtotalInsumos + costoTransporte,
    );
    const derivedPrice = priceFromDirectCost(subtotalOperativo, quote.canal);
    const margenPorcentaje = finiteOr(
      quote.propuesta_economica_payload?.margenPorcentaje ?? liquidacion.margen_comercial_porcentaje,
      derivedPrice.margenPorcentaje,
    );
    const valorMargen = finiteOr(
      quote.propuesta_economica_payload?.valorMargen ?? liquidacion.valor_margen_comercial,
      Math.round(subtotalOperativo * margenPorcentaje) / 100,
    );
    const baseGravable = finiteOr(
      quote.propuesta_economica_payload?.baseGravable ?? liquidacion.base_gravable,
      Math.round((subtotalOperativo + valorMargen) * 100) / 100,
    );
    const ivaPorcentaje = quote.canal === "ARL_SURA" ? 0 : 19;
    const valorIva = quote.canal === "ARL_SURA"
      ? 0
      : finiteOr(
          quote.propuesta_economica_payload?.valorIva ?? liquidacion.valor_iva,
          Math.round(baseGravable * 19) / 100,
        );
    const totalPropuesta = finiteOr(
      quote.total_propuesta ?? liquidacion.total_neto_pagar,
      Math.round((baseGravable + valorIva) * 100) / 100,
    );
    const resolvedArl = quote.canal === "ARL_SURA" ? (quote.nombre_arl || "ARL") : undefined;
    const fields = {
        codigo_consecutivo: quote.codigo_consecutivo,
        facilitador_asignado_id: UUID_REGEX.test(quote.facilitador_id) ? quote.facilitador_id : null,
        canal: quote.canal, nombre_arl: resolvedArl ?? null, linea_operativa: quote.linea_operativa, tematica: quote.tematica, espacio: quote.espacio, aforo: quote.aforo,
        duracion_horas: quote.duracion_horas, municipio_destino: quote.municipio_destino,
        activity_location: quote.activity_location ?? null,
        document_images: quote.document_images ?? [], requires_financial_review: Boolean(quote.requires_financial_review),
        propuesta_tecnica_payload: { ...quote.propuesta_tecnica_payload, ...(resolvedArl ? { nombre_arl: resolvedArl } : {}), ubicacion_actividad: normalizeMapLocation(Object.prototype.hasOwnProperty.call(quote, "activity_location") ? quote.activity_location : quote.propuesta_tecnica_payload?.ubicacion_actividad) }, propuesta_economica_payload: { ...(quote.propuesta_economica_payload ?? {}), ...(resolvedArl ? { nombre_arl: resolvedArl } : {}) },
        subtotal_honorarios: subtotalHonorarios, subtotal_insumos: subtotalInsumos, costo_transporte: costoTransporte,
        iva_porcentaje: ivaPorcentaje, total_propuesta: totalPropuesta,
        subtotal_operativo: subtotalOperativo,
        margen_comercial_porcentaje: margenPorcentaje,
        valor_margen_comercial: valorMargen,
        base_gravable: baseGravable,
        valor_iva: valorIva,
        firewall_precios_verificado: Boolean(quote.firewall_precios_verificado), hash_integridad_firewall: quote.hash_integridad_firewall || "", estado: quote.estado,
    };
    if (Array.isArray(quote.propuesta_tecnica_payload.cantidades_ludica) && quote.estado === "BORRADOR_IA") {
      const { data, error } = await client.rpc("save_ludica_quotation_draft", {
        p_quote: { ...fields, quantities_only: quote.quantitiesOnly === true }, p_company: companyFields, p_expected_updated_at: quote.actualizado_en ?? null,
      });
      assertAccount();
      if (error || typeof data?.id !== "string" || typeof data?.actualizado_en !== "string" ||
          typeof data?.requires_financial_review !== "boolean") {
        if (error?.code === "40001") {
          throw new Error("El borrador cambió en Supabase. Tu edición sigue en este navegador. Recarga y abre el consecutivo desde el historial para revisar la última versión.");
        }
        throw new Error(error?.message || "Supabase no confirmó el guardado del borrador de Línea A.");
      }
      const confirmedQuote = { ...quote, quantitiesOnly: undefined, id: data.id, actualizado_en: data.actualizado_en,
        requires_financial_review: data.requires_financial_review };
      markQuoteSynced(quote.codigo_consecutivo, quote, confirmedQuote);
      return { savedInCloud: true, confirmedQuote };
    }
    const { data: company, error: companyError } = await client.from("empresas").upsert(
      companyFields, { onConflict: "nit" }
    ).select("id").single();
    assertAccount();
    if (companyError || !company?.id) throw new Error("No se pudo guardar la empresa de la propuesta.");
    const { error } = await client.rpc("save_app_quotation", {
      p_quote: { ...fields, empresa_id: company.id },
    });
    assertAccount();
    if (error) throw new Error(`La propuesta quedó guardada en este navegador, pero no se pudo enviar a Supabase: ${error.message}`);
    markQuoteSynced(quote.codigo_consecutivo, quote);
    return { savedInCloud: true };
  },
  // 1. Carga inicial hidratada desde PostgreSQL en Supabase + LocalStorage
  async loadInitialEnterpriseState(identity?: AuthenticatedIdentity): Promise<{
    facilitatorAgenda?: FacilitatorAgendaItem[];
    bancoRag: DinamicaRagItem[];
    facilitadores: FacilitadorConPila[];
    zonasTransporte: ZonaTransporte[];
    catalogoInsumos: InsumoHomologado[];
    cotizaciones: CotizacionGuardadaRecord[];
    ordenesLogistica: OrdenLogisticaRecord[];
    bandejaOperaciones: BandejaCorreoOperacionesRecord[];
    paquetesSura: PaqueteAuditoriaSuraRecord[];
    trainingDiffs: AiTrainingDiffRecord[];
    warning?:string;
    source: "SUPABASE_LIVE_POSTGRES" | "LOCAL_PERSISTENT_ENGINE";
  }> {
    const assertAccount = captureAccountGuard();
    const isOpsOrAdmin = !identity?.role || ["gerencia_general", "admin_operaciones"].includes(identity.role);
    const localState = {
      bancoRag: (() => {
        const stored = readLocal<DinamicaRagItem[]>(STORAGE_KEYS.BANCO_RAG, []);
        return stored && stored.length > 0 ? refreshCatalogReferences(stored) : BANCO_RAG_SEED;
      })(),
      facilitadores: readLocal<FacilitadorConPila[]>(STORAGE_KEYS.FACILITADORES, []).filter(row => row.activo !== false && !isDemoRecord(row)),
      zonasTransporte: readLocal<ZonaTransporte[]>(STORAGE_KEYS.ZONAS, []).filter(row => !isDemoRecord(row)),
      catalogoInsumos: readLocal<InsumoHomologado[]>(STORAGE_KEYS.INSUMOS, []).filter(row => !isDemoRecord(row)),
      cotizaciones: readLocal<CotizacionGuardadaRecord[]>(STORAGE_KEYS.COTIZACIONES, []),
      ordenesLogistica: readLocal<OrdenLogisticaRecord[]>(STORAGE_KEYS.ORDENES_LOGISTICA, []),
      bandejaOperaciones: readLocal<BandejaCorreoOperacionesRecord[]>(STORAGE_KEYS.BANDEJA_OPERACIONES, []),
      paquetesSura: readLocal<PaqueteAuditoriaSuraRecord[]>(STORAGE_KEYS.PAQUETES_SURA, []),
      trainingDiffs: readLocal<AiTrainingDiffRecord[]>(STORAGE_KEYS.TRAINING_DIFFS, []),
    };
    if (!isOpsOrAdmin) {
      localState.facilitadores = localState.facilitadores.map(person => {
        const directory = { ...person };
        for (const column of facilitatorPaymentColumns) delete (directory as Partial<FacilitadorConPila>)[column];
        return { ...directory, documento_identidad: "" };
      });
      writeLocal(STORAGE_KEYS.FACILITADORES, localState.facilitadores);
    }

    if (identity?.role === "facilitador_externo") {
      const client = getSupabaseClient();
      const empty = { ...localState, bancoRag: [], catalogoInsumos: [], zonasTransporte: [], cotizaciones: [], ordenesLogistica: [], bandejaOperaciones: [], paquetesSura: [], trainingDiffs: [] };
      if (!client) return { ...empty, facilitadores: [], facilitatorAgenda: [], source: "LOCAL_PERSISTENT_ENGINE" };
      const [people, pila, agenda, payments] = await Promise.all([
        client.from("facilitadores").select(facilitatorDirectoryColumns).eq("user_id", identity.id).eq("activo", true),
        client.from("validaciones_seguridad_social").select("*").eq("facilitador_id", identity.facilitatorId || "00000000-0000-0000-0000-000000000000").order("periodo_mes_anio", { ascending: false }),
        client.rpc("get_my_facilitator_agenda"),
        client.rpc("get_facilitator_payment_profiles"),
      ]);
      assertAccount();
      if (getAccountScope() !== identity.id) throw new Error("La cuenta activa cambio durante la consulta.");
      if (people.error || pila.error || agenda.error) throw new Error("No se pudo consultar tu agenda y tus soportes. No se cargaron datos de otras personas.");
      const period = bogotaDate().slice(0, 7);
      const facilitadores = (people.data || []).map((person: any) => { const support = (pila.data || []).find((row: any) => row.facilitador_id === person.id && row.periodo_mes_anio === period); const payment = Array.isArray(payments.data) ? payments.data.find(row => row.id === person.id) : undefined; return { ...person, ...payment, documento_identidad: payment?.documento_identidad ?? person.documento_identidad ?? "", pila_periodo: support?.periodo_mes_anio || "", numero_planilla_pila: support?.numero_planilla_pila || "", arl_afiliada: support?.arl_afiliada || "", eps_afiliada: support?.eps_afiliada || "", soporte_pago_url: support?.soporte_pago_url || "", verificado_por_operaciones: !!support?.verificado_por_operaciones, bloqueado_para_servicio: !support || !!support.bloqueado_para_servicio }; });
      await Promise.all(facilitadores.map(async (person: FacilitadorConPila) => { if (!person.soporte_pago_url) return; try { person.soporte_pago_url = await resolveStoredFileUrl(person.soporte_pago_url); } catch { assertAccount(); } }));
      assertAccount();
      const facilitatorAgenda = (agenda.data || []) as FacilitatorAgendaItem[];
      writeLocal("siggy_facilitator_agenda", facilitatorAgenda);
      writeLocal(STORAGE_KEYS.FACILITADORES, facilitadores);
      return { ...empty, facilitadores, facilitatorAgenda, source: "SUPABASE_LIVE_POSTGRES" };
    }
    if (!isLiveSupabaseConfigured()) {
      return { ...localState, warning:"Sin confirmación de Supabase. Estás viendo una copia local.",source: "LOCAL_PERSISTENT_ENGINE" };
    }

    try {
      const supabase = getSupabaseClient();
      if (!supabase) return { ...localState, warning:"Sin confirmación de Supabase. Estás viendo una copia local.",source: "LOCAL_PERSISTENT_ENGINE" };
      const isDirection = !identity?.role || identity.role === "gerencia_general";
      const canSeeLudica = !identity?.role || ["gerencia_general", "admin_operaciones", "ludica_vivencial"].includes(identity.role);
      const canSeeTecnica = !identity?.role || ["gerencia_general", "admin_operaciones", "tecnica_higiene"].includes(identity.role);
      const emptyRes = Promise.resolve({ data: [] as any[], error: null });
      const [zonasRes, insumosRes, diffsRes, dinamicasRes, tecnicasRes, facilitadoresRes, pilaRes, quotesRes, ordersRes, packagesRes, payments] = await Promise.all([
        readPages<any>(()=>supabase.from("zonas_transporte").select("*").eq("activo", true).order("id")),
        readPages<any>(()=>supabase.from("insumos_catalogo").select("*").eq("activo", true).order("id")),
        isDirection ? supabase.from("ai_training_diffs").select("*").order("creado_en", { ascending: false }).limit(30) : emptyRes,
        canSeeLudica ? readPages<any>(()=>supabase.from("dinamicas_ludicas").select("*").eq("activo", true).order("id")) : emptyRes,
        canSeeTecnica ? readPages<any>(()=>supabase.from("servicios_tecnicos_no_ludicos").select("*").eq("activo", true).order("id")) : emptyRes,
        readPages<any>(()=>supabase.from("facilitadores").select(facilitatorDirectoryColumns).eq("activo", true).order("id")),
        readPages<any>(()=>supabase.from("validaciones_seguridad_social").select("*").eq("periodo_mes_anio",bogotaDate().slice(0,7)).order("periodo_mes_anio", { ascending: false }).order("id")),
        supabase.rpc("get_my_quotations"),
        isOpsOrAdmin ? readPages<any>(()=>supabase.from("ordenes_logistica_insumos").select("*, cotizaciones(codigo_consecutivo, municipio_destino, empresas(nombre_razon_social))").order("id")) : emptyRes,
        isOpsOrAdmin ? readPages<any>(()=>supabase.from("auditoria_sura_paquetes").select("*, cotizaciones(codigo_consecutivo, empresas(nombre_razon_social)), facilitadores(nombre_completo), validaciones_seguridad_social(numero_planilla_pila)").order("id")) : emptyRes,
        isOpsOrAdmin ? supabase.rpc("get_facilitator_payment_profiles") : emptyRes,
      ]);
      assertAccount();
      const missing=[zonasRes, insumosRes, diffsRes, dinamicasRes, tecnicasRes, facilitadoresRes, pilaRes, quotesRes, ordersRes, packagesRes, payments]
        .flatMap((res,i)=>res.error?[["zonas","insumos","historial IA","Lúdica","Técnica","facilitadores","seguridad social","cotizaciones","logística","soportes","perfiles de pago"][i]]:[]);
      const actual = (response: { data: any[] | null; error: unknown }) => response.error ? [] : (response.data ?? []).filter(row => !isDemoRecord(row));
      const merge = <T extends { id: string }>(local: T[], remote: T[]): T[] => [...remote, ...local.filter(row => !remote.some(item => item.id === row.id))];
      const dynamics: DinamicaRagItem[] = actual(dinamicasRes).map(row => ({
        ...row, linea: "LUDICA_VIVENCIAL", insumos_skus: (row.insumos_necesarios ?? []).map((item: any) => typeof item === "string" ? item : item.sku).filter(Boolean),
        tarifa_hora_sura: row.tarifa_sura_base, tarifa_hora_particular: row.tarifa_particular_base,
      }));
      const technical: DinamicaRagItem[] = actual(tecnicasRes).map(row => ({
        ...row, codigo_dinamica: row.codigo_servicio, titulo: row.titulo_servicio, linea: "TECNICA_HIGIENE",
        tematica_sst: row.categoria_normativa, normativa_sst_referencia: row.norma_legal_aplicable,
        descripcion_metodologica: row.alcance_tecnico, objetivo_pedagogico: row.alcance_tecnico,
        duracion_sugerida_min: Number(row.horas_minimas) * 60, fases_cronograma: [], requerimientos_empresa: [], insumos_skus: [], fotos_referencia_urls: [],
      }));
      const currentPeriod = bogotaDate().slice(0, 7);
      const paymentById = new Map(actual(payments).map(row => [row.id, row]));
      const people: FacilitadorConPila[] = actual(facilitadoresRes).map(row => {
        const pila = actual(pilaRes).find(item => item.facilitador_id === row.id && item.periodo_mes_anio === currentPeriod);
        return {
          ...row, ...paymentById.get(row.id), documento_identidad:paymentById.get(row.id)?.documento_identidad ?? row.documento_identidad ?? "", pila_periodo: pila?.periodo_mes_anio ?? "", numero_planilla_pila: pila?.numero_planilla_pila ?? "",
          arl_afiliada: pila?.arl_afiliada ?? "", eps_afiliada: pila?.eps_afiliada ?? "", soporte_pago_url: isOpsOrAdmin ? (pila?.soporte_pago_url ?? "") : "",
          verificado_por_operaciones: Boolean(pila?.verificado_por_operaciones), bloqueado_para_servicio: !pila || Boolean(pila.bloqueado_para_servicio)
        };
      });
      await Promise.all(people.map(async person => { if (!person.soporte_pago_url) return; try { person.soporte_pago_url = await resolveStoredFileUrl(person.soporte_pago_url); } catch { assertAccount(); } }));
      assertAccount();
      const quotes: CotizacionGuardadaRecord[] = actual(quotesRes).map(row => {
        const company = row.empresas ?? {};
        const person = people.find(item => item.id === row.facilitador_asignado_id);
        return {
          ...row,
          nombre_arl: row.nombre_arl ?? row.propuesta_tecnica_payload?.nombre_arl ?? row.propuesta_economica_payload?.nombre_arl ?? (row.canal === "ARL_SURA" ? "ARL" : undefined),
          empresa_nombre: company.nombre_razon_social ?? row.propuesta_tecnica_payload?.empresa_usuaria?.razon_social ?? "",
          empresa_nit: company.nit ?? row.propuesta_tecnica_payload?.empresa_usuaria?.nit ?? "",
          contacto_email: company.contacto_email ?? "", gestor_sura_email: company.gestor_sura_email ?? "",
          facilitador_id: row.facilitador_asignado_id ?? "", facilitador_nombre: person?.nombre_completo ?? ""
        };
      });
      const orders: OrdenLogisticaRecord[] = actual(ordersRes).map(row => ({
        ...row,
        cotizacion_codigo: row.cotizaciones?.codigo_consecutivo ?? "", empresa_destino: row.cotizaciones?.empresas?.nombre_razon_social ?? "",
        municipio_destino: row.cotizaciones?.municipio_destino ?? ""
      }));
      const packages: PaqueteAuditoriaSuraRecord[] = actual(packagesRes).map(row => ({
        id: row.id, radicado: row.numero_radicado_sura ?? "", consecutivo: row.cotizaciones?.codigo_consecutivo ?? "",
        empresa: row.cotizaciones?.empresas?.nombre_razon_social ?? "", facilitador: row.facilitadores?.nombre_completo ?? "",
        planillaPila: row.validaciones_seguridad_social?.numero_planilla_pila ?? "", aprobacionEmailId: row.aprobacion_cliente_email_id ?? "",
        actaAsistenciaUrl: row.acta_asistencia_firmada_url, fecha: row.fecha_radicacion ?? row.creado_en, estado: row.estado_radicacion_sura,
      })).filter(row => !isDemoRecord(row));
      await Promise.all(packages.map(async record => {
        if (!record.actaAsistenciaUrl) return;
        try { record.actaAsistenciaUrl = await resolveStoredFileUrl(record.actaAsistenciaUrl); }
        catch { assertAccount(); record.actaAsistenciaUrl = undefined; }
      }));
      assertAccount();
      if (localState.cotizaciones.length) {
        const { data: deleted } = await supabase.rpc("find_deleted_quotation_drafts", {
          p_codes: localState.cotizaciones.map(quote => quote.codigo_consecutivo),
        });
        assertAccount();
        if (Array.isArray(deleted)) forgetQuotationDrafts(deleted);
      }
      const state = {
        ...localState,
        bancoRag: merge(localState.bancoRag, [...refreshCatalogReferences(dynamics), ...technical]),
        // A successful empty directory is authoritative. Merging it revives deleted accounts.
        facilitadores: facilitadoresRes.error || pilaRes.error ? [] : people,
        zonasTransporte: merge(localState.zonasTransporte, actual(zonasRes)),
        catalogoInsumos: merge(localState.catalogoInsumos, actual(insumosRes)),
        trainingDiffs: merge(localState.trainingDiffs, actual(diffsRes)),
        cotizaciones: mergeSavedQuotes(localState.cotizaciones, quotes),
        ordenesLogistica: [...orders, ...localState.ordenesLogistica.filter(row => !orders.some(remote => remote.codigo_orden === row.codigo_orden))],
        paquetesSura: [...packages, ...localState.paquetesSura.filter(row => !packages.some(remote => remote.consecutivo === row.consecutivo))],
      };
      writeLocal(STORAGE_KEYS.ORDENES_LOGISTICA, state.ordenesLogistica);
      writeLocal(STORAGE_KEYS.PAQUETES_SURA, state.paquetesSura);
      writeLocal(STORAGE_KEYS.COTIZACIONES, state.cotizaciones);
      writeLocal(STORAGE_KEYS.BANCO_RAG, state.bancoRag);
      if(!pilaRes.error&&!facilitadoresRes.error)writeLocal(STORAGE_KEYS.FACILITADORES, state.facilitadores);
      writeLocal(STORAGE_KEYS.ZONAS, state.zonasTransporte);
      writeLocal(STORAGE_KEYS.INSUMOS, state.catalogoInsumos);
      return { ...state, source: missing.length ? "LOCAL_PERSISTENT_ENGINE":"SUPABASE_LIVE_POSTGRES",
       warning:missing.length?"Consulta incompleta. Revisa "+missing.join(", ")+". Puede haber datos locales desactualizados."+ (pilaRes.error||facilitadoresRes.error?" Directorio temporalmente no disponible.":""):undefined };
    } catch {
      assertAccount();
      return { ...localState, warning:"Sin confirmación de Supabase. Estás viendo una copia local.",source: "LOCAL_PERSISTENT_ENGINE" };
    }
  },

  // 2. Guardar Cotización Dual + Orden Automática de Logística + Llamada a RPC `rpc_generar_orden_logistica_automatica`
  async saveDualQuoteAndLogisticsOrder(
    cotizacion: CotizacionGuardadaRecord,
    ordenLogistica: OrdenLogisticaRecord,
  ): Promise<{ savedInCloud: boolean }> {
    const assertAccount = captureAccountGuard();
    saveQuoteLocally(cotizacion);
    const currentOrders = readLocal<OrdenLogisticaRecord[]>(STORAGE_KEYS.ORDENES_LOGISTICA, []);
    writeLocal(STORAGE_KEYS.ORDENES_LOGISTICA, [ordenLogistica, ...currentOrders.filter(row => row.codigo_orden !== ordenLogistica.codigo_orden)]);
    if (!isLiveSupabaseConfigured()) return { savedInCloud: false };
    try {
      await this.saveCurrentQuote(cotizacion);
      assertAccount();
      const client = getSupabaseClient()!;
      const { data, error } = await client.from("cotizaciones").select("id").eq("codigo_consecutivo", cotizacion.codigo_consecutivo).single();
      assertAccount();
      if (error || !data?.id) return { savedInCloud: false };
      const { error: logisticsError } = await client.rpc("rpc_generar_orden_logistica_automatica", { p_cotizacion_id: data.id });
      assertAccount();
      return { savedInCloud: !logisticsError };
    } catch {
      assertAccount(); return { savedInCloud: false };
    }
  },

  // 2.1 Guardar Lote Masivo de Cotizaciones SURA + Órdenes de Logística a Domicilio (`batch-quote-sura`)
  async saveBatchQuotesAndOrders(
    nuevasCotizaciones: CotizacionGuardadaRecord[],
    nuevasOrdenes: OrdenLogisticaRecord[],
  ): Promise<{
    cotizacionesActualizadas: CotizacionGuardadaRecord[];
    ordenesActualizadas: OrdenLogisticaRecord[];
    syncedInCloud: boolean;
  }> {
    const assertAccount = captureAccountGuard();
    const currentQuotes = readLocal<CotizacionGuardadaRecord[]>(
      STORAGE_KEYS.COTIZACIONES,
      DEFAULT_COTIZACIONES_SEED,
    );
    const newCodes = new Set(nuevasCotizaciones.map((c) => c.codigo_consecutivo));
    const cotizacionesActualizadas = [
      ...nuevasCotizaciones,
      ...currentQuotes.filter((c) => !newCodes.has(c.codigo_consecutivo)),
    ];
    writeLocal(STORAGE_KEYS.COTIZACIONES, cotizacionesActualizadas);

    const currentOrders = readLocal<OrdenLogisticaRecord[]>(
      STORAGE_KEYS.ORDENES_LOGISTICA,
      DEFAULT_ORDENES_SEED,
    );
    const newOrderCodes = new Set(nuevasOrdenes.map((o) => o.codigo_orden));
    const ordenesActualizadas = [
      ...nuevasOrdenes,
      ...currentOrders.filter((o) => !newOrderCodes.has(o.codigo_orden)),
    ];
    writeLocal(STORAGE_KEYS.ORDENES_LOGISTICA, ordenesActualizadas);

    let syncedInCloud = false;
    if (isLiveSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error("La conexión con Supabase no está disponible.");
        const { error } = await supabase.functions.invoke("batch-quote-sura", {
          body: {
            lote_nombre: `SABANA-SURA-${bogotaDate()}`,
            items: nuevasCotizaciones.map((c) => ({
              cliente: {
                canal: c.canal,
                nombre_arl: c.canal === "ARL_SURA" ? (c.nombre_arl || "ARL") : undefined,
                empresa_usuaria_nombre: c.empresa_nombre,
                nit: c.empresa_nit,
                contacto_email: c.contacto_email,
                gestor_sura_email: c.gestor_sura_email,
              },
              parametros_evento: {
                tipo_actividad:
                  c.linea_operativa === "TECNICA_HIGIENE"
                    ? "NO_LUDICA"
                    : "LUDICA",
                tematica_sst: c.tematica,
                aforo_personas: c.aforo,
                espacio: c.espacio,
                municipio_zona: c.municipio_destino,
                duracion_horas: c.duracion_horas,
                requiere_insumos: c.subtotal_insumos > 0,
                facilitador_id: UUID_REGEX.test(c.facilitador_id)
                  ? c.facilitador_id
                  : undefined,
              },
            })),
          },
        });
        assertAccount();
        syncedInCloud = !error;
      } catch {
        assertAccount();
        syncedInCloud = false;
      }
    }

    return {
      cotizacionesActualizadas,
      ordenesActualizadas,
      syncedInCloud,
    };
  },

  // 3. Despachar Propuesta Dual invocando `render-pdf` + `dispatch-quote` y registrando en la Bandeja de Coordinación de Operaciones
  async dispatchDualQuoteViaEdgeFunction(params: {
    consecutivo: string;
    canal: CanalCliente;
    nombreArl?: string;
    empresaNombre: string;
    contactoEmail: string;
    gestorSuraEmail: string;
    despachadoPor: string;
    submittedQuote?: CotizacionGuardadaRecord;
  }): Promise<{
    dispatchedInCloud: boolean;
    nuevoRegistroBandeja: BandejaCorreoOperacionesRecord;
    bandejaActualizada: BandejaCorreoOperacionesRecord[];
    cotizacionesActualizadas: CotizacionGuardadaRecord[];
  }> {
    const assertAccount = captureAccountGuard();
    if (!isLiveSupabaseConfigured()) throw new Error("Configura Supabase y el proveedor de correo antes de despachar. No se ha enviado ningún correo.");
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("No hay conexión con Supabase.");
    const { data: cotRow, error: quoteError } = await client.from("cotizaciones").select("id").eq("codigo_consecutivo", params.consecutivo).maybeSingle();
    assertAccount();
    if (quoteError || !cotRow?.id) throw new Error("Guarda la cotización en Supabase antes de enviarla.");
    const { data: rendered, error: pdfError } = await client.functions.invoke("render-pdf", { body: { cotizacion_id: cotRow.id } });
    assertAccount();
    if (pdfError || rendered?.status !== "BINARY_PDF_RENDERED") throw new Error(await edgeErrorMessage(pdfError, rendered?.message || "No se pudo preparar el documento para el envío."));
    const { data: dispatch, error: dispatchError } = await client.functions.invoke("dispatch-quote", {
      body: { cotizacion_id: cotRow.id, despachado_por: params.despachadoPor,
        snapshot_version: rendered.snapshot_version, pdf_tecnico_url: rendered.pdf_tecnico_url, pdf_economico_url: rendered.pdf_economico_url,
        gestor_sura_email_override: params.canal === "ARL_SURA" ? params.gestorSuraEmail : undefined },
    });
    assertAccount();
    if (dispatchError || dispatch?.status !== "DISPATCHED" || !dispatch?.dispatches?.length) throw new Error(await edgeErrorMessage(dispatchError, dispatch?.message || "El proveedor no confirmó el despacho del correo."));
    const aprobacionId = ""; // A delivery receipt is not a customer's approval.

    const nuevoRegistroBandeja: BandejaCorreoOperacionesRecord = {
      id: `mail-${Date.now()}`,
      consecutivo_cotizacion: params.consecutivo,
      canal: params.canal,
      empresa_usuaria: params.empresaNombre,
      destinatario_1a_empresa: params.contactoEmail,
      destinatario_1b_gestor_sura:
        params.canal === "ARL_SURA" ? params.gestorSuraEmail : undefined,
      asunto:
        params.canal === "ARL_SURA"
          ? `[Despacho Dual ${params.nombreArl || "ARL"} ${params.consecutivo}] 1A Ficha Pedagógica (Cero Precios) + 1B Liquidación 0% IVA`
          : `[Oferta Integral Particular ${params.consecutivo}] Propuesta Metodológica + Comercial (IVA 19%)`,
      sello_firewall_1a: "VERIFICADO_CERO_PRECIOS",
      estado_aprobacion_cliente: "ENVIADO_ESPERANDO_FIRMA",
      aprobacion_email_id: aprobacionId,
      fecha_despacho: localTimestamp(),
    };

    const currentBandeja = readLocal<BandejaCorreoOperacionesRecord[]>(
      STORAGE_KEYS.BANDEJA_OPERACIONES,
      DEFAULT_BANDEJA_OPERACIONES_SEED,
    );
    const bandejaActualizada = [nuevoRegistroBandeja, ...currentBandeja.filter(row => row.consecutivo_cotizacion !== params.consecutivo)];
    writeLocal(STORAGE_KEYS.BANDEJA_OPERACIONES, bandejaActualizada);

    const currentQuotes = readLocal<CotizacionGuardadaRecord[]>(
      STORAGE_KEYS.COTIZACIONES,
      DEFAULT_COTIZACIONES_SEED,
    );
    const submitted = params.submittedQuote?.codigo_consecutivo === params.consecutivo
      ? params.submittedQuote
      : currentQuotes.find(row => row.codigo_consecutivo === params.consecutivo);
    const dispatchedQuote = submitted ? { ...submitted, estado: "DESPACHADO" as const } : null;
    const cotizacionesActualizadas = dispatchedQuote
      ? [dispatchedQuote, ...currentQuotes.filter(row => row.codigo_consecutivo !== params.consecutivo)]
      : currentQuotes;
    writeLocal(STORAGE_KEYS.COTIZACIONES, cotizacionesActualizadas);
    if (dispatchedQuote) markQuoteSynced(params.consecutivo, dispatchedQuote);

    const dispatchedInCloud = true;

    return {
      dispatchedInCloud,
      nuevoRegistroBandeja,
      bandejaActualizada,
      cotizacionesActualizadas,
    };
  },

  // 4. Radicar Paquete de Auditoría ante ARL invocando el RPC `rpc_radicar_paquete_auditoria_sura`
  async radicarPaqueteAuditoriaSuraRpc(params: {
    consecutivo: string;
    empresaNombre: string;
    facilitadorNombre: string;
    planillaPila: string;
    aprobacionEmailId: string;
    usuarioRadicador: string;
  }): Promise<{
    radicadoInCloud: boolean;
    nuevoPaquete: PaqueteAuditoriaSuraRecord;
    paquetesActualizados: PaqueteAuditoriaSuraRecord[];
    cotizacionesActualizadas: CotizacionGuardadaRecord[];
  }> {
    const assertAccount = captureAccountGuard();
    if (!isLiveSupabaseConfigured()) throw new Error("La radicación requiere una conexión con Supabase y evidencias reales.");
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("No hay conexión con Supabase.");
    const { data: quote, error: quoteError } = await client.from("cotizaciones").select("id,pdf_tecnico_url").eq("codigo_consecutivo", params.consecutivo).maybeSingle();
    assertAccount();
    if (quoteError || !quote?.pdf_tecnico_url) throw new Error("Genera el documento técnico de la propuesta antes de registrar la auditoría.");
    const { data: evidence, error: evidenceError } = await client.from("auditoria_sura_paquetes").select("acta_asistencia_firmada_url,fotos_ejecucion_urls").eq("cotizacion_id", quote.id).maybeSingle();
    assertAccount();
    if (evidenceError || !evidence?.acta_asistencia_firmada_url || !evidence.fotos_ejecucion_urls?.length) throw new Error("Registra y sincroniza el acta y las fotografías del facilitador antes de continuar.");
    const actaReference = toStorageReference(evidence.acta_asistencia_firmada_url, getRuntimeConfig().supabaseUrl);
    const reportUrl = toStorageReference(quote.pdf_tecnico_url, getRuntimeConfig().supabaseUrl);
    const { data: rpcRes, error } = await client.rpc("rpc_radicar_paquete_auditoria_sura", {
      p_cotizacion_id: quote.id, p_acta_asistencia_url: actaReference, p_informe_pedagogico_url: reportUrl,
      p_calificacion_satisfaccion: null, p_usuario_radicador: params.usuarioRadicador, p_aprobacion_email_id: params.aprobacionEmailId,
    });
    assertAccount();
    if (error || !rpcRes?.numero_radicado_sura) throw new Error(error?.message || "Supabase no confirmó la radicación. No se creó un radicado local.");
    const actaUrl = await resolveStoredFileUrl(actaReference);
    assertAccount();
    const radicadoCodigo = rpcRes.numero_radicado_sura;
    const radicadoInCloud = true;

    const nuevoPaquete: PaqueteAuditoriaSuraRecord = {
      id: rpcRes.paquete_auditoria_id,
      estado: "AUDITORIA_REGISTRADA",
      radicado: radicadoCodigo,
      consecutivo: params.consecutivo,
      empresa: params.empresaNombre,
      facilitador: params.facilitadorNombre,
      planillaPila: params.planillaPila,
      aprobacionEmailId: rpcRes.approval_reference || params.aprobacionEmailId,
      actaAsistenciaUrl: actaUrl,
      fecha: localTimestamp(),
    };

    const currentPaquetes = readLocal<PaqueteAuditoriaSuraRecord[]>(
      STORAGE_KEYS.PAQUETES_SURA,
      DEFAULT_PAQUETES_SURA_SEED,
    );
    const paquetesActualizados = [nuevoPaquete, ...currentPaquetes];
    writeLocal(STORAGE_KEYS.PAQUETES_SURA, paquetesActualizados);

    const currentQuotes = readLocal<CotizacionGuardadaRecord[]>(
      STORAGE_KEYS.COTIZACIONES,
      DEFAULT_COTIZACIONES_SEED,
    );
    const cotizacionesActualizadas = currentQuotes.map((c) =>
      c.codigo_consecutivo === params.consecutivo
        ? {
          ...c,
          estado: "EJECUTADO_AUDITADO" as const,
          acta_asistencia_url: c.acta_asistencia_url ?? actaUrl,
        }
        : c,
    );
    writeLocal(STORAGE_KEYS.COTIZACIONES, cotizacionesActualizadas);

    return {
      radicadoInCloud,
      nuevoPaquete,
      paquetesActualizados,
      cotizacionesActualizadas,
    };
  },

  // 5. Actualizar estado de Orden de Logística a Domicilio (`ordenes_logistica_insumos`)
  async updateLogisticsOrderStatus(
    ordenId: string,
    nuevoEstado: OrdenLogisticaRecord["estado_logistica"],
    ordenesActuales: OrdenLogisticaRecord[],
  ): Promise<OrdenLogisticaRecord[]> {
    const assertAccount = captureAccountGuard();
    const target = ordenesActuales.find(row => row.id === ordenId);
    if (!target) throw new Error("No se encontró la orden de logística.");
    const transitions: Record<string, string> = { DESPACHO_DOMICILIO_PROGRAMADO: "SOLICITADO_PROVEEDOR", SOLICITADO_PROVEEDOR: "EN_RUTA_DOMICILIO", EN_RUTA_DOMICILIO: "ENTREGADO_EN_PLANTA" };
    if (transitions[target.estado_logistica] !== nuevoEstado) throw new Error("La transición de logística no es válida.");
    const client = getSupabaseClient();
    if (!client) throw new Error("Conecta Supabase para confirmar el cambio de logística.");
    const { data, error } = await client.from("ordenes_logistica_insumos")
      .update({ estado_logistica: nuevoEstado }).eq("codigo_orden", target.codigo_orden)
      .eq("estado_logistica", target.estado_logistica).select("id,estado_logistica").maybeSingle();
    assertAccount();
    if (error) throw new Error(`No se guardó el cambio de logística: ${error.message}`);
    if (!data) throw new Error("La orden cambió desde otro equipo o aún no está sincronizada. Actualiza antes de continuar.");
    const updated = ordenesActuales.map(row => row.id === ordenId ? { ...row, estado_logistica: data.estado_logistica } : row);
    writeLocal(STORAGE_KEYS.ORDENES_LOGISTICA, updated);
    return updated;
  },

  async createTransportZone(zone: ZonaTransporte, zones: ZonaTransporte[]): Promise<ZonaTransporte[]> {
    const assertAccount = captureAccountGuard();
    const updated = [zone, ...zones.filter(row => row.id !== zone.id && row.codigo_zona !== zone.codigo_zona)];
    writeLocal(STORAGE_KEYS.ZONAS, updated);
    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (client) {
        const { error } = await client.from("zonas_transporte").upsert({
          codigo_zona: zone.codigo_zona,
          nombre_zona: zone.nombre_zona,
          municipios_incluidos: zone.municipios_incluidos,
          tarifa_base_transporte: zone.tarifa_base_transporte,
          peajes_estimados: zone.peajes_estimados,
          viaticos_alimentacion: zone.viaticos_alimentacion,
          tiempo_desplazamiento_min: zone.tiempo_desplazamiento_min,
          proveedor_transporte_nombre: zone.proveedor_transporte_nombre,
          proveedor_telefono: zone.proveedor_telefono,
          activo: true,
        });
        assertAccount();
        if (error) throw new Error(`Zona guardada en este navegador, pero pendiente en Supabase: ${error.message}`);
      }
    }
    return updated;
  },

  async updateTransportRate(id: string, rate: number, zones: ZonaTransporte[]): Promise<ZonaTransporte[]> {
    const assertAccount = captureAccountGuard();
    if (!Number.isFinite(rate) || rate < 0 || rate > 9999999999.99) throw new Error("La tarifa debe estar entre 0 y 9.999.999.999,99.");
    const target = zones.find(row => row.id === id);
    if (!target) throw new Error("La zona de transporte no está registrada.");
    const client = getSupabaseClient();
    if (!client) throw new Error("Conecta Supabase para guardar la tarifa de transporte.");
    const { data, error } = await client.from("zonas_transporte").update({ tarifa_base_transporte: Math.round(rate * 100) / 100 })
      .eq("id", id).eq("tarifa_base_transporte", target.tarifa_base_transporte).select("id,tarifa_base_transporte").maybeSingle();
    assertAccount();
    if (error) throw new Error(`No se guardó la tarifa: ${error.message}`);
    if (!data) throw new Error("La tarifa cambió desde otro equipo o la zona no está disponible. Actualiza los datos antes de guardar.");
    const updated = zones.map(row => row.id === id ? { ...row, tarifa_base_transporte: Number(data.tarifa_base_transporte) } : row);
    writeLocal(STORAGE_KEYS.ZONAS, updated);
    return updated;
  },

  // 6. Persistir Facilitadores y Validaciones PILA en `public.validaciones_seguridad_social`
  async saveFacilitadoresPilaState(
    facilitadores: FacilitadorConPila[],
    changedFacilitador?: FacilitadorConPila,
    usuarioVerificador:
      | "admin_operaciones"
      | "gerencia_general"
      | "facilitador_externo" = "admin_operaciones",
    fileForOcr?: File | null,
    retryAction?: "presentar"|"aprobar"|"bloquear",
  ): Promise<{ syncedToCloud: boolean; error?: string }> {
    const assertAccount = captureAccountGuard();
    const previousStored = readLocal<FacilitadorConPila[]>(STORAGE_KEYS.FACILITADORES, []);
    const previousTarget = changedFacilitador
      ? previousStored.find(person => person.id === changedFacilitador.id)
      : undefined;
    writeLocal(STORAGE_KEYS.FACILITADORES, facilitadores);
    const actionKey = changedFacilitador ? `action:pila:${changedFacilitador.id}` : "";
    const pilaAction=retryAction??(changedFacilitador?.verificado_por_operaciones?"aprobar":
      fileForOcr||usuarioVerificador==="facilitador_externo"?"presentar":"bloquear");
    const isRevokingBlock=pilaAction==="bloquear";
    if (changedFacilitador) await queuePendingAction({ key: actionKey, type: "pila", payload: changedFacilitador, actor: usuarioVerificador, pilaAction });
    assertAccount();

    if (
      isLiveSupabaseConfigured() &&
      changedFacilitador &&
      (isRevokingBlock || !isLocalFileUrl(changedFacilitador.soporte_pago_url || ""))
    ) {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error("La conexión con Supabase no está disponible.");
        let archivoBase64: string | undefined;
        let archivoMimeType:
          | "application/pdf"
          | "image/png"
          | "image/jpeg"
          | undefined;

        if (fileForOcr && fileForOcr.size<=1_400_000) {
          archivoBase64 = await fileToBase64(fileForOcr);
          assertAccount();
          archivoMimeType =
            fileForOcr.type === "image/png"
              ? "image/png"
              : fileForOcr.type === "image/jpeg"
                ? "image/jpeg"
                : "application/pdf";
        }

        const safeSoporteUrl =
          changedFacilitador.soporte_pago_url && !isLocalFileUrl(changedFacilitador.soporte_pago_url)
            ? changedFacilitador.soporte_pago_url
            : undefined;

        const { error: fnError } = await supabase.functions.invoke(
          "verify-pila-compliance",
          {
            body: {
              facilitador_id: changedFacilitador.id,
              periodo_mes_anio: changedFacilitador.pila_periodo || bogotaDate().slice(0, 7),
              numero_planilla_pila:
                changedFacilitador.numero_planilla_pila || (isRevokingBlock ? "BLOQUEO-OPS" : ""),
              eps_afiliada: changedFacilitador.eps_afiliada,
              arl_afiliada: changedFacilitador.arl_afiliada,
              soporte_pago_url: safeSoporteUrl,
              archivo_base64: archivoBase64,
              archivo_mime_type: archivoMimeType,
              accion:pilaAction,
              aprobar_por_operaciones: pilaAction==="aprobar",
              usuario_verificador: usuarioVerificador,
            },
          },
        );
        assertAccount();
        if (!fnError) {
          await deleteLocalRecord(actionKey);
          assertAccount();
          return { syncedToCloud: true };
        }
        // The verified endpoint is the single path for PILA changes.
        throw new Error(await edgeErrorMessage(fnError, "No se pudo registrar la planilla de seguridad social."));
      } catch (error) {
        assertAccount();
        if (actionKey && !retryAction) await deleteLocalRecord(actionKey).catch(() => {});
        const revertedVerified = Boolean(previousTarget?.verificado_por_operaciones);
        writeLocal(
          STORAGE_KEYS.FACILITADORES,
          facilitadores.map(person =>
            person.id === changedFacilitador.id
              ? previousTarget ?? {
                  ...person,
                  verificado_por_operaciones: revertedVerified,
                  bloqueado_para_servicio: !revertedVerified,
                }
              : person,
          ),
        );
        return { syncedToCloud: false, error: error instanceof Error ? error.message : "No se pudo registrar el soporte en Supabase." };
      }
    }
    return { syncedToCloud: false };
  },

  // 6.0.1 Analizar Planilla PILA mediante OCR Multimodal (Gemini 2.5 Flash Vision o heurística determinística)
  async analyzePilaFileWithOcr(file: File): Promise<{
    ocrSource: "GEMINI_VISION_OCR" | "HEURISTIC_METADATA_OCR";
    numeroPlanillaDetectado: string;
    periodoDetectado?: string;
    arlDetectada?: string;
    estadoPagoDetectado: string;
  }> {
    const assertAccount = captureAccountGuard();
    const data = await requestGeminiJson("Extrae los datos visibles de esta planilla PILA. No inventes datos ni confirmes pagos sin comprobante. Devuelve JSON con numeroPlanillaDetectado, periodoDetectado (YYYY-MM), arlDetectada y estadoPagoDetectado (PAGADA, PENDIENTE o NO_VERIFICADA).", [{ inlineData: { mimeType: file.type || "application/pdf", data: await fileToBase64(file) } }]);
    assertAccount();
    if (!data || typeof data !== "object") throw new Error("No se pudieron interpretar los datos de la planilla.");
    return {
      ocrSource: "GEMINI_VISION_OCR", numeroPlanillaDetectado: String(data.numeroPlanillaDetectado || ""),
      periodoDetectado: data.periodoDetectado, arlDetectada: data.arlDetectada,
      estadoPagoDetectado: ["PAGADA", "PENDIENTE"].includes(data.estadoPagoDetectado) ? data.estadoPagoDetectado : "NO_VERIFICADA"
    };
  },

  // 6.1 Registrar Evidencia de Campo (`facilitador_externo`) e invocar `rpc_registrar_evidencia_campo_facilitador`
  async registrarEvidenciaCampoFacilitador(params: {
    consecutivo: string;
    empresaNombre: string;
    facilitadorId: string;
    facilitadorNombre: string;
    planillaPila: string;
    actaUrl: string;
    fotoUrl: string;
    observaciones: string;
  }, retryKey?:string): Promise<{
    syncedInCloud: boolean;
    reason?:string;
    nuevoPaquete: PaqueteAuditoriaSuraRecord;
    paquetesActualizados: PaqueteAuditoriaSuraRecord[];
    cotizacionesActualizadas: CotizacionGuardadaRecord[];
  }> {
    const assertAccount = captureAccountGuard();
    let syncedInCloud = false;
    const radicadoCampo = ""; // Evidence received is not an official ARL filing.
    let reason:string|undefined;
    const actionKey = retryKey ?? `action:evidence:${params.consecutivo}:${crypto.randomUUID()}`;
    if(!retryKey) await queuePendingAction({ key: actionKey, type: "evidence", payload: params });
    assertAccount();

    if (isLiveSupabaseConfigured() && !isLocalFileUrl(params.actaUrl) && !isLocalFileUrl(params.fotoUrl)) {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error("La conexión con Supabase no está disponible.");
        const ownAgenda = readLocal<FacilitatorAgendaItem[]>("siggy_facilitator_agenda", []);
        let cotRow: { id: string } | null = ownAgenda.find(row => row.codigo_consecutivo === params.consecutivo) || null;
        if (!cotRow) {
          const { data } = await supabase.from("cotizaciones").select("id").eq("codigo_consecutivo", params.consecutivo).maybeSingle();
          assertAccount();
          cotRow = data;
        }

        if (cotRow?.id && UUID_REGEX.test(params.facilitadorId)) {
          const { data:confirmation,error } = await supabase.rpc(
            "rpc_registrar_evidencia_campo_facilitador",
            {
              p_cotizacion_id: cotRow.id,
              p_facilitador_id: params.facilitadorId,
              p_acta_asistencia_url: toStorageReference(params.actaUrl, getRuntimeConfig().supabaseUrl),
              p_fotos_ejecucion_urls: [toStorageReference(params.fotoUrl, getRuntimeConfig().supabaseUrl)],
              p_observaciones_campo: params.observaciones,
            },
          );
          assertAccount();
          syncedInCloud = !error && confirmation?.status==="EVIDENCIA_CAMPO_REGISTRADA" && !!confirmation.paquete_auditoria_id;
          if(!syncedInCloud)reason=error?.code==="P0001"?error.message:"El servidor no confirmó esta evidencia.";
        }else reason="No se encontró la cotización o la persona en el servidor.";
      } catch {
        assertAccount();
        syncedInCloud = false;
      }
    }

    if (syncedInCloud && !retryKey) await deleteLocalRecord(actionKey);
    assertAccount();
    const nuevoPaquete: PaqueteAuditoriaSuraRecord = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `pkg-${Date.now()}`,
      radicado: radicadoCampo,
      consecutivo: params.consecutivo,
      empresa: params.empresaNombre,
      facilitador: params.facilitadorNombre,
      planillaPila: params.planillaPila,
      aprobacionEmailId: "",
      estado: "EVIDENCIA_PENDIENTE_AUDITORIA",
      actaAsistenciaUrl: params.actaUrl,
      fecha: localTimestamp(),
    };

    const currentPaquetes = readLocal<PaqueteAuditoriaSuraRecord[]>(
      STORAGE_KEYS.PAQUETES_SURA,
      DEFAULT_PAQUETES_SURA_SEED,
    );
    const paquetesActualizados = [nuevoPaquete, ...currentPaquetes.filter(row => row.consecutivo !== params.consecutivo)];
    writeLocal(STORAGE_KEYS.PAQUETES_SURA, paquetesActualizados);

    const currentQuotes = readLocal<CotizacionGuardadaRecord[]>(
      STORAGE_KEYS.COTIZACIONES,
      DEFAULT_COTIZACIONES_SEED,
    );
    const cotizacionesActualizadas = currentQuotes.map((c) =>
      c.codigo_consecutivo === params.consecutivo
        ? {
          ...c,
          acta_asistencia_url: params.actaUrl,
          fotos_campo_urls: [params.fotoUrl],
        }
        : c,
    );
    writeLocal(STORAGE_KEYS.COTIZACIONES, cotizacionesActualizadas);

    return {
      syncedInCloud,reason,
      nuevoPaquete,
      paquetesActualizados,
      cotizacionesActualizadas,
    };
  },

  // 7. Subida Real de Archivo (`File`) a Supabase Storage + Invocación OCR `verify-pila-compliance`
  async uploadFileToSupabaseBucket(
    bucket: "auditoria-operaciones" | "dinamicas-galeria" | "propuestas-pdf",
    storagePath: string,
    file: File,
  ): Promise<{ url: string; uploadedToCloud: boolean }> {
    return storeAndUploadFile(bucket, storagePath, file);
  },

  // 8. Persistir Nueva Dinámica Vectorizada en Banco RAG (`public.dinamicas_ludicas` / `servicios_tecnicos_no_ludicos`)
  async saveNewRagDinamica(
    dinamica: DinamicaRagItem,
    allDinamicas: DinamicaRagItem[],
    precomputedEmbedding?: number[],
  ): Promise<{ indexedInCloud: boolean; error?: string }> {
    const assertAccount = captureAccountGuard();
    writeLocal(STORAGE_KEYS.BANCO_RAG, allDinamicas);
    if (isLiveSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error("La conexión con Supabase no está disponible.");
        const { error } = await supabase.functions.invoke(
          "ingest-rag-dinamica",
          {
            body: {
              id: dinamica.id,
              codigo_dinamica: dinamica.codigo_dinamica,
              linea: dinamica.linea,
              titulo: dinamica.titulo,
              tematica_sst: dinamica.tematica_sst,
              normativa_sst_referencia: dinamica.normativa_sst_referencia,
              duracion_sugerida_min: dinamica.duracion_sugerida_min,
              espacio_requerido: dinamica.espacio_requerido,
              descripcion_metodologica: dinamica.descripcion_metodologica,
              objetivo_pedagogico: dinamica.objetivo_pedagogico,
              fases_cronograma: dinamica.fases_cronograma,
              insumos_skus: dinamica.insumos_skus,
              requerimientos_empresa: dinamica.requerimientos_empresa,
              fotos_referencia_urls: dinamica.fotos_referencia_urls,
              aforo_minimo: dinamica.aforo_minimo ?? dinamica.aforo_min ?? null,
              aforo_maximo: dinamica.aforo_maximo ?? dinamica.aforo_max ?? null,
              tarifa_sura_base: dinamica.tarifa_hora_sura || null,
              tarifa_particular_base: dinamica.tarifa_hora_particular || null,
              perfil_profesional_requerido: dinamica.perfil_profesional_requerido,
              entregables_documentales: dinamica.entregables_documentales,
              requiere_equipos_calibrados: dinamica.requiere_equipos_calibrados,
              costo_alquiler_equipos: dinamica.costo_alquiler_equipos,
              embedding: precomputedEmbedding,
            },
          },
        );
        assertAccount();
        if (error) {
          const message = await edgeErrorMessage(error, "No se pudo guardar la ficha del catálogo.");
          assertAccount();
          return { indexedInCloud: false, error: message };
        }
        return { indexedInCloud: true };
      } catch (error) {
        assertAccount();
        return { indexedInCloud: false, error: error instanceof Error ? error.message : "No se pudo guardar la ficha del catálogo." };
      }
    }
    return { indexedInCloud: false };
  },

  // 9. Re-Indexar Masivamente Todo el Catálogo con Embeddings 768-d de Gemini (`gemini-embedding-001`)
  async reindexAllCatalogWithGeminiEmbeddings(
    catalogo: DinamicaRagItem[],
  ): Promise<{
    totalProcessed: number;
    embeddingSource: "GEMINI_API_EMBEDDINGS" | "LOCAL_NGRAM_768";
  }> {
    const assertAccount = captureAccountGuard();
    if (!catalogo.length) throw new Error("El catálogo está vacío. Añade una ficha antes de reindexar.");
    let confirmed = 0;
    let lastSource: "GEMINI_API_EMBEDDINGS" | "LOCAL_NGRAM_768" = "LOCAL_NGRAM_768";
    // La biblioteca histórica no es una oferta operativa para publicar.
    const indexable = catalogo.filter(item => !BANCO_RAG_SEED.some(seed => seed.id === item.id ||
      (seed.codigo_dinamica === item.codigo_dinamica && !item.duracion_sugerida_min)));
    if (!indexable.length) throw new Error("Solo hay referencias históricas. Crea una ficha operativa para indexarla.");
    for (const item of indexable) {
      const emb = await generateRealOrDeterministicEmbedding768(
        `${item.titulo} | ${item.tematica_sst} | ${item.espacio_requerido} | ${item.descripcion_metodologica} | ${item.objetivo_pedagogico}`,
      );
      assertAccount();
      lastSource = emb.source;
      if (emb.source !== "GEMINI_API_EMBEDDINGS") throw new Error("Google no devolvió un vector válido. El catálogo no se marcó como reindexado.");
      const saved = await this.saveNewRagDinamica(item, catalogo, emb.vector);
      assertAccount();
      if (!saved.indexedInCloud) throw new Error(`${confirmed} de ${catalogo.length} fichas confirmadas. No se guardó «${item.titulo}»: ${saved.error || "Supabase no confirmó la escritura."}`);
      confirmed++;
    }
    return {
      totalProcessed: confirmed,
      embeddingSource: lastSource,
    };
  },

  // 10. Persistir Diff de Entrenamiento en `public.ai_training_diffs` (PostgreSQL + Local)
  async saveTrainingDiff(
    diff: AiTrainingDiffRecord,
    allDiffs: AiTrainingDiffRecord[],
    editedFields?: {
      titulo?: string;
      objetivo?: string;
      metodologia?: string;
      cronograma?: unknown[];
    },
  ): Promise<{
    savedInCloud: boolean;
    cotizacionesActualizadas: CotizacionGuardadaRecord[];
  }> {
    const assertAccount = captureAccountGuard();
    writeLocal(STORAGE_KEYS.TRAINING_DIFFS, allDiffs);

    const currentQuotes = readLocal<CotizacionGuardadaRecord[]>(
      STORAGE_KEYS.COTIZACIONES,
      DEFAULT_COTIZACIONES_SEED,
    );
    const existingTarget = currentQuotes.find(
      (c) => c.codigo_consecutivo === diff.cotizacion_codigo,
    );
    if (existingTarget && ["DESPACHADO", "EJECUTADO_AUDITADO"].includes(existingTarget.estado)) {
      throw new Error("La cotización despachada o auditada ya está cerrada y no admite ediciones metodológicas.");
    }
    const firewallCheck = scanPayloadForMonetaryLeakage({
      titulo: editedFields?.titulo ?? "",
      objetivo: editedFields?.objetivo ?? "",
      metodologia: editedFields?.metodologia ?? diff.salida_corregida_humano ?? "",
    });
    if (!firewallCheck.passed) {
      throw new Error("Se detectaron términos o cifras financieras en la corrección metodológica.");
    }
    const updatedQuotes = currentQuotes.map((c) => {
      if (c.codigo_consecutivo !== diff.cotizacion_codigo) return c;
      const existingTec = (c.propuesta_tecnica_payload ?? {}) as Record<
        string,
        any
      >;
      const existingFicha = (existingTec.ficha_metodologica ?? {}) as Record<
        string,
        any
      >;
      const nextTec = {
        ...existingTec,
        titulo: editedFields?.titulo ?? existingTec.titulo,
        objetivo: editedFields?.objetivo ?? existingTec.objetivo,
        metodologia:
          editedFields?.metodologia ?? diff.salida_corregida_humano,
        cronograma: editedFields?.cronograma ?? existingTec.cronograma,
        cronograma_minutos:
          editedFields?.cronograma ?? existingTec.cronograma_minutos,
        ficha_metodologica: {
          ...existingFicha,
          titulo_intervencion:
            editedFields?.titulo ??
            existingFicha.titulo_intervencion ??
            existingTec.titulo,
          objetivo_general_pedagogico:
            editedFields?.objetivo ??
            existingFicha.objetivo_general_pedagogico ??
            existingTec.objetivo,
          metodologia_vivencial_detalle:
            editedFields?.metodologia ?? diff.salida_corregida_humano,
        },
      };
      return {
        ...c,
        estado: "APROBADO_LIDER" as const,
        propuesta_tecnica_payload: nextTec,
      };
    });
    writeLocal(STORAGE_KEYS.COTIZACIONES, updatedQuotes);

    if (isLiveSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error("La conexión con Supabase no está disponible.");
        const { data: cotRow } = await supabase
          .from("cotizaciones")
          .select("id")
          .eq("codigo_consecutivo", diff.cotizacion_codigo)
          .maybeSingle();
        assertAccount();

        const { error } = await supabase.from("ai_training_diffs").insert({
          cotizacion_id: cotRow?.id ?? null,
          linea_operativa: diff.linea_operativa,
          prompt_entrada: { cotizacion_codigo: diff.cotizacion_codigo },
          salida_original_ia: diff.salida_original_ia,
          salida_corregida_humano: diff.salida_corregida_humano,
          distancia_edicion: diff.distancia_edicion,
          cambios_realizados_por: diff.cambios_realizados_por,
          incorporado_en_finetuning: diff.incorporado_en_finetuning,
        });
        assertAccount();

        if (cotRow?.id) {
          const targetQuote = updatedQuotes.find(
            (q) => q.codigo_consecutivo === diff.cotizacion_codigo,
          );
          const { error: updateQuoteError } = await supabase
            .from("cotizaciones")
            .update({
              estado: "APROBADO_LIDER",
              aprobado_por: diff.cambios_realizados_por,
              fecha_aprobacion: new Date().toISOString(),
              ...(targetQuote
                ? {
                  propuesta_tecnica_payload:
                    targetQuote.propuesta_tecnica_payload,
                }
                : {}),
            })
            .eq("id", cotRow.id); if (updateQuoteError) throw updateQuoteError; if (targetQuote) markQuoteSynced(diff.cotizacion_codigo, targetQuote);
          assertAccount();
        }

        return {
          savedInCloud: !error,
          cotizacionesActualizadas: updatedQuotes,
        };
      } catch {
        assertAccount();
        return {
          savedInCloud: false,
          cotizacionesActualizadas: updatedQuotes,
        };
      }
    }
    return {
      savedInCloud: false,
      cotizacionesActualizadas: updatedQuotes,
    };
  },
};

function localTimestamp(){const now=new Date();return bogotaDate(now)+" "+bogotaTime(now.toISOString())}
