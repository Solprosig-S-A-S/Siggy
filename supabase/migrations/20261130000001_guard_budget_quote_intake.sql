BEGIN;

CREATE OR REPLACE FUNCTION public.notify_technical_commercial_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE receiver uuid;was_ready boolean:=false;
BEGIN
  IF NEW.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN was_ready:=OLD.estado::text IN ('APROBADO_LIDER','DESPACHADO') AND NOT COALESCE(OLD.requires_financial_review,true);END IF;
  IF NEW.linea_operativa::text='TECNICA_HIGIENE' AND NEW.estado::text IN ('APROBADO_LIDER','DESPACHADO') AND NOT COALESCE(NEW.requires_financial_review,true) AND NOT was_ready THEN
    FOR receiver IN SELECT user_id FROM public.app_user_access WHERE active AND role='tecnica_higiene' LOOP
      INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body,quote_id)
        VALUES(receiver,NULL,NULL,NEW.id,'commercial_entry','Cotización aprobada para recepción técnica',NEW.codigo_consecutivo,NEW.id)
        ON CONFLICT(quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL DO UPDATE SET title=excluded.title,body=excluded.body,created_at=now(),read_at=NULL;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.query_technical_collection(
  p_actor uuid,p_collection text,p_search text DEFAULT '',p_status text DEFAULT '',p_kind text DEFAULT '',
  p_limit integer DEFAULT 25,p_after timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL,p_id uuid DEFAULT NULL
) RETURNS TABLE(id uuid,revision bigint,payload jsonb,updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_role text;person uuid;needle text:=lower(trim(COALESCE(p_search,'')));
BEGIN
  SELECT a.role INTO actor_role FROM public.app_user_access a WHERE a.user_id=p_actor AND a.active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general','admin_operaciones','tecnica_higiene','facilitador_externo') THEN RAISE EXCEPTION 'No tienes acceso activo.'; END IF;
  IF p_limit IS NULL OR p_limit<1 OR p_limit>50 OR length(needle)>160 OR (p_after IS NULL)<>(p_after_id IS NULL) THEN RAISE EXCEPTION 'Consulta o página inválida.'; END IF;
  IF p_collection='projects' THEN
    IF COALESCE(p_status,'') NOT IN ('','planning','active','closed') OR COALESCE(p_kind,'') NOT IN ('','project','single') THEN RAISE EXCEPTION 'Filtro de proyecto inválido.'; END IF;
    SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=p_actor;
    RETURN QUERY SELECT w.id,w.revision,w.payload,w.updated_at FROM public.technical_workspaces w
      WHERE (actor_role<>'facilitador_externo' OR (person IS NOT NULL AND w.payload @> jsonb_build_object('assignments',jsonb_build_array(jsonb_build_object('facilitatorId',person)))))
      AND (p_id IS NULL OR w.id=p_id)
      AND (COALESCE(p_status,'')='' OR w.payload->>'state'=p_status)
      AND (COALESCE(p_kind,'')='' OR w.payload->'core'->>'kind'=p_kind)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',w.payload->'core'->>'title',w.payload->'core'->>'company',w.payload->'core'->>'quoteReference',w.payload->'core'->>'arl',(SELECT string_agg(o->>'reference',' ') FROM jsonb_array_elements(w.payload->'orders') o))))>0)
      AND (p_after IS NULL OR (w.updated_at,w.id)<(p_after,p_after_id))
      ORDER BY w.updated_at DESC,w.id DESC LIMIT p_limit+1;
  ELSIF p_collection='observations' THEN
    IF COALESCE(p_status,'') NOT IN ('','open','in_progress','closed') OR COALESCE(p_kind,'') NOT IN ('','commitment','risk','observation') THEN RAISE EXCEPTION 'Filtro de seguimiento inválido.'; END IF;
    RETURN QUERY SELECT o.id,o.revision,o.payload||jsonb_build_object('authorId',o.author_id),o.updated_at FROM public.technical_observations o
      WHERE (actor_role<>'facilitador_externo' OR o.author_id=p_actor)
      AND (p_id IS NULL OR o.id=p_id)
      AND (COALESCE(p_status,'')='' OR o.payload->'issue'->>'status'=p_status)
      AND (COALESCE(p_kind,'')='' OR o.payload->'issue'->>'type'=p_kind)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',o.payload->>'company',o.payload->'issue'->>'title',o.payload->'issue'->>'owner',o.payload->'issue'->>'description')))>0)
      AND (p_after IS NULL OR (o.updated_at,o.id)<(p_after,p_after_id))
      ORDER BY o.updated_at DESC,o.id DESC LIMIT p_limit+1;
  ELSIF p_collection='entries' THEN
    IF actor_role='facilitador_externo' THEN RAISE EXCEPTION 'La recepción corresponde a coordinación.'; END IF;
    RETURN QUERY SELECT q.id,0::bigint,jsonb_build_object('id',q.id,'codigo_consecutivo',q.codigo_consecutivo,'estado',q.estado,'linea_operativa',q.linea_operativa,'tematica',q.tematica,'nombre_arl',q.nombre_arl,'duracion_horas',q.duracion_horas,'activity_location',q.activity_location,'requires_financial_review',q.requires_financial_review,'propuesta_tecnica_payload',q.propuesta_tecnica_payload,'empresa_nombre',e.nombre_razon_social,'empresa_nit',e.nit,'contacto_email',e.contacto_email),q.creado_en
      FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
      WHERE q.linea_operativa::text='TECNICA_HIGIENE' AND q.estado::text IN ('APROBADO_LIDER','DESPACHADO') AND NOT COALESCE(q.requires_financial_review,true)
      AND NOT COALESCE(q.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb,false)
      AND NOT EXISTS(SELECT 1 FROM public.technical_workspaces w WHERE w.payload->'core'->>'quoteId'=q.id::text)
      AND (p_id IS NULL OR q.id=p_id)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',q.codigo_consecutivo,e.nombre_razon_social,q.tematica)))>0)
      AND (p_after IS NULL OR (q.creado_en,q.id)<(p_after,p_after_id))
      ORDER BY q.creado_en DESC,q.id DESC LIMIT p_limit+1;
  ELSE RAISE EXCEPTION 'Colección desconocida.';
  END IF;
END;
$$;

-- Preserve the sent commercial snapshot across sessions. Delivery receipts
-- and audit status can still update independently of the proposal data.
CREATE FUNCTION public.protect_dispatched_budget_quote() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE mutable_columns text[]:=ARRAY['estado','actualizado_en','despachado_por','fecha_despacho',
  'aprobado_por','fecha_aprobacion','dispatch_receipts','pdf_tecnico_url','pdf_economico_url'];
BEGIN
  IF OLD.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb
    AND OLD.estado::text IN ('DESPACHADO','EJECUTADO_AUDITADO')
    AND (NEW.estado::text NOT IN ('DESPACHADO','EJECUTADO_AUDITADO')
      OR (to_jsonb(NEW)-mutable_columns) IS DISTINCT FROM (to_jsonb(OLD)-mutable_columns)) THEN
    RAISE EXCEPTION 'La cotización despachada ya está cerrada.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_dispatched_budget_quote BEFORE UPDATE ON public.cotizaciones
FOR EACH ROW EXECUTE FUNCTION public.protect_dispatched_budget_quote();

COMMIT;
