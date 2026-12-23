import { readRequestText } from "../_shared/requestBody.ts";
import { technicalActivitySection, technicalReportSections } from "../_shared/technicalReportSections.ts";
import { technicalListQuery } from "../_shared/technicalCollections.ts";
import { technicalRecordSections } from "../_shared/technicalRecordData.ts";
import { requireAccess, AccessError } from "../_shared/authorization.ts";
import { corsHeaders, handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import {
  applyTechnicalCommand,
  planningSteps,
  canManageTechnical,
  canManageTechnicalFinance,
  canReviewTechnical,
  projectTechnicalWorkspace,
  validateStandaloneObservation,
} from "../_shared/technicalWorkflow.ts";
import {
  parseTechnicalAttachmentStorageRef,
  technicalReviewToken,
  technicalTokenHash,
  parseTechnicalReviewAccess,
} from "../_shared/technicalClientReview.ts";
import { emailError } from "../_shared/inputConstraints.ts";
import { technicalQuotationSource } from "../_shared/technicalQuotationSource.ts";
import { hasConfirmedQuotationBudget } from "../_shared/quotationBudgetGate.ts";
import { technicalCalendarChangeIds } from "../_shared/technicalScheduling.ts";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalWorkspace,
} from "../_shared/technicalWorkflow.ts";

import { reviewTechnicalSupport } from "../_shared/technicalSupportReview.ts";

Deno.serve(async (req) => {
  const cors = corsHeaders;
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  try {
    if (req.method !== "POST")
      throw new AccessError("Método no permitido.", 405);
    const context = await requireAccess(req, [
      "gerencia_general",
      "admin_operaciones",
      "tecnica_higiene",
      "facilitador_externo",
    ]);
    const { data: fac } = await context.admin
      .from("facilitadores")
      .select("id,nombre_completo,activo")
      .eq("user_id", context.user.id)
      .maybeSingle();
    const actor: TechnicalActor = {
      id: context.user.id,
      name: context.user.email || context.user.id,
      role: context.role as TechnicalActor["role"],
      facilitatorId: fac?.id || null,
    };
    const raw = await readRequestText(req, 2_000_000);
    if (raw.length > 2_000_000)
      throw new AccessError("La solicitud supera el límite admitido.", 413);
    const input = JSON.parse(raw);
    const supportReview = ["review_support", "saved_support_review"].includes(input?.action);
    const requiresReviewSettings = supportReview || (input?.action === "commit" &&
      Array.isArray(input.commands) && input.commands.some((command: TechnicalCommand) =>
        ["review_document", "review_execution"].includes(command?.type)));
    if (requiresReviewSettings && canManageTechnical(actor)) {
      const settings = await context.client.rpc("technical_review_settings");
      if (settings.error) throw new AccessError("No se pudieron consultar los responsables de revisión.", 503);
      actor.reviewSettings = settings.data;
    }
    if (supportReview) return await reviewTechnicalSupport(context, actor, input, req.signal);
    if (
      actor.role === "facilitador_externo" &&
      ![
        "list",
        "get",
        "observations",
        "notifications",
        "read_notification",
      ].includes(input.action) &&
      !fac?.activo
    )
      throw new AccessError(
        "Tu ficha no está activa para nuevas operaciones. Conservas la consulta de tu historial.",
      );
    if(input.action==="active_cells"){
      if(!canManageTechnical(actor)) throw new AccessError("Presencia reservada al equipo técnico.",403);
      const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
      if(!uuid.test(input.workspaceId)||![input.moduleId,input.rowId,input.fieldId].every(id=>id==null||typeof id==="string"&&uuid.test(id)))
        throw new AccessError("Posición no válida.",400);
      const {data,error}=await context.admin.rpc("technical_active_cells",{p_actor:actor.id,p_workspace:input.workspaceId,
        p_module:input.moduleId??null,p_row:input.rowId??null,p_field:input.fieldId??null});
      if(error)throw new AccessError("Presencia no disponible.",503);
      return jsonResponse({cells:data},200,cors);
    }
    if (input.action === "cell_activity") {
      if (!canManageTechnical(actor)) throw new AccessError("Historial reservado al equipo técnico.",403);
      if (![input.workspaceId,input.moduleId,input.rowId,input.fieldId].every(id=>
        typeof id==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)))
        throw new AccessError("Referencia de celda inválida.",400);
      const { data,error }=await context.admin.rpc("technical_cell_activity",{
        p_workspace:input.workspaceId,p_actor:actor.id,p_module:input.moduleId,p_row:input.rowId,p_field:input.fieldId,
      });
      if (error) throw new AccessError("No se pudo consultar la actividad de esta celda.",503);
      return jsonResponse({entries:data},200,cors);
    }
    if (input.action === "module_history") {
      if (!canManageTechnical(actor)) throw new AccessError("Historial reservado al equipo técnico.", 403);
      const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
      const parts = typeof input.entry === "string" ? input.entry.split("/") : [];
      if (!uuid.test(input.workspaceId) || (input.entry !== undefined &&
        (parts.length !== 2 || !/^[1-9]\d{0,17}$/.test(parts[0]) || !uuid.test(parts[1]))))
        throw new AccessError("Referencia de historial inválida.", 400);
      const { data, error } = await context.admin.rpc("technical_module_history", {
        p_workspace: input.workspaceId, p_actor: actor.id, p_revision: parts[0] ?? null, p_module: parts[1] ?? null,
      });
      if (error) throw new AccessError("No se pudo consultar el historial de módulos del servidor.", 503);
      return jsonResponse({ entries: data }, 200, cors);
    }
    if (input.action === "notifications") {
      const { error: overdueError } = await context.admin.rpc("notify_overdue_technical_visits", { p_recipient: actor.id });
      if (overdueError) throw new AccessError("Falta activar los avisos de entregas vencidas.", 503);
      const [rows, unread] = await Promise.all([
        context.admin
          .from("technical_notifications")
          .select(
            "id,workspace_id,quote_id,subject_id,title,body,created_at,read_at,kind",
          )
          .eq("recipient_user_id", actor.id)
          .order("created_at", { ascending: false })
          .limit(50),
        context.admin
          .from("technical_notifications")
          .select("id", { head: true, count: "exact" })
          .eq("recipient_user_id", actor.id)
          .is("read_at", null),
      ]);
      if (rows.error || unread.error)
        throw new AccessError(
          "Los avisos técnicos requieren activar su migración en Supabase.",
          503,
        );
      return jsonResponse(
        { notifications: rows.data || [], unread: unread.count || 0 },
        200,
        cors,
      );
    }
    if (input.action === "read_notification") {
      let query = context.admin
        .from("technical_notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("recipient_user_id", actor.id)
        .is("read_at", null);
      if (input.id) query = query.eq("id", input.id);
      const { error } = await query;
      if (error)
        throw new AccessError(
          "No se pudo actualizar la lectura de los avisos.",
          400,
        );
      return jsonResponse({ saved: true }, 200, cors);
    }
    if (input.action === "directory") {
      if (!canManageTechnical(actor))
        throw new AccessError("Directorio reservado a coordinación.");
      const { data, error } = await context.admin
        .from("app_user_access")
        .select("user_id,display_name,role,active")
        .eq("active", true)
        .in("role", [
          "gerencia_general",
          "admin_operaciones",
          "tecnica_higiene",
        ]);
      if (error)
        throw new AccessError("No se pudo consultar el directorio.", 503);
      const includePaymentProfile = canManageTechnicalFinance(actor);
      const { data: consultants, error: consultantsError } = await context.admin
        .from("facilitadores")
        .select(
          "id,user_id,nombre_completo,activo,linea_operativa,technical_level,tarifa_hora,documento_identidad,licencia_sst_numero,tipo_documento,rut_numero,regimen_tributario,banco_nombre,tipo_cuenta_bancaria,numero_cuenta_bancaria,titular_cuenta,eps_nombre,arl_nombre,afp_nombre",
        )
        .in("linea_operativa", ["TECNICA_HIGIENE", "MIXTA"]);
      if (consultantsError)
        throw new AccessError(
          "No se pudo consultar el directorio técnico.",
          503,
        );
      return jsonResponse(
        {
          people: [
            ...(data || []).map((row) => ({
              id: row.user_id,
              name: row.display_name || row.user_id,
              role: row.role,
              active: true,
            })),
            ...(consultants || []).map((row) => ({
              id: row.id,
              name: row.nombre_completo,
              role: "consultant",
              facilitatorId: row.id,
              userId: row.user_id,
              active: row.activo,
              level: row.technical_level,
              hourlyRate: row.tarifa_hora,
              ...(includePaymentProfile || row.user_id === actor.id
                ? {
                    paymentProfile: {
                      documentType: row.tipo_documento || "CC",
                      documentNumber: row.documento_identidad || "",
                      rutNumber: row.rut_numero || "",
                      taxRegime: row.regimen_tributario || "",
                      sstLicense: row.licencia_sst_numero || "",
                      bankName: row.banco_nombre || "",
                      accountType: row.tipo_cuenta_bancaria || "",
                      accountNumber: row.numero_cuenta_bancaria || "",
                      accountHolder: row.titular_cuenta || "",
                      eps: row.eps_nombre || "",
                      arl: row.arl_nombre || "",
                      afp: row.afp_nombre || "",
                    },
                  }
                : {}),
            })),
          ],
        },
        200,
        cors,
      );
    }
    if (input.action === "consultant") {
      if (!canManageTechnicalFinance(actor))
        throw new AccessError(
          "Solo Dirección y Operaciones administran consultores.",
        );
      if (
        typeof input.active !== "boolean" ||
        typeof input.level !== "string" ||
        input.level.length > 120 ||
        typeof input.reason !== "string" ||
        !input.reason.trim() ||
        input.reason.length > 10000 ||
        (input.hourlyRate !== null &&
          (!(input.hourlyRate >= 0) || !Number.isFinite(input.hourlyRate)))
      )
        throw new AccessError("Revisa nivel, tarifa y motivo.", 400);
      const rawProfile =
        input.paymentProfile && typeof input.paymentProfile === "object"
          ? input.paymentProfile
          : null;
      const cleanProfile = rawProfile
        ? {
            documentType: String(rawProfile.documentType ?? "CC").trim().slice(0, 20),
            documentNumber: String(rawProfile.documentNumber ?? "").trim().slice(0, 40),
            rutNumber: String(rawProfile.rutNumber ?? "").trim().slice(0, 40),
            taxRegime: String(rawProfile.taxRegime ?? "").trim().slice(0, 60),
            sstLicense: String(rawProfile.sstLicense ?? "").trim().slice(0, 80),
            bankName: String(rawProfile.bankName ?? "").trim().slice(0, 80),
            accountType: String(rawProfile.accountType ?? "").trim().slice(0, 40),
            accountNumber: String(rawProfile.accountNumber ?? "").trim().slice(0, 50),
            accountHolder: String(rawProfile.accountHolder ?? "").trim().slice(0, 140),
            eps: String(rawProfile.eps ?? "").trim().slice(0, 80),
            arl: String(rawProfile.arl ?? "").trim().slice(0, 80),
            afp: String(rawProfile.afp ?? "").trim().slice(0, 80),
          }
        : null;
      const { error } = await context.admin.rpc("set_technical_consultant", {
        p_id: input.id,
        p_actor: actor.id,
        p_active: input.active,
        p_level: input.level,
        p_rate: input.hourlyRate,
        p_reason: input.reason,
        p_payment_profile: cleanProfile,
      });
      if (error) throw new AccessError(error.message, 400);
      return jsonResponse({ saved: true }, 200, cors);
    }
    if (["list", "observations", "commercial_entries"].includes(input.action)) {
      const collection =
        input.action === "list"
          ? "projects"
          : input.action === "observations"
            ? "observations"
            : "entries";
      if (collection === "entries" && !canManageTechnical(actor))
        throw new AccessError(
          "La recepción comercial corresponde a coordinación.",
        );
      let query;
      try {
        query = technicalListQuery(collection, input.query || {});
      } catch (error) {
        throw new AccessError(
          error instanceof Error ? error.message : "Consulta no válida.",
          400,
        );
      }
      if (query.cursor?.local)
        throw new AccessError(
          "Actualiza la lista para consultar otra página compartida.",
          400,
        );
      const { data, error } = await context.admin.rpc(
        "query_technical_collection",
        {
          p_actor: actor.id,
          p_collection: collection,
          p_search: query.search,
          p_status: query.status,
          p_kind: query.kind,
          p_limit: query.pageSize,
          p_after: query.cursor?.at || null,
          p_after_id: query.cursor?.id || null,
          p_id: query.id,
        },
      );
      if (error)
        throw new AccessError(
          "No se pudo consultar la lista técnica. Comprueba la conexión y la migración de paginación.",
          503,
        );
      const rows = (data || []).slice(0, query.pageSize),
        last = rows[rows.length - 1];
      if (collection === "entries" && rows.length) {
        const { data: amounts, error: amountError } = await context.admin.from("cotizaciones").select("id,subtotal_operativo").in("id", rows.map((r: {id:string}) => r.id));
        if (amountError) throw new AccessError("No se pudo recuperar el recurso operativo aprobado.", 503);
        const briefs=await context.admin.from("service_briefs").select("quote_id,resource").eq("full_net_handoff",true).in("quote_id",rows.map((r:{id:string})=>r.id));
        if(briefs.error)throw new AccessError("No se pudo consultar el presupuesto autorizado.",503);
        const byId = new Map((amounts || []).map((q: {id:string; subtotal_operativo:number | null}) => [q.id, q.subtotal_operativo]));
        for(const brief of briefs.data??[])byId.set(brief.quote_id,Number(brief.resource));
        for (const r of rows) r.payload.subtotal_operativo = byId.get(r.id) ?? null;
      }
      const records = rows.map((row: any) =>
        collection === "projects"
          ? {
              data: projectTechnicalWorkspace(
                row.payload as TechnicalWorkspace,
                actor,
              ),
              revision: row.revision,
              cloudRevision: row.revision,
              pending: [],
              source: "cloud",
              updatedAt: row.updated_at,
            }
          : collection === "observations"
            ? {
                ...row.payload,
                revision: row.revision,
                cloudRevision: row.revision,
                pending: false,
                source: "cloud",
                updatedAt: row.updated_at,
              }
            : row.payload,
      );
      return jsonResponse(
        {
          records,
          ...(collection === "entries" ? { entries: records } : {}),
          nextCursor:
            (data || []).length > query.pageSize && last
              ? { at: last.updated_at, id: last.id }
              : null,
        },
        200,
        cors,
      );
    }
    if (input.action === "save_observation") {
      validateStandaloneObservation(input.record);
      if (
        !Number.isInteger(input.expectedRevision) ||
        input.expectedRevision < 0
      )
        throw new AccessError("Revisión inválida.", 400);
      const payload = {
        id: input.record.id,
        company: input.record.company,
        issue: input.record.issue,
      };
      const { error } = await context.admin.rpc("save_technical_observation", {
        p_id: payload.id,
        p_actor: actor.id,
        p_expected_revision: input.expectedRevision,
        p_payload: payload,
      });
      if (error) throw new AccessError(error.message, 409);
      const { data: row, error: readError } = await context.admin
        .from("technical_observations")
        .select("payload,revision,author_id,updated_at")
        .eq("id", payload.id)
        .single();
      if (readError || !row)
        throw new AccessError(
          "Se guardó la observación, pero no se pudo recuperar su confirmación. Actualiza antes de reintentar.",
          503,
        );
      return jsonResponse(
        {
          record: {
            ...row.payload,
            revision: row.revision,
            cloudRevision: row.revision,
            source: "cloud",
            pending: false,
            authorId: row.author_id,
            updatedAt: row.updated_at,
          },
        },
        200,
        cors,
      );
    }
    if (input.action === "get") {
      let { data: row, error } = await context.admin
        .from("technical_workspaces")
        .select("payload,revision")
        .eq("id", input.workspaceId)
        .maybeSingle();
      if (!row && input.quoteId && canManageTechnical(actor)) {
        const result = await context.admin
          .from("technical_workspaces")
          .select("payload,revision")
          .eq("payload->core->>quoteId", input.quoteId)
          .maybeSingle();
        row = result.data;
        error = result.error;
      }
      if (error || !row)
        throw new AccessError(
          "No existe una versión compartida para recuperar. Se conserva tu copia local.",
          404,
        );
      return jsonResponse(
        {
          record: {
            data: projectTechnicalWorkspace(
              row.payload as TechnicalWorkspace,
              actor,
            ),
            revision: row.revision,
            cloudRevision: row.revision,
            pending: [],
            source: "cloud",
          },
        },
        200,
        cors,
      );
    }
    if (
      [
        "client_reviews",
        "prepare_client_review",
        "revoke_client_review",
        "record_client_delivery",
        "send_client_review",
      ].includes(input.action)
    ) {
      if (!canManageTechnical(actor))
        throw new AccessError(
          "La comunicación con el cliente corresponde a coordinación.",
        );
      const { data: row, error } = await context.admin
        .from("technical_workspaces")
        .select("payload,revision")
        .eq("id", input.workspaceId)
        .maybeSingle();
      if (error || !row)
        throw new AccessError("No se encontró el proyecto compartido.", 404);
      const workspace = row.payload as TechnicalWorkspace;
      const { error: deadlineError } = await context.admin.rpc("settle_technical_review_deadlines", { p_workspace: workspace.core.id });
      if (deadlineError) throw new AccessError("Actualiza la migración de revisiones del cliente.", 503);
      if (input.action === "client_reviews") {
        const { data, error } = await context.admin
          .from("technical_client_reviews")
          .select(
            "id,document_id,document_version,recipient_email,status,response_notes,responded_at,created_at,expires_at,decision_deadline,accepted_by_deadline,delivery_note,delivery_channel,sent_at,email_provider_id,email_sent_at",
          )
          .eq("workspace_id", input.workspaceId)
          .order("created_at", { ascending: false });
        if (error)
          throw new AccessError(
            "Falta activar la revisión del cliente en Supabase.",
            503,
          );
        return jsonResponse({ reviews: data || [] }, 200, cors);
      }
      if (!canReviewTechnical(actor, workspace))
        throw new AccessError(
          "Esta acción corresponde al director del proyecto.",
        );
      if (input.action === "send_client_review") {
        const { id, token } = parseTechnicalReviewAccess(input.access);
        const { data: review, error } = await context.admin
          .from("technical_client_reviews")
          .select("*")
          .eq("id", id)
          .eq("workspace_id", workspace.core.id)
          .eq("token_hash", await technicalTokenHash(token))
          .maybeSingle();
        if (
          error ||
          !review ||
          review.status !== "pending" ||
          Date.parse(review.expires_at) <= Date.now()
        )
          throw new AccessError(
            "El enlace ya no está disponible para envío.",
            400,
          );
        if (review.email_provider_id)
          return jsonResponse(
            { sent: true, providerId: review.email_provider_id },
            200,
            cors,
          );
        const key = Deno.env.get("RESEND_API_KEY"),
          from = Deno.env.get("RESEND_FROM"),
          site = Deno.env.get("APP_SITE_URL") || "";
        if (!key || !from || !/^https:\/\/[^/]+\/?$/.test(site))
          throw new AccessError(
            "Configura RESEND_API_KEY, RESEND_FROM y APP_SITE_URL HTTPS en el servidor. No se envió ningún correo.",
            503,
          );
        const link = `${site.replace(/\/$/, "")}/#revision-tecnica=${encodeURIComponent(input.access)}`;
        const escape = (value: unknown) =>
          String(value ?? "").replace(
            /[&<>"']/g,
            (char) =>
              ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
              })[char]!,
          );
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: AbortSignal.timeout(20000),
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `technical-review-${review.id}`,
          },
          body: JSON.stringify({
            from,
            to: [review.recipient_email],
            subject: `Revisión documental · ${review.snapshot.title}`,
            html: `<p>Presentamos para revisión <strong>${escape(review.snapshot.title)}</strong>, versión ${escape(review.document_version)}, del proyecto ${escape(review.snapshot.project)}.</p><p><a href="${escape(link)}">Consultar documento y registrar respuesta</a></p><p>Este enlace es privado y caduca el ${escape(new Date(review.expires_at).toLocaleString("es-CO", { timeZone: "America/Bogota" }))}. ${review.snapshot.acceptAfter72Hours ? "Por la condición de revisión indicada, se registrará aceptación por plazo si transcurren 72 horas desde el envío sin respuesta." : "Se requiere respuesta expresa."}</p>`,
          }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.id)
          throw new AccessError(
            "El proveedor no confirmó el envío del correo. Conserva el enlace y revisa la configuración antes de reintentar.",
            502,
          );
        const { error: receiptError } = await context.admin
          .from("technical_client_reviews")
          .update({
            email_provider_id: result.id,
            email_sent_at: new Date().toISOString(),
            delivery_channel: "email",
            sent_at: new Date().toISOString(),
            sent_by: actor.id,
          })
          .eq("id", review.id);
        if (receiptError)
          throw new AccessError(
            "El proveedor confirmó el envío, pero no se pudo guardar su comprobante. Actualiza y revisa el proveedor antes de reintentar.",
            503,
          );
        return jsonResponse({ sent: true, providerId: result.id }, 200, cors);
      }
      if (input.action === "prepare_client_review") {
        const plan = input.sourceKind === "activities" && input.documentId === workspace.core.id && workspace.activities.length > 0;
        const report = input.sourceKind === "report" ? workspace.reports.find(r => r.id === input.documentId && r.status === "approved") : undefined;
        const document = input.sourceKind === "report" ? undefined : workspace.documents.find(
          (item) => item.id === input.documentId,
        );
        if (
          !plan && !report && (!document || document.status !== "approved" || document.officialTemplatePending)
        )
          throw new AccessError(
            "Selecciona un documento aprobado, con formato y archivos recibidos.",
            400,
          );
        if (
          emailError(input.email, true) ||
          !Number.isInteger(input.expiryDays) ||
          input.expiryDays < 1 ||
          input.expiryDays > 30
        )
          throw new AccessError(
            "Revisa el correo del destinatario y la caducidad del enlace (1 a 30 días).",
            400,
          );
        const id = crypto.randomUUID(),
          token = technicalReviewToken(),
          expires = new Date(
            Date.now() + input.expiryDays * 86400000,
          ).toISOString();
        const common = { acceptAfter72Hours: input.acceptAfter72Hours === true, project: workspace.core.title, company: workspace.core.company };
        if (common.acceptAfter72Hours && input.expiryDays < 3) throw new AccessError("La revisión por plazo requiere al menos tres días de acceso.", 400);
        const snapshot = plan ? { ...common, sourceKind: "activities", title: "Gestión de actividades · " + workspace.core.title,
          version: row.revision, template: "GPS-FOR-011", period: workspace.core.startDate + " a " + workspace.core.endDate, summary: workspace.core.scope,
          results: "", commitments: "", sections: [technicalActivitySection(workspace)], attachments: [] } : report ? {
          ...common, sourceKind: "report", title: report.title, version: 1, template: report.cadence === "final" ? "Informe final gerencial" : "GPS-FOR-005", period: report.from + " a " + report.to,
          summary: report.scope, results: report.results, commitments: report.obstacles, attachments: [],
          sections: technicalReportSections(workspace, report),
        } : document ? {
          ...common, sourceKind: "document",
          project: workspace.core.title,
          company: workspace.core.company,
          title: document.title,
          version: document.version,
          period: document.period,
          template: document.templateName,
          summary: document.summary,
          results: document.results,
          commitments: document.commitments,
          sections: document.type === "visit_record" || document.type === "weekly_report"
            ? technicalRecordSections(document.type, document.recordData, document.recordRows, (id) => workspace.activities.find((a) => a.id === id)?.title || "Sin actividad vinculada")
            : [],
          attachments: document.attachments.map((file) => {
            const object = parseTechnicalAttachmentStorageRef(
              file.url,
              workspace.core.id,
              Deno.env.get("SUPABASE_URL") || "",
            );
            return {
              name: file.name,
              url: `storage://${object.bucket}/${object.path}`,
            };
          }),
        } : null;
        if (!snapshot) throw new AccessError("La versión seleccionada no está disponible.", 400);
        const { error } = await context.admin.rpc(
          "create_technical_client_review",
          {
            p_id: id,
            p_workspace: workspace.core.id,
            p_document: input.documentId,
            p_version: snapshot.version,
            p_token_hash: await technicalTokenHash(token),
            p_email: input.email,
            p_snapshot: snapshot,
            p_expires: expires,
            p_actor: actor.id,
          },
        );
        if (error) throw new AccessError(error.message, 400);
        return jsonResponse(
          { access: `${id}.${token}`, expiresAt: expires },
          200,
          { ...cors, "Cache-Control": "no-store" },
        );
      }
      if (
        typeof input.notes !== "string" ||
        !input.notes.trim() ||
        input.notes.length > 10000
      )
        throw new AccessError(
          "Registra el motivo o soporte de la comunicación.",
          400,
        );
      const fields =
        input.action === "revoke_client_review"
          ? {
              status: "revoked",
              response_notes: input.notes,
              responded_at: new Date().toISOString(),
            }
          : {
              delivery_note: input.notes,
              delivery_channel: "manual",
              sent_at: new Date().toISOString(),
              sent_by: actor.id,
            };
      const { data: saved, error: saveError } = await context.admin
        .from("technical_client_reviews")
        .update(fields)
        .eq("id", input.reviewId)
        .eq("workspace_id", input.workspaceId)
        .eq("status", "pending")
        .select("id");
      if (saveError || !saved?.length)
        throw new AccessError(
          "La revisión ya fue resuelta o no está disponible.",
          409,
        );
      return jsonResponse({ saved: true }, 200, cors);
    }
    if (
      input.action !== "commit" ||
      !Array.isArray(input.commands) ||
      input.commands.length < 1 ||
      input.commands.length > 100 ||
      !Number.isInteger(input.expectedRevision) ||
      input.expectedRevision < 0
    )
      throw new AccessError("Operación inválida.", 400);
    const id = String(input.id || "");
    if (!/^[a-f0-9-]{36}$/i.test(id))
      throw new AccessError("Identificador inválido.", 400);
    const { data: row, error: loadError } = await context.admin
      .from("technical_workspaces")
      .select("revision,payload")
      .eq("id", id)
      .maybeSingle();
    if (loadError)
      throw new AccessError(
        "No se pudo cargar el proyecto. Revisa la migración del módulo técnico.",
        503,
      );
    if ((row?.revision || 0) !== input.expectedRevision)
      throw new AccessError(
        "El proyecto cambió en otro dispositivo. Recarga y concilia los cambios antes de sincronizar.",
        409,
      );
    let workspace: TechnicalWorkspace | null = row?.payload || null;
    const commands = (input.commands as TechnicalCommand[]).flatMap(planningSteps);
    for (const command of commands) {
      let quotationPricing: { base: number; ivaPct: number } | undefined;
      if (command.type === "details" && workspace)
        command.core = {
          ...command.core,
          sourceTechnical: workspace.core.sourceTechnical,
        };
      if (
        command.type === "execution" &&
        command.item.outcome !== "cancelled"
      ) {
        const assignment = workspace?.assignments.find(
          (item) => item.id === command.item.assignmentId,
        );
        if (!assignment) throw new AccessError("La asignación no existe.", 400);
        const { data: person } = await context.admin
          .from("facilitadores")
          .select("activo")
          .eq("id", assignment.facilitatorId)
          .eq("activo", true)
          .maybeSingle();
        const { data: support, error } = await context.admin
          .from("validaciones_seguridad_social")
          .select("id,soporte_pago_url")
          .eq("facilitador_id", assignment.facilitatorId)
          .eq("periodo_mes_anio", String(command.item.date).slice(0, 7))
          .eq("verificado_por_operaciones", true)
          .eq("bloqueado_para_servicio", false)
          .maybeSingle();
        if (!person || error || !support?.soporte_pago_url?.trim())
          throw new AccessError(
            "Para compartir una ejecución real, el consultor debe estar activo y tener PILA verificada del período de ejecución. Puedes conservar el reporte local mientras se completa la revisión.",
            400,
          );
      }
      if (command.type === "visits") {
        if (!Array.isArray(command.items) || command.items.length > 100)
          throw new AccessError("Revisa la cantidad de visitas.", 400);
        const ids = [
          ...new Set(command.items.map((item) => item.facilitatorId)),
        ];
        const { data: people, error } = await context.admin
          .from("facilitadores")
          .select("id,user_id,nombre_completo,linea_operativa")
          .in("id", ids)
          .eq("activo", true)
          .in("linea_operativa", ["TECNICA_HIGIENE", "MIXTA"]);
        if (error || people?.length !== ids.length)
          throw new AccessError(
            "Las visitas requieren consultores técnicos activos.",
            400,
          );
        command.items = command.items.map((item) => {
          const person = people!.find(
            (person) => person.id === item.facilitatorId,
          )!;
          return {
            ...item,
            userId: person.user_id || null,
            personName: person.nombre_completo,
          };
        });
      }
      if (command.type === "create" && command.core.origin === "quotation") {
        const { data: quote, error } = await context.admin
          .from("cotizaciones")
          .select(
            "id,estado,canal,linea_operativa,codigo_consecutivo,propuesta_tecnica_payload,duracion_horas,activity_location,requires_financial_review,subtotal_operativo,subtotal_insumos,subtotal_honorarios,costo_transporte,total_propuesta,base_gravable,iva_porcentaje,margen_comercial_porcentaje,valor_margen_comercial,valor_iva,propuesta_economica_payload",
          )
          .eq("id", command.core.quoteId)
          .maybeSingle();
        const budgetQuote = quote?.propuesta_tecnica_payload?.flujo_presupuesto === true;
        const supportedLegacy = quote?.linea_operativa === "TECNICA_HIGIENE" && ["APROBADO_LIDER", "DESPACHADO"].includes(quote.estado);
        const acceptance = budgetQuote && quote ? await context.admin.rpc("quotation_accepted", { p_id: quote.id }) : null;
        if (acceptance?.error) throw new AccessError("No se pudo verificar la aceptación de la cotización.", 503);
        if (
          error ||
          !quote ||
          quote.requires_financial_review ||
          (budgetQuote ? acceptance?.data !== true : !supportedLegacy) ||
          quote.codigo_consecutivo !== command.core.quoteReference
        )
          throw new AccessError(
            "Selecciona una cotización técnica aprobada y sincronizada.",
            400,
          );
        if (budgetQuote && !hasConfirmedQuotationBudget(quote)) {
          throw new AccessError("La matriz de la cotización no coincide con sus totales. Revisa la versión aprobada antes de recibirla en Técnica.", 409);
        }
        if(budgetQuote && !["TECNICA_HIGIENE","MIXTA"].includes(quote.linea_operativa))
          throw new AccessError("Recibe las actividades de Lúdica desde su propia línea.",400);
        const brief=await context.admin.from("service_briefs").select("resource,kind,modality").eq("quote_id",quote.id).eq("full_net_handoff",true).maybeSingle();
        if(brief.error)throw new AccessError("No se pudo consultar el presupuesto de la cotización.",503);
        if (quote.base_gravable != null && quote.iva_porcentaje != null) quotationPricing = { base: Number(quote.base_gravable), ivaPct: Number(quote.iva_porcentaje) };
        command.core = {
          ...command.core,
          ...(brief.data?{kind:brief.data.kind,modality:brief.data.modality||undefined}:{}),
          sourceTechnical: technicalQuotationSource(
            quote.propuesta_tecnica_payload,
            Number(quote.duracion_horas),
            quote.activity_location,
            brief.data ? Number(brief.data.resource) : quote.subtotal_operativo == null ? undefined : Number(quote.subtotal_operativo),
            budgetQuote ? quote.propuesta_economica_payload?.matriz_presupuesto : undefined,
          ),
        };
      }
      if (command.type === "create" || command.type === "details") {
        if (command.core.directorId) {
          const { data: director } = await context.admin
            .from("app_user_access")
            .select("user_id")
            .eq("user_id", command.core.directorId)
            .eq("active", true)
            .in("role", [
              "gerencia_general",
              "admin_operaciones",
              "tecnica_higiene",
            ])
            .maybeSingle();
          if (!director)
            throw new AccessError(
              "El director debe ser una cuenta interna activa.",
              400,
            );
        }
      }
      if (
        command.type === "assignment" &&
        command.item.status !== "cancelled"
      ) {
        const { data: person } = await context.admin
          .from("facilitadores")
          .select("id,user_id,nombre_completo,activo,linea_operativa")
          .eq("id", command.item.facilitatorId)
          .eq("activo", true)
          .maybeSingle();
        if (
          !person ||
          !["TECNICA_HIGIENE", "MIXTA"].includes(person.linea_operativa)
        )
          throw new AccessError("Selecciona un consultor técnico activo.", 400);
        command.item = {
          ...command.item,
          userId: person.user_id || null,
          personName: person.nombre_completo,
        };
      }
      workspace = applyTechnicalCommand(workspace, command, actor);
      if (quotationPricing) workspace.projectData = { ...workspace.projectData, quotationPricing };
    }
    if (!workspace || workspace.core.id !== id)
      throw new AccessError("Proyecto inconsistente.", 400);
    const project = workspace;
    const events = project.assignments
      .filter((item) => item.start && item.end && item.location)
      .map((item) => {
        const activity = project.activities.find(
          (activity) => activity.id === item.activityId,
        )!;
        return {
          id: item.id,
          activity_id: activity.id,
          category: activity.category || "capacitacion",
          title: activity.title,
          description: `Proyecto: ${project.core.title}\n${activity.description}\nEntregables: ${activity.deliverables}\n${item.notes}`,
          company: project.core.company,
          address: item.location!.label || item.location!.municipality,
          activity_location: item.location,
          start_time: item.start,
          end_time: item.end,
          facilitador_id: item.facilitatorId,
          assigned_worker_id: item.userId || "",
          person_name: item.personName,
          arl_name: project.core.arl || null,
          consecutivo_siggy: project.core.quoteReference || null,
          reason: item.reason,
          status: item.status === "cancelled" ? "cancelled" : "pending",
        };
      });
    const changed = technicalCalendarChangeIds(project, commands);
    const { data: revision, error } = await context.admin.rpc(
      "commit_technical_workspace",
      {
        p_id: id,
        p_expected_revision: input.expectedRevision,
        p_actor: actor.id,
        p_payload: project,
        p_actions: commands.map((command: TechnicalCommand) => ({
          type: command.type,
          id:
            "item" in command
              ? command.item.id
              : "id" in command
                ? command.id
                : id,
        })),
        p_events: events.filter((event) => changed.has(event.id)),
      },
    );
    if (error)
      throw new AccessError(
        error.message.includes("CONFLICT")
          ? error.message
          : `No se guardaron proyecto ni agenda: ${error.message}`,
        error.message.includes("CONFLICT") ? 409 : 400,
      );
    return jsonResponse(
      {
        record: {
          data: projectTechnicalWorkspace(project, actor),
          revision,
          cloudRevision: revision,
          pending: [],
          source: "cloud",
        },
      },
      200,
      cors,
    );
  } catch (error) {
    return jsonResponse(
      {
        message:
          error instanceof Error
            ? error.message
            : "No se pudo completar la operación técnica.",
      },
      error instanceof AccessError ? error.status : 400,
      cors,
    );
  }
});
