BEGIN;

-- Optional labels retain the original project/single rules and calendar permissions.
ALTER TABLE public.service_scopes ADD COLUMN modality text CHECK (char_length(trim(modality)) BETWEEN 1 AND 100);
ALTER TABLE public.service_briefs ADD COLUMN modality text CHECK (char_length(trim(modality)) BETWEEN 1 AND 100);

CREATE OR REPLACE FUNCTION public.quotation_service_scope(p_code text, p_change jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.cotizaciones; s public.service_scopes; r text:=public.current_app_role();
begin
  if r is null or r not in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') then raise exception 'Acceso restringido.'; end if;
  select * into q from public.cotizaciones where codigo_consecutivo=p_code and public.app_can_use_line(linea_operativa::text) for update;
  if q.id is null then
    if p_change is null then return null; end if;
    raise exception 'Sincroniza la cotización antes de guardar el alcance.';
  end if;
  select * into s from public.service_scopes where quote_id=q.id;
  if p_change is not null then
    if q.estado='EJECUTADO_AUDITADO' or exists(select 1 from public.service_briefs where quote_id=q.id) then
      raise exception 'La versión ya tiene un pase confirmado.';
    end if;
    if (p_change->>'revision')::integer is distinct from coalesce(s.revision,0) then
      raise exception 'El alcance cambió. Vuelve a abrir la cotización.';
    end if;
    if q.empresa_id is distinct from (p_change->>'beneficiary')::uuid or
      not exists(select 1 from public.empresas where id=(p_change->>'payer')::uuid and activo) then
      raise exception 'Revisa el pagador y la empresa usuaria de la cotización guardada.';
    end if;
    insert into public.service_scopes(quote_id,payer,beneficiary,kind,service_type,description,modality,updated_by)
      values(q.id,(p_change->>'payer')::uuid,q.empresa_id,p_change->>'kind',p_change->>'service_type',p_change->>'description',nullif(trim(p_change->>'modality'),''),auth.uid())
      on conflict(quote_id) do update set payer=excluded.payer,beneficiary=excluded.beneficiary,
      kind=excluded.kind,modality=excluded.modality,service_type=excluded.service_type,description=excluded.description,
      revision=service_scopes.revision+1,updated_by=excluded.updated_by returning * into s;
  end if;
  if s.quote_id is null then return null; end if;
  return to_jsonb(s)-'updated_by';
end $$;

CREATE OR REPLACE FUNCTION public.authorize_service_brief(p_code text,p_workspace uuid,p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.cotizaciones; w jsonb; b public.service_briefs; beneficiary_nit text;
begin
  if coalesce(public.current_app_role()::text,'') not in ('gerencia_general','admin_operaciones') then raise exception 'Se requiere aprobación comercial.'; end if;
  b.payer:=(p_input->>'payer')::uuid;
  b.beneficiary:=(p_input->>'beneficiary')::uuid;
  select nit into strict beneficiary_nit from public.empresas where id=b.beneficiary and activo;
  if not exists(select 1 from public.empresas where id=b.payer and activo) then raise exception 'Revisa el pagador.'; end if;
  if p_workspace is null then
    select * into strict q from public.cotizaciones where codigo_consecutivo=p_code for update;
    if coalesce((p_input->>'revision')::int,0) <> coalesce((select revision from public.service_scopes where quote_id=q.id),0) then
      raise exception 'El alcance cambió. Reabre la cotización antes de autorizar.';
    end if;
    if q.base_gravable is distinct from (p_input->>'base')::numeric or q.valor_iva is distinct from (p_input->>'vat')::numeric then
      raise exception 'Los valores guardados cambiaron. Vuelve a abrir la versión antes de autorizar.';
    end if;
    if q.empresa_id is distinct from b.beneficiary or q.requires_financial_review is not false or q.estado not in ('APROBADO_LIDER','DESPACHADO') then
      raise exception 'Revisa la empresa usuaria y la aprobación de la versión sincronizada.';
    end if;
    if (p_input->>'resource')::numeric>q.subtotal_operativo then raise exception 'El recurso supera el presupuesto operativo cotizado.'; end if;
    select payload into w from public.technical_workspaces where payload->'core'->>'quoteId'=q.id::text for update;
    b.base:=q.base_gravable; b.vat:=q.valor_iva;
  else
    select payload into strict w from public.technical_workspaces where id=p_workspace for update;
    if w->'core'->>'quoteId' is not null or nullif(w->'core'->>'companyNit','') is distinct from beneficiary_nit then
      raise exception 'Revisa el NIT de la usuaria o registra el pase desde su cotización.';
    end if;
    b.base:=(p_input->>'base')::numeric;
    b.vat:=round(b.base*(p_input->>'vatPct')::numeric/100,2);
    if (p_input->>'vatPct')::numeric not between 0 and 100 then raise exception 'Revisa el IVA.'; end if;
  end if;
  if w->>'state'='closed' then raise exception 'El proyecto está cerrado.'; end if;
  if exists(select 1 from public.service_briefs where quote_id=q.id or workspace_id=p_workspace) then
    raise exception 'El pase ya fue confirmado. Actualiza la ficha para consultar los valores.';
  end if;
  insert into public.service_briefs(quote_id,workspace_id,payer,beneficiary,kind,service_type,description,base,vat,withholding_pct,resource,hours,modality,approved_by)
    values(q.id,p_workspace,b.payer,b.beneficiary,p_input->>'kind',p_input->>'service_type',p_input->>'description',
      b.base,b.vat,(p_input->>'withholding_pct')::numeric,(p_input->>'resource')::numeric,(p_input->>'hours')::numeric,nullif(trim(p_input->>'modality'),''),auth.uid()) returning * into b;
  if w is not null then perform public.check_service_limits(w,b); end if;
  return public.get_service_brief(p_code,p_workspace);
end $$;

-- Personal labels
ALTER TABLE public.personal_options DROP CONSTRAINT personal_options_catalog_check;
ALTER TABLE public.personal_options ADD CONSTRAINT personal_options_catalog_check CHECK (catalog IN (
  'topic','company-kind','service-type','expense-category','expense-concept',
  'budget-category','group','level','shift','stock-category','stock-unit',
  'equipment-model','inventory-location','insurer-format','agreement','resource','bank','equipment-name',
  'service-modality','activity-ludic','activity-technical'
));

ALTER TABLE public.calendar_events ADD COLUMN activity_type text CHECK(char_length(trim(activity_type)) BETWEEN 1 AND 160);

CREATE OR REPLACE FUNCTION public.schedule_calendar_request(p_event jsonb,p_quote_code text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE request_row public.activity_scheduling_requests;
  saved public.calendar_events; proposed public.calendar_events;
  ficha public.facilitadores;
  event_id uuid; key text; stored jsonb; expected jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS NULL OR public.current_app_role() NOT IN
    ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') THEN
    RAISE EXCEPTION 'Tu cuenta no puede agendar solicitudes.';
  END IF;
  IF NULLIF(p_event->>'consecutivo_siggy','') IS DISTINCT FROM NULLIF(p_quote_code,'') THEN
    RAISE EXCEPTION 'Conserva la cotización de la solicitud.';
  END IF;
  IF COALESCE(p_event->>'technical_workspace_id',p_event->>'technical_activity_id',p_event->>'technical_assignment_id') IS NOT NULL THEN
    RAISE EXCEPTION 'Planifica las visitas técnicas desde su proyecto.';
  END IF;
  event_id := (p_event->>'id')::uuid;
  IF event_id IS NULL THEN RAISE EXCEPTION 'Falta el identificador estable de la actividad.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_quote_code,1));
  PERFORM 1 FROM public.cotizaciones WHERE codigo_consecutivo=p_quote_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La propuesta no existe o no está disponible para tu perfil.'; END IF;
  SELECT * INTO request_row FROM public.activity_scheduling_requests WHERE quote_code=p_quote_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La solicitud no está disponible. Actualiza la bandeja compartida.'; END IF;
  IF request_row.state='scheduled' AND request_row.scheduled_event_id IS DISTINCT FROM event_id THEN
    RAISE EXCEPTION 'La solicitud ya fue agendada desde otro equipo. Actualiza la agenda.';
  END IF;
  SELECT * INTO saved FROM public.calendar_events WHERE id=event_id FOR UPDATE;
  IF FOUND THEN
    -- A retry acknowledges the same request; it never edits an existing row.
    -- Populate the typed record to compare UUIDs and timestamps canonically.
    proposed := jsonb_populate_record(NULL::public.calendar_events,p_event);
    -- Apply the same derived references as normalize_calendar_identity. Dart
    -- legitimately supplies null here before the first server confirmation.
    SELECT id INTO proposed.cotizacion_id FROM public.cotizaciones WHERE codigo_consecutivo=p_quote_code;
    IF proposed.facilitador_id IS NOT NULL THEN
      SELECT * INTO ficha FROM public.facilitadores WHERE id=proposed.facilitador_id;
    ELSIF proposed.assigned_worker_id IS NOT NULL THEN
      SELECT * INTO ficha FROM public.facilitadores WHERE user_id=proposed.assigned_worker_id;
    END IF;
    IF ficha.id IS NOT NULL THEN
      proposed.facilitador_id := ficha.id;
      proposed.assigned_worker_id := ficha.user_id;
    END IF;
    stored := to_jsonb(saved); expected := to_jsonb(proposed);
    IF saved.created_by IS DISTINCT FROM auth.uid() OR saved.consecutivo_siggy IS DISTINCT FROM p_quote_code THEN
      RAISE EXCEPTION 'La actividad ya existe con otro origen. Actualiza la agenda.';
    END IF;
    FOR key IN SELECT jsonb_object_keys(p_event) LOOP
      IF key=ANY(ARRAY['updated_at','created_at','created_by','updated_by','change_reason','assigned_worker_name','activity_location']) THEN CONTINUE; END IF;
      IF key='co_workers' THEN
        IF ARRAY(SELECT unnest(saved.co_workers) ORDER BY 1) IS DISTINCT FROM ARRAY(SELECT unnest(proposed.co_workers) ORDER BY 1) THEN
          RAISE EXCEPTION 'La actividad cambió después de agendarse. Actualiza antes de continuar.';
        END IF;
      ELSIF stored->key IS DISTINCT FROM expected->key THEN
        RAISE EXCEPTION 'La actividad cambió después de agendarse. Actualiza antes de continuar.';
      END IF;
    END LOOP;
  ELSE
    IF request_row.state<>'pending' THEN RAISE EXCEPTION 'La solicitud ya no está pendiente. Actualiza la agenda.'; END IF;
    INSERT INTO public.calendar_events(
      id,title,description,activity_type,category,client_id,company_name_snapshot,location_name,arl_name,
      facilitador_id,assigned_worker_id,assigned_worker_name,co_workers,start_time,end_time,
      location_address,latitude,longitude,activity_location,location_notes,status,consecutivo_siggy,
      is_locked_by_admin,is_recurring,recurrence_rule,series_id,change_reason,updated_by,created_by
    ) VALUES (
      event_id,p_event->>'title',p_event->>'description',nullif(trim(p_event->>'activity_type'),''),(p_event->>'category')::public.activity_category,
      NULLIF(p_event->>'client_id','')::uuid,p_event->>'company_name_snapshot',
      COALESCE(p_event->>'location_name',p_event->>'company_name_snapshot'),p_event->>'arl_name',
      NULLIF(p_event->>'facilitador_id','')::uuid,NULLIF(p_event->>'assigned_worker_id','')::uuid,p_event->>'assigned_worker_name',
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_event->'co_workers','[]'::jsonb)))::uuid[],
      (p_event->>'start_time')::timestamptz,(p_event->>'end_time')::timestamptz,
      p_event->>'location_address',(p_event->>'latitude')::double precision,(p_event->>'longitude')::double precision,
      p_event->'activity_location',p_event->>'location_notes',COALESCE(p_event->>'status','pending')::public.event_status,p_quote_code,
      COALESCE((p_event->>'is_locked_by_admin')::boolean,true),COALESCE((p_event->>'is_recurring')::boolean,false),
      p_event->>'recurrence_rule',p_event->>'series_id',p_event->>'change_reason',auth.uid()::text,auth.uid()
    ) RETURNING * INTO saved;
  END IF;
  UPDATE public.activity_scheduling_requests SET state='scheduled',scheduled_event_id=saved.id,updated_at=clock_timestamp() WHERE id=request_row.id;
  RETURN to_jsonb(saved);
END;
$$;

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
    'activityType',coalesce((select service_type from public.service_briefs where quote_id=q.id),
      (select service_type from public.service_scopes where quote_id=q.id)),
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

-- A commercial authorization can arrive after acceptance. Keep all prior staffing and location fields.
CREATE FUNCTION public.attach_service_activity_type() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.activity_scheduling_requests SET payload=payload||jsonb_build_object('activityType',NEW.service_type),updated_at=now()
    WHERE state='pending' AND payload->>'quoteId'=NEW.quote_id::text;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.attach_service_activity_type() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER service_activity_type_after_brief AFTER INSERT ON public.service_briefs
FOR EACH ROW WHEN (NEW.quote_id IS NOT NULL) EXECUTE FUNCTION public.attach_service_activity_type();

COMMIT;
