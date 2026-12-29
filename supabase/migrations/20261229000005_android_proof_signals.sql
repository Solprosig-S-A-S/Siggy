BEGIN;
-- A job ticket can only retrieve opaque reminder identifiers. It cannot renew the login.
create table public.android_proof_tickets (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 ticket_hash bytea unique not null,
 expires_at timestamptz not null
);
alter table public.android_proof_tickets enable row level security;
revoke all on public.android_proof_tickets from public,anon,authenticated;

create function public.register_proof_signals() returns text
language plpgsql security definer set search_path='' as $$
declare
 sid uuid:=(auth.jwt()->>'session_id')::uuid;
 secret text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
 if auth.uid() is null or public.current_app_role() is null
 or not exists(select from public.facilitadores where user_id=auth.uid() and activo)
 or not exists(select from auth.sessions where id=sid and user_id=auth.uid() and (not_after is null or not_after>now()))
 then return '';end if;
 insert into public.android_proof_tickets(session_id,ticket_hash,expires_at)
 values(sid,sha256(convert_to(secret,'UTF8')),now()+interval '30 days')
 on conflict(session_id) do update set ticket_hash=excluded.ticket_hash,expires_at=excluded.expires_at;
 return secret;
end $$;
revoke all on function public.register_proof_signals() from public,anon;
grant execute on function public.register_proof_signals() to authenticated;

create function public.background_proof_signals(p_ticket text) returns jsonb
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
 -- Same event and Bogotá day as pending_proof_corrections, without revealing the underlying data.
 return (select coalesce(jsonb_agg(encode(sha256(convert_to(ev::text||'|'||
   extract(epoch from changed)::text||'/'||(now() at time zone 'America/Bogota')::date::text,'UTF8')),'hex')),'[]')
 from (
  select p.event_id ev,max(p.reviewed_at) changed
  from public.assignment_proofs p join public.calendar_events e on e.id=p.event_id
  where p.worker_id=worker and not p.replaced and p.status='returned' and p.reviewed_at is not null
  and e.status::text<>'cancelled' and (e.assigned_worker_id=worker or worker=any(e.co_workers))
  and p.title=any(public.activity_files(e.id))
  and not public.assignment_declined(e.id,worker)
  and not exists(select from public.coordination_history h where h.ev=e.id and h.worker=p.worker_id
    and h.action in ('removed','declined') and h.changed>=p.submitted)
  group by p.event_id
 ) pending);
end $$;
revoke all on function public.background_proof_signals(text) from public;
grant execute on function public.background_proof_signals(text) to anon,authenticated;
notify pgrst,'reload schema';
COMMIT;
