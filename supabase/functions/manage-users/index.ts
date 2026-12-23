import { readRequestText } from "../_shared/requestBody.ts";
import { requireAccess, AccessError } from "../_shared/authorization.ts";
import { normalizeRole, ACCESS_REQUEST_LEASE_MS } from "../_shared/accessControl.ts";
import { emailError } from "../_shared/inputConstraints.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";

function isEmailRateLimitError(error: any): boolean {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return (
    error?.status === 429 ||
    code.includes("over_email_send_rate_limit") ||
    message.includes("rate limit") ||
    message.includes("after 60 seconds")
  );
}

Deno.serve(async req => {
  const preflight = handleCorsPreflight(req); if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  let processingRequest: string | null = null;
  let requestToken: string | null = null;
  let selectedRequest: any = null;
  let administrativeClient: any = null;
  try {
    const context = await requireAccess(req, ["gerencia_general"]);
    administrativeClient = context.admin;
    const input = JSON.parse(await readRequestText(req, 2_000_000));
    if (input.action === "list") {
      const { data: records, error } = await context.admin.from("app_user_access").select("*").order("created_at", { ascending: false });
      if (error) throw new Error("No se pudo consultar la lista de accesos.");
      const { data: facilitators, error: facilitatorError } = await context.admin.from("facilitadores").select("id,nombre_completo,tipo_documento,documento_identidad,telefono,email,especialidad,municipio_base,linea_operativa,tarifa_hora,licencia_sst_numero,rut_numero,regimen_tributario,banco_nombre,tipo_cuenta_bancaria,numero_cuenta_bancaria,titular_cuenta,eps_nombre,arl_nombre,afp_nombre,user_id").eq("activo", true).order("nombre_completo");
      if (facilitatorError) throw new Error("No se pudo consultar la vinculación de facilitadores.");
      const facilitatorByUser = new Map<string, { id: string; nombre_completo: string }>();
      for (const fac of facilitators || []) {
        if (fac.user_id) facilitatorByUser.set(fac.user_id, { id: fac.id, nombre_completo: fac.nombre_completo });
      }
      const users: Array<Record<string, unknown>> = [];
      for (const row of records || []) {
        const { data } = await context.admin.auth.admin.getUserById(row.user_id);
        const linked = facilitatorByUser.get(row.user_id);
        users.push({
          ...row,
          email: data?.user?.email || "",
          last_sign_in_at: data?.user?.last_sign_in_at || null,
          invited: !data?.user?.email_confirmed_at,
          facilitator_id: linked?.id || null,
          facilitator_name: linked?.nombre_completo || null,
        });
      }
      const { data: requests, error: requestsError } = await context.admin.from("app_access_requests").select("*").in("state", ["pending", "processing", "error"]).order("created_at");
      if (requestsError) throw new Error("No se pudieron consultar las solicitudes. Comprueba la migración de solicitudes de acceso.");
      return jsonResponse({ users, facilitators, requests });
    }
    if (input.action === "reject_request") {
      const { data, error } = await context.admin.from("app_access_requests").update({ state: "rejected", resolved_by: context.user.id, resolved_at: new Date().toISOString() }).eq("id", input.request_id).in("state", ["pending", "error"]).select("id");
      if (error || !data?.length) throw new AccessError("La solicitud ya fue resuelta o está siendo procesada.", 409);
      return jsonResponse({ status: "REJECTED", message: "Solicitud rechazada. Las cuentas que ya existían conservan sus permisos; puedes revisarlos en la lista de usuarios." });
    }
    if (input.action === "create_facilitator") {
      const fields = input.facilitator || {};
      const format = emailError(String(fields.email || ""), true);
      if (format || !fields.nombre_completo?.trim() || !fields.telefono?.trim() || !fields.especialidad?.trim() || !fields.municipio_base?.trim() || !["LUDICA_VIVENCIAL", "TECNICA_HIGIENE", "MIXTA"].includes(fields.linea_operativa) || !Number.isFinite(fields.tarifa_hora) || fields.tarifa_hora <= 0) throw new AccessError(format || "Completa la ficha con nombre, contacto, especialidad, municipio y tarifa reales.", 400);
      const doc=String(fields.documento_identidad??"").trim();
      if(doc && (doc.length<2 || !/[A-Za-z0-9]/.test(doc)))throw new AccessError("Revisa el documento o déjalo en blanco.",400);
      if (fields.nombre_completo.length > 150 || doc.length > 20 || fields.telefono.length > 50 || fields.especialidad.length > 150 || fields.municipio_base.length > 100 || (fields.licencia_sst_numero || "").length > 80) throw new AccessError("Hay campos que superan la longitud permitida.", 400);
      const cleanStr = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
      const { error } = await context.admin.from("facilitadores").insert({
        nombre_completo: fields.nombre_completo.trim(),
        tipo_documento: cleanStr(fields.tipo_documento, 20) || "CC",
        documento_identidad: doc || null,
        telefono: fields.telefono.trim(),
        email: fields.email.trim(),
        especialidad: fields.especialidad.trim(),
        municipio_base: fields.municipio_base.trim(),
        linea_operativa: fields.linea_operativa,
        tarifa_hora: fields.tarifa_hora,
        licencia_sst_numero: fields.licencia_sst_numero?.trim() || null,
        rut_numero: cleanStr(fields.rut_numero, 40),
        regimen_tributario: cleanStr(fields.regimen_tributario, 60),
        banco_nombre: cleanStr(fields.banco_nombre, 80),
        tipo_cuenta_bancaria: cleanStr(fields.tipo_cuenta_bancaria, 40),
        numero_cuenta_bancaria: cleanStr(fields.numero_cuenta_bancaria, 50),
        titular_cuenta: cleanStr(fields.titular_cuenta, 140),
        eps_nombre: cleanStr(fields.eps_nombre, 80),
        arl_nombre: cleanStr(fields.arl_nombre, 80),
        afp_nombre: cleanStr(fields.afp_nombre, 80),
        activo: true,
      });
      if (error) throw new Error("No se pudo crear la ficha. Comprueba si el correo o el documento ya están registrados.");
      return jsonResponse({ status: "FACILITATOR_CREATED", message: "Ficha creada con sus datos bancarios y legales. Ya puedes vincularla al aprobar la cuenta." });
    }
    if (input.action === "update_facilitator") {
      const facilitatorId = String(input.facilitator_id || "").trim();
      if (!facilitatorId) throw new AccessError("Selecciona una ficha de facilitador válida.", 400);
      const fields = input.facilitator || {};
      const cleanStr = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
      const updatePayload: Record<string, unknown> = {
        tipo_documento: cleanStr(fields.tipo_documento, 20) || "CC",
        telefono: cleanStr(fields.telefono, 50),
        especialidad: cleanStr(fields.especialidad, 150),
        municipio_base: cleanStr(fields.municipio_base, 100),
        licencia_sst_numero: cleanStr(fields.licencia_sst_numero, 80) || null,
        rut_numero: cleanStr(fields.rut_numero, 40),
        regimen_tributario: cleanStr(fields.regimen_tributario, 60),
        banco_nombre: cleanStr(fields.banco_nombre, 80),
        tipo_cuenta_bancaria: cleanStr(fields.tipo_cuenta_bancaria, 40),
        numero_cuenta_bancaria: cleanStr(fields.numero_cuenta_bancaria, 50),
        titular_cuenta: cleanStr(fields.titular_cuenta, 140),
        eps_nombre: cleanStr(fields.eps_nombre, 80),
        arl_nombre: cleanStr(fields.arl_nombre, 80),
        afp_nombre: cleanStr(fields.afp_nombre, 80),
      };
      if (fields.tarifa_hora !== undefined && fields.tarifa_hora !== "") {
        const rate = Number(fields.tarifa_hora);
        if (!Number.isFinite(rate) || rate <= 0) throw new AccessError("La tarifa por hora debe ser un número mayor a cero.", 400);
        updatePayload.tarifa_hora = rate;
      }
      const document = String(fields.new_document ?? "").trim();
      if (document && (document.length<2 || document.length>20 || !/[A-Za-z0-9]/.test(document))) throw new AccessError("Revisa el documento o déjalo en blanco.",400);
      if (document) updatePayload.documento_identidad=document;
      let update=context.admin.from("facilitadores").update(updatePayload).eq("id",facilitatorId);
      if(document) update=update.is("documento_identidad",null);
      const {data:updated,error}=await update.select("id").maybeSingle();
      if(error?.code==="23505")throw new AccessError("El documento ya está registrado.",409);
      if(!error&&!updated)throw new AccessError("La ficha cambió. Actualiza el directorio.",409);
      if (error) throw new Error("No se pudo actualizar la ficha del facilitador.");
      return jsonResponse({ status: "FACILITATOR_UPDATED", message: "Ficha bancaria, tributaria y legal actualizada correctamente." });
    }
    if (input.action === "resend_access_link") {
      const userId = String(input.user_id || "").trim();
      if (!userId) throw new AccessError("Selecciona una cuenta válida.", 400);
      const site = Deno.env.get("APP_SITE_URL") || "";
      if (!/^https:\/\/[^/]+\/?$/.test(site)) throw new AccessError("Configura APP_SITE_URL con el dominio HTTPS de la aplicación antes de enviar enlaces de acceso.", 503);
      const baseSite = site.replace(/\/$/, "");
      const { data: userData, error: userError } = await context.admin.auth.admin.getUserById(userId);
      const email = userData?.user?.email || "";
      if (userError || !email) throw new AccessError("No se encontró el correo de esta cuenta en Supabase Auth.", 404);
      const isConfirmed = Boolean(userData?.user?.email_confirmed_at);
      if (!isConfirmed) {
        const { error: inviteErr } = await context.admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${baseSite}/?establecer=1` });
        if (!inviteErr) {
          return jsonResponse({ status: "LINK_SENT", message: `Se reenvió la invitación de activación a ${email}.` });
        }
        if (isEmailRateLimitError(inviteErr)) {
          throw new AccessError("Ya se envió un correo hace menos de 60 segundos a esta cuenta. Espera un minuto antes de reenviar.", 429);
        }
      }
      const { error: resetError } = await context.admin.auth.resetPasswordForEmail(email, { redirectTo: `${baseSite}/?recuperar=1` });
      if (resetError) {
        if (isEmailRateLimitError(resetError)) {
          throw new AccessError("Ya se envió un correo hace menos de 60 segundos a esta cuenta. Espera un minuto antes de reenviar.", 429);
        }
        throw new Error("No se pudo enviar el enlace de contraseña. Revisa la configuración de correo en Supabase Auth.");
      }
      return jsonResponse({ status: "LINK_SENT", message: `Se envió un enlace para establecer o recuperar la contraseña a ${email}.` });
    }
    if (["approve_request", "recover_request"].includes(input.action)) {
      const { data, error } = await context.admin.from("app_access_requests").select("*").eq("id", input.request_id).maybeSingle();
      if (error || !data || !["pending", "error", "processing"].includes(data.state)) throw new AccessError("La solicitud ya fue resuelta o no está disponible.", 409);
      const leased = data.state === "processing" && data.processing_started_at && Date.now() - Date.parse(data.processing_started_at) < ACCESS_REQUEST_LEASE_MS;
      if (leased) throw new AccessError("Esta solicitud todavía está siendo procesada. Actualiza su estado; si la operación se interrumpe, podrás recuperarla al terminar el plazo de 15 minutos.", 409);
      selectedRequest = data;
      input.email = data.email; input.display_name = data.display_name; input.action = "invite";
    }
    const role = normalizeRole(input.role);
    if (!role) throw new AccessError("Selecciona un perfil válido.", 400);
    if (input.action === "invite") {
      const email = String(input.email || "").trim(); const format = emailError(email, true); if (format) throw new AccessError(format, 400);
      const displayName = String(input.display_name || "").trim();
      if (!displayName || displayName.length > 150) throw new AccessError("El nombre debe tener entre 1 y 150 caracteres.", 400);
      const site = Deno.env.get("APP_SITE_URL") || "";
      if (!/^https:\/\/[^/]+\/?$/.test(site)) throw new AccessError("Configura APP_SITE_URL con el dominio HTTPS de la aplicación y autorízalo en Supabase Auth antes de enviar invitaciones.", 503);
      const redirectTo = `${site.replace(/\/$/, "")}/?establecer=1`;
      if (selectedRequest) {
        requestToken = crypto.randomUUID();
        let claim = context.admin.from("app_access_requests").update({ state: "processing", processing_token: requestToken, processing_started_at: new Date().toISOString(), resolved_by: context.user.id, assigned_role: role, processing_note: null })
          .eq("id", selectedRequest.id).eq("state", selectedRequest.state);
        claim = selectedRequest.processing_token ? claim.eq("processing_token", selectedRequest.processing_token) : claim.is("processing_token", null);
        const { data, error } = await claim.select("id");
        if (error || !data?.length) throw new AccessError("Otra persona está procesando esta solicitud. Actualiza la lista.", 409);
        processingRequest = selectedRequest.id;
      }
      const assertLease = async () => {
        if (!processingRequest) return;
        const { data, error } = await context.admin.from("app_access_requests").select("id").eq("id", processingRequest).eq("processing_token", requestToken).eq("state", "processing").maybeSingle();
        if (error || !data) throw new AccessError("La solicitud cambió durante la operación. Actualiza la lista antes de continuar.", 409);
      };
      const { data: known, error: lookupError } = await context.admin.rpc("find_access_auth_user", { p_email: email });
      if (lookupError) throw new Error("No se pudo comprobar si la cuenta ya existe. Comprueba la migración de recuperación de solicitudes.");
      let userId: string | null = known?.id || null;
      let existingAccess: any = null;
      if (userId) {
        const { data, error } = await context.admin.from("app_user_access").select("role,active").eq("user_id", userId).maybeSingle();
        if (error) throw new Error("No se pudo comprobar el acceso existente.");
        existingAccess = data;
        if (data?.active && data.role !== role) throw new AccessError("La cuenta ya está activa con otro perfil. Cambia sus permisos explícitamente en la lista de usuarios.", 409);
        if (userId === context.user.id && (!data?.active || data.role !== role)) throw new AccessError("No puedes modificar tus propios permisos mediante una solicitud.", 400);
      }
      let facilitator: any = null;
      if (role === "facilitador_externo") {
        const { data, error } = await context.admin.from("facilitadores").select("id,user_id").eq("id", input.facilitator_id).eq("activo", true).maybeSingle();
        if (error || !data || (data.user_id && data.user_id !== userId)) throw new AccessError("Selecciona una ficha activa sin cuenta o vinculada a esta misma persona.", 400);
        facilitator = data;
      }
      let emailRequested = false;
      let rateLimitedButPrepared = false;
      if (!userId) {
        await assertLease();
        const { data, error } = await context.admin.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (error || !data?.user) throw new Error("No se pudo enviar la invitación. Revisa el correo de Supabase; puedes reintentar sin crear otra solicitud.");
        userId = data.user.id; emailRequested = true;
      }
      await assertLease();
      if (processingRequest) {
        const { data, error } = await context.admin.from("app_access_requests").update({ user_id: userId }).eq("id", processingRequest).eq("processing_token", requestToken).select("id");
        if (error || !data?.length) throw new Error("La cuenta existe, pero no se pudo conservar el avance. Usa Reintentar y completar; no se concedieron permisos nuevos.");
      }
      if (!existingAccess) {
        const { error } = await context.admin.from("app_user_access").insert({ user_id: userId, role, active: false, display_name: displayName });
        if (error) throw new Error("No se pudo preparar el acceso. La cuenta permanece sin permisos nuevos; vuelve a comprobar la solicitud antes de reintentar.");
      } else if (!existingAccess.active) {
        const { data, error } = await context.admin.from("app_user_access").update({ role, display_name: displayName }).eq("user_id", userId).eq("active", false).select("user_id");
        if (error || !data?.length) throw new AccessError("El acceso cambió desde otro equipo. Actualiza antes de continuar.", 409);
      }
      if (facilitator && facilitator.user_id !== userId) {
        await assertLease();
        // Prevent unique constraint violation on facilitador_one_account if userId was previously linked to another ficha
        await context.admin.from("facilitadores").update({ user_id: null }).eq("user_id", userId).neq("id", facilitator.id);
        const { data, error } = await context.admin.from("facilitadores").update({ user_id: userId }).eq("id", facilitator.id).eq("activo", true).is("user_id", null).select("id");
        if (error || !data?.length) throw new Error("No se pudo vincular la ficha. El acceso nuevo sigue inactivo; revisa la ficha y reintenta.");
      }
      // Existing accounts receive a password recovery or invite link; if rate-limited because an email was just sent Seconds ago, continue activation.
      if (known && (!existingAccess?.active || !known.email_confirmed)) {
        await assertLease();
        const { error } = await context.admin.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) {
          if (isEmailRateLimitError(error)) {
            rateLimitedButPrepared = true;
          } else {
            throw new Error("La cuenta está preparada, pero no se pudo solicitar el enlace de contraseña. Revisa el correo de Supabase y reintenta.");
          }
        } else {
          emailRequested = true;
        }
      }
      await assertLease();
      if (!existingAccess?.active) {
        const { data, error } = await context.admin.from("app_user_access").update({ active: true }).eq("user_id", userId).eq("role", role).eq("active", false).select("user_id");
        if (error || !data?.length) throw new Error("No se confirmó la activación. Actualiza y completa la solicitud antes de conceder permisos manualmente.");
      }
      await context.admin.auth.admin.updateUserById(userId, { ban_duration: "none" }).catch(() => {});
      const { data: confirmed, error: confirmationError } = await context.admin.from("app_user_access").select("role,active").eq("user_id", userId).maybeSingle();
      if (confirmationError || !confirmed?.active || confirmed.role !== role) throw new AccessError("Los permisos cambiaron durante la aprobación. Actualiza la lista y revisa el acceso antes de completar la solicitud.", 409);
      if (processingRequest) {
        const { data, error } = await context.admin.from("app_access_requests").update({ state: "approved", user_id: userId, assigned_role: role, resolved_at: new Date().toISOString(), processing_note: null, processing_token: null, processing_started_at: null })
          .eq("id", processingRequest).eq("processing_token", requestToken).eq("state", "processing").select("id");
        if (error || !data?.length) throw new Error("El acceso está activo, pero no se pudo cerrar la solicitud. Reintentar y completar verificará la cuenta existente sin volver a invitarla.");
      }
      return jsonResponse({
        status: "APPROVED",
        message: emailRequested
          ? "Acceso aprobado. Se solicitó el envío del enlace de contraseña al correo indicado."
          : rateLimitedButPrepared
            ? "Acceso aprobado y activado. El correo de invitación ya había sido enviado recientemente a esta cuenta."
            : "La cuenta ya estaba habilitada con ese perfil. Solicitud completada sin repetir la invitación.",
      });
    }
    if (input.action === "update") {
      if (input.user_id === context.user.id) throw new AccessError("No puedes modificar tus propios permisos ni desactivar tu cuenta.", 400);
      if (typeof input.active !== "boolean") throw new AccessError("Indica si el acceso debe estar activo.", 400);
      const { data: target, error: targetError } = await context.admin.from("app_user_access").select("user_id,role").eq("user_id", input.user_id).maybeSingle();
      if (targetError || !target) throw new AccessError("La cuenta no está registrada en la aplicación.", 404);
      const hasFacilitatorParam = typeof input.facilitator_id === "string";
      const requestedFacilitatorId = hasFacilitatorParam ? input.facilitator_id.trim() : null;

      const { data: previousLinkedFac } = await context.admin.from("facilitadores").select("id").eq("user_id", input.user_id).maybeSingle();

      if (requestedFacilitatorId) {
        const { data: targetFac, error: facErr } = await context.admin.from("facilitadores").select("id,user_id").eq("id", requestedFacilitatorId).eq("activo", true).maybeSingle();
        if (facErr || !targetFac || (targetFac.user_id && targetFac.user_id !== input.user_id)) {
          throw new AccessError("Selecciona una ficha de facilitador activa que esté libre o ya vinculada a esta cuenta.", 400);
        }
        if (targetFac.user_id !== input.user_id) {
          await context.admin.from("facilitadores").update({ user_id: null }).eq("user_id", input.user_id).neq("id", requestedFacilitatorId);
          const { data: linkedRows, error: linkError } = await context.admin
            .from("facilitadores")
            .update({ user_id: input.user_id })
            .eq("id", requestedFacilitatorId)
            .eq("activo", true)
            .is("user_id", null)
            .select("id");
          if (linkError || !linkedRows?.length) {
            if (previousLinkedFac?.id) {
              await context.admin.from("facilitadores").update({ user_id: input.user_id }).eq("id", previousLinkedFac.id).is("user_id", null);
            }
            throw new Error("No se pudo vincular la ficha de facilitador seleccionada (puede haber sido asignada a otra cuenta).");
          }
        }
      } else if (hasFacilitatorParam && requestedFacilitatorId === "" && role !== "facilitador_externo" && previousLinkedFac?.id) {
        const { error: unlinkError } = await context.admin.from("facilitadores").update({ user_id: null }).eq("user_id", input.user_id);
        if (unlinkError) throw new Error("No se pudo desvincular la ficha de facilitador anterior.");
      }

      if (input.active && role === "facilitador_externo") {
        const { data, error } = await context.admin.from("facilitadores").select("id").eq("user_id", input.user_id).eq("activo", true).maybeSingle();
        if (error || !data) throw new AccessError("Selecciona y vincula primero la ficha de facilitador correspondiente a esta persona.", 400);
      }
      const updatePayload: Record<string, unknown> = { role, active: input.active };
      if (typeof input.display_name === "string" && input.display_name.trim().length >= 1 && input.display_name.trim().length <= 150) {
        updatePayload.display_name = input.display_name.trim();
      }
      const { error } = await context.admin.from("app_user_access").update(updatePayload).eq("user_id", input.user_id);
      if (error) throw new Error(error.message || "No se pudo actualizar el acceso.");
      const { error: banError } = await context.admin.auth.admin.updateUserById(input.user_id, {
        ban_duration: input.active ? "none" : "876000h",
      });
      if (banError) {
        throw new Error(banError.message || "El estado de acceso cambió, pero no se pudo sincronizar el bloqueo de sesión en Auth.");
      }
      return jsonResponse({
        status: "UPDATED",
        message: input.active
          ? "Acceso activado y actualizado. Los permisos del servidor se aplican de inmediato."
          : "Usuario bloqueado / suspendido. Su acceso quedó revocado de inmediato en la aplicación y en Auth.",
      });
    }
    throw new AccessError("Acción no admitida.", 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo administrar el acceso.";
    if (processingRequest && administrativeClient) await administrativeClient.from("app_access_requests").update({ state: "error", processing_note: message }).eq("id", processingRequest).eq("processing_token", requestToken).eq("state", "processing");
    return jsonResponse({ message }, error instanceof AccessError ? error.status : 400);
  }
});
