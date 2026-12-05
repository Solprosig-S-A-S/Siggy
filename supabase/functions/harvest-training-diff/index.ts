import { readRequestText } from "../_shared/requestBody.ts";
import { canSeeEconomics } from "../_shared/accessControl.ts";
import { requireAccess, assertLine, assertFacilitator, AccessError } from "../_shared/authorization.ts";
// ========================================================================================
// EDGE FUNCTION 4: harvest-training-diff
// ========================================================================================
// Captura cualquier ajuste metodológico o técnico realizado por LÃ­der PedagÃ³gico (Línea Lúdica) o
// DirecciÃ³n TÃ©cnica (Línea Técnica) sobre el borrador generado por la IA, verifica que el ajuste
// humano tampoco viole el Firewall Comercial de ARL SURA, calcula la distancia de edición
// y guarda el registro en `public.ai_training_diffs` para el bucle de fine-tuning continuo.
// ========================================================================================

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { z } from "https://esm.sh/zod@4.6.7";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import {
  assertZeroMonetaryLeakage,
  FirewallBreachError,
} from "../_shared/firewall.ts";
import { PropuestaTecnicaPayloadSchema } from "../_shared/schemas.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const HarvestDiffSchema = z.object({
  cotizacion_id: z.string().uuid(),
  cambios_realizados_por: z.enum([
    "ludica_vivencial",
    "tecnica_higiene",
    "gerencia_general",
    "admin_operaciones",
  ]),
  propuesta_tecnica_corregida: PropuestaTecnicaPayloadSchema,
  aprobar_cotizacion: z.boolean().default(true),
});

function computeTokenDiffMetrics(originalStr: string, editedStr: string) {
  const origTokens = originalStr.split(/\s+/);
  const editTokens = editedStr.split(/\s+/);
  const origSet = new Set(origTokens);
  const editSet = new Set(editTokens);

  const addedTokens = [...editSet].filter((x) => !origSet.has(x));
  const removedTokens = [...origSet].filter((x) => !editSet.has(x));

  return {
    longitud_original: originalStr.length,
    longitud_corregida: editedStr.length,
    tokens_agregados_muestra: addedTokens.slice(0, 25),
    tokens_eliminados_muestra: removedTokens.slice(0, 25),
    distancia_aproximada: addedTokens.length + removedTokens.length,
  };
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"]);
    const input = HarvestDiffSchema.parse(JSON.parse(await readRequestText(req, 2_000_000)));
    const supabase = accessContext.admin;

    const { data: authorizedQuote, error: quoteAccessError } = await supabase.from("cotizaciones").select("linea_operativa").eq("id", input.cotizacion_id).single();
    if (quoteAccessError || !authorizedQuote) throw new AccessError("Propuesta no disponible.", 404);
    assertLine(accessContext.role, authorizedQuote.linea_operativa);

    // 1. Verificar que la edición humana no haya introducido precios por accidente
    const firewallAudit = assertZeroMonetaryLeakage(
      input.propuesta_tecnica_corregida,
    );

    const { data: cotizacion, error: fetchErr } = await supabase
      .from("cotizaciones")
      .select("*")
      .eq("id", input.cotizacion_id)
      .single();

    if (fetchErr || !cotizacion) {
      return jsonResponse({ error: "COTIZACION_NOT_FOUND" }, 404);
    }

    if (["DESPACHADO", "EJECUTADO_AUDITADO"].includes(cotizacion.estado)) {
      throw new AccessError(
        "La cotización despachada o auditada ya está cerrada y no admite ediciones metodológicas.",
        409,
      );
    }
    const { data: activeDispatch } = await supabase
      .from("quotation_acceptance_links")
      .select("quote_id")
      .eq("quote_id", cotizacion.id)
      .limit(1)
      .maybeSingle();
    if (activeDispatch) {
      throw new AccessError(
        "El despacho de esta cotización está en curso y no admite ediciones.",
        409,
      );
    }

    const salidaOriginalStr = JSON.stringify(
      cotizacion.propuesta_tecnica_payload,
      null,
      2,
    );
    const salidaCorregidaStr = JSON.stringify(
      input.propuesta_tecnica_corregida,
      null,
      2,
    );

    const diffMetrics = computeTokenDiffMetrics(
      salidaOriginalStr,
      salidaCorregidaStr,
    );

    // 2. Guardar en `ai_training_diffs` para el bucle de mejora continua
    const { data: diffRecord, error: diffErr } = await supabase
      .from("ai_training_diffs")
      .insert({
        cotizacion_id: cotizacion.id,
        linea_operativa: cotizacion.linea_operativa,
        prompt_entrada: {
          canal: cotizacion.canal,
          tematica: cotizacion.tematica,
          espacio: cotizacion.espacio,
          aforo: cotizacion.aforo,
          duracion_horas: cotizacion.duracion_horas,
          municipio_destino: cotizacion.municipio_destino,
        },
        salida_original_ia: salidaOriginalStr,
        salida_corregida_humano: salidaCorregidaStr,
        resumen_diferencias: diffMetrics,
        distancia_edicion: diffMetrics.distancia_aproximada,
        cambios_realizados_por: accessContext.user.email || accessContext.user.id,
        incorporado_en_finetuning: false,
      })
      .select("*")
      .single();

    if (diffErr) {
      throw new Error(`Error insertando diff de entrenamiento: ${diffErr.message}`);
    }

    // 3. Actualizar la cotización con la versión aprobada por la líder operativa
    const nuevoEstado = input.aprobar_cotizacion
      ? "APROBADO_LIDER"
      : "EN_REVISION_LIDER";

    const { error: updateError } = await supabase
      .from("cotizaciones")
      .update({
        propuesta_tecnica_payload: input.propuesta_tecnica_corregida,
        ...(!canSeeEconomics(accessContext.role, cotizacion.linea_operativa)
          ? { requires_financial_review: true }
          : {}),
        firewall_precios_verificado: firewallAudit.verified,
        estado: nuevoEstado,
        aprobado_por: input.aprobar_cotizacion
          ? accessContext.user.email || accessContext.user.id
          : null,
        fecha_aprobacion: input.aprobar_cotizacion
          ? new Date().toISOString()
          : null,
      })
      .eq("id", cotizacion.id);

    if (updateError) throw new Error("La corrección se conservó en el historial, pero la propuesta no se actualizó. Revisa su estado antes de aprobarla.");
    return jsonResponse({
      status: "DIFF_HARVESTED_AND_SAVED",
      diff_id: diffRecord.id,
      cotizacion_id: cotizacion.id,
      nuevo_estado: nuevoEstado,
      firewall_verified: firewallAudit.verified,
      metricas_edicion: diffMetrics,
    });
  } catch (err) {
    if (err instanceof AccessError) return jsonResponse({ message: err.message }, err.status);
    if (err instanceof FirewallBreachError) {
      return jsonResponse(
        {
          error: "HUMAN_EDIT_VIOLATED_FIREWALL",
          message: err.message,
          violations: err.violations,
        },
        422,
      );
    }

    return jsonResponse(
      {
        error: "HARVEST_DIFF_ERROR",
        message: err instanceof Error ? err.message : "Error procesando diff",
      },
      500,
    );
  }
});

