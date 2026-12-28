-- Respuesta individual, historial y requisitos de una actividad.
create table public.coordination_history(
 id bigint generated always as identity primary key, ev uuid not null, worker uuid not null,
 action text not null, reason text, actor uuid, changed timestamptz default clock_timestamp()
);
create table public.activity_requirements(
 activity uuid primary key, origin text not null, titles text[] not null, changed_by uuid not null
);
alter table public.coordination_history enable row level security;
alter table public.activity_requirements enable row level security;
revoke all on public.coordination_history,public.activity_requirements from public,anon,authenticated;
create index coordination_lookup on public.coordination_history(ev,worker,id desc);

create function public.remember_team() returns trigger language plpgsql security definer set search_path='' as $$
declare prev uuid[]:='{}'; nxt uuid[]:='{}'; person uuid;
begin
 if tg_op<>'INSERT' and old.status::text<>'cancelled' then prev:=array_remove(array_append(coalesce(old.co_workers,'{}'),old.assigned_worker_id),null);end if;
 if tg_op<>'DELETE' and new.status::text<>'cancelled' then nxt:=array_remove(array_append(coalesce(new.co_workers,'{}'),new.assigned_worker_id),null);end if;
 foreach person in array prev loop
  if not person=any(nxt) then
   insert into public.coordination_history(ev,worker,action,reason,actor) values(old.id,person,'removed',new.change_reason,auth.uid());
  end if;
 end loop;
 foreach person in array nxt loop
  if not person=any(prev) or new.start_time is distinct from old.start_time or new.end_time is distinct from old.end_time then
   insert into public.coordination_history(ev,worker,action,reason,actor) values(new.id,person,'assigned',new.change_reason,auth.uid());
  end if;
 end loop;
 return null;
end $$;
create trigger remember_team after insert or update of assigned_worker_id,co_workers,status,start_time,end_time or delete on public.calendar_events for each row execute function public.remember_team();

create function public.busy_team(p_start timestamptz,p_end timestamptz,p_skip uuid default null) returns uuid[]
language sql stable security definer set search_path='' as $$
 select array(select distinct u from public.calendar_events e cross join lateral unnest(array_append(e.co_workers,e.assigned_worker_id)) u
 where public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') and auth.uid() is not null
 and u is not null and e.id is distinct from p_skip and e.status::text<>'cancelled'
 and p_start<p_end and p_end-p_start<=interval '1 day' and e.start_time<p_end and e.end_time>p_start)
$$;
create function public.guard_team_slot() returns trigger language plpgsql security definer set search_path='' as $$
declare person uuid;
begin
 if new.status::text='cancelled' then return new;end if;
 if tg_op='UPDATE' and old.status::text<>'cancelled' and row(new.start_time,new.end_time,new.assigned_worker_id,new.co_workers) is not distinct from row(old.start_time,old.end_time,old.assigned_worker_id,old.co_workers) then return new;end if;
 for person in select distinct u from unnest(array_append(new.co_workers,new.assigned_worker_id)) u where u is not null order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended(person::text,0));
   if exists(select from public.calendar_events e where e.id<>new.id and e.status::text<>'cancelled'
    and (e.assigned_worker_id=person or person=any(e.co_workers)) and e.start_time<new.end_time and e.end_time>new.start_time)
   then raise exception 'Horario ocupado para un integrante del equipo. Revisa titular y apoyos.';end if;
 end loop;
 return new;
end $$;
create trigger aa_guard_team_slot before insert or update of assigned_worker_id,co_workers,start_time,end_time,status on public.calendar_events for each row execute function public.guard_team_slot();

create function public.activity_files(ev uuid) returns text[] language sql stable security definer set search_path='' as $$
 select coalesce((select r.titles from public.activity_requirements r join public.calendar_events e
 on r.activity=coalesce(e.technical_activity_id,e.id) and r.origin=public.assignment_key(e.id) where e.id=ev),
 public.assignment_checklist(public.assignment_key(ev)))
$$;
create function public.set_activity_files(p_event uuid,p_names text,p_previous text[]) returns void language plpgsql security definer set search_path='' as $$
declare target uuid; names text[]; k text;
begin
 select coalesce(technical_activity_id,id) into strict target from public.calendar_events where id=p_event for update;
 if not public.assignment_manager(p_event) or auth.uid() is null then raise exception 'Acceso restringido';end if;
 k:=public.assignment_key(p_event);
 perform pg_advisory_xact_lock(hashtextextended(target::text,1));
 if public.activity_files(p_event) is distinct from p_previous then raise exception 'Los requisitos cambiaron. Actualiza.';end if;
 if exists(select from public.calendar_events e where coalesce(e.technical_activity_id,e.id)=target and
    (exists(select from public.assignment_proofs p where p.event_id=e.id) or exists(select from public.assignment_team(k) z where z.ev=e.id and public.visit_expense_claimed(z.person,z.ev::text,null))))
 then raise exception 'Hay entregas o cobros. Conserva los documentos de esta actividad.';end if;
 if p_names is null then delete from public.activity_requirements where activity=target and origin=k;return;end if;
 if length(p_names)>4000 then raise exception 'Usa hasta 4000 caracteres';end if;
 names:=array(select distinct btrim(t) from regexp_split_to_table(p_names,E'\n') t where btrim(t)<>'' order by 1);
 if cardinality(names)=0 then raise exception 'Indica documentos o restaura los de la orden.';end if;
 insert into public.activity_requirements values(target,k,names,auth.uid()) on conflict(activity) do update set titles=excluded.titles,changed_by=excluded.changed_by where activity_requirements.origin=k;
end $$;

do $m$ declare src text; f regprocedure;begin
 foreach f in array array['public.assignment_list(uuid,uuid)'::regprocedure,'public.assignment_files(uuid,text,text,text)'::regprocedure,'public.proof_access(text,boolean)'::regprocedure] loop
  src:=pg_get_functiondef(f);
  src:=replace(replace(src,'public.assignment_checklist(public.assignment_key(ev))','public.activity_files(ev)'),'public.assignment_checklist(public.assignment_key(p_event))','public.activity_files(p_event)');
  if position('public.activity_files(' in src)=0 then raise exception 'Versión incompatible';end if;
  src:=replace(src,'perform 1 from public.order_cards where k=public.assignment_key(p_event)', $x$perform pg_advisory_xact_lock(hashtextextended((select coalesce(technical_activity_id,id)::text from public.calendar_events where id=p_event),1));
   perform 1 from public.order_cards where k=public.assignment_key(p_event)$x$);
  execute src;
 end loop;
end $m$;

create function public.assignment_context(p_event uuid,p_choice text default null,p_reason text default null,p_stamp text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ev public.calendar_events; uid uuid:=auth.uid(); h public.coordination_history; stamp text; amount numeric; personal numeric; allowed boolean;
begin
 select * into strict ev from public.calendar_events where id=p_event for update;
 perform public.my_visit_brief(p_event);
 select * into h from public.coordination_history where worker=uid and coordination_history.ev=p_event order by id desc limit 1;
 stamp:=coalesce(h.id,0)::text;
 allowed:=ev.start_time>now() and ev.status::text not in ('cancelled','completed') and coalesce(h.action,'assigned')='assigned';
 if p_choice is not null then
   if not allowed or stamp is distinct from p_stamp or p_choice not in ('accepted','declined') or (p_choice='declined' and coalesce(trim(p_reason),'')='') then raise exception 'Verifica el horario, la respuesta y el motivo.';end if;
   insert into public.coordination_history(ev,worker,actor,action,reason) values(p_event,uid,uid,p_choice,case when p_choice='declined' then left(trim(p_reason),400) end) returning * into h;
   allowed:=false;
 end if;
 select round(z.mins*z.rate/60) into personal from public.assignment_team(public.assignment_key(p_event)) z where z.ev=p_event and z.person=uid;
 select coalesce(sum(round((x->>'horas')::numeric*(x->>'tarifa_hora')::numeric)),0) into amount
 from jsonb_array_elements(public.billable_work_internal(to_char(now() at time zone 'America/Bogota','YYYY-MM'),null,null)) x
 where x->>'eligible'='true' and x->>'rate_source' in ('field_plan','technical_assignment');
 return jsonb_build_object('choice',h.action,'reason',h.reason,'stamp',coalesce(h.id,0)::text,'canReply',allowed,'month',amount,'fee',personal);
end $$;

create function public.proof_changed_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status=old.status and new.closed_at is not distinct from old.closed_at then return new;end if;
 insert into public.notificaciones_facilitador(id,facilitador_id,user_id,tipo,titulo,mensaje,leida,creado_en)
 select 'proof-'||split_part(new.path,'/',3)||'-'||new.status,f.id::text,new.worker_id,'INFO',
 case when new.status='approved' then 'Documento aprobado' else 'Documento por corregir' end,
 left(concat_ws(' · ',e.title,new.title,new.note),500),false,now()
 from public.facilitadores f join public.calendar_events e on e.id=new.event_id where f.user_id=new.worker_id and f.activo
 on conflict(id) do nothing;
 return new;
end $$;
create trigger proof_notice after update of status on public.assignment_proofs for each row execute function public.proof_changed_notice();

-- Solo gestores de la línea. La bandeja usa la identidad de la actividad y la cuenta, nunca los nombres como claves.
create function public.coordination_board() returns jsonb language sql stable security definer set search_path='' as $$
 with visits as materialized (
 select e.*,public.assignment_key(e.id) k from public.calendar_events e where public.assignment_manager(e.id)
 and auth.uid() is not null
 ), linked as (
 select v.*,i.issuer,i.ends,i.reference,i.budget,i.details,c.body,
 coalesce((c.body->>'due')::date,((i.received_at at time zone 'America/Bogota')+interval '1 month')::date,(a.received+interval '1 month')::date) due
 from visits v left join public.order_cards c on c.k=v.k
 left join public.order_arrivals a on a.k=v.k
 left join public.arl_intake i on v.k='arl:'||i.id
 )
 select coalesce(jsonb_agg(jsonb_build_object('ev',v.id,'activity',v.title,'activityId',coalesce(v.technical_activity_id,v.id),
 'orderKey',v.k,'number',coalesce(v.body->>'number',v.reference,v.consecutivo_siggy,'ACT-'||left(v.id::text,8)),
 'company',coalesce(v.body->>'company',v.company_name_snapshot),'issuer',coalesce(v.issuer,v.arl_name,'Directa'),
 'line',case when v.technical_workspace_id is null and v.category::text in ('ludica_arl','pausa_activa') then 'ludic' else 'technical' end,
 'due',v.due,'start',v.start_time,'person',z.person,'worker_name',z.worker_name,'mins',z.mins,'rate',z.rate,'finished',v.status::text='completed',
 'choice',h.action,'reason',h.reason,'docs',case when z.person is null then '[]'::jsonb else public.assignment_list(v.id,z.person) end,
 'files',public.activity_files(v.id),'history',(select jsonb_agg(jsonb_build_object('name',f.nombre_completo,'action',l.action,'date',l.changed,'reason',l.reason) order by l.id desc) from public.coordination_history l left join public.facilitadores f on f.user_id=l.worker where l.ev=v.id)
 ) order by v.due nulls last,v.start_time),'[]'::jsonb)
 from linked v left join lateral (
 select u.person,f.nombre_completo worker_name,case when v.technical_workspace_id is null then p.minutes else round((a->>'hours')::numeric*60) end mins,
 case when v.technical_workspace_id is null then p.hourly_rate else (a->>'hourlyPay')::numeric end rate
 from (select distinct id person from unnest(array_append(v.co_workers,v.assigned_worker_id)) id where id is not null) u
 left join lateral (select nombre_completo from public.facilitadores where user_id=u.person order by activo desc limit 1) f on true
 left join public.field_plans p on p.event_id=v.id and p.worker_id=u.person and p.invalidated_at is null
 left join public.technical_workspaces w on w.id=v.technical_workspace_id
 left join lateral jsonb_array_elements(w.payload->'assignments') a on a->>'id'=v.technical_assignment_id::text and a->>'userId'=u.person::text and a->>'status'<>'cancelled'
 ) z on true
 left join lateral (select action,reason from public.coordination_history where ev=v.id and worker=z.person order by id desc limit 1) h on true
$$;

create function public.delivery_reminders() returns void language sql security definer set search_path='' as $$
 insert into public.notificaciones_facilitador(id,facilitador_id,user_id,tipo,titulo,mensaje,leida,creado_en)
 select distinct 'proof-due-'||e.id||'-'||f.user_id||'-'||d.due||'-'||d.today,f.id::text,f.user_id,'INFO','Entrega de documentos pendiente',
 left(e.title,150)||' · Entrega antes de finalizar el '||d.due::text,false,now()
 from public.calendar_events e join public.facilitadores f on f.activo and (f.user_id=e.assigned_worker_id or f.user_id=any(e.co_workers))
 cross join lateral (select public.assignment_key(e.id) k) k
 left join public.order_cards c on c.k=k.k left join public.order_arrivals a on a.k=k.k
 left join public.arl_intake i on k.k='arl:'||i.id
 cross join lateral (select coalesce((c.body->>'due')::date,((i.received_at at time zone 'America/Bogota')+interval '1 month')::date,(a.received+interval '1 month')::date) due,
 (now() at time zone 'America/Bogota')::date today) d
 where e.status::text<>'cancelled' and d.due-d.today in (0,1,3)
 and coalesce((select action from public.coordination_history where ev=e.id and worker=f.user_id order by id desc limit 1),'')<>'declined'
 and exists(select from jsonb_array_elements(public.assignment_list(e.id,f.user_id)) doc where doc->>'status' in ('pending','returned'))
 on conflict(id) do nothing
$$;
select cron.schedule('siggy-docs-reminder','0 13 * * *','select public.delivery_reminders()');
revoke all on function public.delivery_reminders(),public.proof_changed_notice(),public.activity_files(uuid),public.guard_team_slot(),public.remember_team() from public,anon,authenticated;
revoke all on function public.assignment_context(uuid,text,text,text),public.coordination_board(),public.set_activity_files(uuid,text,text[]),public.busy_team(timestamptz,timestamptz,uuid) from public,anon;
grant execute on function public.assignment_context(uuid,text,text,text),public.coordination_board(),public.set_activity_files(uuid,text,text[]),public.busy_team(timestamptz,timestamptz,uuid) to authenticated;

create function public.executed_minutes(p_event uuid,p_worker uuid) returns numeric language sql stable security definer set search_path='' as $$
 select case when e.technical_workspace_id is not null then
   (select coalesce(round(sum((x->>'recognizedHours')::numeric)*60),0) from public.technical_workspaces w cross join lateral jsonb_array_elements(w.payload->'executions') x
    where w.id=e.technical_workspace_id and x->>'assignmentId'=e.technical_assignment_id::text and x->>'review'='approved' and e.assigned_worker_id=p_worker)
   when e.status::text='completed' then coalesce(p.minutes,0) else 0 end
 from public.calendar_events e left join public.field_plans p on p.event_id=e.id and p.worker_id=p_worker and p.invalidated_at is null where e.id=p_event
$$;
revoke all on function public.executed_minutes(uuid,uuid) from public,anon,authenticated;
create function public.repeated_proof(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.assignment_proofs a join public.assignment_proofs b on a.worker_id=b.worker_id and a.path<>b.path and b.replaced=false
 join storage.objects x on x.bucket_id='assignment-proofs' and x.name=a.path
 join storage.objects y on y.bucket_id=x.bucket_id and y.name=b.path and y.metadata->>'eTag'=x.metadata->>'eTag'
 where a.path=p_path)
$$;
revoke all on function public.repeated_proof(text) from public,anon,authenticated;
do $m$ declare src text;begin
 src:=pg_get_functiondef('public.operation_card(text,uuid,jsonb,integer)'::regprocedure);
 src:=replace(src,'''activityId'',coalesce','''executed'',public.executed_minutes(z.ev,z.person),''activityId'',coalesce');
 if position('executed_minutes' in src)=0 then raise exception 'Ficha incompatible';end if;
 execute src;
 src:=pg_get_functiondef('public.assignment_list(uuid,uuid)'::regprocedure);
 src:=replace(src,'''path'',p.path','''duplicate'',public.repeated_proof(p.path),''path'',p.path');
 if position('repeated_proof' in src)=0 then raise exception 'Lista incompatible';end if;
 execute src;
end $m$;

