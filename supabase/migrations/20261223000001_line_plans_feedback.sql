BEGIN;
CREATE OR REPLACE FUNCTION public.enqueue_accepted_quotation(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.cotizaciones; company text; card jsonb;
BEGIN
  SELECT * INTO q FROM public.cotizaciones WHERE id=p_id;
  IF NOT FOUND OR NOT public.quotation_accepted(p_id) THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM public.calendar_events e LEFT JOIN public.technical_workspaces w ON w.id=e.technical_workspace_id
    WHERE e.status::text<>'cancelled' AND (e.consecutivo_siggy=q.codigo_consecutivo OR w.payload->'core'->>'quoteId'=q.id::text))
    THEN RETURN; END IF;
  SELECT nombre_razon_social INTO company FROM public.empresas WHERE id=q.empresa_id;
  card:=jsonb_build_object(
    'id','backlog-'||q.codigo_consecutivo,'quoteId',q.id,
    'consecutivo_siggy',q.codigo_consecutivo,
    'title',COALESCE(NULLIF(q.propuesta_tecnica_payload->>'titulo',''),
      NULLIF(q.propuesta_tecnica_payload->'ficha_metodologica'->>'titulo_intervencion',''),q.tematica,''),
    'company',COALESCE(company,''),'category',CASE WHEN q.linea_operativa::text='LUDICA_VIVENCIAL' THEN 'ludica_arl' ELSE 'capacitacion' END,
    'address',COALESCE(q.activity_location->>'label',q.municipio_destino,''),
    'activity_location',q.activity_location,
    'durationMinutes',public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload),
    'arl',COALESCE(q.nombre_arl,''),'materials',COALESCE(q.propuesta_tecnica_payload->>'metodologia',
      q.propuesta_tecnica_payload->'ficha_metodologica'->>'metodologia_vivencial_detalle',''),
    'technicalPlanning',q.linea_operativa::text<>'LUDICA_VIVENCIAL','estado_orden','PENDIENTE_AGENDAMIENTO','created_at',now());
  INSERT INTO public.activity_scheduling_requests(quote_code,payload,state)
    VALUES(q.codigo_consecutivo,card,'pending') ON CONFLICT(quote_code) DO NOTHING;
END;
$$;
CREATE OR REPLACE FUNCTION public.save_quotation_acceptance(p_id uuid,p_kind text,p_method text,p_actor uuid,p_evidence text) RETURNS void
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
  IF q.linea_operativa::text<>'LUDICA_VIVENCIAL' AND NOT was_accepted AND public.quotation_accepted(p_id) THEN
    INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body,quote_id)
      SELECT user_id,NULL,NULL,p_id,'commercial_entry','Cotización aceptada para recepción técnica',q.codigo_consecutivo,p_id
      FROM public.app_user_access WHERE active AND role='tecnica_higiene'
      ON CONFLICT (quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL DO NOTHING;
  END IF;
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
    RETURN QUERY SELECT q.id,0::bigint,jsonb_build_object('id',q.id,'codigo_consecutivo',q.codigo_consecutivo,'estado',q.estado,'aceptacion_confirmada',public.quotation_accepted(q.id),'linea_operativa',q.linea_operativa,'tematica',q.tematica,'nombre_arl',q.nombre_arl,'duracion_horas',q.duracion_horas,'activity_location',q.activity_location,'requires_financial_review',q.requires_financial_review,'propuesta_tecnica_payload',q.propuesta_tecnica_payload,'empresa_nombre',e.nombre_razon_social,'empresa_nit',e.nit,'contacto_email',e.contacto_email),q.creado_en
      FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
      WHERE NOT COALESCE(q.requires_financial_review,true)
      AND q.linea_operativa::text<>'LUDICA_VIVENCIAL' AND CASE WHEN q.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb THEN public.quotation_accepted(q.id)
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

UPDATE public.activity_scheduling_requests r SET payload=r.payload||'{"technicalPlanning":false,"category":"ludica_arl"}'::jsonb,updated_at=now()
FROM public.cotizaciones q WHERE q.linea_operativa::text='LUDICA_VIVENCIAL' AND r.quote_code=q.codigo_consecutivo
 AND r.state='pending' AND r.payload->>'quoteId'=q.id::text AND r.payload->'technicalPlanning'='true'
 AND NOT EXISTS(SELECT FROM public.technical_workspaces w WHERE w.payload#>>'{core,quoteId}'=q.id::text);

CREATE FUNCTION public.check_project_line() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.payload#>>'{core,quoteId}' IS NOT DISTINCT FROM OLD.payload#>>'{core,quoteId}' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT FROM public.cotizaciones q WHERE q.id::text=NEW.payload#>>'{core,quoteId}' AND q.linea_operativa::text='LUDICA_VIVENCIAL')
 THEN RAISE EXCEPTION 'Esta cotización se gestiona desde Lúdica.'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_project_line() FROM public,anon,authenticated;
CREATE TRIGGER check_project_line BEFORE INSERT OR UPDATE OF payload ON public.technical_workspaces FOR EACH ROW EXECUTE FUNCTION public.check_project_line();

CREATE FUNCTION public.register_operational_facilitator(p_person jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f public.facilitadores; new_id uuid; period text:=to_char(now() at time zone 'America/Bogota','YYYY-MM');
BEGIN
 IF NOT coalesce(public.current_app_role() IN ('admin_operaciones','gerencia_general'),false) THEN RAISE EXCEPTION 'Acceso restringido.'; END IF;
 SELECT * INTO f FROM jsonb_populate_record(null::public.facilitadores,p_person - 'id' - 'user_id');
 IF coalesce(length(trim(f.nombre_completo)),0)<2 OR coalesce(length(trim(f.documento_identidad)),0)<2
 OR coalesce(trim(f.especialidad),'')='' OR f.linea_operativa IS NULL OR coalesce(trim(f.municipio_base),'')=''
 OR coalesce(trim(f.telefono),'')='' OR coalesce(trim(f.email),'') !~ '^[^ @]+@[^ @]+[.][^ @]+$'
 OR coalesce(f.tarifa_hora,0)<=0 OR jsonb_typeof(p_person->'tarifa_hora') IS DISTINCT FROM 'number'
 THEN RAISE EXCEPTION 'Revisa el documento, nombre, contacto, línea, municipio, especialidad y tarifa.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('siggy-register-facilitator'));
 IF EXISTS(SELECT FROM public.facilitadores a WHERE lower(trim(a.email))=lower(trim(f.email))
 OR regexp_replace(upper(a.documento_identidad),'[[:space:].-]','','g')=regexp_replace(upper(f.documento_identidad),'[[:space:].-]','','g'))
 THEN RAISE EXCEPTION 'Ya hay una ficha con ese correo o documento. Revisa el directorio.'; END IF;
 INSERT INTO public.facilitadores(nombre_completo,documento_identidad,especialidad,linea_operativa,municipio_base,telefono,email,tarifa_hora,licencia_sst_numero,eps_nombre,arl_nombre)
 VALUES(trim(f.nombre_completo),trim(f.documento_identidad),trim(f.especialidad),f.linea_operativa,trim(f.municipio_base),trim(f.telefono),lower(trim(f.email)),f.tarifa_hora,nullif(trim(f.licencia_sst_numero),''),coalesce(p_person->>'eps_afiliada',''),coalesce(p_person->>'arl_afiliada','')) RETURNING id INTO new_id;
 IF coalesce(trim(p_person->>'numero_planilla_pila'),'')<>'' THEN
 INSERT INTO public.validaciones_seguridad_social(facilitador_id,periodo_mes_anio,numero_planilla_pila,eps_afiliada,arl_afiliada,soporte_pago_url,verificado_por_operaciones,bloqueado_para_servicio)
 VALUES(new_id,period,trim(p_person->>'numero_planilla_pila'),p_person->>'eps_afiliada',p_person->>'arl_afiliada','',false,true);
 END IF;
 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.register_operational_facilitator(jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.register_operational_facilitator(jsonb) TO authenticated;

-- Each revision belongs to the accepted quote. Never update the quote or post invoices here.
CREATE TABLE public.line_plan_versions(
 quote_id uuid NOT NULL REFERENCES public.cotizaciones(id), revision integer NOT NULL CHECK(revision>0),
 items jsonb NOT NULL, author uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(quote_id,revision));
ALTER TABLE public.line_plan_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.line_plan_versions FROM public,anon,authenticated;

CREATE FUNCTION public.line_plan_list(p_line text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_line NOT IN ('LUDICA_VIVENCIAL','TECNICA_HIGIENE') OR NOT coalesce(public.app_can_use_line(p_line),false) THEN RAISE EXCEPTION 'Línea no autorizada.'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
 'id',q.id,'code',q.codigo_consecutivo,'title',q.tematica,'company',e.nombre_razon_social,
 'budget',q.subtotal_operativo,'fees',q.subtotal_honorarios,'travel',q.costo_transporte,'supplies',q.subtotal_insumos,
 'minutes',public.service_team_minutes(m.matrix),'duration',public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload),
 'provider',CASE WHEN q.canal::text='ARL_SURA' THEN q.nombre_arl END,
 'coverage',CASE WHEN q.canal::text='ARL_SURA' AND trim(q.nombre_arl)=m.matrix#>>'{coverage,provider}' THEN
 jsonb_build_object('transport',m.matrix#>'{coverage,transport}','lodging',m.matrix#>'{coverage,lodging}') END,
 'resources',(SELECT jsonb_agg(jsonb_build_object('kind',r->>'kind','label',r->>'description','category',r->>'category',
 'quantity',r->'quantity','cost',r->'unitCost','rate',r#>'{staff,hourlyRate}','minutes',r#>'{staff,minutes}'))
 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m.matrix->'rows')='array' AND m.matrix->'reviewed'='true' THEN m.matrix->'rows' ELSE '[]'::jsonb END) r),
 'revision',coalesce(v.revision,0),'items',v.items) ORDER BY q.creado_en DESC),'[]')
 FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
 CROSS JOIN LATERAL (SELECT q.propuesta_economica_payload->'matriz_presupuesto' matrix) m
 LEFT JOIN LATERAL (SELECT revision,items FROM public.line_plan_versions WHERE quote_id=q.id ORDER BY revision DESC LIMIT 1) v ON true
 WHERE (q.linea_operativa::text=p_line OR (p_line='TECNICA_HIGIENE' AND q.linea_operativa::text='MIXTA'))
 AND public.quotation_accepted(q.id));
END $$;

CREATE FUNCTION public.save_line_plan(p_id uuid,p_revision integer,p_items jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.cotizaciones; item jsonb; k text; last_rev integer;
BEGIN
 SELECT * INTO q FROM public.cotizaciones WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT coalesce(public.app_can_use_line(CASE WHEN q.linea_operativa::text='MIXTA' THEN 'TECNICA_HIGIENE' ELSE q.linea_operativa::text END),false)
 OR NOT public.quotation_accepted(q.id) THEN RAISE EXCEPTION 'Se requiere una cotización aceptada de tu línea.'; END IF;
 SELECT coalesce(max(revision),0) INTO last_rev FROM public.line_plan_versions WHERE quote_id=p_id;
 IF last_rev IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Hay otra versión guardada. Copia tus cambios antes de actualizar.'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR octet_length(p_items::text)>1000000 THEN RAISE EXCEPTION 'Plan inválido o demasiado extenso.'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(item)<>'object' OR coalesce(item->>'kind','') NOT IN ('personal','transporte','hospedaje','otro','material')
   OR coalesce(length(trim(item->>'label')),0) NOT BETWEEN 1 AND 250 OR jsonb_typeof(item->'label')<>'string'
   OR jsonb_typeof(item->'reference') IS DISTINCT FROM 'string' OR length(item->>'reference')>240
   OR jsonb_typeof(item->'person') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'settled') IS DISTINCT FROM 'boolean'
   THEN RAISE EXCEPTION 'Completa la descripción y revisa cada recurso.'; END IF;
  FOREACH k IN ARRAY ARRAY['quantity','cost','paid','recognized','returned'] LOOP
   IF jsonb_typeof(item->k) IS DISTINCT FROM 'number' OR (item->>k)::numeric NOT BETWEEN 0 AND 9999999999
    OR (item->>k)::numeric<>round((item->>k)::numeric,CASE WHEN k='quantity' THEN 4 ELSE 2 END)
   THEN RAISE EXCEPTION 'Revisa cantidades y valores.'; END IF;
  END LOOP;
  IF (item->>'quantity')::numeric<=0 OR (item->>'quantity')::numeric*(item->>'cost')::numeric>9999999999
   OR (item->>'returned')::numeric>least((item->>'recognized')::numeric,(item->>'paid')::numeric)
   OR ((item->>'recognized')::numeric>0 AND (q.canal::text<>'ARL_SURA' OR item->>'kind' NOT IN ('transporte','hospedaje')))
   OR ((item->'settled'='true' OR (item->>'returned')::numeric>0) AND (trim(item->>'reference')='' OR (item->>'paid')::numeric<=0))
   THEN RAISE EXCEPTION 'Revisa cantidad, pago, devolución y soporte de legalización.'; END IF;
  IF item->>'person'<>'' AND NOT EXISTS(SELECT FROM public.facilitadores f WHERE f.id::text=item->>'person' AND f.activo) THEN RAISE EXCEPTION 'Selecciona un facilitador activo.'; END IF;
 END LOOP;
 INSERT INTO public.line_plan_versions VALUES(p_id,last_rev+1,p_items,auth.uid(),now());
 IF q.linea_operativa::text='LUDICA_VIVENCIAL' THEN
  UPDATE public.activity_scheduling_requests SET payload=payload||jsonb_build_object('plannedPeople',
    (SELECT coalesce(jsonb_agg(r->>'person' ORDER BY ord),'[]') FROM jsonb_array_elements(p_items) WITH ORDINALITY t(r,ord)
    WHERE r->>'kind'='personal' AND r->>'person'<>'')), updated_at=now()
  WHERE quote_code=q.codigo_consecutivo AND state='pending' AND payload->>'quoteId'=p_id::text AND payload->'technicalPlanning'='false';
 END IF;
 RETURN last_rev+1;
END $$;
REVOKE ALL ON FUNCTION public.line_plan_list(text), public.save_line_plan(uuid,integer,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.line_plan_list(text), public.save_line_plan(uuid,integer,jsonb) TO authenticated;

-- Single verified inbox. Before configuration reports remain visible only to their authors.
CREATE TABLE public.suggestion_destination(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),account uuid NOT NULL REFERENCES auth.users(id));
CREATE TABLE public.suggestion_messages(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, peer uuid NOT NULL REFERENCES auth.users(id), sender uuid NOT NULL REFERENCES auth.users(id),
 area text NOT NULL, kind text NOT NULL, body text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), seen_at timestamptz);
CREATE INDEX suggestion_thread ON public.suggestion_messages(peer,id DESC);
ALTER TABLE public.suggestion_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suggestion_destination ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.suggestion_destination,public.suggestion_messages FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.suggestion_chat(p_peer uuid DEFAULT NULL,p_body text DEFAULT NULL,p_kind text DEFAULT 'Sugerencia',p_area text DEFAULT '',p_read boolean DEFAULT false,p_summary boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); dev uuid; who uuid; inbox boolean;
BEGIN
 IF me IS NULL OR NOT EXISTS(SELECT FROM public.app_user_access WHERE user_id=me AND active) THEN RAISE EXCEPTION 'Se requiere cuenta activa.'; END IF;
 SELECT account INTO dev FROM public.suggestion_destination d JOIN public.app_user_access a ON a.user_id=d.account AND a.active;
 inbox:=coalesce(me=dev,false);
 who:=CASE WHEN inbox THEN p_peer ELSE me END;
 IF (NOT inbox AND p_peer IS NOT NULL AND p_peer<>me) OR (inbox AND who IS NOT NULL AND NOT EXISTS(SELECT FROM public.suggestion_messages WHERE peer=who AND sender=who))
 THEN RAISE EXCEPTION 'Conversación no autorizada.'; END IF;
 IF p_body IS NOT NULL THEN
  IF who IS NULL OR length(trim(p_body)) NOT BETWEEN 1 AND 3000 OR coalesce(p_kind,'') NOT IN ('Fallo','Sugerencia') THEN RAISE EXCEPTION 'Revisa el mensaje.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('suggestion-'||me::text));
  IF (SELECT count(*) FROM public.suggestion_messages WHERE sender=me AND sent_at>now()-interval '1 minute')>=12 THEN RAISE EXCEPTION 'Espera un minuto antes de volver a enviar.'; END IF;
  INSERT INTO public.suggestion_messages(peer,sender,area,kind,body) VALUES(who,me,left(coalesce(p_area,''),100),CASE WHEN inbox THEN 'Respuesta' ELSE p_kind END,trim(p_body));
 END IF;
 IF p_read AND who IS NOT NULL THEN UPDATE public.suggestion_messages SET seen_at=now() WHERE peer=who AND sender<>me AND seen_at IS NULL; END IF;
 RETURN jsonb_build_object('ready',dev IS NOT NULL,'inbox',inbox,
 'unread',(SELECT count(*) FROM public.suggestion_messages WHERE (inbox OR peer=me) AND sender<>me AND seen_at IS NULL),
 'threads',CASE WHEN inbox AND NOT p_summary THEN (SELECT jsonb_agg(t ORDER BY t.last DESC) FROM (
 SELECT m.peer,a.display_name AS name,count(*) FILTER(WHERE m.seen_at IS NULL AND m.sender<>me) unread,max(m.id) AS last
 FROM public.suggestion_messages m JOIN public.app_user_access a ON m.peer=a.user_id GROUP BY m.peer,a.display_name) t) END,
 'messages',CASE WHEN NOT p_summary THEN (SELECT jsonb_agg(t ORDER BY t.id) FROM (SELECT id,sender=me AS mine,area,kind,body,sent_at FROM public.suggestion_messages WHERE peer=who ORDER BY id DESC LIMIT 100) t) END);
END $$;
REVOKE ALL ON FUNCTION public.suggestion_chat(uuid,text,text,text,boolean,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.suggestion_chat(uuid,text,text,text,boolean,boolean) TO authenticated;
create or replace function public.get_service_brief(p_code text, p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.service_briefs; w jsonb; q uuid; r text:=public.current_app_role();
begin
  if r is null or r not in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial') then raise exception 'Acceso restringido.'; end if;
  if p_workspace is not null then
    if r='ludica_vivencial' then raise exception 'Acceso restringido.'; end if;
    select payload into strict w from public.technical_workspaces where id=p_workspace;
    q:=(w->'core'->>'quoteId')::uuid;
  else
    select id into q from public.cotizaciones where codigo_consecutivo=p_code and
      (public.app_can_use_line(linea_operativa::text) or (r='tecnica_higiene' and linea_operativa::text='MIXTA' and public.quotation_accepted(id)));
  end if;
  select * into b from public.service_briefs where quote_id=q or workspace_id=p_workspace;
  if not found then return null; end if;
  return (to_jsonb(b)-array['approved_by','base','vat','withholding_pct']) ||
    case when r in ('gerencia_general','admin_operaciones') then
      jsonb_build_object('base',b.base,'vat',b.vat,'withholding_pct',b.withholding_pct) else '{}'::jsonb end;
end $$;
COMMIT;
