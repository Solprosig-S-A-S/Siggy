import { readRequestText } from "../_shared/requestBody.ts";
import { canSeeEconomics } from "../_shared/accessControl.ts";
import { requireAccess, assertLine, assertFacilitator, AccessError } from "../_shared/authorization.ts";
import { executeGemini } from "../_shared/geminiGateway.ts";
import { proposalResponseSchema, normalizeProposalTimeline } from "../_shared/proposalStructure.ts";
// ========================================================================================
// EDGE FUNCTION 1: generate-quote
// ========================================================================================
// Orquesta el motor RAG en pgvector, consulta el tarifario paramétrico de transporte,
// ensambla el Kit de Insumos con entrega a domicilio (Cero Compras Manuales),
// invoca a Gemini para estructurar la metodología vivencial/técnica,
// aplica el Firewall Comercial Inquebrantable (ARL SURA vs Particular) y guarda en Supabase.
// ========================================================================================

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import {
  PropuestaEconomicaPayload,
  PropuestaEconomicaPayloadSchema,
  PropuestaTecnicaPayload,
  PropuestaTecnicaPayloadSchema,
  QuoteInputMatrix,
  QuoteInputMatrixSchema,
} from "../_shared/schemas.ts";
import {
  assertZeroMonetaryLeakage,
  FirewallBreachError,
  sanitizeAiPedagogicalText,
} from "../_shared/firewall.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";

async function generateQueryEmbedding(text: string): Promise<number[] | null> {
  try { return (await executeGemini({ operation: "embed", text }, GEMINI_API_KEY)).vector || null; } catch { return null; }
}

async function synthesizePedagogicalEnhancementWithGemini(input: QuoteInputMatrix, baseTitle: string, baseMethodology: string, baseObjective: string) {
  const result = await executeGemini({ system: "Redacta en espanol una propuesta SST completa con objetivos, metodologia y cronograma. Explica que se hara y como. No incluyas importes ni terminos financieros. No inventes empresas ni certificaciones. Las fases deben cubrir exactamente la duracion solicitada.", parts: [{ text: JSON.stringify({ input, baseTitle, baseMethodology, baseObjective }) }], schema: proposalResponseSchema }, GEMINI_API_KEY);
  const parsed = JSON.parse(result.text || "{}");
  if (!parsed.titulo_intervencion || !parsed.objetivo_general || !parsed.metodologia_vivencial || !Array.isArray(parsed.objetivos_especificos) || parsed.objetivos_especificos.length < 2 || !Array.isArray(parsed.fases_cronograma) || parsed.fases_cronograma.length < 2) throw new Error("Gemini no devolvio una propuesta completa. No se guardo una respuesta de ejemplo.");
  return { titulo_intervencion: parsed.titulo_intervencion, objetivo_general_pedagogico: parsed.objetivo_general, objetivos_especificos: parsed.objetivos_especificos, metodologia_vivencial_detalle: parsed.metodologia_vivencial, impacto_esperado_indicadores: parsed.impacto_esperado, fases_cronograma: normalizeProposalTimeline(parsed.fases_cronograma, Math.round(input.parametros_evento.duracion_horas * 60)) };
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"]);
    const rawBody = JSON.parse(await readRequestText(req, 2_000_000));
    const parsedInput = QuoteInputMatrixSchema.safeParse(rawBody);

    if (!parsedInput.success) {
      return jsonResponse(
        {
          error: "INVALID_INPUT_MATRIX",
          message: "La matriz de entrada no cumple el esquema requerido.",
          details: parsedInput.error.flatten(),
        },
        400,
      );
    }

    const input = parsedInput.data;
    assertLine(accessContext.role, input.parametros_evento.tipo_actividad === "LUDICA" ? "LUDICA_VIVENCIAL" : input.parametros_evento.tipo_actividad === "NO_LUDICA" ? "TECNICA_HIGIENE" : "MIXTA");
    const supabase = accessContext.admin;

    // 1. Resolver o crear la Empresa Cliente
    const { data: existingEmpresa } = await supabase
      .from("empresas")
      .select("*")
      .eq("nit", input.cliente.nit)
      .maybeSingle();

    let empresaId = existingEmpresa?.id;
    if (!empresaId) {
      const { data: createdEmpresa, error: empErr } = await supabase
        .from("empresas")
        .insert({
          nit: input.cliente.nit,
          nombre_razon_social: input.cliente.empresa_usuaria_nombre,
          canal: input.cliente.canal,
          municipio_predeterminado: input.parametros_evento.municipio_zona,
          contacto_nombre: input.cliente.contacto_nombre,
          contacto_email: input.cliente.contacto_email,
          gestor_sura_nombre: input.cliente.gestor_sura_nombre,
          gestor_sura_email: input.cliente.gestor_sura_email,
        })
        .select("id")
        .single();

      if (empErr) throw new Error(`Error registrando empresa: ${empErr.message}`);
      empresaId = createdEmpresa.id;
    }

    // 2. Resolver Tarifario Paramétrico de Transporte (Cero cotizaciones "al ojo")
    const { data: zonas } = await supabase
      .from("zonas_transporte")
      .select("*")
      .eq("activo", true);

    const municipioTarget = input.parametros_evento.municipio_zona
      .trim()
      .toLowerCase();

    const matchedZona =
      (zonas ?? []).find((z: { municipios_incluidos: string[]; nombre_zona: string }) =>
        z.municipios_incluidos.some(
          (m: string) => m.toLowerCase() === municipioTarget,
        ) || z.nombre_zona.toLowerCase().includes(municipioTarget),
      ) ??
      zonas?.[0] ?? {
        id: null,
        codigo_zona: "ZONA-01-CARTAGENA-BASE",
        nombre_zona: "Zona 1: Cartagena Urbana (Sede Base: El Nuevo Bosque)",
        tarifa_base_transporte: 0,
        peajes_estimados: 0,
        viaticos_alimentacion: 0,
        proveedor_transporte_nombre: "Flota Interna Sede El Nuevo Bosque",
      };

    const costoTransporteTotal =
      Number(matchedZona.tarifa_base_transporte || 95000) +
      Number(matchedZona.peajes_estimados || 0) +
      Number(matchedZona.viaticos_alimentacion || 0);

    // 3. Determinar Línea Misional Estanca (LÃ­der PedagÃ³gico Lúdica vs DirecciÃ³n TÃ©cnica Técnica)
    const lineaMisional: "LUDICA_VIVENCIAL" | "TECNICA_HIGIENE" | "MIXTA" =
      input.parametros_evento.tipo_actividad === "LUDICA"
        ? "LUDICA_VIVENCIAL"
        : input.parametros_evento.tipo_actividad === "NO_LUDICA"
          ? "TECNICA_HIGIENE"
          : "MIXTA";

    const responsableOperativo =
      lineaMisional === "LUDICA_VIVENCIAL"
        ? "Líder Pedagógico — Dirección Pedagógica y Facilitación Vivencial (Línea A)"
        : lineaMisional === "TECNICA_HIGIENE"
          ? "Dirección Técnica — Dirección Técnica de Consultoría e Higiene SST (Línea B)"
          : "Líder Pedagógico & Dirección Técnica — Célula Integrada Lúdico-Técnica (Líneas A+B Separadas)";

    // 4. Búsqueda RAG Vectorial en `dinamicas_ludicas` o `servicios_tecnicos_no_ludicos` (con filtro anti-repetición por empresa)
    const queryEmbedding = await generateQueryEmbedding(
      `${input.parametros_evento.tematica_sst} ${input.parametros_evento.espacio}`,
    );

    let selectedDinamica: Record<string, any> | null = null;

    if (lineaMisional === "TECNICA_HIGIENE") {
      const { data: serviciosTecnicos } = await supabase
        .from("servicios_tecnicos_no_ludicos")
        .select("*")
        .eq("activo", true);

      const matchedSrv =
        (serviciosTecnicos ?? []).find(
          (s: { titulo_servicio: string; categoria_normativa: string }) =>
            s.titulo_servicio
              .toLowerCase()
              .includes(input.parametros_evento.tematica_sst.slice(0, 10).toLowerCase()) ||
            s.categoria_normativa
              .toLowerCase()
              .includes(input.parametros_evento.tematica_sst.slice(0, 10).toLowerCase()),
        ) ?? serviciosTecnicos?.[0];

      if (matchedSrv) {
        selectedDinamica = {
          titulo: matchedSrv.titulo_servicio,
          normativa_sst_referencia: matchedSrv.norma_legal_aplicable,
          descripcion_metodologica: matchedSrv.alcance_tecnico,
          objetivo_pedagogico: `Garantizar el cumplimiento técnico-normativo bajo ${matchedSrv.norma_legal_aplicable} ejecutado por ${matchedSrv.perfil_profesional_requerido}.`,
          requerimientos_empresa: matchedSrv.entregables_documentales ?? [
            "Disponibilidad del responsable interno del SG-SST",
            "Acceso a documentación y áreas operativas",
          ],
          fotos_referencia_urls: [],
          tarifa_sura_base: matchedSrv.tarifa_hora_sura,
          tarifa_particular_base: matchedSrv.tarifa_hora_particular,
        };
      }
    }

    if (!selectedDinamica) {
      const { data: matchedDinamicas } = await supabase.rpc("match_dinamicas", {
        query_embedding: queryEmbedding,
        match_threshold: 0.2,
        match_count: 3,
        filtro_espacio: input.parametros_evento.espacio,
        filtro_aforo: input.parametros_evento.aforo_personas,
        empresa_cliente_id: empresaId,
      });
      selectedDinamica = matchedDinamicas?.[0] ?? null;
    }

    if (!selectedDinamica) throw new Error("No hay una ficha real en el catalogo para esta solicitud. Registra la actividad y sus tarifas antes de emitir una cotizacion.");

    // 5. Resolver Insumos del Catálogo con Entrega a Domicilio (Eliminación del "Problema del Balde")
    const { data: catalogoInsumos } = await supabase
      .from("insumos_catalogo")
      .select("*")
      .eq("activo", true)
      .eq("entrega_a_domicilio", true)
      .limit(4);

    const multiplicadorInsumos = Math.max(
      1,
      Math.ceil(input.parametros_evento.aforo_personas / 30),
    );
    const factorAforo = Math.max(
      1,
      Math.ceil(input.parametros_evento.aforo_personas / 35),
    );

    const itemsInsumosValorizados = input.parametros_evento.requiere_insumos
      ? (catalogoInsumos ?? []).slice(0, 2).map(
        (ins: {
          sku: string;
          nombre_insumo: string;
          unidad_medida: string;
          costo_unitario: number;
        }) => {
          const cantidad = multiplicadorInsumos;
          const costoUnitario = Number(ins.costo_unitario);
          return {
            sku: ins.sku,
            nombre_insumo: ins.nombre_insumo,
            unidad_medida: ins.unidad_medida,
            cantidad,
            costo_unitario: costoUnitario,
            subtotal_item: cantidad * costoUnitario,
          };
        },
      )
      : [];

    const subtotalInsumos = itemsInsumosValorizados.reduce(
      (acc: number, item: { subtotal_item: number }) => acc + item.subtotal_item,
      0,
    );

    // 6. Enriquecimiento Pedagógico con Gemini (Sanitizado contra precios)
    const aiPedagogy = await synthesizePedagogicalEnhancementWithGemini(
      input,
      selectedDinamica.titulo,
      selectedDinamica.descripcion_metodologica,
      selectedDinamica.objetivo_pedagogico,
    );

    const totalMinutos = Math.round(input.parametros_evento.duracion_horas * 60);
    const cronogramaMinutos = aiPedagogy.fases_cronograma;

    // 7. Ensamblaje de SALIDA 1A: Propuesta Técnica-Pedagógica (CERO PRECIOS)
    const propuestaTecnica: PropuestaTecnicaPayload =
      PropuestaTecnicaPayloadSchema.parse({
        version_esquema: "4.5-SURA-FIREWALL-SAFE",
        sello_seguridad: "FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS",
        linea_misional: lineaMisional,
        responsable_operativo: responsableOperativo,
        empresa_usuaria: {
          razon_social: input.cliente.empresa_usuaria_nombre,
          nit: input.cliente.nit,
          municipio_ejecucion: input.parametros_evento.municipio_zona,
          espacio_intervenido: input.parametros_evento.espacio,
          aforo_estimado: input.parametros_evento.aforo_personas,
          duracion_total_horas: input.parametros_evento.duracion_horas,
        },
        ficha_metodologica: {
          titulo_intervencion: aiPedagogy.titulo_intervencion,
          tematica_sst: input.parametros_evento.tematica_sst,
          marco_normativo_sst:
            selectedDinamica.normativa_sst_referencia ??
            "Decreto 1072 de 2015 / Resolución 0312 de 2019",
          objetivo_general_pedagogico: aiPedagogy.objetivo_general_pedagogico,
          objetivos_especificos: aiPedagogy.objetivos_especificos,
          metodologia_vivencial_detalle:
            aiPedagogy.metodologia_vivencial_detalle,
          impacto_esperado_indicadores: aiPedagogy.impacto_esperado_indicadores,
        },
        cronograma_minutos: cronogramaMinutos,
        logistica_sin_compras_manuales: {
          directriz_operativa:
            "CERO COMPRAS EN TIENDA - KIT DESPACHADO A DOMICILIO POR PROVEEDOR HOMOLOGADO",
          insumos_incluidos_sin_valor: itemsInsumosValorizados.map(
            (item: {
              sku: string;
              nombre_insumo: string;
              cantidad: number;
              unidad_medida: string;
            }) => ({
              sku: item.sku,
              nombre_insumo: item.nombre_insumo,
              cantidad: item.cantidad,
              unidad_medida: item.unidad_medida,
              modalidad_logistica:
                "DESPACHO_DOMICILIO_PROVEEDOR_HOMOLOGADO" as const,
            }),
          ),
          requerimientos_locativos_empresa_usuaria:
            selectedDinamica.requerimientos_empresa ?? [
              "Espacio despejado para la sesión",
              "Punto de hidratación para asistentes",
            ],
        },
        galeria_referencia_storage:
          selectedDinamica.fotos_referencia_urls ?? [],
        entregables_auditoria_operaciones: [
          "Planilla PILA verificada y vigente del facilitador asignado (Requisito Bloqueante superado)",
          "Registro físico/digital de asistencia firmado por los participantes",
          "Informe técnico-pedagógico con registro fotográfico para radicación ARL SURA",
        ],
      });

    // 8. EJECUCIÓN DEL FIREWALL COMERCIAL (Bloquea si hay cualquier rastro monetario en Salida 1A)
    const firewallCheck = assertZeroMonetaryLeakage(propuestaTecnica);

    // 9. Cálculo Financiero Determinístico para SALIDA 1B (Gestor SURA 0% IVA) o CASO 2 (Particular 19% IVA)
    const tarifaHoraAplicada = Number(input.cliente.canal === "ARL_SURA" ? selectedDinamica.tarifa_sura_base : selectedDinamica.tarifa_particular_base);
    if (!Number.isFinite(tarifaHoraAplicada) || tarifaHoraAplicada <= 0) throw new Error("La ficha seleccionada no tiene una tarifa real registrada.");

    const subtotalHonorarios = Math.round(
      input.parametros_evento.duracion_horas * tarifaHoraAplicada * factorAforo,
    );
    const subtotalOperativo =
      subtotalHonorarios + subtotalInsumos + costoTransporteTotal;

    const margenComercialPct = input.cliente.canal === "ARL_SURA" ? 18.0 : 28.0;
    const valorMargen = Math.round(
      subtotalOperativo * (margenComercialPct / 100),
    );
    const baseGravable = subtotalOperativo + valorMargen;

    // REGLA TRIBUTARIA INQUEBRANTABLE: SURA = 0% IVA | PARTICULAR = 19% IVA
    const ivaPorcentaje = input.cliente.canal === "ARL_SURA" ? 0.0 : 19.0;
    const valorIva = Math.round(baseGravable * (ivaPorcentaje / 100));
    const totalPropuesta = baseGravable + valorIva;

    const propuestaEconomica: PropuestaEconomicaPayload =
      PropuestaEconomicaPayloadSchema.parse({
        version_esquema: "4.5-FINANCIAL-CORE",
        canal_comercial: input.cliente.canal,
        nombre_arl: input.cliente.canal === "ARL_SURA" ? (input.cliente.nombre_arl?.trim() || "ARL SURA") : undefined,
        regimen_tributario_aplicado:
          input.cliente.canal === "ARL_SURA"
            ? "CONVENIO_INTERMEDIACION_ARL_SURA_SIN_IVA_0_PCT"
            : "REGIMEN_COMUN_PARTICULAR_CON_IVA_19_PCT",
        moneda: "COP",
        desglose_honorarios: {
          linea: lineaMisional,
          horas_cotizadas: input.parametros_evento.duracion_horas,
          tarifa_hora_aplicada: tarifaHoraAplicada,
          factor_aforo_aplicado: factorAforo,
          subtotal_honorarios: subtotalHonorarios,
        },
        desglose_insumos_domicilio: {
          proveedor_homologado:
            (catalogoInsumos ?? []).map((row: any) => row.proveedor_principal).filter(Boolean).join(", ") || "Por asignar",
          items_valorizados: itemsInsumosValorizados.map(
            (i: {
              sku: string;
              nombre_insumo: string;
              cantidad: number;
              costo_unitario: number;
              subtotal_item: number;
            }) => ({
              sku: i.sku,
              nombre_insumo: i.nombre_insumo,
              cantidad: i.cantidad,
              costo_unitario: i.costo_unitario,
              subtotal_item: i.subtotal_item,
            }),
          ),
          subtotal_insumos: subtotalInsumos,
        },
        desglose_transporte_parametrico: {
          codigo_zona: matchedZona.codigo_zona,
          nombre_zona: matchedZona.nombre_zona,
          municipio_destino: input.parametros_evento.municipio_zona,
          proveedor_transporte: matchedZona.proveedor_transporte_nombre,
          tarifa_fija_base: Number(matchedZona.tarifa_base_transporte),
          peajes_y_viaticos:
            Number(matchedZona.peajes_estimados || 0) +
            Number(matchedZona.viaticos_alimentacion || 0),
          costo_total_transporte: costoTransporteTotal,
        },
        liquidacion_final: {
          subtotal_operativo: subtotalOperativo,
          margen_comercial_porcentaje: margenComercialPct,
          valor_margen_comercial: valorMargen,
          base_gravable: baseGravable,
          iva_porcentaje: ivaPorcentaje,
          valor_iva: valorIva,
          total_neto_pagar: totalPropuesta,
        },
      });

    // 10. Persistir Cotización Dual en PostgreSQL
    const arlName = input.cliente.canal === "ARL_SURA" ? (input.cliente.nombre_arl?.trim() || "ARL SURA") : undefined;
    const arlTag = arlName ? arlName.replace(/^ARL[\s_]*/i, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "SURA" : "PART";
    const codigoConsecutivo = `COT-${input.cliente.canal === "ARL_SURA" ? arlTag : "PART"}-${Date.now().toString().slice(-6)}`;

    const { data: savedCotizacion, error: cotErr } = await supabase
      .from("cotizaciones")
      .insert({
        codigo_consecutivo: codigoConsecutivo,
        empresa_id: empresaId,
        canal: input.cliente.canal,
        nombre_arl: arlName ?? null,
        linea_operativa: lineaMisional,
        tematica: input.parametros_evento.tematica_sst,
        espacio: input.parametros_evento.espacio,
        aforo: input.parametros_evento.aforo_personas,
        duracion_horas: input.parametros_evento.duracion_horas,
        municipio_destino: input.parametros_evento.municipio_zona,
        zona_transporte_id: matchedZona.id,
        facilitador_asignado_id: input.parametros_evento.facilitador_id ?? null,
        propuesta_tecnica_payload: propuestaTecnica,
        propuesta_economica_payload: propuestaEconomica,
        subtotal_honorarios: subtotalHonorarios,
        subtotal_operativo: subtotalOperativo, valor_margen_comercial: valorMargen, base_gravable: baseGravable, valor_iva: valorIva,
        requires_financial_review: !canSeeEconomics(accessContext.role, lineaMisional),
        subtotal_insumos: subtotalInsumos,
        costo_transporte: costoTransporteTotal,
        margen_comercial_porcentaje: margenComercialPct,
        iva_porcentaje: ivaPorcentaje,
        total_propuesta: totalPropuesta,
        firewall_precios_verificado: firewallCheck.verified,
        estado: "BORRADOR_IA",
        creado_por: accessContext.user.id,
      })
      .select("*")
      .single();

    if (cotErr) {
      throw new Error(`Error guardando cotización en Supabase: ${cotErr.message}`);
    }

    if (savedCotizacion?.id) {
      await supabase.rpc("rpc_generar_orden_logistica_automatica", {
        p_cotizacion_id: savedCotizacion.id,
      });
    }

    return jsonResponse({
      status: "SUCCESS",
      codigo_consecutivo: codigoConsecutivo,
      cotizacion_id: savedCotizacion.id,
      canal: input.cliente.canal,
      firewall_audit: {
        verified: firewallCheck.verified,
        inspected_nodes: firewallCheck.inspectedNodes,
        sello_visual: "FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS",
      },
      salidas_duales: {
        salida_1a_empresa_usuaria_sin_precios: propuestaTecnica,
        ...(canSeeEconomics(accessContext.role, lineaMisional) ? { salida_1b_o_particular_financiera: propuestaEconomica } : {}),
      },
    });
  } catch (err) {
    if (err instanceof AccessError) return jsonResponse({ message: err.message }, err.status);
    if (err instanceof FirewallBreachError) {
      return jsonResponse(
        {
          error: "COMMERCIAL_FIREWALL_BREACH",
          message: err.message,
          violations: err.violations,
        },
        422,
      );
    }

    return jsonResponse(
      {
        error: "INTERNAL_ENGINE_ERROR",
        message: err instanceof Error ? err.message : "Error inesperado",
      },
      500,
    );
  }
});

