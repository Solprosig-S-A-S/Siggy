BEGIN;

CREATE TABLE public.quotation_acceptance_links (
  quote_id uuid NOT NULL REFERENCES public.cotizaciones(id),
  recipient_kind text NOT NULL CHECK (recipient_kind IN ('empresa','arl')),
  recipient_email text NOT NULL,
  dispatch_version text NOT NULL,
  technical_pdf_url text,
  economic_pdf_url text,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
  PRIMARY KEY (quote_id,recipient_kind)
);
CREATE TABLE public.quotation_acceptances (
  quote_id uuid NOT NULL REFERENCES public.cotizaciones(id),
  recipient_kind text NOT NULL CHECK (recipient_kind IN ('empresa','arl')),
  method text NOT NULL CHECK (method IN ('interno','enlace')),
  actor_id uuid,
  evidence text,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quote_id,recipient_kind)
);
ALTER TABLE public.quotation_acceptance_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_acceptance_links,public.quotation_acceptances FROM PUBLIC,anon,authenticated;
GRANT SELECT (quote_id,recipient_kind,technical_pdf_url,economic_pdf_url) ON public.quotation_acceptance_links TO service_role;

CREATE FUNCTION public.quotation_accepted(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.cotizaciones q
    WHERE q.id=p_id AND q.estado::text IN ('DESPACHADO','EJECUTADO_AUDITADO')
      AND NOT COALESCE(q.requires_financial_review,true)
      AND EXISTS(SELECT 1 FROM public.quotation_acceptances a WHERE a.quote_id=q.id AND a.recipient_kind='empresa')
      AND (q.canal::text<>'ARL_SURA' OR EXISTS(SELECT 1 FROM public.quotation_acceptances a WHERE a.quote_id=q.id AND a.recipient_kind='arl'))
  )
$$;

CREATE FUNCTION public.quotation_family(p_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE((SELECT v.original_quote_id FROM public.quotation_versions v WHERE v.quote_id=p_id),p_id)
$$;

CREATE FUNCTION public.quotation_available_for_acceptance(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT NOT EXISTS(
    SELECT 1 FROM public.quotation_versions newer
    JOIN public.quotation_versions own ON own.original_quote_id=newer.original_quote_id AND own.quote_id=p_id
    JOIN public.cotizaciones q ON q.id=newer.quote_id
    WHERE (newer.version_number>own.version_number AND (q.estado::text IN ('DESPACHADO','EJECUTADO_AUDITADO')
      OR EXISTS(SELECT 1 FROM public.quotation_acceptance_links l WHERE l.quote_id=q.id)))
      OR (newer.quote_id<>p_id AND public.quotation_accepted(newer.quote_id))
  )
$$;

CREATE FUNCTION public.prepare_quotation_acceptance(p_id uuid,p_updated timestamptz,p_version text,p_links jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.cotizaciones; item jsonb; required integer; documents jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(p_id)::text,2));
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE id=p_id FOR UPDATE;
  IF q.actualizado_en IS DISTINCT FROM p_updated OR q.estado::text NOT IN ('BORRADOR_IA','APROBADO_LIDER')
    OR q.requires_financial_review OR NOT public.quotation_available_for_acceptance(p_id) THEN
    RAISE EXCEPTION 'La propuesta cambió, ya se despachó o existe una versión aceptada.';
  END IF;
  required:=CASE WHEN q.canal::text='ARL_SURA' THEN 2 ELSE 1 END;
  IF jsonb_typeof(p_links) IS DISTINCT FROM 'array' OR jsonb_array_length(p_links)<>required
    OR (SELECT count(DISTINCT x->>'kind') FROM jsonb_array_elements(p_links) x)<>required
    OR (SELECT count(DISTINCT lower(x->>'email')) FROM jsonb_array_elements(p_links) x)<>required
    OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_links) x WHERE x->>'kind'='empresa') THEN
    RAISE EXCEPTION 'Destinatarios de aceptación inválidos.';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_links) LOOP
    INSERT INTO public.quotation_acceptance_links(quote_id,recipient_kind,recipient_email,dispatch_version,token_hash,technical_pdf_url,economic_pdf_url)
      VALUES(p_id,item->>'kind',item->>'email',p_version,item->>'hash',q.pdf_tecnico_url,q.pdf_economico_url)
      ON CONFLICT (quote_id,recipient_kind) DO NOTHING;
    IF NOT EXISTS(SELECT 1 FROM public.quotation_acceptance_links l WHERE l.quote_id=p_id AND l.recipient_kind=item->>'kind'
       AND l.dispatch_version=p_version AND l.token_hash=item->>'hash' AND l.recipient_email=item->>'email') THEN
      RAISE EXCEPTION 'El despacho ya está asociado con otros destinatarios o documentos.';
    END IF;
  END LOOP;
  SELECT jsonb_build_object('technical',l.technical_pdf_url,'economic',l.economic_pdf_url) INTO STRICT documents
    FROM public.quotation_acceptance_links l WHERE l.quote_id=p_id AND l.recipient_kind='empresa';
  RETURN documents;
END;
$$;

CREATE FUNCTION public.protect_quotation_pending_dispatch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE metadata text[]:=ARRAY['estado','actualizado_en','despachado_por','fecha_despacho','dispatch_receipts','pdf_tecnico_url','pdf_economico_url'];
BEGIN
  IF OLD.estado::text IN ('BORRADOR_IA','APROBADO_LIDER') AND EXISTS(SELECT 1 FROM public.quotation_acceptance_links WHERE quote_id=OLD.id)
    AND (to_jsonb(NEW)-metadata) IS DISTINCT FROM (to_jsonb(OLD)-metadata) THEN
    RAISE EXCEPTION 'El despacho está en curso. Reintenta el envío de esta misma versión.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_quotation_pending_dispatch BEFORE UPDATE ON public.cotizaciones
FOR EACH ROW EXECUTE FUNCTION public.protect_quotation_pending_dispatch();

CREATE FUNCTION public.record_quotation_delivery(p_id uuid,p_key text,p_receipt jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.cotizaciones SET dispatch_receipts=COALESCE(dispatch_receipts,'{}'::jsonb)||jsonb_build_object(p_key,p_receipt)
  WHERE id=p_id
$$;

CREATE FUNCTION public.finish_quotation_dispatch(p_id uuid,p_version text,p_actor text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(p_id)::text,2));
  IF NOT public.quotation_available_for_acceptance(p_id) OR NOT EXISTS(
    SELECT 1 FROM public.quotation_acceptance_links WHERE quote_id=p_id AND dispatch_version=p_version
  ) OR EXISTS(
    SELECT 1 FROM public.quotation_acceptance_links l JOIN public.cotizaciones q ON q.id=l.quote_id
    CROSS JOIN LATERAL (SELECT q.dispatch_receipts->(p_id::text||'-'||p_version||'-'||
      CASE WHEN l.recipient_kind='arl' THEN 'SALIDA_1B' WHEN q.canal::text='ARL_SURA' THEN 'SALIDA_1A' ELSE 'INTEGRAL' END) AS receipt) r
    WHERE l.quote_id=p_id AND (COALESCE(r.receipt->>'providerId','')=''
      OR lower(trim(r.receipt->>'recipient')) IS DISTINCT FROM lower(trim(l.recipient_email)))
  ) THEN RAISE EXCEPTION 'La versión de despacho no está disponible.'; END IF;
  UPDATE public.cotizaciones SET estado='DESPACHADO',despachado_por=p_actor,fecha_despacho=now()
    WHERE id=p_id AND estado::text IN ('BORRADOR_IA','APROBADO_LIDER');
  IF FOUND THEN
    UPDATE public.quotation_acceptance_links SET expires_at=now()+interval '7 days'
      WHERE quote_id=p_id AND dispatch_version=p_version;
  END IF;
END;
$$;

CREATE FUNCTION public.save_quotation_acceptance(p_id uuid,p_kind text,p_method text,p_actor uuid,p_evidence text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.cotizaciones; was_accepted boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(p_id)::text,2));
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE id=p_id;
  IF q.estado::text<>'DESPACHADO' OR COALESCE(q.requires_financial_review,true)
     OR NOT COALESCE(q.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}',false)
     OR NOT public.quotation_available_for_acceptance(p_id) THEN
    RAISE EXCEPTION 'Esta versión no está disponible para aceptación.';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('empresa','arl') OR (p_kind='arl' AND q.canal::text<>'ARL_SURA') THEN
    RAISE EXCEPTION 'El destinatario no corresponde a la cotización.';
  END IF;
  was_accepted:=public.quotation_accepted(p_id);
  INSERT INTO public.quotation_acceptances(quote_id,recipient_kind,method,actor_id,evidence)
    VALUES(p_id,p_kind,p_method,p_actor,p_evidence) ON CONFLICT (quote_id,recipient_kind) DO NOTHING;
  IF NOT was_accepted AND public.quotation_accepted(p_id) THEN
    INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body,quote_id)
      SELECT user_id,NULL,NULL,p_id,'commercial_entry','Cotización aceptada para recepción técnica',q.codigo_consecutivo,p_id
      FROM public.app_user_access WHERE active AND role='tecnica_higiene'
      ON CONFLICT (quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL DO NOTHING;
  END IF;
END;
$$;

CREATE FUNCTION public.record_quotation_acceptance(p_code text,p_kind text,p_evidence text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE quote_id uuid;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  IF COALESCE(length(trim(p_evidence)),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Escribe la referencia de la aceptación recibida.'; END IF;
  SELECT q.id INTO STRICT quote_id FROM public.cotizaciones q WHERE q.codigo_consecutivo=p_code;
  PERFORM public.save_quotation_acceptance(quote_id,p_kind,'interno',auth.uid(),trim(p_evidence));
END;
$$;

CREATE FUNCTION public.quotation_link_access(p_hash text,p_accept boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE link public.quotation_acceptance_links; result jsonb;
BEGIN
  SELECT * INTO link FROM public.quotation_acceptance_links WHERE token_hash=p_hash AND expires_at>now();
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(link.quote_id)::text,2));
  IF NOT public.quotation_available_for_acceptance(link.quote_id) THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('code',q.codigo_consecutivo,'version',COALESCE(v.version_number,1),'kind',link.recipient_kind,
    'company',COALESCE(q.propuesta_tecnica_payload->'empresa_usuaria'->>'razon_social',''),
    'accepted',a.accepted_at IS NOT NULL,
    'quoteId',q.id,
    'technical',CASE WHEN link.recipient_kind='empresa' THEN link.technical_pdf_url END,
    'economic',CASE WHEN link.recipient_kind='arl' OR q.canal::text<>'ARL_SURA' THEN link.economic_pdf_url END) INTO result
  FROM public.cotizaciones q LEFT JOIN public.quotation_versions v ON v.quote_id=q.id
  LEFT JOIN public.quotation_acceptances a ON a.quote_id=q.id AND a.recipient_kind=link.recipient_kind
  WHERE q.id=link.quote_id AND q.estado::text='DESPACHADO' AND NOT COALESCE(q.requires_financial_review,true);
  IF p_accept AND result IS NOT NULL THEN
    PERFORM public.save_quotation_acceptance(link.quote_id,link.recipient_kind,'enlace',NULL,NULL);
    result:=jsonb_set(result,'{accepted}','true');
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.quotation_acceptance_history(p_code text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.cotizaciones;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE codigo_consecutivo=p_code;
  RETURN jsonb_build_object('accepted',public.quotation_accepted(q.id),'available',q.estado::text='DESPACHADO' AND NOT COALESCE(q.requires_financial_review,true) AND public.quotation_available_for_acceptance(q.id),
    'responses',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.accepted_at) FROM public.quotation_acceptances a WHERE a.quote_id=q.id),'[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.quotation_accepted(uuid),public.quotation_family(uuid),public.quotation_available_for_acceptance(uuid),
  public.prepare_quotation_acceptance(uuid,timestamptz,text,jsonb),public.save_quotation_acceptance(uuid,text,text,uuid,text),
  public.protect_quotation_pending_dispatch(),public.record_quotation_delivery(uuid,text,jsonb),public.finish_quotation_dispatch(uuid,text,text),public.record_quotation_acceptance(text,text,text),public.quotation_link_access(text,boolean),
  public.quotation_acceptance_history(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.quotation_accepted(uuid),public.prepare_quotation_acceptance(uuid,timestamptz,text,jsonb),public.record_quotation_delivery(uuid,text,jsonb),public.finish_quotation_dispatch(uuid,text,text),
  public.quotation_link_access(text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_quotation_acceptance(text,text,text),public.quotation_acceptance_history(text) TO authenticated;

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
    RETURN QUERY SELECT q.id,0::bigint,jsonb_build_object('id',q.id,'codigo_consecutivo',q.codigo_consecutivo,'estado',q.estado,'aceptacion_confirmada',public.quotation_accepted(q.id),'linea_operativa',q.linea_operativa,'tematica',q.tematica,'nombre_arl',q.nombre_arl,'duracion_horas',q.duracion_horas,'activity_location',q.activity_location,'requires_financial_review',q.requires_financial_review,'propuesta_tecnica_payload',q.propuesta_tecnica_payload,'empresa_nombre',e.nombre_razon_social,'empresa_nit',e.nit,'contacto_email',e.contacto_email),q.creado_en
      FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
      WHERE NOT COALESCE(q.requires_financial_review,true)
      AND CASE WHEN q.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb THEN public.quotation_accepted(q.id)
        ELSE q.linea_operativa::text='TECNICA_HIGIENE' AND q.estado::text IN ('APROBADO_LIDER','DESPACHADO') END
      AND NOT EXISTS(SELECT 1 FROM public.technical_workspaces w WHERE w.payload->'core'->>'quoteId'=q.id::text)
      AND (p_id IS NULL OR q.id=p_id)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',q.codigo_consecutivo,e.nombre_razon_social,q.tematica)))>0)
      AND (p_after IS NULL OR (q.creado_en,q.id)<(p_after,p_after_id))
      ORDER BY q.creado_en DESC,q.id DESC LIMIT p_limit+1;
  ELSE RAISE EXCEPTION 'Colección desconocida.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_quotation_version(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE selected_quote public.cotizaciones%ROWTYPE; latest public.cotizaciones%ROWTYPE;
  original_id uuid; last_id uuid; last_number integer; next_id uuid; next_code text; next_payload jsonb;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Solo Operaciones y Dirección pueden crear una versión.'; END IF;
  SELECT * INTO selected_quote FROM public.cotizaciones q WHERE q.codigo_consecutivo=p_code;
  IF NOT FOUND OR NOT COALESCE(selected_quote.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}',false) THEN
    RAISE EXCEPTION 'Selecciona una cotización con matriz de presupuesto.';
  END IF;
  IF selected_quote.estado::text <> 'DESPACHADO' THEN RAISE EXCEPTION 'La versión de origen debe estar despachada.'; END IF;
  SELECT v.original_quote_id INTO original_id FROM public.quotation_versions v WHERE v.quote_id=selected_quote.id;
  original_id := COALESCE(original_id,selected_quote.id);
  PERFORM pg_advisory_xact_lock(hashtextextended(original_id::text,2));
  INSERT INTO public.quotation_versions(quote_id,original_quote_id,version_number) VALUES (original_id,original_id,1)
    ON CONFLICT (quote_id) DO NOTHING;
  SELECT v.version_number,v.quote_id INTO last_number,last_id
    FROM public.quotation_versions v
    WHERE v.original_quote_id=original_id ORDER BY v.version_number DESC LIMIT 1;
  SELECT * INTO STRICT latest FROM public.cotizaciones q WHERE q.id=last_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.quotation_versions v WHERE v.original_quote_id=original_id AND public.quotation_accepted(v.quote_id)) THEN
    RAISE EXCEPTION 'La cotización ya tiene una versión aceptada.';
  END IF;
  IF latest.estado::text='BORRADOR_IA' THEN RETURN public.open_quotation_version(latest.codigo_consecutivo); END IF;
  IF latest.estado::text<>'DESPACHADO' THEN RAISE EXCEPTION 'La última versión de la propuesta está cerrada.'; END IF;
  next_code := 'COT-'||replace(gen_random_uuid()::text,'-','')||'-V'||(last_number+1)::text;
  next_payload := to_jsonb(latest) || jsonb_build_object(
    'codigo_consecutivo',next_code,'estado','BORRADOR_IA','requires_financial_review',true,
    'facilitador_asignado_id',NULL,'propuesta_economica_payload',
    jsonb_set(COALESCE(latest.propuesta_economica_payload,'{}'::jsonb)-'matriz_generada','{matriz_presupuesto,reviewed}','false'::jsonb,false)
  );
  next_id := public.save_app_quotation(next_payload);
  INSERT INTO public.quotation_versions(quote_id,original_quote_id,version_number) VALUES(next_id,original_id,last_number+1);
  RETURN public.open_quotation_version(next_code);
END;
$$;


CREATE OR REPLACE FUNCTION public.sync_calendar_location_to_quotation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL AND NEW.status<>'cancelled' AND NEW.activity_location IS NOT NULL THEN
    UPDATE public.cotizaciones SET activity_location=NEW.activity_location,
      propuesta_tecnica_payload=jsonb_set(propuesta_tecnica_payload,'{ubicacion_actividad}',NEW.activity_location,true),
      municipio_destino=COALESCE(NEW.activity_location->>'municipality',''),requires_financial_review=true,actualizado_en=now()
      WHERE codigo_consecutivo=NEW.consecutivo_siggy AND activity_location IS DISTINCT FROM NEW.activity_location
        AND NOT (COALESCE(propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb,false)
          AND (estado::text IN ('DESPACHADO','EJECUTADO_AUDITADO')
            OR EXISTS(SELECT 1 FROM public.quotation_acceptance_links l WHERE l.quote_id=cotizaciones.id)));
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
