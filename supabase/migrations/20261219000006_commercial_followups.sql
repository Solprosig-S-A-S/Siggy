-- Contact stages are independent from approval, dispatch and acceptance.
create table public.commercial_followups(
  quote_id uuid not null references public.cotizaciones(id) on delete cascade,
  revision integer not null check(revision>0),
  author_id uuid not null,
  stage text not null check(stage in ('Por contactar','En conversación','Esperando respuesta','Seguimiento cerrado')),
  note text not null check(length(note)<=1000),
  due date,
  logged_at timestamptz not null default now(),
  primary key (quote_id,revision)
);
alter table public.commercial_followups enable row level security;
revoke all on public.commercial_followups from public,anon,authenticated;

create function public.commercial_activity()
returns table(code text,revision integer,stage text,note text,due date,logged_at timestamptz)
language sql stable security definer set search_path='' as $$
  select q.codigo_consecutivo::text,f.revision,f.stage,f.note,f.due,f.logged_at
  from public.commercial_followups f join public.cotizaciones q on q.id=f.quote_id
  where public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial')
  and public.app_can_use_line(q.linea_operativa::text) order by f.quote_id,f.revision desc
$$;

create function public.add_commercial_followup(p_code text,p_version int,p_stage text,p_note text,p_due date)
returns integer language plpgsql security definer set search_path='' as $$
declare qid uuid; v int;
begin
  if auth.uid() is null or coalesce(public.current_app_role()::text,'') not in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial')
    then raise exception 'Acceso denegado.'; end if;
  select id into strict qid from public.cotizaciones where codigo_consecutivo=p_code
    and public.app_can_use_line(linea_operativa::text) for update;
  select coalesce(max(revision),0) into v from public.commercial_followups where quote_id=qid;
  if p_version is distinct from v then raise exception 'El seguimiento cambió. Actualiza y vuelve a intentarlo.'; end if;
  if (p_stage='Seguimiento cerrado' and p_due is not null) or (p_due is not null and not isfinite(p_due))
    then raise exception 'Revisa la fecha de seguimiento.'; end if;
  insert into public.commercial_followups(quote_id,revision,author_id,stage,note,due)
  values(qid,v+1,auth.uid(),p_stage,btrim(p_note),p_due);
  return v+1;
end $$;
revoke execute on function public.commercial_activity(), public.add_commercial_followup(text,int,text,text,date) from public,anon;
grant execute on function public.commercial_activity(), public.add_commercial_followup(text,int,text,text,date) to authenticated;

-- Calendaring consumes the pending request. Preserve the source of the acceptance for the CRM.
create function public.commercial_dispatch_state()
returns table(quote_id uuid,code text,dispatched_at timestamptz,accepted boolean)
language sql stable security definer set search_path='' as $$
  select q.id,q.codigo_consecutivo::text,q.fecha_despacho,public.quotation_accepted(q.id)
  from public.cotizaciones q
  where public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial')
    and public.app_can_use_line(q.linea_operativa::text) and q.estado::text='DESPACHADO'
  order by q.id
$$;
revoke execute on function public.commercial_dispatch_state() from public,anon;
grant execute on function public.commercial_dispatch_state() to authenticated;
