BEGIN;

ALTER TABLE public.technical_client_reviews ADD COLUMN decision_deadline timestamptz;
ALTER TABLE public.technical_client_reviews ADD COLUMN accepted_by_deadline boolean NOT NULL DEFAULT false;
CREATE INDEX technical_reviews_due_idx ON public.technical_client_reviews(decision_deadline)
  WHERE status='pending' AND decision_deadline IS NOT NULL;

-- Anchor the clock to the first recorded dispatch. Older links retain their original terms.
CREATE FUNCTION public.technical_review_deadline_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF OLD.status='pending' AND OLD.decision_deadline <= now() THEN
    NEW := OLD;
    NEW.status := 'approved';
    NEW.accepted_by_deadline := true;
    NEW.responded_at := OLD.decision_deadline;
    NEW.response_notes := 'Aceptación por vencimiento de las 72 horas desde el envío registrado.';
  ELSIF OLD.sent_at IS NULL AND NEW.sent_at IS NOT NULL AND OLD.snapshot->>'acceptAfter72Hours'='true' THEN
    NEW.decision_deadline := NEW.sent_at + interval '72 hours';
    NEW.expires_at := greatest(NEW.expires_at, NEW.decision_deadline + interval '1 hour');
  ELSIF OLD.sent_at IS NOT NULL THEN
    NEW.sent_at := OLD.sent_at;
    NEW.decision_deadline := OLD.decision_deadline;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER technical_review_deadline BEFORE UPDATE ON public.technical_client_reviews
  FOR EACH ROW EXECUTE FUNCTION public.technical_review_deadline_guard();

CREATE FUNCTION public.settle_technical_review_deadlines(p_workspace uuid DEFAULT NULL, p_id uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.technical_client_reviews SET status='approved'
    WHERE status='pending' AND decision_deadline <= now()
      AND (p_workspace IS NULL OR workspace_id=p_workspace) AND (p_id IS NULL OR id=p_id);
$$;
REVOKE ALL ON FUNCTION public.settle_technical_review_deadlines(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_technical_review_deadlines(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_technical_client_review(p_id uuid,p_workspace uuid,p_document uuid,p_version integer,p_token_hash text,p_email text,p_snapshot jsonb,p_expires timestamptz,p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE project public.technical_workspaces%ROWTYPE; actor_role text;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id=p_actor AND active;
  SELECT * INTO project FROM public.technical_workspaces WHERE id=p_workspace FOR UPDATE;
  IF actor_role IS NULL OR (actor_role<>'gerencia_general' AND NOT(actor_role IN ('admin_operaciones','tecnica_higiene') AND project.payload->'core'->>'directorId'=p_actor::text)) THEN RAISE EXCEPTION 'La solicitud de revisión corresponde al director.'; END IF;
  IF project.id IS NULL OR project.payload->>'state'='closed' THEN RAISE EXCEPTION 'El proyecto no está disponible para nuevas revisiones.'; END IF;
  PERFORM public.settle_technical_review_deadlines(p_workspace, NULL);
  IF p_snapshot->>'sourceKind'='activities' THEN
    IF p_document<>project.id OR p_version<>project.revision OR jsonb_array_length(project.payload->'activities')=0 THEN RAISE EXCEPTION 'El PDT cambió. Actualiza para compartir la revisión vigente.'; END IF;
  ELSIF p_snapshot->>'sourceKind'='report' THEN
    IF p_version<>1 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(project.payload->'reports') r WHERE r->>'id'=p_document::text AND r->>'status'='approved') THEN
      RAISE EXCEPTION 'Selecciona un informe aprobado por el director.';
    END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(project.payload->'documents') d WHERE d->>'id'=p_document::text AND (d->>'version')::integer=p_version AND d->>'status'='approved' AND d->>'officialTemplatePending'='false') THEN RAISE EXCEPTION 'Selecciona una versión documental aprobada y con formato recibido.'; END IF;
  IF p_expires<=now() OR p_expires>now()+interval '31 days' OR length(p_token_hash)<>64 THEN RAISE EXCEPTION 'Enlace inválido.'; END IF;
  UPDATE public.technical_client_reviews SET status='revoked',response_notes='Sustituido por un nuevo enlace del mismo documento',responded_at=now() WHERE workspace_id=p_workspace AND document_id=p_document AND document_version=p_version AND status='pending';
  INSERT INTO public.technical_client_reviews(id,workspace_id,document_id,document_version,token_hash,recipient_email,snapshot,expires_at,created_by) VALUES(p_id,p_workspace,p_document,p_version,p_token_hash,p_email,p_snapshot,p_expires,p_actor);
END;
$$;
CREATE OR REPLACE FUNCTION public.respond_technical_client_review(p_id uuid,p_hash text,p_response text,p_notes text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_row public.technical_client_reviews%ROWTYPE;
BEGIN
  IF p_response NOT IN ('approved','rejected') OR length(p_notes)>10000 OR (p_response='rejected' AND length(trim(p_notes))=0) THEN RAISE EXCEPTION 'Completa una respuesta válida y explica el rechazo.'; END IF;
  PERFORM public.settle_technical_review_deadlines(NULL,p_id);
  SELECT * INTO current_row FROM public.technical_client_reviews WHERE id=p_id AND token_hash=p_hash FOR UPDATE;
  IF current_row.id IS NULL OR current_row.status='revoked' OR current_row.expires_at<=now() THEN RAISE EXCEPTION 'El enlace no está disponible o ha caducado.'; END IF;
  IF current_row.status<>'pending' THEN RETURN current_row.status; END IF;
  UPDATE public.technical_client_reviews SET status=p_response,response_notes=p_notes,responded_at=now() WHERE id=p_id;
  RETURN (SELECT status FROM public.technical_client_reviews WHERE id=p_id);
END;
$$;
CREATE OR REPLACE FUNCTION public.guard_technical_client_review_closure() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.payload->>'state'='closed' AND OLD.payload->>'state'<>'closed' THEN PERFORM public.settle_technical_review_deadlines(NEW.id,NULL); END IF;
  IF NEW.payload->>'state'='closed' AND OLD.payload->>'state'<>'closed' AND EXISTS(SELECT 1 FROM public.technical_client_reviews WHERE workspace_id=NEW.id AND status='pending') THEN RAISE EXCEPTION 'Hay una revisión del cliente pendiente, incluso si su enlace caducó. Resuélvela o revócala con justificación antes de cerrar.'; END IF;
  RETURN NEW;
END;
$$;
-- One notice per recipient, assignment and agreed due date, even after unrelated edits.
CREATE FUNCTION public.notify_overdue_technical_visits(p_recipient uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body)
    SELECT DISTINCT recipient.id,w.id,replace(a->>'documentDueDate','-','')::bigint,(a->>'id')::uuid,'visit_document_due',
      CASE WHEN a->>'requiredDocumentType'='weekly_report' THEN 'Reporte semanal pendiente' ELSE 'Soporte pendiente de la visita' END,
      concat(w.payload->'core'->>'title',' · ',a->>'personName',' · Plazo ',a->>'documentDueDate')
    FROM public.technical_workspaces w
    CROSS JOIN LATERAL jsonb_array_elements(w.payload->'assignments') a
    CROSS JOIN LATERAL (VALUES (nullif(a->>'userId','')::uuid),(nullif(w.payload->'core'->>'directorId','')::uuid)) recipient(id)
    WHERE recipient.id IS NOT NULL AND (p_recipient IS NULL OR recipient.id=p_recipient)
      AND w.payload->>'state'<>'closed' AND a->>'status'<>'cancelled'
      AND nullif(a->>'requiredDocumentType','') IS NOT NULL
      AND nullif(a->>'documentDueDate','') < to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM-DD')
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(w.payload->'documents') d
        WHERE (d->>'assignmentId'=a->>'id' OR (d->>'type'='weekly_report' AND d->'coveredAssignmentIds' ? (a->>'id')))
          AND d->>'type'=a->>'requiredDocumentType' AND d->>'status' IN ('submitted','approved') AND jsonb_array_length(d->'attachments')>0)
    ON CONFLICT(workspace_id,workspace_revision,recipient_user_id,kind,subject_id) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.notify_overdue_technical_visits(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.notify_overdue_technical_visits(uuid) TO service_role;

-- Also reconcile on reads, responses and closure on installations without pg_cron.
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
    PERFORM cron.schedule('technical-overdue-visits','5 * * * *','SELECT public.notify_overdue_technical_visits()');
    PERFORM cron.schedule('technical-review-deadlines', '*/5 * * * *', 'SELECT public.settle_technical_review_deadlines()');
  END IF;
END;
$$;
COMMIT;
