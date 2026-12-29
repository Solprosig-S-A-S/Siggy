BEGIN;
-- Preserve role checks and the original commercial amounts on existing cards.
do $patch$
declare command text;
begin
 command:=pg_get_functiondef('public.operation_card(text,uuid,jsonb,integer)'::regprocedure);
 if position('from public.assignment_team(key_name))' in command)=0 or position('''fixedHours'',case' in command)=0 then
  raise exception 'Unexpected operation_card definition';
 end if;
 command:=replace(command,'from public.assignment_team(key_name))',
  'from public.assignment_team(key_name) member where not public.assignment_declined(member.ev,member.person))');
 command:=replace(command,'''fixedHours'',case',$snippet$
 'quoteTotal',case when p_kind='quote' and role_name<>'field' then q.total_propuesta end,
 'authorizedBudget',case when p_kind='quote' and role_name<>'field' then b.resource end,
 'fixedHours',case$snippet$);
 execute command;
end $patch$;

create or replace function public.check_individual_hours() returns trigger
language plpgsql security definer set search_path='' as $$
declare key1 text; cap numeric; used numeric;
begin
 if new.invalidated_at is not null then return new;end if;
 key1:=public.assignment_key(new.event_id);
 if key1 like 'arl:%' then
   select minutes into cap from public.arl_intake where id=split_part(key1,':',2)::uuid and destination='ludic' for update;
 elsif key1 like 'quote:%' then
   select round(b.hours*60) into cap from public.service_briefs b where quote_id=split_part(key1,':',2)::uuid for update;
 end if;
 if cap is null then
   select (body->>'totalMinutes')::numeric into cap from public.order_cards where k=key1 for update;
 end if;
 if cap is not null then
   select sum(m.mins) into used from public.assignment_team(key1) m where not public.assignment_declined(m.ev,m.person);
   if used>cap then raise exception 'Se exceden las horas de personal de la orden. Revisa el reparto.';end if;
 end if;
 return new;
end $$;

create function public.proof_signal(object_path text) returns text language sql stable set search_path='' as $$
 select encode(sha256(convert_to(object_path||'|'||(now() at time zone 'America/Bogota')::date::text,'UTF8')),'hex')
$$;
revoke all on function public.proof_signal(text) from public,anon,authenticated;
create or replace function public.pending_proof_corrections() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('event_id',ev,'kind','correction','signals',signals,'title',title,
 'version',extract(epoch from changed)::text||'/'||(now() at time zone 'America/Bogota')::date::text)
 order by changed desc),'[]') from (
 select p.event_id ev,e.title,max(p.reviewed_at) changed,jsonb_agg(public.proof_signal(p.path)) signals
 from public.assignment_proofs p join public.calendar_events e on e.id=p.event_id
 where p.worker_id=auth.uid() and not p.replaced and p.status='returned' and public.proof_access(p.path,false)
 group by p.event_id,e.title) pending
$$;
create or replace function public.background_proof_signals(p_ticket text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare worker uuid;
begin
 if p_ticket is null or length(p_ticket)<>72 then return '[]';end if;
 select s.user_id into worker from public.android_proof_tickets t
 join auth.sessions s on s.id=t.session_id
 join auth.users u on u.id=s.user_id
 join public.app_user_access a on a.user_id=s.user_id and a.active
 where t.ticket_hash=sha256(convert_to(p_ticket,'UTF8')) and t.expires_at>now()
 and (s.not_after is null or s.not_after>now())
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 and exists(select from public.facilitadores f where f.user_id=s.user_id and f.activo);
 if worker is null then return '[]';end if;
 return coalesce((select jsonb_agg(public.proof_signal(p.path))
 from public.assignment_proofs p join public.calendar_events e on e.id=p.event_id
  where p.worker_id=worker and not p.replaced and p.status='returned' and p.reviewed_at is not null
  and e.status::text<>'cancelled' and (e.assigned_worker_id=worker or worker=any(e.co_workers))
  and p.title=any(public.activity_files(e.id))
  and not public.assignment_declined(e.id,worker)
  and not exists(select from public.coordination_history h where h.ev=e.id and h.worker=p.worker_id
    and h.action in ('removed','declined') and h.changed>=p.submitted)
 ),'[]');
end $$;
-- Original field evidence stays available even when a second package is submitted.
create table public.field_evidence_versions(
 id uuid primary key default gen_random_uuid(),
 quote_id uuid not null references public.cotizaciones(id),
 facilitator_id uuid not null references public.facilitadores(id),
 actor uuid not null,
 attendance text not null,
 photos text[] not null,
 notes text,
 received_at timestamptz not null default now(),
 unique(quote_id,facilitator_id,attendance)
);
alter table public.field_evidence_versions enable row level security;
revoke all on public.field_evidence_versions from public,anon,authenticated;
grant select on public.field_evidence_versions to authenticated;
create policy evidence_reader on public.field_evidence_versions for select to authenticated
 using(public.current_app_role() in ('admin_operaciones','gerencia_general') or
   (public.current_app_role()='facilitador_externo' and actor=auth.uid()));

create or replace function public.rpc_registrar_evidencia_campo_facilitador(
 p_cotizacion_id uuid,p_facilitador_id uuid,p_acta_asistencia_url text,p_fotos_ejecucion_urls text[],p_observaciones_campo text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor_id uuid:=auth.uid(); support_id uuid; package_id uuid; version_id uuid; role_name text:=public.current_app_role();
begin
 if actor_id is null or role_name is null or role_name not in ('admin_operaciones','gerencia_general','facilitador_externo') then
   raise exception 'Cuenta sin acceso a entregas';end if;
 perform 1 from public.cotizaciones q join public.facilitadores f on f.id=q.facilitador_asignado_id
 where q.id=p_cotizacion_id and f.id=p_facilitador_id and f.activo
 and (role_name<>'facilitador_externo' or f.user_id=actor_id) for update of q;
 if not found then raise exception 'Revisa la asignación de la cotización.';end if;
 select id into support_id from public.validaciones_seguridad_social
 where facilitador_id=p_facilitador_id and verificado_por_operaciones and not bloqueado_para_servicio
 and periodo_mes_anio=to_char(now() at time zone 'America/Bogota','YYYY-MM')
 order by creado_en desc limit 1;
 if not found then raise exception 'Se requiere seguridad social aprobada para este mes.';end if;
 if not exists(select from storage.objects o where o.bucket_id='auditoria-operaciones'
   and o.owner_id=actor_id::text and o.name like actor_id::text||'/actas/%'
   and 'storage://auditoria-operaciones/'||o.name=p_acta_asistencia_url)
 or coalesce(cardinality(p_fotos_ejecucion_urls),0)<1 or exists(
   select from unnest(p_fotos_ejecucion_urls) photo where not exists(
     select from storage.objects o where o.bucket_id='dinamicas-galeria'
     and o.owner_id=actor_id::text and o.name like actor_id::text||'/ejecucion/%'
     and 'storage://dinamicas-galeria/'||o.name=photo))
 then raise exception 'Verifica el acta y las fotos subidas desde esta cuenta.';end if;
 insert into public.field_evidence_versions(quote_id,facilitator_id,actor,attendance,photos,notes)
 values(p_cotizacion_id,p_facilitador_id,actor_id,p_acta_asistencia_url,p_fotos_ejecucion_urls,p_observaciones_campo)
 on conflict do nothing returning id into version_id;
 if version_id is not null then
   insert into public.auditoria_sura_paquetes as package(cotizacion_id,facilitador_id,validacion_pila_id,
    acta_asistencia_firmada_url,fotos_ejecucion_urls,observaciones_facilitador_campo,estado_radicacion_sura)
   values(p_cotizacion_id,p_facilitador_id,support_id,p_acta_asistencia_url,p_fotos_ejecucion_urls,p_observaciones_campo,'EVIDENCIA_PENDIENTE_AUDITORIA')
   on conflict(cotizacion_id) do update set
     facilitador_id=excluded.facilitador_id,validacion_pila_id=excluded.validacion_pila_id,
     acta_asistencia_firmada_url=excluded.acta_asistencia_firmada_url,
     fotos_ejecucion_urls=excluded.fotos_ejecucion_urls,observaciones_facilitador_campo=excluded.observaciones_facilitador_campo
   where package.estado_radicacion_sura='EVIDENCIA_PENDIENTE_AUDITORIA' and package.numero_radicado_sura is null and package.fecha_radicacion is null
   returning id into package_id;
   if package_id is null then raise exception 'Operaciones debe revisar el paquete ya tramitado.';end if;
 else
   select id into package_id from public.auditoria_sura_paquetes where cotizacion_id=p_cotizacion_id;
   if not exists(select from public.field_evidence_versions v where v.quote_id=p_cotizacion_id and v.facilitator_id=p_facilitador_id
     and v.actor=actor_id and v.attendance=p_acta_asistencia_url and v.photos=p_fotos_ejecucion_urls and v.notes is not distinct from p_observaciones_campo)
     then raise exception 'Esta acta ya existe con otra entrega.';end if;
 end if;
 return jsonb_build_object('status','EVIDENCIA_CAMPO_REGISTRADA','paquete_auditoria_id',package_id);
end $$;
revoke all on function public.rpc_registrar_evidencia_campo_facilitador(uuid,uuid,text,text[],text) from public,anon;
grant execute on function public.rpc_registrar_evidencia_campo_facilitador(uuid,uuid,text,text[],text) to authenticated;
notify pgrst,'reload schema';
COMMIT;
