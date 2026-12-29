create table public.staff_profiles (
 user_id uuid primary key references public.app_user_access(user_id) on delete cascade,
 roles text[] not null check (cardinality(roles) between 2 and 3 and roles <@ array['admin_operaciones','ludica_vivencial','tecnica_higiene']),
 updated_at timestamptz not null default now()
);
alter table public.staff_profiles enable row level security;
revoke all on public.staff_profiles from public,anon,authenticated;

-- Administrative changes invalidate the previous set. The switch RPC restores
-- only the already authorized set, atomically, after changing the active role.
create function public.reset_staff_profiles() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.staff_profiles where user_id=old.user_id;
 return new;
end $$;
revoke all on function public.reset_staff_profiles() from public,anon,authenticated;
create trigger reset_staff_profiles after update on public.app_user_access
 for each row when (new.role is distinct from old.role or not new.active)
 execute function public.reset_staff_profiles();

create function public.staff_profile_options(p_target uuid default null, p_roles text[] default null,
 p_switch text default null, p_expected text default null, p_before text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); target uuid:=coalesce(p_target,auth.uid());
 selected text; available text[]; allowed constant text[]:=array['admin_operaciones','ludica_vivencial','tecnica_higiene'];
begin
 if actor is null or public.current_app_role() is null then raise exception 'Cuenta inactiva.';end if;
 if p_roles is not null or p_switch is not null then
   perform pg_advisory_xact_lock(hashtext('siggy_access_administration'));
 end if;
 if target<>actor and public.current_app_role() is distinct from 'gerencia_general' then
   raise exception 'Solo Dirección puede gestionar otros perfiles.';
 end if;
 if p_roles is not null or p_switch is not null then
   select role into selected from public.app_user_access where user_id=target and active for update;
 else
   select role into selected from public.app_user_access where user_id=target and active;
 end if;
 if selected is null then raise exception 'Cuenta inactiva.';end if;
 select roles into available from public.staff_profiles where user_id=target;
 available:=coalesce(available,array[selected]);
 if p_roles is not null or p_switch is not null then
   if not(selected=any(allowed)) or selected is distinct from p_expected or available is distinct from p_before then
     raise exception 'El perfil cambió. Actualiza antes de continuar.';
   end if;
   if p_roles is not null then
     if actor=target or p_switch is not null or not (p_roles <@ allowed) or
        not(selected=any(p_roles)) or cardinality(p_roles)>3 then raise exception 'Perfiles no permitidos.';end if;
     select array_agg(distinct r order by r) into available from unnest(p_roles) as r;
     delete from public.staff_profiles where user_id=target;
   else
     if target<>actor or not(p_switch=any(available)) or not(p_switch=any(allowed)) then
       raise exception 'Perfil no autorizado.';
     end if;
     update public.app_user_access set role=p_switch where user_id=actor;
     selected:=p_switch;
   end if;
   if cardinality(available)>1 then
     insert into public.staff_profiles(user_id,roles) values(target,available)
       on conflict(user_id) do update set roles=excluded.roles,updated_at=now();
   end if;
 end if;
 return jsonb_build_object('active',selected,'roles',available);
end $$;
revoke all on function public.staff_profile_options(uuid,text[],text,text,text[]) from public,anon;
grant execute on function public.staff_profile_options(uuid,text[],text,text,text[]) to authenticated;
