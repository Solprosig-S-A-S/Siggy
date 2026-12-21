BEGIN;

-- Monetary amounts in this preview are plans only. Never grant travel, submit
-- claims or modify the accepted quotation from a field-plan publication.
CREATE FUNCTION public.field_plan_budget(ev public.calendar_events, lock_quote boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE qid uuid; limits jsonb; committed jsonb;
BEGIN
  qid:=ev.cotizacion_id;
  IF qid IS NULL AND nullif(btrim(ev.consecutivo_siggy),'') IS NOT NULL THEN
    SELECT (array_agg(id))[1] INTO qid FROM public.cotizaciones
      WHERE codigo_consecutivo=ev.consecutivo_siggy HAVING count(*)=1;
  END IF;
  IF qid IS NULL THEN RETURN NULL; END IF;
  IF lock_quote THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(qid::text||':field_budget',9));
  END IF;
  SELECT jsonb_build_object('quote',q.id,'fees',q.subtotal_honorarios,'travel',q.costo_transporte,
    'minutes',public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto'))
  INTO limits FROM public.cotizaciones q
    WHERE q.id=qid AND public.quotation_accepted(q.id) AND q.subtotal_honorarios>=0 AND q.costo_transporte>=0;
  IF limits IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'other_fee_minutes',coalesce(sum(p.minutes::bigint*p.hourly_rate) FILTER (WHERE e.id<>ev.id),0),
    'other_travel',coalesce(sum(p.travel_estimate) FILTER (WHERE e.id<>ev.id),0),
    'other_minutes',coalesce(sum(p.minutes) FILTER (WHERE e.id<>ev.id),0),
    'current_fee_minutes',coalesce(sum(p.minutes::bigint*p.hourly_rate) FILTER (WHERE e.id=ev.id),0),
    'current_travel',coalesce(sum(p.travel_estimate) FILTER (WHERE e.id=ev.id),0),
    'current_minutes',coalesce(sum(p.minutes) FILTER (WHERE e.id=ev.id),0))
  INTO committed
  FROM public.calendar_events e JOIN public.field_plans p ON p.event_id=e.id AND p.invalidated_at IS NULL
  JOIN public.facilitadores f ON f.user_id=p.worker_id AND f.activo
  JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
  JOIN public.cotizaciones q ON q.id=qid
  WHERE e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
    AND public.field_member(e,p.worker_id,f.id,true)
    AND (e.cotizacion_id=qid OR (e.cotizacion_id IS NULL AND nullif(btrim(q.codigo_consecutivo),'') IS NOT NULL
      AND e.consecutivo_siggy=q.codigo_consecutivo
      AND NOT EXISTS(SELECT 1 FROM public.cotizaciones other WHERE other.codigo_consecutivo=q.codigo_consecutivo AND other.id<>qid)));
  RETURN limits||committed;
END $$;
REVOKE ALL ON FUNCTION public.field_plan_budget(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;

ALTER FUNCTION public.field_plan(text,jsonb) RENAME TO field_plan_before_budget;
REVOKE ALL ON FUNCTION public.field_plan_before_budget(text,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.field_plan(p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ev public.calendar_events; previous jsonb; budget jsonb; result jsonb;
BEGIN
  IF p_action NOT IN ('list','publish') OR p_action IS NULL THEN
    RETURN public.field_plan_before_budget(p_action,p_data);
  END IF;
  IF auth.uid() IS NULL OR coalesce(public.current_app_role()::text,'') NOT IN ('admin_operaciones','gerencia_general')
    THEN RAISE EXCEPTION 'Solo Operaciones y Gerencia pueden coordinar.'; END IF;
  SELECT * INTO ev FROM public.calendar_events WHERE id=(p_data->>'event')::uuid
    AND technical_workspace_id IS NULL AND status::text NOT IN ('cancelled','canceled') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Actualiza la visita en la agenda.'; END IF;
  previous:=public.field_plan_budget(ev,true);
  IF p_action='publish' AND (p_data->'budget' IS DISTINCT FROM previous)
      AND (previous IS NOT NULL OR nullif(p_data->'budget','null'::jsonb) IS NOT NULL)
    THEN RAISE EXCEPTION 'El presupuesto o los planes cambiaron. Actualiza antes de publicar.'; END IF;
  result:=public.field_plan_before_budget(p_action,p_data);
  budget:=previous;
  IF p_action='publish' AND previous IS NOT NULL THEN
    budget:=public.field_plan_budget(ev,false);
    IF ((budget->>'other_fee_minutes')::numeric+(budget->>'current_fee_minutes')::numeric>(budget->>'fees')::numeric*60
        OR (budget->>'other_travel')::numeric+(budget->>'current_travel')::numeric>(budget->>'travel')::numeric
        OR (budget->>'other_minutes')::numeric+(budget->>'current_minutes')::numeric>(budget->>'minutes')::numeric)
       AND p_data->'confirm_overrun' IS DISTINCT FROM 'true'::jsonb
    THEN RAISE EXCEPTION 'El plan supera el presupuesto de campo. Revisa y confirma el exceso.'; END IF;
  END IF;
  RETURN result||jsonb_build_object('budget',budget);
END $$;
REVOKE ALL ON FUNCTION public.field_plan(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_plan(text,jsonb) TO authenticated;
COMMIT;
