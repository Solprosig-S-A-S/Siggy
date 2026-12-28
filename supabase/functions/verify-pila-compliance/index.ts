import { readRequestText } from "../_shared/requestBody.ts";
import { requireAccess, assertFacilitator, AccessError } from "../_shared/authorization.ts";
import { executeGemini } from "../_shared/geminiGateway.ts";
import { parseStorageReference } from "../_shared/storageReferences.ts";
// ========================================================================================
// EDGE FUNCTION 5 (PRODUCCIÓN REAL): verify-pila-compliance (MÓDULO OPERACIONES + GEMINI OCR)
// ========================================================================================
// 1. Si recibe el archivo en Base64 (`archivo_base64` + `mime_type`), lo sube al bucket
//    privado `auditoria-operaciones` en Supabase Storage y ejecuta OCR Multimodal con Gemini 2.5
//    Flash para extraer automáticamente: cédula, periodo, número de planilla, EPS, ARL,
//    clase de riesgo (III a V) y estado PAGADA.
// 2. Registra el dictamen en `public.validaciones_seguridad_social` y habilita/bloquea
//    al facilitador en tiempo real.
// ========================================================================================

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { z } from "https://esm.sh/zod@4.6.7";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";

const VerifyPilaSchema = z.object({
  facilitador_id: z.string().uuid(),
  periodo_mes_anio: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .or(z.literal("")),
  numero_planilla_pila: z.string().max(50).optional().or(z.literal("")),
  operador_pila: z.enum(["SOI", "MI_PLANILLA", "APORTES_EN_LINEA", "ASOPAGOS"]).optional(),
  eps_afiliada: z.string().max(100).optional(),
  arl_afiliada: z.string().max(100).optional(),
  ibc_reportado: z.number().positive().optional(),
  soporte_pago_url: z.string().optional(),
  archivo_base64: z.string().optional(),
  archivo_mime_type: z
    .enum(["application/pdf", "image/png", "image/jpeg"])
    .optional(),
  accion: z.enum(["presentar","aprobar","bloquear"]).optional(),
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
  if (!GEMINI_API_KEY) return { ocrExecuted: false };
  try {
    const result = await executeGemini({ system: "Extrae solo los datos visibles de la planilla PILA. No inventes datos ni confirmes pagos si no se ve un comprobante. Devuelve JSON con numeroPlanillaDetectado, periodoDetectado (YYYY-MM), arlDetectada, riesgoDetectado y estadoPagoDetectado (PAGADA, PENDIENTE o NO_VERIFICADA).", parts: [{ inlineData: { mimeType, data: base64Data } }] }, GEMINI_API_KEY);
    const parsed = JSON.parse(result.text || "{}");
    return { ...parsed, ocrExecuted: true };
  } catch {
    return { ocrExecuted: false };
  }
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones", "facilitador_externo"]);
    const input = VerifyPilaSchema.parse(JSON.parse(await readRequestText(req, 2_000_000)));
    await assertFacilitator(accessContext, input.facilitador_id);
    const supabase = accessContext.admin;

    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit" }).formatToParts(new Date());
    const currentPeriod = `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}`;

    // Regla de seguridad: Un facilitador externo solo puede cargar soporte (queda en espera de Coordinación de Operaciones)
    const esCoordinacionOperacionesODireccionGeneral =
      accessContext.role === "admin_operaciones" ||
      accessContext.role === "gerencia_general";
    const action = input.accion ?? (input.aprobar_por_operaciones ? "aprobar" : "presentar");
    if (action !== "presentar" && !esCoordinacionOperacionesODireccionGeneral)
      throw new AccessError("Solo Operaciones o Dirección pueden decidir sobre un soporte.");
    if ((action === "aprobar") !== input.aprobar_por_operaciones)
      throw new Error("Revisa la acción solicitada para la planilla.");
    const aprobadoEfectivo = action === "aprobar";
    const isExplicitRevocation = action === "bloquear";

    const targetPeriod = /^\d{4}-(0[1-9]|1[0-2])$/.test(input.periodo_mes_anio || "")
      ? (input.periodo_mes_anio as string)
      : currentPeriod;

    if (isExplicitRevocation) {
      const revocationNote =
        input.observaciones_auditoria?.trim() ||
        "Bloqueo / revocación manual por Coordinación de Operaciones o Dirección.";

      const { data: existingRow, error: existingError } = await supabase
        .from("validaciones_seguridad_social")
        .select("id, numero_planilla_pila, soporte_pago_url")
        .eq("facilitador_id", input.facilitador_id)
        .eq("periodo_mes_anio", targetPeriod)
        .maybeSingle();

      if (existingError) {
        throw new Error(`No se pudo consultar la validación PILA actual: ${existingError.message}`);
      }

      let revokedRecord: any = null;
      if (existingRow?.id) {
        const { data: updatedRow, error: updateErr } = await supabase
          .from("validaciones_seguridad_social")
          .update({
            verificado_por_operaciones: false,
            verificado_por_usuario: null,
            fecha_verificacion: null,
            bloqueado_para_servicio: true,
            observaciones_auditoria: revocationNote,
          })
          .eq("id", existingRow.id)
          .select("*, facilitadores(nombre_completo, documento_identidad, linea_operativa)")
          .single();
        if (updateErr) {
          throw new Error(`No se pudo bloquear al facilitador: ${updateErr.message}`);
        }
        revokedRecord = updatedRow;
      } else {
        const { data: insertedRow, error: insertErr } = await supabase
          .from("validaciones_seguridad_social")
          .upsert(
            {
              facilitador_id: input.facilitador_id,
              periodo_mes_anio: targetPeriod,
              numero_planilla_pila: (input.numero_planilla_pila || "").trim() || "BLOQUEO-OPS",
              operador_pila: input.operador_pila || null,
              eps_afiliada: input.eps_afiliada?.trim() || null,
              arl_afiliada: input.arl_afiliada?.trim() || null,
              ibc_reportado: input.ibc_reportado ?? null,
              soporte_pago_url: input.soporte_pago_url?.trim() || "bloqueo-manual://operaciones",
              verificado_por_operaciones: false,
              verificado_por_usuario: null,
              fecha_verificacion: null,
              bloqueado_para_servicio: true,
              observaciones_auditoria: revocationNote,
            },
            { onConflict: "facilitador_id,periodo_mes_anio" },
          )
          .select("*, facilitadores(nombre_completo, documento_identidad, linea_operativa)")
          .single();
        if (insertErr) {
          throw new Error(`No se pudo registrar el bloqueo del facilitador: ${insertErr.message}`);
        }
        revokedRecord = insertedRow;
      }

      if (targetPeriod !== currentPeriod) {
        await supabase
          .from("validaciones_seguridad_social")
          .update({
            verificado_por_operaciones: false,
            verificado_por_usuario: null,
            fecha_verificacion: null,
            bloqueado_para_servicio: true,
            observaciones_auditoria: revocationNote,
          })
          .eq("facilitador_id", input.facilitador_id)
          .eq("periodo_mes_anio", currentPeriod);
      }

      return jsonResponse({
        status: "FACILITADOR_BLOQUEADO_OPERACIONES",
        ocr_audit: { ocrExecuted: false },
        validacion: revokedRecord,
      });
    }

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.periodo_mes_anio || "")) {
      throw new Error("Indica un período PILA válido (AAAA-MM).");
    }
    const cleanPlanilla = (input.numero_planilla_pila || "").trim();
    if (cleanPlanilla.length < 4) {
      throw new Error("El número de planilla PILA debe tener al menos 4 caracteres.");
    }

    let finalSoporteUrl = input.soporte_pago_url?.trim() || "";
    let ocrResult: Awaited<ReturnType<typeof runGeminiPilaOcr>> = {
      ocrExecuted: false,
    };

    // Si se adjuntó el archivo real en Base64, subirlo a `auditoria-operaciones` (si aún no tiene URL de Storage) y ejecutar OCR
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
      if (!finalSoporteUrl) {
        const ext = input.archivo_mime_type === "application/pdf" ? "pdf" : input.archivo_mime_type === "image/jpeg" ? "jpg" : "png";
        const storagePath = `${accessContext.user.id}/${targetPeriod}/${input.facilitador_id}_${crypto.randomUUID()}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from("auditoria-operaciones")
          .upload(storagePath, bytes, {
            contentType: input.archivo_mime_type,
            upsert: true,
          });

        if (uploadError) throw new Error("No se pudo guardar el soporte PILA.");
        finalSoporteUrl = `storage://auditoria-operaciones/${storagePath}`;
      }
      ocrResult = await runGeminiPilaOcr(
        cleanBase64,
        input.archivo_mime_type,
      );
    }

    if (!finalSoporteUrl) throw new Error("Adjunta un soporte PILA real antes de continuar.");
    const parsedRef = parseStorageReference(finalSoporteUrl, SUPABASE_URL);
    if (parsedRef.bucket !== "auditoria-operaciones") throw new Error("Sube el soporte PILA al almacenamiento de auditoría de esta aplicación.");
    const objectPath = parsedRef.path;
    if (accessContext.role === "facilitador_externo" && !objectPath.startsWith(`${accessContext.user.id}/`)) {
      throw new AccessError("El soporte debe pertenecer a tu cuenta.");
    }
    const { data: proof, error: proofError } = await supabase.storage.from("auditoria-operaciones").createSignedUrl(objectPath, 3600);
    if (proofError || !proof?.signedUrl) throw new Error("El soporte no existe o no tienes permiso para utilizarlo.");
    finalSoporteUrl = `storage://auditoria-operaciones/${objectPath}`;

    if (aprobadoEfectivo && targetPeriod !== currentPeriod) throw new Error("Solo se puede habilitar una planilla del período actual.");
    if (aprobadoEfectivo && ocrResult.ocrExecuted && (ocrResult.estadoPagoDetectado !== "PAGADA" || ocrResult.periodoDetectado !== targetPeriod)) throw new Error("El soporte analizado no confirma el pago y período indicados. Revisa la planilla antes de habilitarla.");

    const payload = {
          facilitador_id: input.facilitador_id,
          periodo_mes_anio: targetPeriod,
          numero_planilla_pila: cleanPlanilla,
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
        };
    const table=supabase.from("validaciones_seguridad_social");
    const {data: prior,error: readError}=await table.select("id,verificado_por_operaciones,soporte_pago_url,numero_planilla_pila")
      .eq("facilitador_id",input.facilitador_id).eq("periodo_mes_anio",targetPeriod).maybeSingle();
    if(readError)throw new Error("Actualiza el estado de seguridad social.");
    if(prior?.verificado_por_operaciones && !aprobadoEfectivo)
      return jsonResponse({message:"La planilla ya está aprobada. Consulta a Operaciones antes de sustituirla."},409);
    if(prior && !aprobadoEfectivo && prior.soporte_pago_url?.startsWith("storage://") &&
       prior.soporte_pago_url!==finalSoporteUrl && !esCoordinacionOperacionesODireccionGeneral)
      return jsonResponse({message:"Ya hay un soporte en revisión. Solicita la corrección a Operaciones."},409);
    const write=prior ? table.update(payload).eq("id",prior.id)
      .eq("verificado_por_operaciones",prior.verificado_por_operaciones)
      .eq("soporte_pago_url",prior.soporte_pago_url).eq("numero_planilla_pila",prior.numero_planilla_pila)
      : table.insert(payload);
    const {data:record,error}=await write.select("*, facilitadores(nombre_completo, documento_identidad, linea_operativa)").maybeSingle();
    if(!error&&!record)return jsonResponse({message:"El soporte cambió. Actualiza antes de continuar."},409);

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
