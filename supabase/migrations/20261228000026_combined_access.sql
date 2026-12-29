-- Promote only accounts explicitly granted Operations. Preserve granted line permissions.
do $$
declare r record;
begin
 for r in select a.user_id,s.roles from public.app_user_access a
 join public.staff_profiles s using(user_id)
 where a.active and a.role in ('ludica_vivencial','tecnica_higiene')
 and 'admin_operaciones'=any(s.roles) for update of a
 loop
   update public.app_user_access set role='admin_operaciones' where user_id=r.user_id;
   insert into public.staff_profiles(user_id,roles) values(r.user_id,r.roles);
 end loop;
end $$;

create or replace function public.staff_profile_options(p_target uuid default null,p_roles text[] default null,
 p_switch text default null,p_expected text default null,p_before text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); target uuid:=coalesce(p_target,auth.uid());
 base text; available text[]; allowed constant text[]:=array['admin_operaciones','ludica_vivencial','tecnica_higiene'];
begin
 if p_switch is not null then raise exception 'Los accesos ya se aplican juntos. Actualiza SIGGY.';end if;
 if actor is null or public.current_app_role() is null then raise exception 'Cuenta inactiva.';end if;
 if p_roles is not null then perform pg_advisory_xact_lock(hashtext('siggy_access_administration'));end if;
 if target<>actor and public.current_app_role() is distinct from 'gerencia_general' then
   raise exception 'Solo Dirección administra los accesos.';
 end if;
 if p_roles is not null then
   if actor=target then raise exception 'No puedes cambiar tus propios permisos.';end if;
   select role into base from public.app_user_access where user_id=target and active for update;
 else
   select role into base from public.app_user_access where user_id=target and active;
 end if;
 if base is null then raise exception 'Cuenta inactiva.';end if;
 select roles into available from public.staff_profiles where user_id=target;
 available:=coalesce(available,array[base]);
 if p_roles is not null then
   if not(base=any(allowed)) or base is distinct from p_expected or available is distinct from p_before then
     raise exception 'Los accesos cambiaron. Actualiza antes de continuar.';
   end if;
   if cardinality(p_roles) not between 1 and 3 or array_ndims(p_roles)<>1 or
      array_position(p_roles,null) is not null or not(p_roles <@ allowed) then raise exception 'Accesos no permitidos.';end if;
   select array_agg(distinct r order by r) into available from unnest(p_roles) as r;
   if cardinality(available)>1 and not('admin_operaciones'=any(available)) then
     raise exception 'Para coordinar las dos líneas se necesita Operaciones.';
   end if;
   base:=case when 'admin_operaciones'=any(available) then 'admin_operaciones' else available[1] end;
   delete from public.staff_profiles where user_id=target;
   update public.app_user_access set role=base where user_id=target;
   if cardinality(available)>1 then
     insert into public.staff_profiles(user_id,roles) values(target,available);
   end if;
 end if;
 return jsonb_build_object('active',base,'roles',available);
end $$;

create or replace function public.get_my_app_access() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',a.role,'active',a.active,'display_name',a.display_name,
   'accesses',case when a.active then coalesce(s.roles,array[a.role]) else array[]::text[] end,
   'facilitator_id',(select f.id from public.facilitadores f where f.user_id=a.user_id and f.activo order by f.creado_en limit 1))
 from public.app_user_access a left join public.staff_profiles s using(user_id)
 where a.user_id=auth.uid()
$$;
