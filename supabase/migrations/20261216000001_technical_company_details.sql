create table public.service_company_contacts (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  contact_position varchar(150),
  billing_email varchar(150)
);

alter table public.service_company_contacts enable row level security;
revoke all on public.service_company_contacts from public, anon, authenticated;

create function public.technical_company_details(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(public.current_app_role()::text, '') not in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') then
    raise exception 'Tu perfil no puede consultar esta ficha.';
  end if;
  select jsonb_strip_nulls(jsonb_build_object(
    'municipality',e.municipio_predeterminado,'address',e.direccion,
    'contactName',e.contacto_nombre,'contactPhone',e.contacto_telefono,
    'contactPosition',c.contact_position,'billingEmail',c.billing_email
  )) into result
  from public.empresas e
  left join public.service_company_contacts c on c.company_id=e.id
  where e.id=p_id and e.activo;
  if result is null then raise exception 'Empresa no disponible.'; end if;
  return result;
end $$;

create function public.save_technical_company(p_id uuid, p_fields jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cid uuid := p_id; result jsonb; billing text := nullif(btrim(p_fields->>'billingEmail'),'');
begin
  if coalesce(public.current_app_role()::text, '') not in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') then
    raise exception 'Tu perfil no puede guardar esta ficha.';
  end if;
  if jsonb_typeof(p_fields) is distinct from 'object' then raise exception 'Revisa la ficha de la empresa.'; end if;
  if billing is not null and billing !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Revisa el correo de facturación.';
  end if;
  if cid is null then
    cid := public.register_service_company(p_fields->>'name', p_fields->>'nit', p_fields->>'email', p_fields->>'kind');
  end if;
  update public.empresas set
    municipio_predeterminado=nullif(btrim(p_fields->>'municipality'),''),
    direccion=nullif(btrim(p_fields->>'address'),''),
    contacto_nombre=nullif(btrim(p_fields->>'contactName'),''),
    contacto_telefono=nullif(btrim(p_fields->>'contactPhone'),'')
  where id=cid and activo;
  if not found then raise exception 'Empresa no disponible.'; end if;
  insert into public.service_company_contacts(company_id,contact_position,billing_email)
    values(cid,nullif(btrim(p_fields->>'contactPosition'),''),billing)
    on conflict(company_id) do update set contact_position=excluded.contact_position, billing_email=excluded.billing_email;
  select to_jsonb(c) into result from public.service_companies() c where c.id=cid;
  return result || jsonb_build_object('details', public.technical_company_details(cid));
end $$;

revoke execute on function public.technical_company_details(uuid), public.save_technical_company(uuid,jsonb) from public, anon;
grant execute on function public.technical_company_details(uuid), public.save_technical_company(uuid,jsonb) to authenticated;
