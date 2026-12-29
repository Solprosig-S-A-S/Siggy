BEGIN;
alter table public.assignment_proofs add column annotations jsonb not null default '[]';
create index proof_returns_by_worker on public.assignment_proofs(worker_id,event_id)
 where not replaced and status='returned';

create or replace function public.proof_access(file_name text, writing boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare ev uuid;
begin
 if auth.uid() is null or public.current_app_role() is null then return false;end if;
 if writing then
   if file_name !~ ('^'||auth.uid()::text||'/[a-f0-9-]{36}/[a-f0-9-]{36}[.](pdf|png|jpg)$') then return false;end if;
   ev:=split_part(file_name,'/',2)::uuid;
   return not public.assignment_declined(ev,auth.uid()) and exists(select from public.calendar_events e where id=ev and status::text<>'cancelled' and (assigned_worker_id=auth.uid() or auth.uid()=any(co_workers))) and
      exists(select from public.facilitadores where user_id=auth.uid() and activo) and cardinality(public.activity_files(ev))>0;
 end if;
 return exists(
  select from public.assignment_proofs p join public.calendar_events e on e.id=p.event_id
  where p.path=file_name and e.status::text<>'cancelled'
  and (e.assigned_worker_id=p.worker_id or p.worker_id=any(e.co_workers))
  and (public.assignment_manager(e.id) or (auth.uid()=p.worker_id and exists(
    select from public.facilitadores where user_id=auth.uid() and activo)))
  and p.title=any(public.activity_files(e.id))
  and not public.assignment_declined(e.id,p.worker_id)
  and not exists(select from public.coordination_history h where h.ev=e.id and h.worker=p.worker_id
    and h.action in ('removed','declined') and h.changed>=p.submitted)
  and exists(select from public.assignment_proofs c where not c.replaced and c.event_id=e.id
   and c.worker_id=p.worker_id and c.title=p.title));
end $$;

create function public.proof_versions(p_path text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('path',v.path,'submitted',v.submitted,
 'status',v.status,'note',v.note,'marks',v.annotations) order by v.replaced,v.submitted desc),'[]')
 from public.assignment_proofs c join public.assignment_proofs v
 on v.event_id=c.event_id and v.worker_id=c.worker_id and v.title=c.title
 where c.path=p_path and not c.replaced and public.proof_access(c.path,false)
 and public.proof_access(v.path,false)
$$;

create function public.pending_proof_corrections() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('event_id',ev,'kind','correction',
 'version',extract(epoch from changed)::text||'/'||(now() at time zone 'America/Bogota')::date::text)
 order by changed desc),'[]') from (
 select event_id ev,max(reviewed_at) changed from public.assignment_proofs
 where worker_id=auth.uid() and not replaced and status='returned' and public.proof_access(path,false)
 group by event_id) pending
$$;

create function public.return_assignment_proof(p_path text,p_marks jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare p public.assignment_proofs; m jsonb; summary text;
begin
 if not public.proof_access(p_path,false) then raise exception 'Entrega no disponible';end if;
 select * into strict p from public.assignment_proofs where path=p_path and not replaced;
 if not public.assignment_manager(p.event_id) or auth.uid()=p.worker_id then raise exception 'Revisión no autorizada';end if;
 if p_marks is null or jsonb_typeof(p_marks)<>'array' or jsonb_array_length(p_marks) not between 1 and 25
 or octet_length(p_marks::text)>65000 then raise exception 'Agrega entre 1 y 25 comentarios';end if;
 for m in select value from jsonb_array_elements(p_marks) loop
  if jsonb_typeof(m)<>'object' or (m-array['page','note','x','y'])<>'{}'::jsonb
    or jsonb_typeof(m->'page') is distinct from 'number' or m->>'page' !~ '^[1-9][0-9]{0,5}$'
    or jsonb_typeof(m->'note') is distinct from 'string' or length(trim(m->>'note')) not between 3 and 500
    or ((m?'x' or m?'y') and (jsonb_typeof(m->'x') is distinct from 'number' or jsonb_typeof(m->'y') is distinct from 'number'
       or (m->>'x')::numeric not between 0 and 1 or (m->>'y')::numeric not between 0 and 1))
    then raise exception 'Revisa la página, el punto y el comentario';end if;
  summary:=concat_ws(' · ',summary,'Pág. '||(m->>'page')||' — '||trim(m->>'note'));
 end loop;
 perform public.review_assignment(p.event_id,p.worker_id,'returned',p_path,summary);
 update public.assignment_proofs set annotations=p_marks where path=p_path;
end $$;
revoke all on function public.proof_versions(text),public.pending_proof_corrections(),public.return_assignment_proof(text,jsonb) from public,anon;
grant execute on function public.proof_versions(text),public.pending_proof_corrections(),public.return_assignment_proof(text,jsonb) to authenticated;
notify pgrst,'reload schema';
COMMIT;
