import { requireAccess, assertLine, assertFacilitator, AccessError } from "../_shared/authorization.ts";
import { executeGemini } from "../_shared/geminiGateway.ts";
// ========================================================================================
// EDGE FUNCTION 5 (PRODUCCIÓN REAL): verify-pila-compliance (MÓDULO OPERACIONES + CLAUDE OCR)
// ========================================================================================
// 1. Si recibe el archivo en Base64 (`archivo_base64` + `mime_type`), lo sube al bucket
//    privado `auditoria-operaciones` en Supabase Storage y ejecuta OCR Multimodal con Gemini 2.5
//    Flash para extraer automáticamente: cédula, periodo, número de planilla, EPS, ARL,
//    clase de riesgo (III a V) y estado PAGADA.
// 2. Registra el dictamen en `public.validaciones_seguridad_social` y habilita/bloquea
//    al facilitador en tiempo real.
// ========================================================================================

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";

const VerifyPilaSchema = z.object({
  facilitador_id: z.string().uuid(),
  periodo_mes_anio: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  numero_planilla_pila: z.string().min(4).max(50),
  operador_pila: z.enum(["SOI", "MI_PLANILLA", "APORTES_EN_LINEA", "ASOPAGOS"]).optional(),
  eps_afiliada: z.string().max(100).optional(),
  arl_afiliada: z.string().max(100).optional(),
  ibc_reportado: z.number().positive().optional(),
  soporte_pago_url: z.string().optional(),
  archivo_base64: z.string().optional(),
  archivo_mime_type: z
    .enum(["application/pdf", "image/png", "image/jpeg"])
    .optional(),
  aprobar_por_operaciones: z.boolean(),
  usuario_verificador: z.enum([
    "admin_operaciones",
    "gerencia_general",
    "facilitador_externo",
  ]),
  observaciones_auditoria: z.string().optional(),
});

async function runGeminiPilaOcr(
  base64Data: string,
  mimeType: string,
): Promise<{
  ocrExecuted: boolean;
  numeroPlanillaDetectado?: string;
  periodoDetectado?: string;
  arlDetectada?: string;
  estadoPagoDetectado?: string;
  riesgoDetectado?: string;
}> {
  const result = await executeGemini({ system: "Extrae solo los datos visibles de la planilla PILA. No inventes datos ni confirmes pagos si no se ve un comprobante. Devuelve JSON con numeroPlanillaDetectado, periodoDetectado (YYYY-MM), arlDetectada, riesgoDetectado y estadoPagoDetectado (PAGADA, PENDIENTE o NO_VERIFICADA).", parts: [{ inlineData: { mimeType, data: base64Data } }] }, GEMINI_API_KEY);
  const parsed = JSON.parse(result.text || "{}");
  return { ...parsed, ocrExecuted: true };
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones", "facilitador_externo"]);
    const input = VerifyPilaSchema.parse(await req.json());
    await assertFacilitator(accessContext, input.facilitador_id);
    const supabase = accessContext.admin;

    let finalSoporteUrl =
      input.soporte_pago_url || "";
    let ocrResult: Awaited<ReturnType<typeof runGeminiPilaOcr>> = {
      ocrExecuted: false,
    };

    // Si se adjuntó el archivo real en Base64, subirlo a `auditoria-operaciones` y ejecutar OCR
    if (input.archivo_base64 && input.archivo_mime_type) {
      const cleanBase64 = input.archivo_base64.replace(
        /^data:[^;]+;base64,/,
        "",
      );
      const binaryStr = atob(cleanBase64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error("El soporte debe tener entre 1 byte y 10 MB.");
      const ext = input.archivo_mime_type === "application/pdf" ? "pdf" : input.archivo_mime_type === "image/jpeg" ? "jpg" : "png";
      const storagePath = `${accessContext.user.id}/${input.periodo_mes_anio}/${input.facilitador_id}_${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("auditoria-operaciones")
        .upload(storagePath, bytes, {
          contentType: input.archivo_mime_type,
          upsert: true,
        });

      if (uploadError) throw new Error("No se pudo guardar el soporte PILA.");
      const { data: signed } = await supabase.storage
        .from("auditoria-operaciones")
        .createSignedUrl(storagePath, 60 * 60 * 24 * 30);

      if (!signed?.signedUrl) throw new Error("No se pudo crear el acceso al soporte PILA.");
      finalSoporteUrl = signed.signedUrl;
      ocrResult = await runGeminiPilaOcr(
        cleanBase64,
        input.archivo_mime_type,
      );
    }

    let support: URL;
    try { support = new URL(finalSoporteUrl); } catch { throw new Error("Adjunta un soporte PILA real antes de continuar."); }
    const object = support.pathname.match(/^\/storage\/v1\/object\/(?:sign|public|authenticated)\/auditoria-operaciones\/(.+)$/);
    if (support.origin !== new URL(SUPABASE_URL).origin || !object) throw new Error("Sube el soporte PILA al almacenamiento de esta aplicación.");
    const objectPath = decodeURIComponent(object[1]);
    if (accessContext.role === "facilitador_externo" && !objectPath.startsWith(`${accessContext.user.id}/`)) throw new AccessError("El soporte debe pertenecer a tu cuenta.");
    const { data: proof, error: proofError } = await accessContext.client.storage.from("auditoria-operaciones").createSignedUrl(objectPath, 3600);
    if (proofError || !proof?.signedUrl) throw new Error("El soporte no existe o no tienes permiso para utilizarlo.");
    finalSoporteUrl = proof.signedUrl;
    // Regla de seguridad: Un facilitador externo solo puede cargar soporte (queda en espera de Coordinación de Operaciones)
    const esCoordinacionOperacionesODireccionGeneral =
      accessContext.role === "admin_operaciones" ||
      accessContext.role === "gerencia_general";
    const aprobadoEfectivo = esCoordinacionOperacionesODireccionGeneral ? input.aprobar_por_operaciones : false;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit" }).formatToParts(new Date());
    const currentPeriod = `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}`;
    if (aprobadoEfectivo && input.periodo_mes_anio !== currentPeriod) throw new Error("Solo se puede habilitar una planilla del período actual.");
    if (aprobadoEfectivo && ocrResult.ocrExecuted && (ocrResult.estadoPagoDetectado !== "PAGADA" || ocrResult.periodoDetectado !== input.periodo_mes_anio)) throw new Error("El soporte analizado no confirma el pago y período indicados. Revisa la planilla antes de habilitarla.");

    const { data: record, error } = await supabase
      .from("validaciones_seguridad_social")
      .upsert(
        {
          facilitador_id: input.facilitador_id,
          periodo_mes_anio: input.periodo_mes_anio,
          numero_planilla_pila:
            ocrResult.numeroPlanillaDetectado || input.numero_planilla_pila,
          operador_pila: input.operador_pila || null,
          eps_afiliada: input.eps_afiliada?.trim() || null,
          arl_afiliada: ocrResult.arlDetectada || input.arl_afiliada?.trim() || null,
          ibc_reportado: input.ibc_reportado ?? null,
          soporte_pago_url: finalSoporteUrl,
          verificado_por_operaciones: aprobadoEfectivo,
          verificado_por_usuario: aprobadoEfectivo
            ? accessContext.user.email || accessContext.user.id
            : null,
          fecha_verificacion: aprobadoEfectivo
            ? new Date().toISOString()
            : null,
          bloqueado_para_servicio: !aprobadoEfectivo,
          observaciones_auditoria:
            input.observaciones_auditoria ??
            (ocrResult.ocrExecuted
              ? `Datos leídos por Gemini (${ocrResult.estadoPagoDetectado ?? "NO_VERIFICADA"}); la aprobación corresponde a Operaciones.`
              : "Soporte cargado en bucket auditoria-operaciones."),
        },
        { onConflict: "facilitador_id,periodo_mes_anio" },
      )
      .select(
        "*, facilitadores(nombre_completo, documento_identidad, linea_operativa)",
      )
      .single();

    if (error) {
      throw new Error(`Error registrando validación PILA: ${error.message}`);
    }

    return jsonResponse({
      status: aprobadoEfectivo
        ? "FACILITADOR_HABILITADO_PILA_OK"
        : "SOPORTE_CARGADO_PENDIENTE_APROBACION_OPERACIONES",
      ocr_audit: ocrResult,
      validacion: record,
    });
  } catch (err) {
    if (err instanceof AccessError) return jsonResponse({ message: err.message }, err.status);
    return jsonResponse(
      {
        error: "PILA_VERIFICATION_ERROR",
        message: err instanceof Error ? err.message : "Error validando PILA",
      },
      400,
    );
  }
});
