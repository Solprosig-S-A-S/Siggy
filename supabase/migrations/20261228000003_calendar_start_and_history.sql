-- La hora de Supabase es la referencia, incluso al sincronizar desde otro dispositivo.
create function public.guard_visit_completion_time()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'completed' and new.start_time > statement_timestamp() then
    raise exception 'Espera a la hora de inicio para completar la visita.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_visit_completion_time() from public, anon, authenticated;
create trigger guard_visit_completion_time before insert or update of status,start_time
on public.calendar_events for each row execute function public.guard_visit_completion_time();

-- Volver a validar bajo bloqueo al presentar, aprobar o pagar una cuenta.
-- También protege borradores anteriores y cuentas tramitadas por Operaciones.
create function public.guard_claim_visit_start()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  scheduled timestamptz;
begin
  if tg_op='UPDATE' and old.estado=new.estado
    and old.detalles_actividades is not distinct from new.detalles_actividades then
    return new;
  end if;
  for scheduled in
    select e.start_time from public.calendar_events e
    join jsonb_array_elements(new.detalles_actividades) item
      on e.id=coalesce(nullif(item->>'event_id',''),nullif(item->>'evento_id',''))::uuid
    order by e.id for share of e
  loop
    if scheduled > statement_timestamp() then
      raise exception 'No puedes cobrar una visita antes de su hora de inicio.';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.guard_claim_visit_start() from public, anon, authenticated;
create trigger guard_claim_visit_start before insert or update on public.cuentas_cobro_facilitadores
for each row when (new.estado in ('RADICADA','APROBADA','PAGADA'))
execute function public.guard_claim_visit_start();

CREATE OR REPLACE FUNCTION public.billable_work_internal(p_period text, p_facilitator uuid DEFAULT NULL::uuid, p_claim_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 WITH actor AS (SELECT CASE WHEN p_facilitator IS NULL THEN auth.uid()
   ELSE (SELECT user_id FROM public.facilitadores WHERE id=p_facilitator AND activo) END AS worker),
 rows_for_claim AS (
   SELECT item,ord,worker,(item->>'event_id')::uuid event_id,
     row_number() OVER(PARTITION BY item->>'event_id' ORDER BY ord) AS seq
   FROM jsonb_array_elements(public.work_items_before_field_visits(p_period,p_facilitator,p_claim_id))
   WITH ORDINALITY AS work(item,ord) CROSS JOIN actor
 )
 SELECT coalesce(jsonb_agg(CASE WHEN s.seq>1 OR s.worker IS NULL OR
     (s.item->>'technical_execution_id' IS NOT NULL AND public.visit_expense_claimed(s.worker,s.event_id::text,p_claim_id))
   THEN s.item ELSE s.item||jsonb_build_object(
      'transport_ceiling',public.travel_limit(s.event_id,s.worker,'transport'),
      'other_ceiling',public.travel_limit(s.event_id,s.worker,'other'),
      'travel_pending',EXISTS(SELECT FROM public.transport_requests r WHERE r.event_id=s.event_id
        AND r.worker_id=s.worker AND r.status='pending'))
   ||CASE WHEN v.revision IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
      'transport_amount',v.transport,'field_revision',v.revision,'transport_outbound',v.report->'outbound',
      'transport_return',v.report->'return','transport_payer',v.report->'payer') END END ORDER BY s.ord),'[]'::jsonb)
 FROM rows_for_claim s JOIN public.calendar_events e ON e.id=s.event_id AND e.start_time<=statement_timestamp()
 LEFT JOIN public.field_visits v ON s.event_id=v.event_id AND s.worker=v.worker_id AND v.invalidated_at IS NULL
$function$;

CREATE OR REPLACE FUNCTION public.audit_ludica_calendar_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
    INSERT INTO public.event_reschedule_logs (event_id, event_title, company, facilitator_id, facilitator_name, action_type,
        previous_date, previous_start_time, previous_end_time, new_date, new_start_time, new_end_time, rescheduled_by, reason, details)
    VALUES (NEW.id::text, NEW.title, NEW.company_name_snapshot, NEW.assigned_worker_id::text, NEW.assigned_worker_name,
        CASE WHEN TG_OP = 'INSERT' THEN 'AGENDADO'
          WHEN NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM NEW.status THEN 'DESAGENDADO'
          WHEN (NEW.start_time,NEW.end_time) IS DISTINCT FROM (OLD.start_time,OLD.end_time) THEN 'REPROGRAMADO'
          WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'CAMBIO_ESTADO'
          ELSE 'ACTUALIZADO' END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.start_time AT TIME ZONE 'America/Bogota')::date END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.start_time AT TIME ZONE 'America/Bogota')::time END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.end_time AT TIME ZONE 'America/Bogota')::time END,
        (NEW.start_time AT TIME ZONE 'America/Bogota')::date,
        (NEW.start_time AT TIME ZONE 'America/Bogota')::time, (NEW.end_time AT TIME ZONE 'America/Bogota')::time,
        COALESCE(auth.jwt()->>'email', auth.uid()::text, NEW.updated_by), NEW.change_reason,
        jsonb_build_object('status', NEW.status, 'previous_status', CASE WHEN TG_OP='UPDATE' THEN OLD.status END, 'consecutivo_siggy', NEW.consecutivo_siggy));
    RETURN NEW;
END $function$;
