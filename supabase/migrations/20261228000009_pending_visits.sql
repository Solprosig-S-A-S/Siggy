create function public.decide_quote_with_visit(p_id uuid,p_revision timestamptz,p_actor uuid,p_approved boolean,p_hours numeric,p_retention numeric,p_scope_revision integer,p_visit text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare result jsonb;
begin
  if p_visit is null or p_visit !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$'
     or to_char(p_visit::timestamp,'YYYY-MM-DD"T"HH24:MI')<>p_visit or p_approved is not true then
    raise exception 'Revisa la fecha y la hora de la visita.';
  end if;
  result:=public.decide_quote(p_id,p_revision,p_actor,p_approved,p_hours,p_retention,p_scope_revision);
  if result ? 'net' then
    update public.activity_scheduling_requests r
      set payload=r.payload||jsonb_build_object('visitAt',p_visit)
      from public.cotizaciones q
      where q.id=p_id and r.quote_code=q.codigo_consecutivo and r.state='pending'
        and r.payload->>'quoteId'=q.id::text;
    if not found then raise exception 'No se pudo reservar el horario de la cotización. Revisa la agenda.'; end if;
  elsif not exists(select from public.activity_scheduling_requests where payload->>'quoteId'=p_id::text and payload->>'visitAt'=p_visit) then
    raise exception 'Esta cotización ya fue aprobada. Actualiza la agenda.';
  end if;
  return result;
end $$;
revoke all on function public.decide_quote_with_visit(uuid,timestamptz,uuid,boolean,numeric,numeric,integer,text) from public,anon,authenticated;
grant execute on function public.decide_quote_with_visit(uuid,timestamptz,uuid,boolean,numeric,numeric,integer,text) to service_role;

-- Only return reviewed receipts for coordinators. Workspaces are private.
create function public.pending_technical_visits() returns setof public.arl_intake
language sql stable security definer set search_path=public,pg_temp as $$
  select i.* from public.arl_intake i left join public.technical_workspaces w on w.id=i.project_id
  where public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene')
    and i.destination='technical' and not i.needs_review and i.at_time is not null
    and (i.project_id is null or (w.id is not null and w.payload->>'state' is distinct from 'closed'))
    and (i.order_id is null or exists (select from jsonb_array_elements(w.payload->'orders') o
      where o->>'id'=i.order_id::text and o->>'status'='active'))
    and not exists(select from jsonb_array_elements(w.payload->'activities') a
      join jsonb_array_elements(w.payload->'assignments') v on v->>'activityId'=a->>'id'
      where a->>'orderId'=i.order_id::text and v->>'status'<>'cancelled' and coalesce(v->>'start','')<>'')
  order by i.id
$$;
revoke all on function public.pending_technical_visits() from public,anon;
grant execute on function public.pending_technical_visits() to authenticated;
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime')
    and not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='arl_intake') then
    alter publication supabase_realtime add table public.arl_intake;
  end if;
end $$;
