BEGIN;
CREATE TABLE public.technical_review_configuration (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  training_reviewer uuid REFERENCES auth.users(id),
  consulting_reviewer uuid REFERENCES auth.users(id),
  billing_reviewer uuid REFERENCES auth.users(id)
);
INSERT INTO public.technical_review_configuration DEFAULT VALUES;
ALTER TABLE public.technical_review_configuration ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_review_configuration FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.technical_review_settings(p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.technical_review_configuration; selected uuid;
BEGIN
  IF auth.uid() IS NULL OR (public.current_app_role() IN ('gerencia_general','admin_operaciones','tecnica_higiene')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;
  IF p_settings IS NOT NULL THEN
    IF public.current_app_role()<>'gerencia_general' THEN RAISE EXCEPTION 'Dirección configura los responsables.'; END IF;
    FOR selected IN SELECT x::uuid FROM jsonb_each_text(p_settings) setting(k,x) WHERE k IN ('training','consulting','billing') AND NULLIF(x,'') IS NOT NULL LOOP
      IF NOT EXISTS(SELECT 1 FROM public.app_user_access WHERE user_id=selected AND active
        AND role IN ('gerencia_general','admin_operaciones','tecnica_higiene')) THEN
        RAISE EXCEPTION 'Selecciona una cuenta activa de SIGGY.';
      END IF;
    END LOOP;
    UPDATE public.technical_review_configuration SET
      training_reviewer=NULLIF(p_settings->>'training','')::uuid,
      consulting_reviewer=NULLIF(p_settings->>'consulting','')::uuid,
      billing_reviewer=NULLIF(p_settings->>'billing','')::uuid WHERE singleton;
  END IF;
  SELECT * INTO r FROM public.technical_review_configuration WHERE singleton;
  RETURN jsonb_build_object('training',r.training_reviewer,'consulting',r.consulting_reviewer,'billing',r.billing_reviewer);
END;
$$;
REVOKE ALL ON FUNCTION public.technical_review_settings(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_review_settings(jsonb) TO authenticated;

CREATE TABLE public.technical_billing_reviews (
  workspace_id uuid NOT NULL REFERENCES public.technical_workspaces(id),
  execution_id uuid NOT NULL,
  evidence_hash text NOT NULL,
  approved_by uuid NOT NULL REFERENCES auth.users(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL,
  PRIMARY KEY(workspace_id,execution_id,evidence_hash)
);
ALTER TABLE public.technical_billing_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_billing_reviews FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.technical_billing_fingerprint(p_payload jsonb,p_execution text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(x, a->'hourlyPay', a->'facilitatorId',
    (SELECT jsonb_agg(d ORDER BY d->>'id') FROM jsonb_array_elements(p_payload->'documents') d
      WHERE d->>'status'='approved' AND (d->>'executionId'=p_execution OR (NULLIF(d->>'executionId','') IS NULL AND
        (d->>'assignmentId'=a->>'id' OR COALESCE(d->'coveredAssignmentIds','[]'::jsonb) ? (a->>'id'))))))::text,'UTF8')),'hex')
  FROM jsonb_array_elements(p_payload->'executions') x
  JOIN LATERAL jsonb_array_elements(p_payload->'assignments') a ON a->>'id'=x->>'assignmentId'
  WHERE x->>'id'=p_execution AND x->>'review'='approved' AND (x->>'recognizedHours')::numeric>0
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'documents') d
      WHERE d->>'status'='approved' AND jsonb_typeof(d->'attachments')='array'
      AND jsonb_array_length(d->'attachments')>0
      AND (d->>'executionId'=p_execution OR (NULLIF(d->>'executionId','') IS NULL AND
        (d->>'assignmentId'=a->>'id' OR COALESCE(d->'coveredAssignmentIds','[]'::jsonb) ? (a->>'id')))))
$$;

CREATE FUNCTION public.technical_billing_review(p_workspace uuid,p_execution uuid,p_approve boolean DEFAULT false,
  p_notes text DEFAULT '',p_expected text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE approver uuid; payload jsonb; fingerprint text; result public.technical_billing_reviews; allowed boolean;
BEGIN
  IF auth.uid() IS NULL OR (public.current_app_role() IN ('gerencia_general','admin_operaciones','tecnica_higiene')) IS NOT TRUE
    THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT billing_reviewer INTO approver FROM public.technical_review_configuration WHERE singleton;
  SELECT w.payload INTO payload FROM public.technical_workspaces w WHERE id=p_workspace FOR UPDATE;
  fingerprint:=public.technical_billing_fingerprint(payload,p_execution::text);
  allowed:=approver IS NOT NULL AND approver=auth.uid();
  IF p_approve THEN
    IF NOT allowed THEN RAISE EXCEPTION 'El visto bueno corresponde al responsable de cobro configurado por Dirección.'; END IF;
    IF fingerprint IS NULL OR fingerprint IS DISTINCT FROM p_expected
      THEN RAISE EXCEPTION 'La ejecución o los soportes cambiaron. Vuelve a revisarlos antes de dar el visto bueno.'; END IF;
    IF COALESCE(length(trim(p_notes)),0) NOT BETWEEN 1 AND 1500 THEN RAISE EXCEPTION 'Registra la referencia de la revisión.'; END IF;
    INSERT INTO public.technical_billing_reviews(workspace_id,execution_id,evidence_hash,approved_by,notes)
      VALUES(p_workspace,p_execution,fingerprint,auth.uid(),trim(p_notes)) ON CONFLICT DO NOTHING;
  END IF;
  SELECT * INTO result FROM public.technical_billing_reviews
    WHERE workspace_id=p_workspace AND execution_id=p_execution AND evidence_hash=fingerprint;
  RETURN jsonb_build_object('required',approver IS NOT NULL,'mayApprove',allowed,'fingerprint',fingerprint,
    'approvedAt',result.approved_at,'approvedBy',result.approved_by,'notes',result.notes);
END;
$$;
REVOKE ALL ON FUNCTION public.technical_billing_fingerprint(jsonb,text),public.technical_billing_review(uuid,uuid,boolean,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_billing_review(uuid,uuid,boolean,text,text) TO authenticated;

CREATE FUNCTION public.technical_billable_reviewed(p_event text,p_execution text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT NOT EXISTS(SELECT 1 FROM public.technical_review_configuration WHERE billing_reviewer IS NOT NULL)
    OR (NULLIF(p_execution,'') IS NULL AND NOT EXISTS(SELECT 1 FROM public.calendar_events WHERE id::text=p_event AND technical_workspace_id IS NOT NULL))
    OR EXISTS(SELECT 1 FROM public.calendar_events e JOIN public.technical_workspaces w ON w.id=e.technical_workspace_id
      JOIN public.technical_billing_reviews r ON r.workspace_id=w.id AND r.execution_id::text=p_execution
      WHERE e.id::text=p_event AND r.evidence_hash=public.technical_billing_fingerprint(w.payload,p_execution)
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(w.payload->'executions') item
        WHERE item->>'id'=p_execution AND item->>'assignmentId'=e.technical_assignment_id::text))
$$;

ALTER FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) RENAME TO calendar_work_items_before_billing_review;
REVOKE ALL ON FUNCTION public.calendar_work_items_before_billing_review(text,uuid,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_calendar_facilitator_work_items(p_period text,p_facilitator uuid DEFAULT NULL,p_claim_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(item ORDER BY ordinal),'[]'::jsonb)
  FROM jsonb_array_elements(public.calendar_work_items_before_billing_review(p_period,p_facilitator,p_claim_id))
    WITH ORDINALITY AS t(item,ordinal)
  WHERE public.technical_billable_reviewed(item->>'event_id',item->>'technical_execution_id')
$$;
CREATE OR REPLACE FUNCTION public.get_my_calendar_work_items(p_period text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.get_calendar_facilitator_work_items(p_period,NULL,NULL) $$;
REVOKE ALL ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text),public.technical_billable_reviewed(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) TO authenticated;

CREATE FUNCTION public.guard_technical_billing_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.estado IN ('BORRADOR','RECHAZADA') OR (TG_OP='UPDATE'
    AND OLD.estado NOT IN ('BORRADOR','DEVUELTA','REQUIERE_DETALLES','RECHAZADA')
    AND NEW.detalles_actividades IS NOT DISTINCT FROM OLD.detalles_actividades) THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.detalles_actividades) item
    WHERE NOT public.technical_billable_reviewed(COALESCE(item->>'event_id',item->>'evento_id'),item->>'technical_execution_id')) THEN
    RAISE EXCEPTION 'Las ejecuciones técnicas incluidas necesitan el visto bueno de cobro.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_technical_billing_review() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_technical_billing_review BEFORE INSERT OR UPDATE ON public.cuentas_cobro_facilitadores
FOR EACH ROW EXECUTE FUNCTION public.guard_technical_billing_review();
CREATE FUNCTION public.technical_activity_reviewer(p_payload jsonb,p_activity text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN activity->>'category'='capacitacion' THEN c.training_reviewer
    WHEN activity->>'reviewTrack'='consulting' THEN c.consulting_reviewer END
  FROM public.technical_review_configuration c
  CROSS JOIN LATERAL jsonb_array_elements(p_payload->'activities') activity
  WHERE activity->>'id'=p_activity AND c.singleton
$$;

CREATE FUNCTION public.notify_assigned_technical_reviewer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE source text; item jsonb; previous jsonb; activity text; assignment text; receiver uuid; name text; old_payload jsonb; refreshed boolean;
BEGIN
  old_payload:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE OLD.payload END;
  name:=COALESCE(NEW.payload->'core'->>'title','Proyecto técnico');
  FOREACH source IN ARRAY ARRAY['executions','documents'] LOOP
    FOR item IN SELECT value FROM jsonb_array_elements(NEW.payload->source) LOOP
      SELECT value INTO previous FROM jsonb_array_elements(old_payload->source) WHERE value->>'id'=item->>'id';
      refreshed:=item IS DISTINCT FROM previous;
      IF source='executions' AND refreshed AND item->>'review'='approved' AND COALESCE((item->>'recognizedHours')::numeric,0)>0 THEN
        SELECT billing_reviewer INTO receiver FROM public.technical_review_configuration WHERE singleton;
        PERFORM public.queue_technical_notification(receiver,NEW.id,NEW.revision,(item->>'id')::uuid,
          'execution_billing_review','Ejecución pendiente de visto bueno para cobro',name,NEW.updated_by);
      END IF;
      IF NOT refreshed OR (source='executions' AND item->>'review' IS DISTINCT FROM 'pending')
        OR (source='documents' AND item->>'status' IS DISTINCT FROM 'submitted') THEN CONTINUE; END IF;
      SELECT value->>'assignmentId' INTO assignment FROM jsonb_array_elements(NEW.payload->'executions')
        WHERE value->>'id'=item->>'executionId';
      SELECT value->>'activityId' INTO activity FROM jsonb_array_elements(NEW.payload->'assignments')
        WHERE value->>'id'=COALESCE(item->>'assignmentId',assignment);
      receiver:=public.technical_activity_reviewer(NEW.payload,COALESCE(activity,item->>'activityId'));
      IF receiver::text IS DISTINCT FROM NEW.payload->'core'->>'directorId' THEN
        PERFORM public.queue_technical_notification(receiver,NEW.id,NEW.revision,(item->>'id')::uuid,
          CASE WHEN source='executions' THEN 'execution_track_review' ELSE 'document_track_review' END,
          CASE WHEN source='executions' THEN 'Ejecución asignada para revisión' ELSE 'Documento asignado para revisión' END,name,NEW.updated_by);
      END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.technical_activity_reviewer(jsonb,text),public.notify_assigned_technical_reviewer() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_assigned_technical_reviewer AFTER INSERT OR UPDATE ON public.technical_workspaces
FOR EACH ROW EXECUTE FUNCTION public.notify_assigned_technical_reviewer();

COMMIT;
