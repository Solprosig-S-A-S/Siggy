-- Private, version-specific intake. The existing link decides quote and recipient.
create table public.customer_inquiries (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.cotizaciones(id),
  recipient text not null check (recipient in ('empresa','arl')),
  subject text not null check (subject in ('Consulta','Cambio solicitado','Nuevo servicio','Reclamación')),
  body text not null check (length(btrim(body)) between 5 and 1200),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid
);
alter table public.customer_inquiries enable row level security;
revoke all on public.customer_inquiries from public,anon,authenticated;
create index customer_inquiries_queue on public.customer_inquiries(created_at desc,id);
create index customer_inquiries_source on public.customer_inquiries(quote_id,recipient,created_at);

create function public.submit_customer_inquiry(p_hash text,p_subject text,p_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare review jsonb; q uuid; r text; ticket uuid;
begin
  review:=public.quotation_link_access(p_hash,false);
  if review is null then return null; end if;
  q:=(review->>'quoteId')::uuid;
  r:=review->>'kind';
  if p_subject is null or p_subject not in ('Consulta','Cambio solicitado','Nuevo servicio','Reclamación')
    or p_body is null or length(btrim(p_body)) not between 5 and 1200 then return null; end if;
  select id into ticket from public.customer_inquiries where quote_id=q and recipient=r and subject=p_subject and body=btrim(p_body);
  if found then return ticket; end if;
  if (select count(*) from public.customer_inquiries where quote_id=q and recipient=r and created_at>now()-interval '24 hours')>=10 then return null; end if;
  insert into public.customer_inquiries(quote_id,recipient,subject,body)
    values(q,r,p_subject,btrim(p_body)) returning id into ticket;
  return ticket;
end $$;

create function public.list_customer_inquiries()
returns table(id uuid,code text,recipient text,subject text,body text,created_at timestamptz,resolved_at timestamptz)
language sql stable security definer set search_path='' as $$
  select m.id,q.codigo_consecutivo::text,m.recipient,m.subject,m.body,m.created_at,m.resolved_at
  from public.customer_inquiries m join public.cotizaciones q on q.id=m.quote_id
  where public.is_admin_operaciones() is true order by m.created_at desc,m.id
$$;

create function public.resolve_customer_inquiry(p_id uuid,p_resolved boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if public.is_admin_operaciones() is not true or auth.uid() is null or p_resolved is null then raise exception 'Acceso denegado.'; end if;
  update public.customer_inquiries set resolved_at=case when p_resolved then now() end,
    resolved_by=case when p_resolved then auth.uid() end where id=p_id and (resolved_at is null)=p_resolved;
  return found;
end $$;
revoke execute on function public.submit_customer_inquiry(text,text,text),public.list_customer_inquiries(),public.resolve_customer_inquiry(uuid,boolean) from public,anon,authenticated;
grant execute on function public.submit_customer_inquiry(text,text,text) to service_role;
grant execute on function public.list_customer_inquiries(),public.resolve_customer_inquiry(uuid,boolean) to authenticated;
