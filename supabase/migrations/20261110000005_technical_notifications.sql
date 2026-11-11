BEGIN;
CREATE TABLE IF NOT EXISTS public.technical_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.technical_workspaces(id),
  workspace_revision bigint NOT NULL,subject_id uuid NOT NULL,kind text NOT NULL,
  title text NOT NULL,body text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz,
  UNIQUE(workspace_id,workspace_revision,recipient_user_id,kind,subject_id)
);
ALTER TABLE public.technical_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_notifications FROM anon,authenticated;
GRANT SELECT ON public.technical_notifications TO authenticated;
GRANT ALL ON public.technical_notifications TO service_role;
CREATE POLICY technical_notifications_own ON public.technical_notifications FOR SELECT TO authenticated
  USING(recipient_user_id=auth.uid() AND public.current_app_role() IS NOT NULL);
CREATE INDEX technical_notifications_unread ON public.technical_notifications(recipient_user_id,read_at,created_at DESC);

CREATE OR REPLACE FUNCTION public.queue_technical_notification(p_recipient uuid,p_workspace uuid,p_revision bigint,p_subject uuid,p_kind text,p_title text,p_body text,p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF p_recipient IS NULL OR p_recipient IS NOT DISTINCT FROM p_actor THEN RETURN; END IF;
  INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body)
    VALUES(p_recipient,p_workspace,p_revision,p_subject,p_kind,p_title,p_body)
    ON CONFLICT(workspace_id,workspace_revision,recipient_user_id,kind,subject_id) DO NOTHING;
END;
$$;
CREATE OR REPLACE FUNCTION public.notify_technical_workspace_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item jsonb;previous_item jsonb;old_payload jsonb;director uuid;recipient uuid;name text;person jsonb;old_person jsonb;
BEGIN
  old_payload:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE OLD.payload END;
  director:=NULLIF(NEW.payload->'core'->>'directorId','')::uuid;name:=NEW.payload->'core'->>'title';
  IF NEW.payload->'core'->>'directorId' IS DISTINCT FROM old_payload->'core'->>'directorId' THEN
    PERFORM public.queue_technical_notification(director,NEW.id,NEW.revision,NEW.id,'project_received','Proyecto técnico recibido',name,NEW.updated_by);
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.payload->'assignments') LOOP
    SELECT value INTO previous_item FROM jsonb_array_elements(COALESCE(old_payload->'assignments','[]'::jsonb)) WHERE value->>'id'=item->>'id';
    IF item IS DISTINCT FROM previous_item THEN
      recipient:=NULLIF(item->>'userId','')::uuid;
      PERFORM public.queue_technical_notification(recipient,NEW.id,NEW.revision,(item->>'id')::uuid,'assignment',CASE WHEN item->>'status'='cancelled' THEN 'Asignación cancelada' WHEN previous_item IS NULL THEN 'Nueva asignación técnica' ELSE 'Asignación técnica actualizada' END,name||' · '||COALESCE(item->>'notes',''),NEW.updated_by);
    END IF;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.payload->'executions') LOOP
    SELECT value INTO previous_item FROM jsonb_array_elements(COALESCE(old_payload->'executions','[]'::jsonb)) WHERE value->>'id'=item->>'id';
    IF item IS DISTINCT FROM previous_item THEN
      IF item->>'review'='pending' THEN PERFORM public.queue_technical_notification(director,NEW.id,NEW.revision,(item->>'id')::uuid,'execution_submitted','Ejecución pendiente de revisión',name,NEW.updated_by);
      ELSE PERFORM public.queue_technical_notification((item->>'authorId')::uuid,NEW.id,NEW.revision,(item->>'id')::uuid,'execution_reviewed','Ejecución revisada por dirección del proyecto',name,NEW.updated_by);END IF;
    END IF;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.payload->'documents') LOOP
    SELECT value INTO previous_item FROM jsonb_array_elements(COALESCE(old_payload->'documents','[]'::jsonb)) WHERE value->>'id'=item->>'id';
    IF item IS DISTINCT FROM previous_item THEN
      IF item->>'status'='submitted' THEN PERFORM public.queue_technical_notification(director,NEW.id,NEW.revision,(item->>'id')::uuid,'document_submitted','Documento presentado para revisión',name||' · '||(item->>'title'),NEW.updated_by);
      ELSIF item->>'status' IN ('approved','returned') THEN PERFORM public.queue_technical_notification((item->>'authorId')::uuid,NEW.id,NEW.revision,(item->>'id')::uuid,'document_reviewed','Revisión documental disponible',name||' · '||(item->>'title'),NEW.updated_by);END IF;
    END IF;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.payload->'issues') LOOP
    SELECT value INTO previous_item FROM jsonb_array_elements(COALESCE(old_payload->'issues','[]'::jsonb)) WHERE value->>'id'=item->>'id';
    IF item IS DISTINCT FROM previous_item AND item->>'severity'='high' AND item->>'status'<>'closed' THEN PERFORM public.queue_technical_notification(director,NEW.id,NEW.revision,(item->>'id')::uuid,'priority_issue','Seguimiento técnico prioritario',name||' · '||(item->>'title'),NEW.updated_by);END IF;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.payload->'reports') LOOP
    SELECT value INTO previous_item FROM jsonb_array_elements(COALESCE(old_payload->'reports','[]'::jsonb)) WHERE value->>'id'=item->>'id';
    FOR person IN SELECT value FROM jsonb_array_elements(item->'contributors') LOOP
      SELECT value INTO old_person FROM jsonb_array_elements(COALESCE(previous_item->'contributors','[]'::jsonb)) WHERE value->>'facilitatorId'=person->>'facilitatorId';
      SELECT user_id INTO recipient FROM public.facilitadores WHERE id=(person->>'facilitatorId')::uuid;
      IF old_person IS NULL THEN PERFORM public.queue_technical_notification(recipient,NEW.id,NEW.revision,(item->>'id')::uuid,'report_requested','Aporte de informe solicitado',name||' · '||(item->>'title'),NEW.updated_by);END IF;
      IF person IS DISTINCT FROM old_person AND person->>'submitted'='true' THEN PERFORM public.queue_technical_notification(director,NEW.id,NEW.revision,(item->>'id')::uuid,'report_contribution','Aporte presentado para informe',name||' · '||(item->>'title'),NEW.updated_by);END IF;
      IF item->>'status'='approved' AND previous_item->>'status' IS DISTINCT FROM 'approved' THEN PERFORM public.queue_technical_notification(recipient,NEW.id,NEW.revision,(item->>'id')::uuid,'report_reviewed','Informe revisado por dirección del proyecto',name||' · '||(item->>'title'),NEW.updated_by);END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_technical_workspace_changes AFTER INSERT OR UPDATE ON public.technical_workspaces FOR EACH ROW EXECUTE FUNCTION public.notify_technical_workspace_changes();
CREATE OR REPLACE FUNCTION public.notify_technical_client_response() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE project public.technical_workspaces%ROWTYPE;
BEGIN
  IF OLD.status='pending' AND NEW.status IN ('approved','rejected') THEN
    SELECT * INTO project FROM public.technical_workspaces WHERE id=NEW.workspace_id;
    PERFORM public.queue_technical_notification(NULLIF(project.payload->'core'->>'directorId','')::uuid,project.id,project.revision,NEW.id,'client_response','Respuesta documental recibida',NEW.snapshot->>'title',NULL);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_technical_client_response AFTER UPDATE ON public.technical_client_reviews FOR EACH ROW EXECUTE FUNCTION public.notify_technical_client_response();
REVOKE ALL ON FUNCTION public.queue_technical_notification(uuid,uuid,bigint,uuid,text,text,text,uuid),public.notify_technical_workspace_changes(),public.notify_technical_client_response() FROM PUBLIC,anon,authenticated;
COMMIT;
