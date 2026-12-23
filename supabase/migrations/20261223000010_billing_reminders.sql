BEGIN;

-- The scheduler and the public billing RPC share the same work candidates.
-- Keep cross-account reads behind the original public authorization checks.
ALTER FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) RENAME TO billable_work_internal;
REVOKE ALL ON FUNCTION public.billable_work_internal(text,uuid,text) FROM PUBLIC,anon,authenticated;
DO $migration$
DECLARE
  definition text := replace(pg_get_functiondef(
    'public.calendar_work_items_before_billing_review(text,uuid,text)'::regprocedure), E'\r\n', E'\n');
  guard text := $old$  IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Inicia sesión con acceso aprobado.'; END IF;
  IF p_facilitator IS NOT NULL AND public.current_app_role() NOT IN ('gerencia_general','admin_operaciones') AND NOT EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.id=p_facilitator AND f.user_id=auth.uid()) THEN RAISE EXCEPTION 'Solo Operaciones consulta el trabajo de otros facilitadores.'; END IF;$old$;
BEGIN
  IF strpos(definition,guard)=0 THEN RAISE EXCEPTION 'Revisa la versión del contrato de cobros.'; END IF;
  EXECUTE replace(definition,guard,'');
END;
$migration$;

CREATE FUNCTION public.get_calendar_facilitator_work_items(p_period text,p_facilitator uuid DEFAULT NULL,p_claim_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Inicia sesión con acceso aprobado.'; END IF;
  IF p_facilitator IS NOT NULL AND public.current_app_role() NOT IN ('gerencia_general','admin_operaciones')
     AND NOT EXISTS(SELECT FROM public.facilitadores f WHERE f.id=p_facilitator AND f.user_id=auth.uid()) THEN
    RAISE EXCEPTION 'Solo Operaciones consulta el trabajo de otros facilitadores.';
  END IF;
  RETURN public.billable_work_internal(p_period,p_facilitator,p_claim_id);
END;
$$;
REVOKE ALL ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) TO authenticated;

-- Recreate the public alias so it resolves to the guarded function.
CREATE OR REPLACE FUNCTION public.get_my_calendar_work_items(p_period text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.get_calendar_facilitator_work_items(p_period,NULL,NULL)
$$;

CREATE TABLE public.billing_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES public.facilitadores(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  execution_id text NOT NULL DEFAULT '',
  period text NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  notify_at timestamptz NOT NULL,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  state text NOT NULL CHECK (state IN ('pending','sent','cancelled','unavailable')),
  revision integer NOT NULL CHECK (revision>0),
  sent_at timestamptz,
  UNIQUE(event_id,person_id,execution_id)
);
ALTER TABLE public.billing_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_reminders FROM PUBLIC,anon,authenticated;
CREATE INDEX billing_reminders_due ON public.billing_reminders(notify_at) WHERE state='pending';

CREATE FUNCTION public.billing_reminder_ready(p_event uuid,p_execution text,p_person uuid,p_worker uuid,p_period text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT FROM public.facilitadores f
    JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
    WHERE f.id=p_person AND f.user_id=p_worker AND f.activo
      AND public.field_support_ready(p_worker,(p_period||'-01')::timestamp AT TIME ZONE 'America/Bogota')
      AND EXISTS (
        SELECT FROM jsonb_array_elements(public.billable_work_internal(p_period,p_person,NULL)) w
        WHERE w->>'event_id'=p_event::text AND coalesce(w->>'technical_execution_id','')=p_execution
          AND (p_execution<>'' OR w->>'categoria' IN ('ludica_arl','pausa_activa'))
          AND w->'eligible'='true'::jsonb AND coalesce((w->>'horas')::numeric,0)>0
      )
  )
$$;
REVOKE ALL ON FUNCTION public.billing_reminder_ready(uuid,text,uuid,uuid,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.deliver_billing_reminders(p_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item public.billing_reminders; delivered integer := 0;
BEGIN
  FOR item IN SELECT * FROM public.billing_reminders
    WHERE state='pending' AND notify_at<=clock_timestamp() AND (p_id IS NULL OR id=p_id)
    ORDER BY notify_at,id LIMIT 50 FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(item.worker_id::text||':calendar_claim',8));
    IF public.billing_reminder_ready(item.event_id,item.execution_id,item.person_id,item.worker_id,item.period) THEN
      INSERT INTO public.notificaciones_facilitador(facilitador_id,user_id,tipo,titulo,mensaje)
      VALUES(item.person_id::text,item.worker_id,'INFO','Trabajo disponible para cobro',
        'Consulta Campo y cobros o Mis cuentas de cobro. Hay trabajo disponible para incluir en el período '||
        item.period||'. Revisa la información y los soportes antes de radicar.');
      UPDATE public.billing_reminders SET state='sent',sent_at=clock_timestamp(),revision=revision+1 WHERE id=item.id;
      delivered:=delivered+1;
    ELSE
      UPDATE public.billing_reminders SET state='unavailable',revision=revision+1 WHERE id=item.id;
    END IF;
  END LOOP;
  RETURN delivered;
END;
$$;
REVOKE ALL ON FUNCTION public.deliver_billing_reminders(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.billing_reminder(
  p_action text, p_event uuid DEFAULT NULL, p_project uuid DEFAULT NULL, p_execution uuid DEFAULT NULL,
  p_person uuid DEFAULT NULL, p_notify_at timestamptz DEFAULT NULL, p_revision integer DEFAULT 0
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor_role text:=public.current_app_role();
  visit public.calendar_events;
  execution jsonb;
  plan jsonb;
  person record;
  saved public.billing_reminders;
  execution_key text:=coalesce(p_execution::text,'');
  bill_period text;
  result jsonb;
BEGIN
  IF actor_role IS NULL OR p_action IS NULL OR p_action NOT IN ('list','schedule','send','cancel') THEN
    RAISE EXCEPTION 'Acción de cobro no autorizada.';
  END IF;
  IF p_event IS NOT NULL AND p_project IS NULL AND p_execution IS NULL THEN
    IF actor_role NOT IN ('ludica_vivencial','admin_operaciones','gerencia_general') THEN
      RAISE EXCEPTION 'El aviso corresponde a coordinación de Lúdica.';
    END IF;
    SELECT * INTO visit FROM public.calendar_events e WHERE e.id=p_event AND e.technical_workspace_id IS NULL
      AND e.category::text IN ('ludica_arl','pausa_activa');
    IF NOT FOUND THEN RAISE EXCEPTION 'La visita no pertenece a Lúdica.'; END IF;
    bill_period:=to_char(visit.start_time AT TIME ZONE 'America/Bogota','YYYY-MM');
  ELSIF p_event IS NULL AND p_project IS NOT NULL AND p_execution IS NOT NULL THEN
    IF actor_role NOT IN ('tecnica_higiene','admin_operaciones','gerencia_general') THEN
      RAISE EXCEPTION 'El aviso corresponde a coordinación de Técnica.';
    END IF;
    SELECT payload INTO plan FROM public.technical_workspaces WHERE id=p_project;
    SELECT item INTO execution FROM jsonb_array_elements(plan->'executions') item WHERE item->>'id'=execution_key;
    SELECT * INTO visit FROM public.calendar_events e WHERE e.technical_workspace_id=p_project
      AND e.technical_assignment_id::text=execution->>'assignmentId';
    IF NOT FOUND THEN RAISE EXCEPTION 'La ejecución necesita una visita vinculada.'; END IF;
    bill_period:=left(execution->>'date',7);
  ELSE
    RAISE EXCEPTION 'Selecciona la visita o la ejecución del proyecto.';
  END IF;

  IF p_action<>'list' THEN
    -- Serialize edits to this visit and check the saved revision again under the lock.
    PERFORM 1 FROM public.calendar_events WHERE id=visit.id FOR SHARE;
    PERFORM pg_advisory_xact_lock(hashtextextended('billing-reminder:'||visit.id::text,11));
    SELECT * INTO saved FROM public.billing_reminders
      WHERE event_id=visit.id AND person_id=p_person AND execution_id=execution_key FOR UPDATE;
    IF coalesce(saved.revision,0) IS DISTINCT FROM p_revision THEN
      RAISE EXCEPTION 'El aviso cambió. Actualiza antes de guardar.';
    END IF;
    IF saved.state='sent' THEN RAISE EXCEPTION 'El aviso ya fue enviado.'; END IF;
    IF p_action='cancel' THEN
      IF saved.state IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'El aviso ya no está programado.'; END IF;
      UPDATE public.billing_reminders SET state='cancelled',revision=revision+1 WHERE id=saved.id;
    ELSE
      SELECT f.id,f.user_id INTO person FROM public.facilitadores f WHERE f.id=p_person
        AND (visit.facilitador_id=f.id OR visit.assigned_worker_id=f.user_id
          OR (p_project IS NULL AND f.user_id=ANY(visit.co_workers)));
      IF NOT FOUND THEN RAISE EXCEPTION 'La persona no pertenece a esta asignación.'; END IF;
      IF p_action='schedule' AND NOT EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron') THEN
        RAISE EXCEPTION 'La programación de avisos aún no está disponible. Puedes avisar ahora.';
      END IF;
      IF NOT public.billing_reminder_ready(visit.id,execution_key,p_person,person.user_id,bill_period) THEN
        RAISE EXCEPTION 'El trabajo aún no está disponible para cobro o ya se incluyó en una cuenta.';
      END IF;
      IF p_action='schedule' AND (p_notify_at IS NULL OR NOT isfinite(p_notify_at) OR p_notify_at<=clock_timestamp()) THEN
        RAISE EXCEPTION 'Selecciona una fecha y hora futuras de Cartagena.';
      END IF;
      INSERT INTO public.billing_reminders(event_id,person_id,worker_id,execution_id,period,notify_at,requested_by,state,revision)
      VALUES(visit.id,p_person,person.user_id,execution_key,bill_period,
        CASE WHEN p_action='send' THEN clock_timestamp() ELSE p_notify_at END,auth.uid(),'pending',1)
      ON CONFLICT(event_id,person_id,execution_id) DO UPDATE
      SET worker_id=excluded.worker_id,period=excluded.period,notify_at=excluded.notify_at,requested_by=excluded.requested_by,
        state='pending',revision=billing_reminders.revision+1
      RETURNING * INTO saved;
      IF p_action='send' THEN PERFORM public.deliver_billing_reminders(saved.id); END IF;
    END IF;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.nombre_completo,
    'ready',public.billing_reminder_ready(visit.id,execution_key,f.id,f.user_id,bill_period),
    'state',r.state,'notifyAt',r.notify_at,'sentAt',r.sent_at,'revision',coalesce(r.revision,0))
    ORDER BY f.nombre_completo,f.id),'[]'::jsonb)
  INTO result FROM public.facilitadores f
  LEFT JOIN public.billing_reminders r ON r.event_id=visit.id AND r.execution_id=execution_key AND r.person_id=f.id
  WHERE r.id IS NOT NULL OR (f.activo AND (f.id=visit.facilitador_id OR f.user_id=visit.assigned_worker_id
    OR (p_project IS NULL AND f.user_id=ANY(visit.co_workers))));
  RETURN jsonb_build_object('period',bill_period,'people',result,
    'scheduler',EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron'));
END;
$$;
REVOKE ALL ON FUNCTION public.billing_reminder(text,uuid,uuid,uuid,uuid,timestamptz,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.billing_reminder(text,uuid,uuid,uuid,uuid,timestamptz,integer) TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_extension WHERE extname='pg_cron') THEN
    PERFORM cron.schedule('siggy-billing-reminders','* * * * *','SELECT public.deliver_billing_reminders()');
  END IF;
END;
$$;

COMMIT;
