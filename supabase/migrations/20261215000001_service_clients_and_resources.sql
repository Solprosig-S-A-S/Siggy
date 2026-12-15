-- Clasificación independiente del canal tributario histórico de empresas.
create table public.service_company_profiles (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  kind text not null check (length(btrim(kind)) between 1 and 100),
  approved_by uuid,
  approved_at timestamptz,
  approved_email text,
  receipt text
);
alter table public.service_company_profiles enable row level security;
revoke all on public.service_company_profiles from public, anon, authenticated;
grant select, update on public.service_company_profiles to service_role;

create function public.service_companies() returns table (
  id uuid, name text, nit text, email text, kind text, approved boolean, sent boolean
) language sql stable security definer set search_path = '' as $$
  select e.id, e.nombre_razon_social::text, e.nit::text, e.contacto_email::text,
    coalesce(p.kind,'Sin clasificar'),
    coalesce(p.approved_email=e.contacto_email,false),
    coalesce(p.receipt is not null and p.approved_email=e.contacto_email,false)
  from public.empresas e left join public.service_company_profiles p on p.company_id=e.id
  where e.activo and public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
  order by e.nombre_razon_social,e.id
$$;

create function public.register_service_company(p_name text, p_nit text, p_email text, p_kind text, p_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if public.current_app_role() is null or public.current_app_role() not in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') then
    raise exception 'Tu perfil no puede registrar empresas.';
  end if;
  if coalesce(btrim(p_kind),'')='' then raise exception 'Indica el tipo de empresa.'; end if;
  if p_id is null then
    if coalesce(btrim(p_name),'')='' or coalesce(p_nit,'') !~ '^[0-9][0-9.-]{2,19}$'
      or coalesce(p_email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
      raise exception 'Revisa la razón social, el NIT y el correo.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(regexp_replace(p_nit,'[^0-9]','','g'),0));
    if exists(select 1 from public.empresas where regexp_replace(nit,'[^0-9]','','g')=regexp_replace(p_nit,'[^0-9]','','g')) then
      raise exception 'El NIT ya está registrado. Selecciona la empresa existente.';
    end if;
    insert into public.empresas(nombre_razon_social,nit,contacto_email,canal)
      values(btrim(p_name),p_nit,btrim(p_email),'PARTICULAR') returning id into cid;
  else
    select id into strict cid from public.empresas where id=p_id and activo for update;
    if exists(select 1 from public.service_company_profiles where company_id=cid) and
      public.current_app_role() not in ('gerencia_general','admin_operaciones') then
      raise exception 'Solo Operaciones o Dirección pueden reclasificar una empresa.';
    end if;
  end if;
  insert into public.service_company_profiles(company_id,kind) values(cid,btrim(p_kind))
  on conflict(company_id) do update set kind=excluded.kind;
  return cid;
end $$;

create function public.approve_service_company(p_id uuid,p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.current_app_role()::text,'') not in ('gerencia_general','admin_operaciones') then
    raise exception 'Se requiere aprobación comercial.';
  end if;
  update public.service_company_profiles p set approved_by=auth.uid(), approved_at=now(),
    approved_email=p_email,receipt=null
  from public.empresas e where e.id=p.company_id and e.id=p_id and e.activo and e.contacto_email=p_email
    and p.approved_email is distinct from p_email;
  if not found then raise exception 'Actualiza el directorio y verifica el tipo y el correo de la empresa.'; end if;
end $$;

-- Una ficha por versión cotizada o por proyecto directo. Solo se comparte la proyección operativa.
create table public.service_briefs (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid unique references public.cotizaciones(id) on delete cascade,
  workspace_id uuid unique references public.technical_workspaces(id) on delete cascade,
  payer uuid not null references public.empresas(id),
  beneficiary uuid not null references public.empresas(id),
  kind text not null check(kind in ('project','single')),
  service_type text not null check(length(btrim(service_type)) between 1 and 160),
  description text not null check(length(btrim(description)) between 1 and 4000),
  base numeric(16,2) not null check(base>0),
  vat numeric(16,2) not null check(vat>=0),
  withholding_pct numeric(6,3) not null check(withholding_pct between 0 and 100),
  resource numeric(16,2) not null check(resource>0),
  hours numeric(12,4) not null check(hours>0),
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  check(num_nonnulls(quote_id,workspace_id)=1),
  check(resource<=base-round(base*withholding_pct/100,2))
);
alter table public.service_briefs enable row level security;
revoke all on public.service_briefs from public,anon,authenticated;

create table public.service_scopes (
  quote_id uuid primary key references public.cotizaciones(id) on delete cascade,
  payer uuid not null references public.empresas(id), beneficiary uuid not null references public.empresas(id),
  kind text not null check(kind in ('project','single')),
  service_type text not null check(length(btrim(service_type)) between 1 and 160),
  description text not null check(length(btrim(description)) between 1 and 4000),
  revision integer not null default 1,
  updated_by uuid not null
);
alter table public.service_scopes enable row level security;
revoke all on public.service_scopes from public,anon,authenticated;

create function public.quotation_service_scope(p_code text, p_change jsonb default null)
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
    insert into public.service_scopes(quote_id,payer,beneficiary,kind,service_type,description,updated_by)
      values(q.id,(p_change->>'payer')::uuid,q.empresa_id,p_change->>'kind',p_change->>'service_type',p_change->>'description',auth.uid())
      on conflict(quote_id) do update set payer=excluded.payer,beneficiary=excluded.beneficiary,
      kind=excluded.kind,service_type=excluded.service_type,description=excluded.description,
      revision=service_scopes.revision+1,updated_by=excluded.updated_by returning * into s;
  end if;
  if s.quote_id is null then return null; end if;
  return to_jsonb(s)-'updated_by';
end $$;
revoke execute on function public.quotation_service_scope(text,jsonb) from public,anon;
grant execute on function public.quotation_service_scope(text,jsonb) to authenticated;

create function public.service_type_options() returns setof text language sql stable security definer set search_path = '' as $$
  select distinct service_type from public.service_briefs
    where public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
  union select service_type from public.service_scopes
    where public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
$$;
revoke execute on function public.service_type_options() from public,anon;
grant execute on function public.service_type_options() to authenticated;

create function public.protect_service_quote() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.service_briefs where quote_id=old.id) and
    (new.empresa_id,new.base_gravable,new.valor_iva,new.subtotal_operativo) is distinct from
    (old.empresa_id,old.base_gravable,old.valor_iva,old.subtotal_operativo) then
    raise exception 'La versión ya tiene recursos autorizados. Crea una nueva versión para modificar sus valores.';
  end if;
  return new;
end $$;
revoke execute on function public.protect_service_quote() from public,anon,authenticated;
create trigger protect_service_quote after update on public.cotizaciones
for each row execute function public.protect_service_quote();

create function public.get_service_brief(p_code text, p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.service_briefs; w jsonb; q uuid; r text:=public.current_app_role();
begin
  if r is null or r not in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial') then raise exception 'Acceso restringido.'; end if;
  if p_workspace is not null then
    if r='ludica_vivencial' then raise exception 'Acceso restringido.'; end if;
    select payload into strict w from public.technical_workspaces where id=p_workspace;
    q:=(w->'core'->>'quoteId')::uuid;
  else
    select id into q from public.cotizaciones where codigo_consecutivo=p_code and
      (public.app_can_use_line(linea_operativa::text) or (r='tecnica_higiene' and public.quotation_accepted(id)));
  end if;
  select * into b from public.service_briefs where quote_id=q or workspace_id=p_workspace;
  if not found then return null; end if;
  return (to_jsonb(b)-array['approved_by','base','vat','withholding_pct']) ||
    case when r in ('gerencia_general','admin_operaciones') then
      jsonb_build_object('base',b.base,'vat',b.vat,'withholding_pct',b.withholding_pct) else '{}'::jsonb end;
end $$;

create function public.check_service_limits(w jsonb, b public.service_briefs) returns void
language plpgsql set search_path = '' as $$
declare assigned numeric; planned numeric; reserved numeric; cost numeric; paid numeric; extra numeric;
begin
  if (w->'core'->>'kind') is distinct from b.kind then raise exception 'Ajusta la modalidad del proyecto a la ficha comercial.'; end if;
  if nullif(w->'core'->>'companyNit','') is distinct from (select nit from public.empresas where id=b.beneficiary) then
    raise exception 'El NIT de la usuaria debe coincidir con el pase comercial.';
  end if;
  select coalesce(sum((p->>'authorizedAmount')::numeric),0),
    coalesce(sum((p->>'reserveAmount')::numeric+(p->>'fixedCosts')::numeric),0)
    into planned,reserved from jsonb_array_elements(w->'periods') p where p->>'approved'='true';
  with allocations as (
    select a,case when a->>'status'='cancelled' then
      (select coalesce(sum((e->>'recognizedHours')::numeric),0) from jsonb_array_elements(w->'executions') e
        where e->>'assignmentId'=a->>'id' and e->>'review'='approved')
      else (a->>'hours')::numeric end as h from jsonb_array_elements(w->'assignments') a
  ) select coalesce(sum(h),0),coalesce(sum(h*(a->>'hourlyPay')::numeric),0) into assigned,cost from allocations;
  if assigned>b.hours+0.0001 then raise exception 'Las asignaciones superan las horas del pase comercial.'; end if;
  if planned>b.resource or cost+reserved>b.resource+0.01 then raise exception 'Se superó el recurso operativo del pase comercial.'; end if;
  select coalesce(sum((m->>'amount')::numeric) filter(where m->>'type' in ('expense','consultant_payment')),0),
    coalesce(sum((m->>'amount')::numeric) filter(where m->>'type'='additional_resource'),0)
    into paid,extra from jsonb_array_elements(w->'finance') m where m->>'status'='paid';
  if paid>b.resource+extra+0.01 then raise exception 'Los pagos superan el recurso disponible del proyecto.'; end if;
end $$;

create function public.authorize_service_brief(p_code text,p_workspace uuid,p_input jsonb)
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
  insert into public.service_briefs(quote_id,workspace_id,payer,beneficiary,kind,service_type,description,base,vat,withholding_pct,resource,hours,approved_by)
    values(q.id,p_workspace,b.payer,b.beneficiary,p_input->>'kind',p_input->>'service_type',p_input->>'description',
      b.base,b.vat,(p_input->>'withholding_pct')::numeric,(p_input->>'resource')::numeric,(p_input->>'hours')::numeric,auth.uid()) returning * into b;
  if w is not null then perform public.check_service_limits(w,b); end if;
  return public.get_service_brief(p_code,p_workspace);
end $$;

create function public.guard_service_limits() returns trigger language plpgsql security definer set search_path = '' as $$
declare b public.service_briefs; item jsonb; old_period jsonb;
begin
  if tg_op='INSERT' and new.payload->'core'->>'quoteId' is not null then
    perform 1 from public.cotizaciones where id=(new.payload->'core'->>'quoteId')::uuid for update;
  end if;
  select * into b from public.service_briefs where workspace_id=new.id or quote_id=(new.payload->'core'->>'quoteId')::uuid;
  if found then perform public.check_service_limits(new.payload,b); end if;
  for item in select p from jsonb_array_elements(new.payload->'periods') p where p ? 'expenseLines' loop
    select p into old_period from jsonb_array_elements(old.payload->'periods') p where p->>'id'=item->>'id';
    if old_period is not distinct from item then continue; end if;
    if item->'expenseLines' is not distinct from old_period->'expenseLines'
      and item->'fixedCosts' is distinct from old_period->'fixedCosts' then
      raise exception 'Actualiza el desglose de costos en Planeación por cliente.';
    end if;
    if jsonb_typeof(item->'expenseLines') is distinct from 'array'
      or exists(select 1 from jsonb_array_elements(item->'expenseLines') line
        where jsonb_typeof(line->'amount') is distinct from 'number' or jsonb_typeof(line->'quantity') is distinct from 'number'
          or (line->>'amount')::numeric<0 or (line->>'quantity')::numeric<=0 or coalesce(btrim(line->>'label'),'')='')
      or abs((item->>'fixedCosts')::numeric - (select coalesce(sum((line->>'quantity')::numeric*(line->>'amount')::numeric),0)
        from jsonb_array_elements(item->'expenseLines') line))>0.01 then
      raise exception 'El desglose de gastos no coincide con los costos fijos del mes.';
    end if;
  end loop;
  return new;
end $$;
create trigger guard_service_limits before insert or update of payload on public.technical_workspaces
for each row execute function public.guard_service_limits();

revoke execute on function public.check_service_limits(jsonb,public.service_briefs), public.guard_service_limits() from public,anon,authenticated;
revoke execute on function public.service_companies(),public.register_service_company(text,text,text,text,uuid),public.approve_service_company(uuid,text),
  public.get_service_brief(text,uuid),public.authorize_service_brief(text,uuid,jsonb) from public,anon;
grant execute on function public.service_companies(),public.register_service_company(text,text,text,text,uuid),public.approve_service_company(uuid,text),
  public.get_service_brief(text,uuid),public.authorize_service_brief(text,uuid,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('service-company-files','service-company-files',false,26214400,
 array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict(id) do nothing;
create policy service_documents_read on storage.objects for select to authenticated using (
  bucket_id='service-company-files' and public.current_app_role() in ('gerencia_general','admin_operaciones')
);
create policy service_documents_write on storage.objects for insert to authenticated with check (
  bucket_id='service-company-files' and public.current_app_role() in ('gerencia_general','admin_operaciones')
  and exists(select 1 from public.service_companies() e where e.id::text=(storage.foldername(name))[1])
);
