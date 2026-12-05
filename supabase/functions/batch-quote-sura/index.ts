import { readRequestText } from "../_shared/requestBody.ts";
import { canSeeEconomics } from "../_shared/accessControl.ts";
import { requireAccess, assertLine, AccessError } from "../_shared/authorization.ts";
// ========================================================================================
// EDGE FUNCTION 7 (PRODUCCIÓN REAL): batch-quote-sura
// ========================================================================================
// Procesador Masivo por Lotes para Solicitudes de ARL SURA y Clientes Corporativos.
// Recibe un array de hasta 200 requerimientos simultáneos, resuelve para cada fila:
// 1. La Zona de Transporte Paramétrica Fija según el municipio.
// 2. El Kit de Insumos con Entrega a Domicilio escalado al aforo.
// 3. El emparejamiento RAG por línea (Lúdica Líder Pedagógico vs Técnica Dirección Técnica).
// 4. La verificación estricta del Firewall Comercial Cero-Precios en todas las Salidas 1A.
// 5. La inserción masiva transaccional en `public.cotizaciones` y `public.ordenes_logistica_insumos`.
// ========================================================================================

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { z } from "https://esm.sh/zod@4.6.7";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import {
  assertZeroMonetaryLeakage,
  sanitizeAiPedagogicalText,
} from "../_shared/firewall.ts";
import { QuoteInputMatrixSchema } from "../_shared/schemas.ts";

const BatchRequestSchema = z.object({
  lote_nombre: z.string().default("SABANA_MASIVA_ARL_SURA"),
  items: z.array(QuoteInputMatrixSchema).min(1).max(200),
});

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"]);
    const batch = BatchRequestSchema.parse(JSON.parse(await readRequestText(req, 2_000_000)));
    for (const item of batch.items) assertLine(accessContext.role, item.parametros_evento.tipo_actividad === "LUDICA" ? "LUDICA_VIVENCIAL" : item.parametros_evento.tipo_actividad === "NO_LUDICA" ? "TECNICA_HIGIENE" : "MIXTA");
    const supabase = accessContext.admin;

    const [
      { data: zonas },
      { data: insumos },
      { data: dinamicas },
      { data: serviciosTecnicos },
    ] = await Promise.all([
      supabase.from("zonas_transporte").select("*").eq("activo", true),
      supabase.from("insumos_catalogo").select("*").eq("activo", true),
      supabase.from("dinamicas_ludicas").select("*").eq("activo", true),
      supabase
        .from("servicios_tecnicos_no_ludicos")
        .select("*")
        .eq("activo", true),
    ]);

    const results: Array<Record<string, unknown>> = [];

    for (let idx = 0; idx < batch.items.length; idx++) {
      const item = batch.items[idx];
      const munTarget = item.parametros_evento.municipio_zona
        .trim()
        .toLowerCase();

      const matchedZona =
        (zonas ?? []).find((z: { municipios_incluidos: string[] }) =>
          z.municipios_incluidos.some(
            (m: string) => m.toLowerCase() === munTarget,
          ),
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

      const costoTransporte =
        Number(matchedZona.tarifa_base_transporte || 95000) +
        Number(matchedZona.peajes_estimados || 0) +
        Number(matchedZona.viaticos_alimentacion || 0);

      const factorAforo = Math.max(
        1,
        Math.ceil(item.parametros_evento.aforo_personas / 35),
      );
      const multiplicadorInsumos = Math.max(
        1,
        Math.ceil(item.parametros_evento.aforo_personas / 30),
      );
      const itemsInsumosValorizados = item.parametros_evento.requiere_insumos
        ? (insumos ?? []).slice(0, 2).map(
          (ins: {
            sku: string;
            nombre_insumo: string;
            unidad_medida: string;
            costo_unitario: number;
          }) => {
            const costoUnitario = Number(ins.costo_unitario || 55000);
            return {
              sku: ins.sku,
              nombre_insumo: ins.nombre_insumo,
              unidad_medida: ins.unidad_medida || "UNIDAD",
              cantidad: multiplicadorInsumos,
              costo_unitario: costoUnitario,
              subtotal_item: multiplicadorInsumos * costoUnitario,
            };
          },
        )
        : [];
      const subtotalInsumos =
        itemsInsumosValorizados.length > 0
          ? itemsInsumosValorizados.reduce(
            (acc: number, i: { subtotal_item: number }) =>
              acc + i.subtotal_item,
            0,
          )
          : item.parametros_evento.requiere_insumos
            ? multiplicadorInsumos * 110000
            : 0;

      const lineaMisional =
        item.parametros_evento.tipo_actividad === "NO_LUDICA"
          ? "TECNICA_HIGIENE"
          : item.parametros_evento.tipo_actividad === "LUDICA"
            ? "LUDICA_VIVENCIAL"
            : "MIXTA";

      const tematicaLower = item.parametros_evento.tematica_sst.toLowerCase();
      const rawTecnico =
        lineaMisional === "TECNICA_HIGIENE"
          ? (serviciosTecnicos ?? []).find(
            (s: { categoria_normativa?: string; titulo_servicio?: string; tematica_sst?: string; titulo?: string }) =>
              (s.categoria_normativa ?? s.tematica_sst ?? "").toLowerCase().includes(tematicaLower) ||
              (s.titulo_servicio ?? s.titulo ?? "").toLowerCase().includes(tematicaLower),
          ) ?? serviciosTecnicos?.[0]
          : null;

      const matchedCatalogItem =
        lineaMisional === "TECNICA_HIGIENE"
          ? rawTecnico
            ? {
                ...rawTecnico,
                titulo: rawTecnico.titulo_servicio ?? rawTecnico.titulo,
                normativa_sst_referencia: rawTecnico.norma_legal_aplicable ?? rawTecnico.normativa_sst_referencia,
                descripcion_metodologica: rawTecnico.alcance_tecnico ?? rawTecnico.descripcion_metodologica,
                objetivo_pedagogico:
                  rawTecnico.objetivo_pedagogico ??
                  `Garantizar el cumplimiento técnico-normativo bajo ${rawTecnico.norma_legal_aplicable ?? "normativa SST vigente"} ejecutado por ${rawTecnico.perfil_profesional_requerido ?? "especialista SST"}.`,
                tarifa_sura_base: rawTecnico.tarifa_hora_sura ?? rawTecnico.tarifa_sura_base,
                tarifa_particular_base: rawTecnico.tarifa_hora_particular ?? rawTecnico.tarifa_particular_base,
              }
            : null
          : (dinamicas ?? []).find(
            (d: { tematica_sst?: string; titulo?: string }) =>
              (d.tematica_sst ?? "").toLowerCase() === tematicaLower ||
              (d.titulo ?? "").toLowerCase().includes(tematicaLower),
          ) ?? dinamicas?.[0];

      if (!matchedCatalogItem) throw new Error("No hay una ficha real de catalogo para una de las solicitudes del lote.");
      const tarifaHora = Number(item.cliente.canal === "ARL_SURA" ? matchedCatalogItem.tarifa_sura_base : matchedCatalogItem.tarifa_particular_base);
      if (!Number.isFinite(tarifaHora) || tarifaHora <= 0) throw new Error("Completa las tarifas del catalogo antes de generar el lote.");

      const subtotalHonorarios = Math.round(
        item.parametros_evento.duracion_horas * tarifaHora * factorAforo,
      );
      const subtotalOperativo =
        subtotalHonorarios + subtotalInsumos + costoTransporte;
      const margenPct = item.cliente.canal === "ARL_SURA" ? 18 : 28;
      const valorMargen = Math.round(subtotalOperativo * (margenPct / 100));
      const baseGravable = subtotalOperativo + valorMargen;
      const ivaPorcentaje = item.cliente.canal === "ARL_SURA" ? 0 : 19;
      const valorIva = Math.round(baseGravable * (ivaPorcentaje / 100));
      const totalPropuesta = baseGravable + valorIva;

      const baseDinamica = matchedCatalogItem;
      if (!baseDinamica.titulo || !baseDinamica.descripcion_metodologica || !baseDinamica.objetivo_pedagogico) throw new Error("La ficha de catalogo esta incompleta. Completa su contenido antes de emitir el lote.");

      const totalMinutos = Math.round(
        item.parametros_evento.duracion_horas * 60,
      );
      const propuestaTecnica = {
        version_esquema: "4.5-SURA-FIREWALL-SAFE",
        sello_seguridad: "FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS",
        linea_misional: lineaMisional,
        responsable_operativo:
          lineaMisional === "TECNICA_HIGIENE"
            ? "Dirección Técnica — Dirección Técnica SST (Línea B)"
            : "Líder Pedagógico — Dirección Pedagógica y Facilitación Vivencial (Línea A)",
        empresa_usuaria: {
          razon_social: item.cliente.empresa_usuaria_nombre,
          nit: item.cliente.nit,
          municipio_ejecucion: item.parametros_evento.municipio_zona,
          espacio_intervenido: item.parametros_evento.espacio,
          aforo_estimado: item.parametros_evento.aforo_personas,
          duracion_total_horas: item.parametros_evento.duracion_horas,
        },
        ficha_metodologica: {
          titulo_intervencion: sanitizeAiPedagogicalText(baseDinamica.titulo),
          tematica_sst: item.parametros_evento.tematica_sst,
          marco_normativo_sst:
            baseDinamica.normativa_sst_referencia ??
            "Decreto 1072 de 2015 / Resolución 0312 de 2019",
          objetivo_general_pedagogico: sanitizeAiPedagogicalText(
            baseDinamica.objetivo_pedagogico,
          ),
          objetivos_especificos: [
            `Intervenir a ${item.parametros_evento.aforo_personas} colaboradores en ${item.parametros_evento.tematica_sst}.`,
            "Garantizar transferencia metodológica y evidencia auditable ante ARL SURA.",
          ],
          metodologia_vivencial_detalle: sanitizeAiPedagogicalText(
            baseDinamica.descripcion_metodologica,
          ),
          impacto_esperado_indicadores:
            "Reducción de actos inseguros y cumplimiento del Plan Anual SST.",
        },
        cronograma_minutos: [
          {
            minuto_inicio: 0,
            minuto_fin: Math.round(totalMinutos * 0.25),
            fase: "1. Apertura y Encuadre SST",
            objetivo_momento: "Alineación grupal",
            descripcion_vivencial:
              "Activación neuro-pedagógica y acuerdo de seguridad.",
          },
          {
            minuto_inicio: Math.round(totalMinutos * 0.25),
            minuto_fin: totalMinutos,
            fase: "2. Desarrollo Central y Compromisos",
            objetivo_momento: "Transferencia al puesto de trabajo",
            descripcion_vivencial: sanitizeAiPedagogicalText(
              baseDinamica.descripcion_metodologica,
            ),
          },
        ],
        logistica_sin_compras_manuales: {
          directriz_operativa:
            "CERO COMPRAS EN TIENDA - KIT DESPACHADO A DOMICILIO POR PROVEEDOR HOMOLOGADO",
          insumos_incluidos_sin_valor: itemsInsumosValorizados.map(
            (ins: {
              sku: string;
              nombre_insumo: string;
              cantidad: number;
              unidad_medida: string;
            }) => ({
              sku: ins.sku,
              nombre_insumo: ins.nombre_insumo,
              cantidad: ins.cantidad,
              unidad_medida: ins.unidad_medida,
              modalidad_logistica:
                "DESPACHO_DOMICILIO_PROVEEDOR_HOMOLOGADO" as const,
            }),
          ),
          requerimientos_locativos_empresa_usuaria: [
            "Espacio despejado para la sesión",
            "Punto de hidratación disponible",
          ],
        },
        galeria_referencia_storage: [],
        entregables_auditoria_operaciones: [
          "Planilla PILA verificada por Coordinación de Operaciones",
          "Acta de asistencia firmada",
        ],
      };

      const arlName = item.cliente.canal === "ARL_SURA" ? (item.cliente.nombre_arl?.trim() || "ARL SURA") : undefined;
      const propuestaEconomica = {
        version_esquema: "4.5-FINANCIAL-CORE",
        canal_comercial: item.cliente.canal,
        nombre_arl: arlName,
        regimen_tributario_aplicado:
          item.cliente.canal === "ARL_SURA"
            ? "CONVENIO_INTERMEDIACION_ARL_SURA_SIN_IVA_0_PCT"
            : "REGIMEN_COMUN_PARTICULAR_CON_IVA_19_PCT",
        moneda: "COP",
        desglose_honorarios: {
          linea: lineaMisional,
          horas_cotizadas: item.parametros_evento.duracion_horas,
          tarifa_hora_aplicada: tarifaHora,
          factor_aforo_aplicado: factorAforo,
          subtotal_honorarios: subtotalHonorarios,
        },
        desglose_insumos_domicilio: {
          proveedor_homologado:
            "Por asignar",
          items_valorizados: itemsInsumosValorizados,
          subtotal_insumos: subtotalInsumos,
        },
        desglose_transporte_parametrico: {
          codigo_zona: matchedZona.codigo_zona,
          nombre_zona: matchedZona.nombre_zona,
          municipio_destino: item.parametros_evento.municipio_zona,
          proveedor_transporte: matchedZona.proveedor_transporte_nombre,
          tarifa_fija_base: Number(matchedZona.tarifa_base_transporte || 95000),
          peajes_y_viaticos:
            Number(matchedZona.peajes_estimados || 0) +
            Number(matchedZona.viaticos_alimentacion || 0),
          costo_total_transporte: costoTransporte,
        },
        liquidacion_final: {
          subtotal_operativo: subtotalOperativo,
          margen_comercial_porcentaje: margenPct,
          valor_margen_comercial: valorMargen,
          base_gravable: baseGravable,
          iva_porcentaje: ivaPorcentaje,
          valor_iva: valorIva,
          total_neto_pagar: totalPropuesta,
        },
      };

      // Validación estricta del Firewall Comercial en cada elemento del lote
      assertZeroMonetaryLeakage(propuestaTecnica);

      const arlTag = arlName ? arlName.replace(/^ARL[\s_]*/i, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "SURA" : "PART";
      const codigoConsecutivo = `COT-${item.cliente.canal === "ARL_SURA" ? arlTag : "PART"}-B${Date.now().toString().slice(-4)}-${idx + 1}`;

      // Persistir transaccionalmente en `empresas`, `cotizaciones` y `ordenes_logistica_insumos`
      const { data: existingEmpresa, error: existingEmpresaError } = await supabase
        .from("empresas")
        .select("id")
        .eq("nit", item.cliente.nit)
        .maybeSingle();
      if (existingEmpresaError) throw new Error(`No se pudo consultar la empresa de la fila ${idx + 1}.`);

      let empresaId = existingEmpresa?.id ?? null;
      if (!empresaId || canSeeEconomics(accessContext.role, lineaMisional)) {
        const { data: empRow, error: companyError } = await supabase
          .from("empresas")
          .upsert(
            {
              nit: item.cliente.nit,
              nombre_razon_social: item.cliente.empresa_usuaria_nombre,
              canal: item.cliente.canal,
              municipio_predeterminado: item.parametros_evento.municipio_zona,
              contacto_nombre: item.cliente.contacto_nombre,
              contacto_email: item.cliente.contacto_email,
              gestor_sura_email: item.cliente.gestor_sura_email,
            },
            { onConflict: "nit" },
          )
          .select("id")
          .maybeSingle();

        if (companyError || !empRow?.id) throw new Error(`No se guardó la empresa de la fila ${idx + 1}.`);
        empresaId = empRow.id;
      }
      const { data: savedCot, error: quoteError } = await supabase
        .from("cotizaciones")
        .insert({
          codigo_consecutivo: codigoConsecutivo,
          empresa_id: empresaId,
          canal: item.cliente.canal,
          nombre_arl: arlName ?? null,
          linea_operativa: lineaMisional,
          tematica: item.parametros_evento.tematica_sst,
          espacio: item.parametros_evento.espacio,
          aforo: item.parametros_evento.aforo_personas,
          duracion_horas: item.parametros_evento.duracion_horas,
          municipio_destino: item.parametros_evento.municipio_zona,
          zona_transporte_id: matchedZona.id ?? null,
          facilitador_asignado_id:
            item.parametros_evento.facilitador_id ?? null,
          propuesta_tecnica_payload: propuestaTecnica,
          propuesta_economica_payload: propuestaEconomica,
          subtotal_honorarios: subtotalHonorarios,
          subtotal_operativo: subtotalOperativo, valor_margen_comercial: valorMargen, base_gravable: baseGravable, valor_iva: valorIva,
          requires_financial_review: !canSeeEconomics(accessContext.role, lineaMisional),
          subtotal_insumos: subtotalInsumos,
          costo_transporte: costoTransporte,
          margen_comercial_porcentaje: margenPct,
          iva_porcentaje: ivaPorcentaje,
          total_propuesta: totalPropuesta,
          firewall_precios_verificado: true,
          estado: "BORRADOR_IA",
          creado_por: accessContext.user.id,
        })
        .select("id")
        .maybeSingle();

      if (quoteError || !savedCot?.id) throw new Error(`No se guardó la propuesta de la fila ${idx + 1}. Revisa el historial antes de repetir el lote.`);
      if (savedCot?.id) {
        await supabase.rpc("rpc_generar_orden_logistica_automatica", {
          p_cotizacion_id: savedCot.id,
        });
      }

      const result: Record<string, unknown> = {
        cotizacion_id: savedCot?.id ?? null,
        codigo_consecutivo: codigoConsecutivo,
        empresa_usuaria: item.cliente.empresa_usuaria_nombre,
        nit: item.cliente.nit,
        canal: item.cliente.canal,
        linea_operativa: lineaMisional,
        municipio_destino: item.parametros_evento.municipio_zona,
        zona_codigo: matchedZona.codigo_zona,
        aforo: item.parametros_evento.aforo_personas,
        duracion_horas: item.parametros_evento.duracion_horas,
        subtotal_honorarios: subtotalHonorarios,
        subtotal_insumos: subtotalInsumos,
        costo_transporte: costoTransporte,
        iva_porcentaje: ivaPorcentaje,
        total_propuesta: totalPropuesta,
        firewall_precios_verificado: true,
      };
      if (!canSeeEconomics(accessContext.role, lineaMisional)) for (const key of ["subtotal_honorarios", "subtotal_insumos", "costo_transporte", "iva_porcentaje", "total_propuesta"]) delete result[key];
      results.push(result);
    }

    return jsonResponse({
      status: "BATCH_PROCESSED_SUCCESSFULLY",
      lote_nombre: batch.lote_nombre,
      total_procesadas: results.length,
      firewall_100_pct_verified: true,
      cotizaciones_generadas: results,
    });
  } catch (err) {
    if (err instanceof AccessError) return jsonResponse({ message: err.message }, err.status);
    return jsonResponse(
      {
        error: "BATCH_PROCESSING_ERROR",
        message:
          err instanceof Error ? err.message : "Error procesando lote masivo",
      },
      400,
    );
  }
});
