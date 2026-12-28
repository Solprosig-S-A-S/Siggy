-- Conserva la evidencia histórica sin trasladar su aprobación al nuevo turno.
create function public.assignment_declined(p_event uuid,p_worker uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select action in ('declined','removed') from public.coordination_history
  where ev=p_event and worker=p_worker order by id desc limit 1),false)
$$;
create function public.assignment_generation(p_event uuid,p_worker uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce((select h.id::text from public.coordination_history h
  where ev=p_event and worker=p_worker and action='assigned' order by h.id desc limit 1),'0')
$$;

create function public.archive_assignment_documents() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.action in ('removed','declined') then
   update public.assignment_proofs set replaced=true
    where event_id=new.ev and worker_id=new.worker and not replaced;
 end if;
 return new;
end $$;
create trigger archive_assignment_documents after insert on public.coordination_history
 for each row execute function public.archive_assignment_documents();

update public.assignment_proofs p set replaced=true where not replaced and exists(
 select from public.coordination_history h where h.ev=p.event_id and h.worker=p.worker_id
 and h.action in ('removed','declined') and h.changed>=p.submitted);

-- La persona, la visita y la generación deben coincidir incluso si el teléfono reintenta.
create function public.submit_assignment_file(p_event uuid,p_title text,p_path text,p_previous text,p_stamp text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); prior public.assignment_proofs;
begin
 perform 1 from public.calendar_events where id=p_event and status::text<>'cancelled'
   and (assigned_worker_id=u or u=any(co_workers)) for update;
 if not found or public.assignment_declined(p_event,u) then raise exception 'La asignación está retirada o rechazada.';end if;
 perform public.my_visit_brief(p_event);
 if p_stamp is distinct from public.assignment_generation(p_event,u) then
   raise exception 'La asignación cambió. Actualiza la ficha y selecciona el archivo de nuevo.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended((select coalesce(technical_activity_id,id)::text from public.calendar_events where id=p_event),1));
 perform 1 from public.order_cards where k=public.assignment_key(p_event) for update;
 if p_title is null or p_path is null or not p_title=any(public.activity_files(p_event))
    or split_part(p_path,'/',2)<>p_event::text or not public.proof_access(p_path,true)
    or not exists(select from storage.objects s where s.bucket_id='assignment-proofs' and s.name=p_path and s.owner_id=u::text
      and not exists(select from public.coordination_history h where h.ev=p_event and h.worker=u
        and h.action in ('removed','declined') and h.changed>=s.created_at))
    then raise exception 'Verifica el archivo de la asignación vigente.'; end if;
 select * into prior from public.assignment_proofs where event_id=p_event and worker_id=u and title=p_title and not replaced for update;
 if prior.path=p_path then return public.assignment_list(p_event,u);end if;
 if prior.path is distinct from p_previous or (prior.path is not null and prior.status<>'returned') then raise exception 'Actualiza tus entregas';end if;
 update public.assignment_proofs set replaced=true where path=prior.path;
 insert into public.assignment_proofs(event_id,worker_id,title,path) values(p_event,u,p_title,p_path);
 return public.assignment_list(p_event,u);
end $$;
create or replace function public.assignment_files(p_event uuid,p_title text default null,p_path text default null,p_previous text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 perform public.my_visit_brief(p_event);
 if p_title is null then
   if public.assignment_declined(p_event,u) then return '[]'::jsonb;end if;
   return public.assignment_list(p_event,u);
 end if;
 -- Las aplicaciones anteriores carecen de sello y solo pueden entregar en su primera asignación.
 if exists(select from public.coordination_history where ev=p_event and worker=u and action in ('removed','declined')) then
   raise exception 'Actualiza la aplicación y revisa la nueva asignación.';
 end if;
 return public.submit_assignment_file(p_event,p_title,p_path,p_previous,public.assignment_generation(p_event,u));
end $$;
revoke all on function public.assignment_declined(uuid,uuid),public.assignment_generation(uuid,uuid),public.archive_assignment_documents(),public.submit_assignment_file(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_assignment_file(uuid,text,text,text,text) to authenticated;

do $migration$
declare src text; before_src text; fn regprocedure;
begin
 foreach fn in array array['public.proof_access(text,boolean)'::regprocedure,'public.assignment_list(uuid,uuid)'::regprocedure,
 'public.review_assignment(uuid,uuid,text,text,text)'::regprocedure,'public.check_assignment_claim()'::regprocedure,
 'public.billable_work_internal(text,uuid,text)'::regprocedure,'public.operation_card(text,uuid,jsonb,integer)'::regprocedure] loop
   before_src:=pg_get_functiondef(fn);
   src:=case fn
     when 'public.proof_access(text,boolean)'::regprocedure then
       replace(before_src,'return exists(select from public.calendar_events','return not public.assignment_declined(ev,auth.uid()) and exists(select from public.calendar_events')
     when 'public.assignment_list(uuid,uuid)'::regprocedure then
       replace(before_src,'''title'',t,','''generation'',public.assignment_generation(ev,person),''title'',t,')
     when 'public.review_assignment(uuid,uuid,text,text,text)'::regprocedure then
       replace(before_src,'select * into strict z from public.assignment_team',$body$if public.assignment_declined(p_event,p_worker) then raise exception 'No puedes revisar una asignación rechazada o retirada.';end if;
 select * into strict z from public.assignment_team$body$)
     when 'public.check_assignment_claim()'::regprocedure then
       replace(before_src,'checklist:=public.assignment_list(ev,worker);',$body$if public.assignment_declined(ev,worker) then raise exception 'No se puede cobrar una asignación rechazada o retirada.';end if;
   checklist:=public.assignment_list(ev,worker);$body$)
     when 'public.billable_work_internal(text,uuid,text)'::regprocedure then
       replace(before_src,'WHERE NOT EXISTS (select from jsonb_array_elements(public.assignment_list','WHERE NOT public.assignment_declined(s.event_id,s.worker) AND NOT EXISTS (select from jsonb_array_elements(public.assignment_list')
     else replace(before_src,'''executed'',public.executed_minutes','''declined'',public.assignment_declined(z.ev,z.person),''executed'',public.executed_minutes')
   end;
   if src=before_src then raise exception 'Contrato inesperado en %',fn;end if;
   execute src;
 end loop;
end $migration$;
