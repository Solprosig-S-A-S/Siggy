BEGIN;

-- Aggregate on each source before joining. A trip never multiplies by team size
-- or by the number of partial technical executions on the same visit.
CREATE FUNCTION public.field_control()
RETURNS TABLE(event_id uuid,quote_id uuid,plans bigint,unread bigint,withdrawn bigint,missing bigint,
  fees numeric,estimate numeric,reports bigint,spent numeric,over_limit bigint,duplicates bigint,
  pending bigint,claims bigint,claimed_fees numeric,claimed_transport numeric,paid numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR coalesce(public.current_app_role()::text,'') NOT IN ('gerencia_general','admin_operaciones')
   THEN RAISE EXCEPTION 'Solo Operaciones y Gerencia pueden conciliar visitas.'; END IF;
 RETURN QUERY
 WITH assignments AS (
   SELECT p.event_id,count(*) FILTER(WHERE p.invalidated_at IS NULL) AS plans,
     count(*) FILTER(WHERE p.invalidated_at IS NULL AND p.acknowledged_at IS NULL) AS unread,
     count(*) FILTER(WHERE p.invalidated_at IS NOT NULL) AS withdrawn,
     sum(p.minutes*p.hourly_rate::numeric/60) FILTER(WHERE p.invalidated_at IS NULL) AS fees,
     sum(p.travel_estimate::numeric) FILTER(WHERE p.invalidated_at IS NULL) AS estimate
   FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
   JOIN public.facilitadores f ON f.user_id=p.worker_id AND f.activo
   WHERE public.field_member(e,p.worker_id,f.id,true) GROUP BY p.event_id
 ), rides AS (
   SELECT v.event_id,v.worker_id,v.transport,
     nullif(lower(regexp_replace(btrim(v.report->>'origin'),'[[:space:]]+',' ','g')),'') AS origin,
     (v.report->>'outbound')::numeric AS outbound,(v.report->>'return')::numeric AS inbound
   FROM public.field_visits v WHERE v.invalidated_at IS NULL
 ), compared AS (
   SELECT r.*,count(*) OVER (PARTITION BY r.event_id,r.origin,r.outbound,r.inbound) AS matches
   FROM rides r
 ), expenses AS (
   SELECT r.event_id,count(*) AS reports,sum(r.transport) AS spent,
     count(*) FILTER(WHERE r.transport>0 AND r.transport>public.travel_limit(r.event_id,r.worker_id,'transport')) AS over_limit,
     count(*) FILTER(WHERE r.origin IS NOT NULL AND r.transport>0 AND r.matches>1) AS duplicates
   FROM compared r GROUP BY r.event_id
 ), requests AS (
   SELECT t.event_id,count(*) AS pending FROM public.transport_requests t
   WHERE t.status='pending' AND t.invalidated_at IS NULL GROUP BY t.event_id
 ), lines AS (
   SELECT c.id,c.estado,coalesce(nullif(d->>'event_id',''),d->>'evento_id') AS visit,
     CASE WHEN jsonb_typeof(d->'subtotal')='number' THEN (d->>'subtotal')::numeric END AS fee,
     CASE WHEN jsonb_typeof(d->'transport_amount')='number' THEN (d->>'transport_amount')::numeric END AS travel
   FROM public.cuentas_cobro_facilitadores c CROSS JOIN LATERAL jsonb_array_elements(c.detalles_actividades) d
   WHERE c.estado IN ('RADICADA','EN_REVISION','APROBADA','PAGADA')
 ), billed AS (
   SELECT l.visit,count(DISTINCT l.id) AS claims,sum(l.fee) AS fees,sum(l.travel) AS travel,
     sum(coalesce(l.fee,0)+coalesce(l.travel,0)) FILTER(WHERE l.estado='PAGADA') AS paid
   FROM lines l GROUP BY l.visit
 ), codes AS (
   SELECT q.codigo_consecutivo,(array_agg(q.id))[1] AS id FROM public.cotizaciones q
   WHERE nullif(btrim(q.codigo_consecutivo),'') IS NOT NULL GROUP BY q.codigo_consecutivo HAVING count(*)=1
 )
 SELECT e.id,coalesce(e.cotizacion_id,k.id),coalesce(a.plans,0),coalesce(a.unread,0),coalesce(a.withdrawn,0),
   CASE WHEN e.technical_workspace_id IS NULL THEN
     (SELECT count(*) FROM unnest(e.co_workers) AS team(worker)
       WHERE team.worker IS DISTINCT FROM e.assigned_worker_id AND NOT EXISTS(
         SELECT 1 FROM public.field_plans fp WHERE fp.event_id=e.id AND fp.worker_id=team.worker AND fp.invalidated_at IS NULL))
     ELSE 0::bigint END,
   a.fees,a.estimate,x.reports,x.spent,coalesce(x.over_limit,0),coalesce(x.duplicates,0),
   coalesce(t.pending,0),b.claims,b.fees,b.travel,b.paid
 FROM public.calendar_events e
 LEFT JOIN codes k ON e.cotizacion_id IS NULL AND k.codigo_consecutivo=e.consecutivo_siggy
 LEFT JOIN assignments a ON a.event_id=e.id
 LEFT JOIN expenses x ON x.event_id=e.id
 LEFT JOIN requests t ON t.event_id=e.id
 LEFT JOIN billed b ON b.visit=e.id::text
 WHERE (e.status::text NOT IN ('cancelled','canceled') AND
    (a.event_id IS NOT NULL OR x.event_id IS NOT NULL OR t.event_id IS NOT NULL OR
     (e.technical_workspace_id IS NULL AND cardinality(e.co_workers)>0))) OR b.claims>0
 ORDER BY e.id;
END $$;
REVOKE ALL ON FUNCTION public.field_control() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_control() TO authenticated;

-- Enrich only pending requests seen by designated reviewers. The original
-- RPC still owns authorization, row locking, validation and all decisions.
ALTER FUNCTION public.field_travel(text,jsonb) RENAME TO field_travel_before_control;
REVOKE ALL ON FUNCTION public.field_travel_before_control(text,jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.field_travel(p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; entries jsonb;
BEGIN
 result:=public.field_travel_before_control(p_action,p_data);
 IF p_action='list' AND result->>'reviewer'='true' AND EXISTS(
   SELECT 1 FROM jsonb_array_elements(result->'requests') r WHERE r->>'status'='pending' AND r->>'kind'='transport')
 THEN
   SELECT jsonb_agg(CASE WHEN r->>'status'='pending' AND r->>'kind'='transport'
     THEN r||jsonb_build_object('duplicate_trip',coalesce(c.duplicates,0)>0) ELSE r END ORDER BY ord)
     INTO entries FROM jsonb_array_elements(result->'requests') WITH ORDINALITY AS rows(r,ord)
     LEFT JOIN public.field_control() c ON c.event_id=(r->>'event_id')::uuid;
   result:=jsonb_set(result,'{requests}',entries);
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.field_travel(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_travel(text,jsonb) TO authenticated;

-- Minimal, per-account notification feed. No costs, names, routes or report text.
CREATE FUNCTION public.field_alerts() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); actor text:=public.current_app_role(); result jsonb;
BEGIN
 IF uid IS NULL OR actor IS NULL THEN RAISE EXCEPTION 'Acceso inactivo.'; END IF;
 WITH alerts AS (
   SELECT p.event_id,'plan' AS kind,p.revision::text AS version,p.published_at AS changed
    FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
    JOIN public.facilitadores f ON f.user_id=uid AND f.activo
    WHERE p.worker_id=uid AND p.acknowledged_at IS NULL AND p.invalidated_at IS NULL
      AND e.status::text NOT IN ('cancelled','canceled','completed')
      AND public.field_member(e,uid,f.id,true)
   UNION ALL
   SELECT r.event_id,r.status::text,r.id::text,coalesce(r.decided_at,r.submitted_at)
    FROM public.transport_requests r WHERE r.invalidated_at IS NULL AND (
      (r.worker_id=uid AND r.status IN ('approved','rejected') AND r.decided_at>=now()-interval '24 hours')
      OR (r.status='pending' AND uid NOT IN (r.worker_id,r.requested_by)
        AND actor IN ('gerencia_general','admin_operaciones') AND EXISTS(
          SELECT 1 FROM public.transport_reviewers t WHERE t.user_id=uid AND t.enabled)))
 )
 SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.changed DESC),'[]') INTO result
 FROM (SELECT * FROM alerts ORDER BY changed DESC,event_id,version LIMIT 100) a;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.field_alerts() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_alerts() TO authenticated;
COMMIT;
