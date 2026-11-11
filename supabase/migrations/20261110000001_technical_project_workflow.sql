BEGIN;

-- Operational aggregate, optimistic revision and immutable server-side audit.
-- Only the authenticated Edge gateway can invoke the service-role commit RPC.
CREATE TABLE IF NOT EXISTS public.technical_workspaces (
  id uuid PRIMARY KEY,
  revision bigint NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object' AND payload->>'schemaVersion'='1'),
  updated_by uuid NOT NULL REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS technical_workspace_quote_once ON public.technical_workspaces ((payload->'core'->>'quoteId')) WHERE payload->'core'->>'quoteId' IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.technical_workflow_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.technical_workspaces(id),
  revision bigint NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  actions jsonb NOT NULL,
  previous_payload jsonb,
  payload jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,revision)
);
ALTER TABLE public.technical_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technical_workflow_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_workspaces,public.technical_workflow_audit FROM anon,authenticated;
GRANT ALL ON public.technical_workspaces,public.technical_workflow_audit TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.technical_workflow_audit_id_seq TO service_role;

ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS technical_workspace_id uuid REFERENCES public.technical_workspaces(id);
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS technical_activity_id uuid;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS technical_assignment_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS calendar_technical_assignment_once ON public.calendar_events(technical_assignment_id) WHERE technical_assignment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.commit_technical_workspace(
  p_id uuid,p_expected_revision bigint,p_actor uuid,p_payload jsonb,p_actions jsonb,p_events jsonb
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_revision bigint; new_revision bigint; actor_role text; item jsonb; event_id uuid; previous public.calendar_events%ROWTYPE; old_payload jsonb; doc jsonb; file jsonb; file_parts text[]; target_status public.event_status;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id=p_actor AND active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general','admin_operaciones','tecnica_higiene','facilitador_externo') THEN RAISE EXCEPTION 'La cuenta ya no tiene acceso activo.'; END IF;
  IF (p_payload->'core'->>'id')::uuid IS DISTINCT FROM p_id OR p_payload->>'schemaVersion'<>'1' OR octet_length(p_payload::text)>2500000 THEN RAISE EXCEPTION 'Proyecto inválido.'; END IF;
  -- Serialize creation and updates for the same id, including the first writer.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  SELECT revision,payload INTO current_revision,old_payload FROM public.technical_workspaces WHERE id=p_id FOR UPDATE;
  IF COALESCE(current_revision,0)<>p_expected_revision THEN RAISE EXCEPTION 'CONFLICT: el proyecto cambió en otro dispositivo; recarga y concilia los cambios.'; END IF;
  FOR doc IN SELECT value FROM jsonb_array_elements(p_payload->'documents') LOOP
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(old_payload->'documents','[]'::jsonb)) old_doc WHERE old_doc=doc) THEN CONTINUE; END IF;
    FOR file IN SELECT value FROM jsonb_array_elements(doc->'attachments') LOOP
      file_parts:=regexp_match(file->>'url','^storage://(auditoria-operaciones|documentos-firmados)/(.+)$');
      IF file_parts IS NULL OR split_part(file_parts[2],'/',2)<>'technical' OR split_part(file_parts[2],'/',3)<>p_id::text THEN RAISE EXCEPTION 'El archivo no pertenece al expediente técnico del proyecto.'; END IF;
      IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id=file_parts[1] AND name=file_parts[2]) THEN RAISE EXCEPTION 'Falta subir o sincronizar un archivo del documento.'; END IF;
    END LOOP;
  END LOOP;
  new_revision:=COALESCE(current_revision,0)+1;
  PERFORM set_config('siggy.technical_commit','on',true);
  INSERT INTO public.technical_workspaces(id,revision,payload,updated_by)
    VALUES(p_id,new_revision,p_payload,p_actor)
    ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_by=excluded.updated_by,updated_at=now();
  -- Agenda and project commit in the same transaction. Existing calendar
  -- constraints/PILA/availability triggers also apply; any failure rolls back all.
  FOR item IN SELECT value FROM jsonb_array_elements(p_events) LOOP
    event_id:=(item->>'id')::uuid;
    SELECT * INTO previous FROM public.calendar_events WHERE id=event_id FOR UPDATE;
    IF FOUND AND previous.technical_workspace_id IS DISTINCT FROM p_id THEN RAISE EXCEPTION 'La asignación coincide con otro evento.'; END IF;
    target_status:=CASE WHEN item->>'status'='cancelled' THEN 'cancelled'::public.event_status ELSE COALESCE(previous.status,'pending'::public.event_status) END;
    IF previous.id IS NOT NULL AND ROW(previous.start_time,previous.end_time,previous.facilitador_id,previous.status,previous.activity_location,previous.title,previous.assigned_worker_id,previous.description,previous.category,previous.company_name_snapshot,previous.location_address,previous.cancellation_reason)
      IS NOT DISTINCT FROM ROW((item->>'start_time')::timestamptz,(item->>'end_time')::timestamptz,(item->>'facilitador_id')::uuid,target_status,item->'activity_location',item->>'title',NULLIF(item->>'assigned_worker_id','')::uuid,item->>'description',(item->>'category')::public.activity_category,item->>'company',item->>'address',CASE WHEN target_status='cancelled' THEN item->>'reason' ELSE previous.cancellation_reason END) THEN CONTINUE; END IF;
    IF item->>'status'<>'cancelled' AND (previous.id IS NULL OR ROW(previous.start_time,previous.end_time,previous.facilitador_id) IS DISTINCT FROM ROW((item->>'start_time')::timestamptz,(item->>'end_time')::timestamptz,(item->>'facilitador_id')::uuid)) AND (item->>'start_time')::timestamptz<date_trunc('day',now() AT TIME ZONE 'America/Bogota') AT TIME ZONE 'America/Bogota' THEN
      RAISE EXCEPTION 'No se puede crear o reprogramar una asignación en una fecha pasada.';
    END IF;
    INSERT INTO public.calendar_events(id,title,description,category,company_name_snapshot,location_name,location_address,activity_location,latitude,longitude,start_time,end_time,facilitador_id,assigned_worker_id,assigned_worker_name,status,is_locked_by_admin,technical_workspace_id,technical_activity_id,technical_assignment_id,cancellation_reason,change_reason,created_by,updated_by,updated_at)
      VALUES(event_id,item->>'title',item->>'description',(item->>'category')::public.activity_category,item->>'company',item->>'company',item->>'address',item->'activity_location',(item->'activity_location'->>'latitude')::numeric,(item->'activity_location'->>'longitude')::numeric,(item->>'start_time')::timestamptz,(item->>'end_time')::timestamptz,(item->>'facilitador_id')::uuid,NULLIF(item->>'assigned_worker_id','')::uuid,item->>'person_name',target_status,true,p_id,(item->>'activity_id')::uuid,event_id,CASE WHEN target_status='cancelled' THEN item->>'reason' ELSE previous.cancellation_reason END,item->>'reason',p_actor,p_actor::text,now())
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,category=excluded.category,company_name_snapshot=excluded.company_name_snapshot,location_name=excluded.location_name,location_address=excluded.location_address,activity_location=excluded.activity_location,latitude=excluded.latitude,longitude=excluded.longitude,start_time=excluded.start_time,end_time=excluded.end_time,facilitador_id=excluded.facilitador_id,assigned_worker_id=excluded.assigned_worker_id,assigned_worker_name=excluded.assigned_worker_name,status=excluded.status,cancellation_reason=excluded.cancellation_reason,change_reason=excluded.change_reason,updated_by=excluded.updated_by,updated_at=now();
  END LOOP;
  INSERT INTO public.technical_workflow_audit(workspace_id,revision,actor_id,actions,previous_payload,payload) VALUES(p_id,new_revision,p_actor,p_actions,old_payload,p_payload);
  RETURN new_revision;
END;
$$;
REVOKE ALL ON FUNCTION public.commit_technical_workspace(uuid,bigint,uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_technical_workspace(uuid,bigint,uuid,jsonb,jsonb,jsonb) TO service_role;

-- Direct Web/Flutter calendar movements must update the same assignment and
-- revision. No price, level, budget or accepted hours are copied from calendar.
CREATE OR REPLACE FUNCTION public.sync_technical_calendar_assignment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE project public.technical_workspaces%ROWTYPE; assignment jsonb; activity jsonb; target_person public.facilitadores%ROWTYPE; modified jsonb; actor_id uuid; actor_role text; item_index integer; old_payload jsonb;
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.technical_workspace_id IS NOT NULL THEN RAISE EXCEPTION 'Conserva el historial: cancela la asignación en lugar de eliminarla.'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' AND OLD.technical_workspace_id IS NOT NULL AND ROW(NEW.technical_workspace_id,NEW.technical_assignment_id,NEW.technical_activity_id) IS DISTINCT FROM ROW(OLD.technical_workspace_id,OLD.technical_assignment_id,OLD.technical_activity_id) THEN RAISE EXCEPTION 'No se puede desvincular una asignación del proyecto.'; END IF;
  IF NEW.technical_workspace_id IS NULL THEN RETURN NEW; END IF;
  -- This setting is meaningful only in the service-role transaction above.
  IF auth.role()='service_role' AND current_setting('siggy.technical_commit',true)='on' THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Crea la asignación desde el proyecto técnico.'; END IF;
  actor_id:=auth.uid();actor_role:=public.current_app_role();
  IF actor_role IS NULL THEN RAISE EXCEPTION 'No tienes acceso activo.'; END IF;
  SELECT * INTO project FROM public.technical_workspaces WHERE id=NEW.technical_workspace_id FOR UPDATE;
  IF project.id IS NULL OR project.payload->>'state'='closed' THEN RAISE EXCEPTION 'El proyecto no está disponible o está cerrado.'; END IF;
  IF actor_role='facilitador_externo' THEN
    IF NOT EXISTS(SELECT 1 FROM public.facilitadores WHERE id=NEW.facilitador_id AND user_id=actor_id AND activo) THEN RAISE EXCEPTION 'La ficha del consultor no está activa para actualizar la ejecución.'; END IF;
    IF NEW.assigned_worker_id IS DISTINCT FROM actor_id OR ROW(NEW.start_time,NEW.end_time,NEW.facilitador_id,NEW.activity_location,NEW.title,NEW.description,NEW.assigned_worker_id,NEW.co_workers,NEW.category,NEW.location_address) IS DISTINCT FROM ROW(OLD.start_time,OLD.end_time,OLD.facilitador_id,OLD.activity_location,OLD.title,OLD.description,OLD.assigned_worker_id,OLD.co_workers,OLD.category,OLD.location_address) OR NEW.status='cancelled' THEN RAISE EXCEPTION 'El consultor informa avance; la reprogramación corresponde a coordinación.'; END IF;
    RETURN NEW;
  END IF;
  IF actor_role NOT IN ('gerencia_general','admin_operaciones','tecnica_higiene') THEN RAISE EXCEPTION 'Esta asignación pertenece a la línea técnica.'; END IF;
  SELECT value,ordinality::integer-1 INTO assignment,item_index FROM jsonb_array_elements(project.payload->'assignments') WITH ORDINALITY WHERE value->>'id'=NEW.technical_assignment_id::text;
  IF assignment IS NULL THEN RAISE EXCEPTION 'La asignación no existe en el proyecto.'; END IF;
  SELECT value INTO activity FROM jsonb_array_elements(project.payload->'activities') WHERE value->>'id'=assignment->>'activityId';
  IF ROW(NEW.title,NEW.description,NEW.category,NEW.company_name_snapshot) IS DISTINCT FROM ROW(OLD.title,OLD.description,OLD.category,OLD.company_name_snapshot) THEN RAISE EXCEPTION 'Edita el alcance y los datos de la actividad desde el proyecto técnico.'; END IF;
  IF NEW.facilitador_id IS DISTINCT FROM OLD.facilitador_id THEN RAISE EXCEPTION 'Cambia el consultor y revisa su tarifa desde la asignación del proyecto técnico.'; END IF;
  IF ROW(NEW.start_time,NEW.end_time,NEW.facilitador_id,NEW.activity_location,NEW.status) IS NOT DISTINCT FROM ROW(OLD.start_time,OLD.end_time,OLD.facilitador_id,OLD.activity_location,OLD.status) THEN RETURN NEW; END IF;
  IF NEW.status<>'cancelled' THEN
    IF (NEW.start_time AT TIME ZONE 'America/Bogota')::date<>(NEW.end_time AT TIME ZONE 'America/Bogota')::date OR (NEW.start_time AT TIME ZONE 'America/Bogota')::date<(project.payload->'core'->>'startDate')::date OR (NEW.start_time AT TIME ZONE 'America/Bogota')::date>(project.payload->'core'->>'endDate')::date THEN RAISE EXCEPTION 'La visita debe quedar en una misma fecha y dentro de la vigencia del proyecto.'; END IF;
    IF ROW(NEW.start_time,NEW.end_time) IS DISTINCT FROM ROW(OLD.start_time,OLD.end_time) AND (NEW.start_time AT TIME ZONE 'America/Bogota')::date<(now() AT TIME ZONE 'America/Bogota')::date THEN RAISE EXCEPTION 'No se puede reprogramar una visita en una fecha pasada.'; END IF;
    IF assignment->>'status'='cancelled' OR activity->>'status'='cancelled' THEN RAISE EXCEPTION 'La actividad está cancelada; revisa el proyecto.'; END IF;
    IF to_char(NEW.start_time AT TIME ZONE 'America/Bogota','YYYY-MM')<>activity->>'month' THEN RAISE EXCEPTION 'El nuevo mes requiere replanificar horas y presupuesto desde el proyecto.'; END IF;
    IF EXTRACT(epoch FROM NEW.end_time-NEW.start_time)/3600>(assignment->>'hours')::numeric THEN RAISE EXCEPTION 'La visita supera las horas asignadas. Revisa la planeación.'; END IF;
    SELECT * INTO target_person FROM public.facilitadores WHERE id=NEW.facilitador_id AND activo AND linea_operativa::text IN ('TECNICA_HIGIENE','MIXTA');
    IF target_person.id IS NULL THEN RAISE EXCEPTION 'Selecciona un consultor técnico activo.'; END IF;
    IF NEW.facilitador_id IS DISTINCT FROM OLD.facilitador_id AND EXISTS(SELECT 1 FROM jsonb_array_elements(project.payload->'executions') e WHERE e->>'assignmentId'=assignment->>'id') THEN RAISE EXCEPTION 'La asignación tiene ejecución. Conserva su historia y crea una nueva.'; END IF;
    NEW.assigned_worker_id:=target_person.user_id;NEW.assigned_worker_name:=target_person.nombre_completo;
    assignment:=assignment||jsonb_build_object('facilitatorId',target_person.id,'personName',target_person.nombre_completo,'userId',target_person.user_id);
  ELSE
    IF COALESCE(trim(NEW.cancellation_reason),'')='' THEN RAISE EXCEPTION 'Indica el motivo de la cancelación.'; END IF;
  END IF;
  assignment:=assignment||jsonb_build_object('start',to_char(NEW.start_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'end',to_char(NEW.end_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'location',NEW.activity_location,'status',CASE WHEN NEW.status='cancelled' THEN 'cancelled' ELSE 'planned' END,'reason',CASE WHEN NEW.status='cancelled' THEN NEW.cancellation_reason ELSE COALESCE(NEW.change_reason,'Reprogramación en agenda') END);
  old_payload:=project.payload;modified:=jsonb_set(project.payload,ARRAY['assignments',item_index::text],assignment);
  modified:=jsonb_set(modified,'{history}',(modified->'history')||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'at',now(),'actorId',actor_id,'actor',actor_id::text,'action','calendar_change','itemId',NEW.technical_assignment_id)));
  UPDATE public.technical_workspaces SET revision=revision+1,payload=modified,updated_by=actor_id,updated_at=now() WHERE id=project.id;
  INSERT INTO public.technical_workflow_audit(workspace_id,revision,actor_id,actions,previous_payload,payload) VALUES(project.id,project.revision+1,actor_id,jsonb_build_array(jsonb_build_object('type','calendar_change','id',NEW.id)),old_payload,modified);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_technical_calendar_assignment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sync_technical_calendar_assignment BEFORE INSERT OR UPDATE OR DELETE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.sync_technical_calendar_assignment();
COMMIT;
