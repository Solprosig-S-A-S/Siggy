BEGIN;
CREATE TABLE public.transport_reviewers (
  user_id uuid PRIMARY KEY REFERENCES public.app_user_access(user_id),
  enabled boolean NOT NULL, changed_by uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.transport_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.calendar_events(id) ON DELETE RESTRICT,
  worker_id uuid NOT NULL, requested_by uuid NOT NULL,
  visit_start timestamptz NOT NULL, destination text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('transport','other')),
  amount numeric(14,2) NOT NULL CHECK(amount>0), reason text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
  decision text, decided_by uuid, decided_at timestamptz
);
CREATE UNIQUE INDEX transport_one_pending ON public.transport_requests(event_id,worker_id,kind) WHERE status='pending';
CREATE INDEX transport_history ON public.transport_requests(worker_id,event_id,kind,decided_at DESC);
ALTER TABLE public.transport_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transport_reviewers,public.transport_requests FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.travel_limit(p_event uuid,p_worker uuid,p_kind text)
RETURNS numeric LANGUAGE sql SECURITY DEFINER STABLE SET search_path=public AS $$
  SELECT coalesce((SELECT r.amount FROM public.transport_requests r JOIN public.calendar_events e ON e.id=r.event_id
    WHERE r.event_id=p_event AND r.worker_id=p_worker AND r.kind=p_kind AND r.status='approved'
      AND e.start_time=r.visit_start AND coalesce(e.location_address,'')=r.destination
      AND e.status::text NOT IN ('cancelled','canceled')
    ORDER BY r.decided_at DESC,r.id LIMIT 1),0)
$$;
REVOKE ALL ON FUNCTION public.travel_limit(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.field_travel(p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); actor text:=public.current_app_role(); reviewer boolean; target uuid;
  ev public.calendar_events; req public.transport_requests; note text:=btrim(coalesce(p_data->>'reason',''));
  category text:=coalesce(p_data->>'kind','transport'); value numeric; result jsonb;
BEGIN
  IF uid IS NULL OR actor IS NULL THEN RAISE EXCEPTION 'Inicia sesión con una cuenta activa.'; END IF;
  SELECT actor IN ('gerencia_general','admin_operaciones') AND EXISTS(
    SELECT 1 FROM public.transport_reviewers WHERE user_id=uid AND enabled) INTO reviewer;
  IF p_action='designate' THEN
    IF actor<>'gerencia_general' THEN RAISE EXCEPTION 'Solo Gerencia puede designar encargados.'; END IF;
    target:=(p_data->>'user')::uuid;
    IF NOT EXISTS(SELECT 1 FROM public.app_user_access a WHERE a.user_id=target
      AND (p_data->>'enabled'='false' OR (a.active AND a.role IN ('admin_operaciones','gerencia_general'))))
    THEN RAISE EXCEPTION 'Selecciona una cuenta activa de Operaciones o Gerencia.'; END IF;
    INSERT INTO public.transport_reviewers VALUES(target,(p_data->>'enabled')::boolean,uid,now())
      ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,changed_by=uid,changed_at=now();
    RETURN jsonb_build_object('updated',true);
  END IF;
  IF p_action='list' THEN
    SELECT jsonb_build_object('manager',actor='gerencia_general','reviewer',reviewer,
      'team',CASE WHEN actor='gerencia_general' THEN coalesce((SELECT jsonb_agg(jsonb_build_object(
         'id',a.user_id,'name',coalesce(nullif(a.display_name,''),a.user_id::text),'enabled',coalesce(r.enabled,false)))
         FROM public.app_user_access a LEFT JOIN public.transport_reviewers r ON a.user_id=r.user_id
         WHERE (a.active AND a.role IN ('gerencia_general','admin_operaciones')) OR r.enabled),'[]') ELSE '[]' END,
      'requests',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY (q.status='pending') DESC,q.submitted_at DESC)
        FROM (SELECT r.*,e.title,f.nombre_completo AS worker,
          public.travel_limit(r.event_id,r.worker_id,r.kind) AS allowed,
          r.worker_id=uid AS mine
          FROM public.transport_requests r JOIN public.calendar_events e ON e.id=r.event_id
          LEFT JOIN public.facilitadores f ON f.user_id=r.worker_id
          WHERE (r.worker_id=uid OR reviewer OR actor='gerencia_general')
            AND (p_data->>'event' IS NULL OR r.event_id=(p_data->>'event')::uuid)
          ORDER BY (r.status='pending') DESC,r.submitted_at DESC LIMIT 500) q),'[]')) INTO result;
    RETURN result;
  END IF;
  IF p_action IN ('approve','reject','cancel') THEN
    SELECT * INTO req FROM public.transport_requests WHERE id=(p_data->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR req.status<>'pending' THEN RAISE EXCEPTION 'La solicitud ya cambió. Actualiza la lista.'; END IF;
    IF p_action='cancel' THEN
      IF req.worker_id<>uid THEN RAISE EXCEPTION 'Solo puedes retirar tu solicitud.'; END IF;
      UPDATE public.transport_requests SET status='cancelled',decided_by=uid,decided_at=clock_timestamp() WHERE id=req.id;
      RETURN jsonb_build_object('status','cancelled');
    END IF;
    IF NOT reviewer OR uid IN (req.worker_id,req.requested_by) THEN RAISE EXCEPTION 'Se requiere otro encargado designado.'; END IF;
    target:=req.worker_id;
  ELSIF p_action='request' THEN
    target:=uid;
  ELSE RAISE EXCEPTION 'Acción no reconocida.'; END IF;
  IF length(note) NOT BETWEEN 3 AND 600 THEN RAISE EXCEPTION 'Indica el motivo en 3 a 600 caracteres.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target::text||':calendar_claim',8));
  SELECT * INTO ev FROM public.calendar_events e WHERE e.id=coalesce(req.event_id,(p_data->>'event')::uuid)
    AND e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
    AND EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.activo AND f.user_id=target
      AND (e.assigned_worker_id=target OR (e.assigned_worker_id IS NULL AND e.facilitador_id=f.id))
      AND (e.facilitador_id IS NULL OR e.facilitador_id=f.id)) FOR SHARE;
  IF NOT FOUND OR (req.id IS NOT NULL AND (req.visit_start<>ev.start_time OR req.destination<>coalesce(ev.location_address,'')))
    THEN RAISE EXCEPTION 'Revisa la asignación, la fecha y el destino de la visita.'; END IF;
  IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c,LATERAL jsonb_array_elements(c.detalles_actividades) d
     WHERE (c.assigned_worker_id=target OR c.facilitador_id=target::text OR EXISTS(
       SELECT 1 FROM public.facilitadores f WHERE f.user_id=target AND f.id::text=c.facilitador_id))
     AND c.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
     AND coalesce(d->>'event_id',d->>'evento_id')=ev.id::text) THEN RAISE EXCEPTION 'La visita ya está en una cuenta presentada.'; END IF;
  IF p_action='request' THEN
    IF coalesce(p_data->>'amount','')!~'^[0-9]{1,11}([.][0-9]{1,2})?$' OR category NOT IN ('transport','other')
    THEN RAISE EXCEPTION 'Revisa el importe solicitado.'; END IF;
    value:=(p_data->>'amount')::numeric;
    IF value<=public.travel_limit(ev.id,target,category) THEN RAISE EXCEPTION 'El monto debe superar el tope actual.'; END IF;
    IF EXISTS(SELECT 1 FROM public.transport_requests WHERE event_id=ev.id AND worker_id=target AND kind=category AND status='pending')
    THEN RAISE EXCEPTION 'Ya hay una solicitud pendiente. Retírala antes de reemplazarla.'; END IF;
    INSERT INTO public.transport_requests(event_id,worker_id,requested_by,visit_start,destination,kind,amount,reason)
      VALUES(ev.id,target,uid,ev.start_time,coalesce(ev.location_address,''),category,value,note) RETURNING * INTO req;
  ELSE
    PERFORM 1 FROM public.transport_reviewers WHERE user_id=uid AND enabled FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Encargo inactivo.'; END IF;
    UPDATE public.transport_requests SET status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END,
      decided_by=uid,decision=note,decided_at=clock_timestamp() WHERE id=req.id RETURNING * INTO req;
    INSERT INTO public.notificaciones_facilitador(facilitador_id,user_id,tipo,titulo,mensaje)
    SELECT f.id::text,target,'INFO',
      CASE WHEN req.kind='transport' THEN 'Transporte' ELSE 'Otros viáticos' END ||
      CASE WHEN req.status='approved' THEN ' · Solicitud aprobada' ELSE ' · Solicitud rechazada' END,
      'Abre Campo y cobros y consulta Solicitudes de transporte para ver el motivo y el valor vigente.'
    FROM public.facilitadores f WHERE f.user_id=target AND f.activo LIMIT 1;
  END IF;
  RETURN to_jsonb(req);
END $$;
REVOKE ALL ON FUNCTION public.field_travel(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_travel(text,jsonb) TO authenticated;

-- Provide both clients with the same per-visit ceilings for their preview.
ALTER FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) RENAME TO work_items_before_travel_limits;
REVOKE ALL ON FUNCTION public.work_items_before_travel_limits(text,uuid,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_calendar_facilitator_work_items(p_period text,p_facilitator uuid DEFAULT NULL,p_claim_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH actor AS (SELECT CASE WHEN p_facilitator IS NULL THEN auth.uid()
    ELSE (SELECT user_id FROM public.facilitadores WHERE id=p_facilitator) END AS worker)
  SELECT coalesce(jsonb_agg(CASE WHEN item->>'technical_execution_id' IS NOT NULL THEN item ELSE
    item||jsonb_build_object('transport_ceiling',public.travel_limit((item->>'event_id')::uuid,worker,'transport'),
      'other_ceiling',public.travel_limit((item->>'event_id')::uuid,worker,'other'),
      'travel_pending',EXISTS(SELECT 1 FROM public.transport_requests r WHERE r.event_id=(item->>'event_id')::uuid
        AND r.worker_id=worker AND r.status='pending')) END ORDER BY ord),'[]'::jsonb)
  FROM jsonb_array_elements(public.work_items_before_travel_limits(p_period,p_facilitator,p_claim_id))
    WITH ORDINALITY AS work(item,ord) CROSS JOIN actor
$$;
CREATE OR REPLACE FUNCTION public.get_my_calendar_work_items(p_period text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.get_calendar_facilitator_work_items(p_period,NULL,NULL)
$$;
REVOKE ALL ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) TO authenticated;

-- Enforce individual ceilings on the persisted items, including manager submissions.
CREATE FUNCTION public.enforce_travel_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE worker uuid; line jsonb; event_ref uuid; amount numeric; transport numeric:=0; extra numeric:=0;
BEGIN
  IF NEW.estado IN ('BORRADOR','RECHAZADA') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
     AND ROW(NEW.detalles_actividades,NEW.total_viaticos,NEW.facilitador_id,NEW.assigned_worker_id)
       IS NOT DISTINCT FROM ROW(OLD.detalles_actividades,OLD.total_viaticos,OLD.facilitador_id,OLD.assigned_worker_id)
     THEN RETURN NEW; END IF;
  SELECT f.user_id INTO worker FROM public.facilitadores f WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
    ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
  worker:=coalesce(worker,NEW.assigned_worker_id);
  IF worker IS NULL AND NEW.total_viaticos<>0 THEN RAISE EXCEPTION 'Vincula la cuenta antes de cobrar viáticos.'; END IF;
  FOR line IN SELECT jsonb_array_elements(NEW.detalles_actividades) LOOP
    IF line->>'technical_execution_id' IS NOT NULL THEN CONTINUE; END IF;
    IF coalesce(line->>'event_id',line->>'evento_id','') !~* '^[a-f0-9-]{36}$' THEN CONTINUE; END IF;
    event_ref:=coalesce(line->>'event_id',line->>'evento_id')::uuid;
    IF EXISTS(SELECT 1 FROM public.transport_requests WHERE event_id=event_ref AND worker_id=worker AND status='pending') THEN
      RAISE EXCEPTION 'Hay una solicitud pendiente. Espera la decisión o retírala antes de radicar.';
    END IF;
    amount:=coalesce((line->>'transport_amount')::numeric,0);
    IF amount>public.travel_limit(event_ref,worker,'transport') THEN
      RAISE EXCEPTION 'El transporte supera el valor autorizado. Solicita aprobación al encargado.'; END IF;
    transport:=transport+amount;
    extra:=extra+public.travel_limit(event_ref,worker,'other');
  END LOOP;
  IF NEW.total_viaticos IS NULL OR NEW.total_viaticos<transport OR NEW.total_viaticos>transport+extra THEN
    RAISE EXCEPTION 'Los otros viáticos también requieren autorización independiente.'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_travel_limit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER enforce_travel_limit AFTER INSERT OR UPDATE ON public.cuentas_cobro_facilitadores
  FOR EACH ROW EXECUTE FUNCTION public.enforce_travel_limit();
COMMIT;
