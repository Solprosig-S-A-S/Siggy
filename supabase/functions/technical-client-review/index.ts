import { readRequestText } from "../_shared/requestBody.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import {
  parseTechnicalAttachmentStorageRef,
  parseTechnicalReviewAccess,
  technicalTokenHash,
} from "../_shared/technicalClientReview.ts";
Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST")
    return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    const raw = await readRequestText(req, 15000);
    if (raw.length > 15000)
      throw new Error("La solicitud supera el límite de contenido.");
    const input = JSON.parse(raw);
    const { id, token } = parseTechnicalReviewAccess(input.access),
      hash = await technicalTokenHash(token);
    const admin = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: accessRow } = await admin.from("technical_client_reviews").select("id").eq("id", id).eq("token_hash", hash).maybeSingle();
    if (!accessRow) return jsonResponse({ message: "El enlace no está disponible." }, 404);
    const { error: deadlineError } = await admin.rpc("settle_technical_review_deadlines", { p_id: id });
    if (deadlineError) throw new Error("No se pudo verificar el plazo de la revisión.");
    const { data: row, error } = await admin
      .from("technical_client_reviews")
      .select(
        "id,workspace_id,snapshot,status,response_notes,responded_at,expires_at,decision_deadline,recipient_email",
      )
      .eq("id", id)
      .eq("token_hash", hash)
      .maybeSingle();
    if (error || !row || row.status === "revoked")
      return jsonResponse(
        {
          message:
            "El enlace no está disponible. Solicita uno nuevo a la persona responsable del proyecto.",
        },
        404,
      );
    const expired = Date.parse(row.expires_at) <= Date.now();
    if (expired)
      return jsonResponse(
        {
          message:
            "El enlace ha caducado. Solicita uno nuevo al responsable.",
        },
        410,
        { "Cache-Control": "no-store" },
      );
    if (input.action === "respond") {
      if (expired)
        throw new Error(
          "El enlace ha caducado. No se registró aprobación automática.",
        );
      if (
        !["approved", "rejected"].includes(input.response) ||
        typeof input.notes !== "string" ||
        input.notes.length > 10000
      )
        throw new Error("Revisa la respuesta.");
      const { data: status, error: saveError } = await admin.rpc(
        "respond_technical_client_review",
        {
          p_id: id,
          p_hash: hash,
          p_response: input.response,
          p_notes: input.notes,
        },
      );
      if (saveError) throw new Error(saveError.message);
      const { data: confirmed, error: confirmationError } = await admin
        .from("technical_client_reviews")
        .select("status,response_notes,responded_at")
        .eq("id", id)
        .single();
      if (confirmationError || !confirmed)
        throw new Error(
          "La respuesta se procesó, pero no se pudo recuperar la confirmación. Vuelve a abrir el enlace antes de reintentar.",
        );
      return jsonResponse(
        {
          status,
          notes: confirmed.response_notes,
          respondedAt: confirmed.responded_at,
          message:
            status === input.response
              ? "Respuesta registrada para esta versión del documento."
              : "Ya había una respuesta registrada; se conservó la primera.",
        },
        200,
        { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
      );
    }
    if (input.action !== "view") throw new Error("Operación no admitida.");
    const snapshot = { ...row.snapshot };
    snapshot.attachments = [];
    if (!expired)
      for (const file of row.snapshot.attachments || []) {
        const object = parseTechnicalAttachmentStorageRef(
          file.url,
          row.workspace_id,
          Deno.env.get("SUPABASE_URL") || "",
        );
        const { data, error } = await admin.storage
          .from(object.bucket)
          .createSignedUrl(
            object.path,
            Math.max(
              1,
              Math.min(
                600,
                Math.floor((Date.parse(row.expires_at) - Date.now()) / 1000),
              ),
            ),
          );
        if (error || !data?.signedUrl)
          throw new Error(
            "Uno de los archivos no está disponible. Solicita al responsable que revise el expediente.",
          );
        snapshot.attachments.push({ name: file.name, url: data.signedUrl });
      }
    return jsonResponse(
      {
        snapshot,
        status: row.status,
        notes: row.response_notes,
        respondedAt: row.responded_at,
        expiresAt: row.expires_at,
        deadline: row.decision_deadline,
        expired,
        recipient: row.recipient_email,
      },
      200,
      { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    );
  } catch (error) {
    return jsonResponse(
      {
        message:
          error instanceof Error
            ? error.message
            : "No se pudo consultar la revisión.",
      },
      400,
      { "Cache-Control": "no-store" },
    );
  }
});
