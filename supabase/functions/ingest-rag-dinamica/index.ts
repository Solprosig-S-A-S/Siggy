import { readRequestText } from "../_shared/requestBody.ts";
import { canSeeEconomics } from "../_shared/accessControl.ts";
import { requireAccess, assertLine, AccessError } from "../_shared/authorization.ts";
import { executeGemini } from "../_shared/geminiGateway.ts";
﻿// ========================================================================================
// EDGE FUNCTION 6: ingest-rag-dinamica (MOTOR VECTORIAL PGVECTOR GEMINI)
// ========================================================================================
// Permite a LÃ­der PedagÃ³gico (Línea A: Dinámicas Lúdicas) o DirecciÃ³n General vectorizar nuevas fichas
// metodológicas utilizando el modelo `gemini-embedding-001` de Gemini (768 dimensiones)
// e insertarlas directamente en `public.dinamicas_ludicas` para búsqueda semántica RAG.
// ========================================================================================

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { z } from "https://esm.sh/zod@4.6.7";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { TipoEspacioSchema } from "../_shared/schemas.ts";
import { sanitizeAiPedagogicalText } from "../_shared/firewall.ts";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";

const IngestDinamicaSchema = z.object({
  id: z.string().uuid().optional(),
  codigo_dinamica: z.string().min(4).max(40),
  linea: z.enum(["LUDICA_VIVENCIAL", "TECNICA_HIGIENE"]).optional().default("LUDICA_VIVENCIAL"),
  titulo: z.string().min(5).max(200),
  tematica_sst: z.string().min(4).max(100),
  normativa_sst_referencia: z
    .string()
    .default("Decreto 1072 de 2015 / Res. 0312 de 2019"),
  duracion_sugerida_min: z.number().int().min(15).max(480),
  espacio_requerido: TipoEspacioSchema,
  aforo_minimo: z.number().int().min(1).optional().nullable(),
  aforo_maximo: z.number().int().max(1000).optional().nullable(),
  descripcion_metodologica: z.string().min(20),
  objetivo_pedagogico: z.string().min(15),
  fases_cronograma: z.array(z.record(z.string(), z.unknown())).optional(),
  insumos_skus: z.array(z.string()).optional(),
  requerimientos_empresa: z
    .array(z.string())
    .default(["Espacio despejado", "Hidratación"]),
  fotos_referencia_urls: z.array(z.string()).default([]),
  tarifa_sura_base: z.number().positive().optional().nullable(),
  tarifa_particular_base: z.number().positive().optional().nullable(),
  embedding: z.array(z.number()).length(768).optional(),
  perfil_profesional_requerido: z.string().optional(),
  entregables_documentales: z.array(z.string()).optional(),
  requiere_equipos_calibrados: z.boolean().optional(),
  costo_alquiler_equipos: z.number().nonnegative().optional(),
});

async function computeEmbedding768(text: string): Promise<number[] | null> {
  try { return (await executeGemini({ operation: "embed", text }, GEMINI_API_KEY)).vector || null; } catch { return null; }
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "ludica_vivencial", "tecnica_higiene", "admin_operaciones"]);
    const input = IngestDinamicaSchema.parse(JSON.parse(await readRequestText(req, 2_000_000)));
    if (accessContext.role==="admin_operaciones") {
      const {data,error}=await accessContext.client.rpc("get_my_app_access");
      const needed=input.linea==="TECNICA_HIGIENE" ? "tecnica_higiene" : "ludica_vivencial";
      if(error || !data?.active || data.role!==accessContext.role || !data.accesses?.includes(needed))
        throw new AccessError("Falta el permiso de edición de esta línea.",403);
    }
    assertLine(accessContext.role, input.linea);
    const supabase = accessContext.admin;
    const allowEconomics = canSeeEconomics(accessContext.role, input.linea);

    const corpusToEmbed = `${input.titulo} | ${input.tematica_sst} | ${input.espacio_requerido} | ${input.descripcion_metodologica} | ${input.objetivo_pedagogico}`;
    const embedding =
      input.embedding ?? (await computeEmbedding768(corpusToEmbed));

    if (input.linea === "TECNICA_HIGIENE") {
      let existingQuery = supabase
        .from("servicios_tecnicos_no_ludicos")
        .select("id,tarifa_hora_sura,tarifa_hora_particular,costo_alquiler_equipos");
      existingQuery = input.id
        ? existingQuery.eq("id", input.id)
        : existingQuery.eq("codigo_servicio", input.codigo_dinamica);
      const { data: existingService } = await existingQuery.maybeSingle();

      if (!allowEconomics && !existingService) {
        throw new AccessError(
          "Solo Dirección u Operaciones pueden crear servicios técnicos nuevos con tarifas comerciales.",
          403,
        );
      }

      const tarifaHoraSura = allowEconomics
        ? input.tarifa_sura_base
        : existingService?.tarifa_hora_sura;
      const tarifaHoraParticular = allowEconomics
        ? input.tarifa_particular_base
        : existingService?.tarifa_hora_particular;
      const costoAlquilerEquipos = allowEconomics
        ? input.costo_alquiler_equipos
        : existingService?.costo_alquiler_equipos;

      if (!input.perfil_profesional_requerido || !tarifaHoraSura || !tarifaHoraParticular) {
        throw new Error("Completa el perfil profesional y las tarifas del servicio técnico antes de indexarlo.");
      }
      const { data, error } = await supabase
        .from("servicios_tecnicos_no_ludicos")
        .upsert(
          {
            ...(input.id ? { id: input.id } : {}),
            codigo_servicio: input.codigo_dinamica,
            titulo_servicio: sanitizeAiPedagogicalText(input.titulo),
            categoria_normativa: input.tematica_sst,
            norma_legal_aplicable: input.normativa_sst_referencia,
            horas_minimas: input.duracion_sugerida_min / 60,
            alcance_tecnico: sanitizeAiPedagogicalText(
              input.descripcion_metodologica,
            ),
            entregables_documentales: input.entregables_documentales ?? input.requerimientos_empresa,
            perfil_profesional_requerido: input.perfil_profesional_requerido,
            tarifa_hora_sura: tarifaHoraSura,
            tarifa_hora_particular: tarifaHoraParticular,
            requiere_equipos_calibrados: input.requiere_equipos_calibrados,
            costo_alquiler_equipos: costoAlquilerEquipos,
            embedding,
          },
          { onConflict: "codigo_servicio" },
        )
        .select("*")
        .single();

      if (error) {
        throw new Error(`Error indexando servicio técnico RAG: ${error.message}`);
      }

      const projectedService = { ...data };
      if (!allowEconomics) {
        delete projectedService.tarifa_hora_sura;
        delete projectedService.tarifa_hora_particular;
        delete projectedService.costo_alquiler_equipos;
      }

      return jsonResponse({
        status: "RAG_SERVICIO_TECNICO_INDEXED",
        embedding_generated: Boolean(embedding),
        dimensions: embedding ? embedding.length : 0,
        servicio: projectedService,
      });
    }

    let existingLudicaQuery = supabase
      .from("dinamicas_ludicas")
      .select("id,tarifa_sura_base,tarifa_particular_base");
    existingLudicaQuery = input.id
      ? existingLudicaQuery.eq("id", input.id)
      : existingLudicaQuery.eq("codigo_dinamica", input.codigo_dinamica);
    const { data: existingDinamica } = await existingLudicaQuery.maybeSingle();

    const { data, error } = await supabase
      .from("dinamicas_ludicas")
      .upsert(
        {
          ...(input.id ? { id: input.id } : {}),
          codigo_dinamica: input.codigo_dinamica,
          titulo: sanitizeAiPedagogicalText(input.titulo),
          tematica_sst: input.tematica_sst,
          normativa_sst_referencia: input.normativa_sst_referencia,
          duracion_sugerida_min: input.duracion_sugerida_min,
          espacio_requerido: input.espacio_requerido,
          aforo_minimo: input.aforo_minimo ?? null,
          aforo_maximo: input.aforo_maximo ?? null,
          descripcion_metodologica: sanitizeAiPedagogicalText(
            input.descripcion_metodologica,
          ),
          objetivo_pedagogico: sanitizeAiPedagogicalText(
            input.objetivo_pedagogico,
          ),
          fases_cronograma: input.fases_cronograma ?? [],
          insumos_necesarios: input.insumos_skus ?? [],
          requerimientos_empresa: input.requerimientos_empresa,
          fotos_referencia_urls: input.fotos_referencia_urls,
          tarifa_sura_base: allowEconomics ? (input.tarifa_sura_base ?? null) : (existingDinamica?.tarifa_sura_base ?? null),
          tarifa_particular_base: allowEconomics ? (input.tarifa_particular_base ?? null) : (existingDinamica?.tarifa_particular_base ?? null),
          embedding,
        },
        { onConflict: "codigo_dinamica" },
      )
      .select("*")
      .single();

    if (error) {
      throw new Error(`Error indexando dinámica RAG: ${error.message}`);
    }

    const projectedDinamica = { ...data };
    if (!allowEconomics) {
      delete projectedDinamica.tarifa_sura_base;
      delete projectedDinamica.tarifa_particular_base;
    }

    return jsonResponse({
      status: "RAG_DINAMICA_INDEXED",
      embedding_generated: Boolean(embedding),
      dimensions: embedding ? embedding.length : 0,
      dinamica: projectedDinamica,
    });
  } catch (err) {
    if (err instanceof AccessError) return jsonResponse({ message: err.message }, err.status);
    return jsonResponse(
      {
        error: "RAG_INGEST_ERROR",
        message: err instanceof Error ? err.message : "Error indexando dinámica",
      },
      400,
    );
  }
});

