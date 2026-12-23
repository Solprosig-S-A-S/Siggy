BEGIN;

-- Preserve the existing quotation lookup, visit allocations and publication lock.
ALTER FUNCTION public.field_plan_budget(public.calendar_events,boolean) RENAME TO field_plan_budget_visits;
REVOKE ALL ON FUNCTION public.field_plan_budget_visits(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.field_plan_budget(ev public.calendar_events,lock_quote boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  b jsonb;
  approved public.service_briefs;
  lines jsonb;
  reserves jsonb;
BEGIN
  b:=public.field_plan_budget_visits(ev,lock_quote);
  IF b IS NULL OR ev.technical_workspace_id IS NOT NULL THEN RETURN b; END IF;
  SELECT s.* INTO approved FROM public.service_briefs s JOIN public.cotizaciones q ON q.id=s.quote_id
    WHERE s.quote_id=(b->>'quote')::uuid AND q.linea_operativa::text='LUDICA_VIVENCIAL';
  IF NOT FOUND THEN RETURN b; END IF;

  -- A saved plan replaces the initial supply estimate. It does not add a second
  -- charge for the same staff and travel already published in the calendar.
  SELECT items INTO lines FROM public.line_plan_versions
    WHERE quote_id=approved.quote_id AND revision=(b->>'plan_revision')::integer;
  IF lines IS NULL THEN
    SELECT jsonb_build_object('fees',0,'travel',0,'returned',0,'other',coalesce(subtotal_insumos,0))
      INTO reserves FROM public.cotizaciones WHERE id=approved.quote_id;
  ELSE
    WITH rows AS (
      SELECT CASE WHEN r->>'kind'='otro' AND (r->'flatFee'='true'::jsonb
        OR (r->>'flatFee' IS NULL AND r->>'label'='Honorarios por distribuir')) THEN 'flat_fee'
        ELSE r->>'kind' END kind, (r->>'quantity')::numeric qty, (r->>'cost')::numeric cost,
        coalesce((r->>'slots')::numeric,1) places, (r->>'paid')::numeric paid, (r->>'returned')::numeric refunded
      FROM jsonb_array_elements(lines) r
    ), costs AS (
      SELECT kind, refunded, greatest(paid,CASE WHEN kind='personal'
        THEN round(round(round(qty*60)/places)*cost/60)*places ELSE round(qty*cost,2) END) gross
      FROM rows
    )
    SELECT jsonb_build_object(
      'fees',coalesce(sum(gross) FILTER(WHERE kind IN ('personal','flat_fee')),0),
      'travel',coalesce(sum(gross) FILTER(WHERE kind='transporte'),0),
      'returned',coalesce(sum(refunded) FILTER(WHERE kind='transporte'),0),
      'other',coalesce(sum(gross-refunded) FILTER(WHERE kind NOT IN ('personal','flat_fee','transporte')),0))
      INTO reserves FROM costs;
  END IF;
  RETURN b||jsonb_build_object('minutes',round(approved.hours*60)::integer,
    'resource',approved.resource,'reserves',reserves);
END $$;
REVOKE ALL ON FUNCTION public.field_plan_budget(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;

-- Same category comparison as the editor. Only refunds actually received
-- reduce exposure. Exceptions still require explicit confirmation by Operations.
CREATE FUNCTION public.field_resource_used(b jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT greatest((b#>>'{reserves,fees}')::numeric,
                  round(((b->>'other_fee_minutes')::numeric+(b->>'current_fee_minutes')::numeric)/60,2))
       + greatest((b#>>'{reserves,travel}')::numeric,
                  (b->>'other_travel')::numeric+(b->>'current_travel')::numeric)
       - (b#>>'{reserves,returned}')::numeric + (b#>>'{reserves,other}')::numeric
$$;
REVOKE ALL ON FUNCTION public.field_resource_used(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.field_plan(p_action text,p_data jsonb DEFAULT '{}')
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
    IF (public.field_resource_used(budget)>(budget->>'resource')::numeric
        OR (budget->>'other_fee_minutes')::numeric+(budget->>'current_fee_minutes')::numeric>(budget->>'fees')::numeric*60
        OR (budget->>'other_travel')::numeric+(budget->>'current_travel')::numeric>(budget->>'travel')::numeric
        OR (budget->>'other_minutes')::numeric+(budget->>'current_minutes')::numeric>(budget->>'minutes')::numeric)
       AND p_data->'confirm_overrun' IS DISTINCT FROM 'true'::jsonb
    THEN RAISE EXCEPTION 'El plan supera el presupuesto de campo. Revisa y confirma el exceso.'; END IF;
  END IF;
  RETURN result||jsonb_build_object('budget',budget);
END $$;
REVOKE ALL ON FUNCTION public.field_plan(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_plan(text,jsonb) TO authenticated;

-- A rescheduled visit or replacement cannot carry an old billing instruction,
-- even if the person later returns or the new date is in the same month.
CREATE FUNCTION public.withdraw_stale_billing_notices() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.billing_reminders r SET state='unavailable',revision=r.revision+1
    WHERE r.event_id=NEW.id AND r.state='pending' AND (
      (NEW.start_time,NEW.end_time,NEW.category,NEW.cotizacion_id,NEW.technical_workspace_id,NEW.technical_assignment_id)
      IS DISTINCT FROM
      (OLD.start_time,OLD.end_time,OLD.category,OLD.cotizacion_id,OLD.technical_workspace_id,OLD.technical_assignment_id)
      OR (OLD.status IS DISTINCT FROM NEW.status AND NEW.status::text IN ('cancelled','canceled'))
      OR (OLD.status::text='completed' AND NEW.status::text IS DISTINCT FROM 'completed')
      OR NOT public.field_member(NEW,r.worker_id,r.person_id,r.execution_id=''));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.withdraw_stale_billing_notices() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER withdraw_stale_billing_notices AFTER UPDATE OF start_time,end_time,status,category,cotizacion_id,
  technical_workspace_id,technical_assignment_id,assigned_worker_id,facilitador_id,co_workers ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.withdraw_stale_billing_notices();

-- Technical hours, assignment and approval can change without moving the visit.
CREATE FUNCTION public.withdraw_changed_execution_notices() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.billing_reminders r SET state='unavailable',revision=r.revision+1
    FROM public.calendar_events e
    WHERE r.state='pending' AND r.event_id=e.id AND e.technical_workspace_id=NEW.id
      AND r.execution_id<>'' AND NOT EXISTS (
        SELECT FROM jsonb_array_elements(OLD.payload->'executions') before_change
        JOIN jsonb_array_elements(NEW.payload->'executions') after_change
          ON after_change->>'id'=before_change->>'id'
        WHERE before_change->>'id'=r.execution_id AND
          (before_change->>'assignmentId',before_change->>'date',before_change->'recognizedHours',before_change->>'review')
          IS NOT DISTINCT FROM
          (after_change->>'assignmentId',after_change->>'date',after_change->'recognizedHours',after_change->>'review'));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.withdraw_changed_execution_notices() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER withdraw_changed_execution_notices AFTER UPDATE OF payload ON public.technical_workspaces
  FOR EACH ROW WHEN (OLD.payload->'executions' IS DISTINCT FROM NEW.payload->'executions')
  EXECUTE FUNCTION public.withdraw_changed_execution_notices();


-- Project only aggregate commitments for the line. Never expose field reports,
-- individual negotiated rates or private instructions in the planning list.
ALTER FUNCTION public.line_plan_list(text) RENAME TO line_plan_list_before_field;
REVOKE ALL ON FUNCTION public.line_plan_list_before_field(text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.line_plan_list(p_line text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE plans jsonb;
BEGIN
  plans:=public.line_plan_list_before_field(p_line);
  IF p_line IS DISTINCT FROM 'LUDICA_VIVENCIAL' OR plans='[]'::jsonb THEN RETURN plans; END IF;
  RETURN (
    WITH scoped AS (
      SELECT item,ord,(item->>'id')::uuid AS id FROM jsonb_array_elements(plans) WITH ORDINALITY t(item,ord)
    ), commitments AS (
      SELECT s.id, jsonb_build_object('minutes',sum(p.minutes),
        'fees',round(sum(p.minutes::numeric*p.hourly_rate)/60,2),'travel',sum(p.travel_estimate)) AS amounts
      FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
      JOIN public.facilitadores f ON f.user_id=p.worker_id AND f.activo
      JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
      JOIN scoped s ON e.cotizacion_id=s.id OR (e.cotizacion_id IS NULL
        AND e.consecutivo_siggy=s.item->>'code' AND nullif(trim(e.consecutivo_siggy),'') IS NOT NULL
        AND NOT EXISTS(SELECT FROM public.cotizaciones q WHERE q.codigo_consecutivo=e.consecutivo_siggy AND q.id<>s.id))
      WHERE p.invalidated_at IS NULL AND e.technical_workspace_id IS NULL
        AND e.status::text NOT IN ('cancelled','canceled') AND public.field_member(e,p.worker_id,f.id,true)
      GROUP BY s.id
    )
    SELECT jsonb_agg(CASE WHEN c.id IS NULL THEN s.item ELSE s.item||jsonb_build_object('field',c.amounts) END ORDER BY s.ord)
    FROM scoped s LEFT JOIN commitments c ON c.id=s.id
  );
END $$;
REVOKE ALL ON FUNCTION public.line_plan_list(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.line_plan_list(text) TO authenticated;

COMMIT;
