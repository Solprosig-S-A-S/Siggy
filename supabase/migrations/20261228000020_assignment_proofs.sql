-- Los requisitos estructurados son opcionales. El texto importado se conserva como referencia.
create table public.assignment_proofs(
 event_id uuid not null references public.calendar_events(id), worker_id uuid not null,
 title text not null, path text primary key, submitted timestamptz not null default clock_timestamp(),
 status text not null default 'sent' check(status in ('sent','returned','approved')),
 note text, reviewed_by uuid, reviewed_at timestamptz, replaced boolean not null default false,
 closed_at timestamptz, closed_by uuid,
 check (closed_at is null or status='approved')
);
create unique index current_assignment_proof on public.assignment_proofs(event_id,worker_id,title) where not replaced;
alter table public.assignment_proofs enable row level security;
revoke all on public.assignment_proofs from public,anon,authenticated;

create function public.assignment_key(ev uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce('arl:'||d.intake_id,'arl:'||i.id,
   'technical:'||e.technical_workspace_id||':'||nullif(a->>'orderId',''),
   'quote:'||coalesce(e.cotizacion_id::text,w.payload#>>'{core,quoteId}'),'event:'||e.id)
 from public.calendar_events e
 left join public.ludic_order_details d on d.event_id=e.id
 left join public.technical_workspaces w on w.id=e.technical_workspace_id
 left join lateral jsonb_array_elements(w.payload->'activities') a on a->>'id'=e.technical_activity_id::text
 left join public.arl_intake i on i.project_id=w.id and i.order_id::text=a->>'orderId'
 where e.id=ev
$$;
revoke all on function public.assignment_key(uuid) from public,anon,authenticated;

create function public.assignment_checklist(k1 text) returns text[] language sql stable security definer set search_path='' as $$
 select array(select distinct btrim(t) from public.order_cards c cross join lateral regexp_split_to_table(c.body->>'requiredFiles',E'\n') t
 where c.k=k1 and k1<>'defaults' and btrim(t)<>'' order by 1)
$$;
revoke all on function public.assignment_checklist(text) from public,anon,authenticated;

create function public.assignment_team(k1 text) returns table(ev uuid,person uuid,activity text,worker_name text,mins numeric,rate numeric)
language sql stable security definer set search_path='' as $$
 select e.id,u.id,e.title,coalesce(f.nombre_completo,'Sin ficha'),case when e.technical_workspace_id is null then p.minutes else round((v->>'hours')::numeric*60) end,
 case when e.technical_workspace_id is null then p.hourly_rate else (v->>'hourlyPay')::numeric end
 from public.calendar_events e
 cross join lateral (select distinct id from unnest(array_append(coalesce(e.co_workers,'{}'),e.assigned_worker_id)) id where id is not null) u
 left join lateral (select nombre_completo from public.facilitadores where user_id=u.id order by activo desc limit 1) f on true
 left join public.field_plans p on p.event_id=e.id and p.worker_id=u.id and p.invalidated_at is null
 left join public.technical_workspaces w on w.id=e.technical_workspace_id
 left join lateral jsonb_array_elements(w.payload->'assignments') v on v->>'id'=e.technical_assignment_id::text and v->>'userId'=u.id::text and v->>'status'<>'cancelled'
 where e.status::text<>'cancelled' and public.assignment_key(e.id)=k1
$$;
revoke all on function public.assignment_team(text) from public,anon,authenticated;

create function public.assignment_list(ev uuid,person uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('title',t,'path',p.path,'status',coalesce(p.status,'pending'),'note',p.note,'closed',p.closed_at is not null) order by t),'[]')
 from unnest(public.assignment_checklist(public.assignment_key(ev))) t
 left join public.assignment_proofs p on p.event_id=ev and p.worker_id=person and p.title=t and not p.replaced
$$;
revoke all on function public.assignment_list(uuid,uuid) from public,anon,authenticated;

-- Extiende la ficha existente sin cambiar la resolución de origen ni los permisos por línea.
do $migration$
declare src text:=pg_get_functiondef('public.operation_card(text,uuid,jsonb,integer)'::regprocedure);
begin
 src:=replace(src,'''suggested'',''due'']','''suggested'',''due'',''fileCatalog'',''teamSize'',''totalMinutes'',''requiredFiles'']');
 src:=replace(src,'if p_body-array[''admin'',''reserve'',''profit'',''vat'',''retention'']','if p_body-array[''admin'',''reserve'',''profit'',''vat'',''retention'',''fileCatalog'']');
 src:=replace(src,' if p_body is not null then', $block$
 if key_name<>'defaults' then
   base:=base||jsonb_strip_nulls(jsonb_build_object('totalMinutes',case when p_kind='arl' then r.minutes when p_kind='technical' then round((o->>'authorizedHours')::numeric*60) when p_kind='quote' then round(b.hours*60) end));
 end if;
 if p_body is not null then
   if (key_name<>'defaults' and p_body?'fileCatalog') or coalesce(length(p_body->>'requiredFiles'),0)>4000 or coalesce(length(p_body->>'fileCatalog'),0)>4000 or
       (p_body?'teamSize' and coalesce(p_body->>'teamSize','')!~'^[1-9][0-9]{0,4}$') or
       (p_body?'totalMinutes' and coalesce(p_body->>'totalMinutes','')!~'^(0|[1-9][0-9]{0,7})$') or
       (base->>'totalMinutes' is not null and p_body?'totalMinutes' and (base->>'totalMinutes')::numeric<>(p_body->>'totalMinutes')::numeric)
       then raise exception 'Revisa horas, cantidad de personas y documentos de la orden.'; end if;
   perform 1 from public.order_cards where k=key_name for update;
   if key_name<>'defaults' and p_body?'totalMinutes' and (p_body->>'totalMinutes')::numeric<(select sum(mins) from public.assignment_team(key_name)) then raise exception 'El total es menor a las horas ya distribuidas.';end if;
   if coalesce((select body->>'requiredFiles' from public.order_cards where k=key_name),'')<>coalesce(p_body->>'requiredFiles','')
     and exists(select from public.assignment_team(key_name) z where exists(select from public.assignment_proofs pr where pr.event_id=z.ev)
       or public.visit_expense_claimed(z.person,z.ev::text,null)) then raise exception 'La orden ya tiene entregas o cobros. Conserva los requisitos.'; end if;
$block$);
 src:=replace(src,'base:=coalesce(settings,''{}'')','base:=(coalesce(settings,''{}'')-''fileCatalog'')');
 src:=replace(src,'if role_name=''field'' then base:=', $block$
 if key_name<>'defaults' then
   if p_kind='arl' and r.minutes is not null then base:=base||jsonb_build_object('totalMinutes',r.minutes);end if;
   if p_kind='technical' and o->>'authorizedHours' is not null then base:=base||jsonb_build_object('totalMinutes',round((o->>'authorizedHours')::numeric*60));end if;
 end if;
 if role_name='field' then base:=$block$);
 src:=replace(src,'''received'',received,''activity'',activity);',$block$'received',received,'activity',activity,
 'fixedHours',case when p_kind='arl' then r.minutes is not null when p_kind='technical' then o->>'authorizedHours' is not null when p_kind='quote' then b.hours is not null else false end,
 'roster',case when role_name<>'field' and key_name<>'defaults' then (select coalesce(jsonb_agg(to_jsonb(z)||jsonb_build_object('activityId',coalesce((select ce.technical_activity_id from public.calendar_events ce where ce.id=z.ev),z.ev),'docs',public.assignment_list(z.ev,z.person)) order by z.activity,z.worker_name),'[]') from public.assignment_team(key_name) z) end,
 'catalog',case when role_name<>'field' then settings->>'fileCatalog' end);$block$);
 if position('fixedHours' in src)=0 or position('''teamSize''' in src)=0 or position('''requiredFiles'']' in src)=0 or position('''fileCatalog'']' in src)=0 then raise exception 'Verifica la versión de la ficha';end if;
 execute src;
end $migration$;

create function public.assignment_manager(ev uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.calendar_events e where e.id=ev and e.status::text<>'cancelled' and
 (public.current_app_role() in ('gerencia_general','admin_operaciones') or public.current_app_role()=case
  when e.technical_workspace_id is not null then 'tecnica_higiene' when e.category::text in ('ludica_arl','pausa_activa') then 'ludica_vivencial' else 'tecnica_higiene' end))
$$;
revoke all on function public.assignment_manager(uuid) from public,anon,authenticated;

create function public.proof_access(file_name text,writing boolean) returns boolean language plpgsql stable security definer set search_path='' as $$
declare ev uuid;
begin
 if auth.uid() is null or public.current_app_role() is null then return false;end if;
 if writing then
   if file_name !~ ('^'||auth.uid()::text||'/[a-f0-9-]{36}/[a-f0-9-]{36}[.](pdf|png|jpg)$') then return false;end if;
   ev:=split_part(file_name,'/',2)::uuid;
   return exists(select from public.calendar_events e where id=ev and status::text<>'cancelled' and (assigned_worker_id=auth.uid() or auth.uid()=any(co_workers))) and
      exists(select from public.facilitadores where user_id=auth.uid() and activo) and cardinality(public.assignment_checklist(public.assignment_key(ev)))>0;
 end if;
 return exists(select from public.assignment_proofs p where p.path=file_name and not p.replaced and public.assignment_manager(p.event_id));
end $$;
revoke all on function public.proof_access(text,boolean) from public,anon;
grant execute on function public.proof_access(text,boolean) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('assignment-proofs','assignment-proofs',false,15000000,array['application/pdf','image/png','image/jpeg']);
create policy proof_insert on storage.objects for insert to authenticated with check(bucket_id='assignment-proofs' and public.proof_access(name,true));
create policy proof_read on storage.objects for select to authenticated using(bucket_id='assignment-proofs' and public.proof_access(name,false));
create policy proof_read_only on storage.objects as restrictive for select to authenticated using(bucket_id<>'assignment-proofs' or public.proof_access(name,false));
create policy proof_insert_only on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'assignment-proofs' or public.proof_access(name,true));
create policy proof_no_anon on storage.objects as restrictive for all to anon using(bucket_id<>'assignment-proofs') with check(bucket_id<>'assignment-proofs');
create policy proof_no_update on storage.objects as restrictive for update to public using(bucket_id<>'assignment-proofs') with check(bucket_id<>'assignment-proofs');
create policy proof_no_delete on storage.objects as restrictive for delete to public using(bucket_id<>'assignment-proofs');

create function public.assignment_files(p_event uuid,p_title text default null,p_path text default null,p_previous text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); prior public.assignment_proofs;
begin
 perform public.my_visit_brief(p_event);
 if p_title is not null then
   perform 1 from public.calendar_events where id=p_event and status::text<>'cancelled' and (assigned_worker_id=u or u=any(co_workers)) for update;
   if not found then raise exception 'Asignación no disponible';end if;
   perform 1 from public.order_cards where k=public.assignment_key(p_event) for update;
   if not p_title=any(public.assignment_checklist(public.assignment_key(p_event))) or split_part(p_path,'/',2)<>p_event::text or
      not public.proof_access(p_path,true) or not exists(select from storage.objects where bucket_id='assignment-proofs' and name=p_path and owner_id=u::text)
      then raise exception 'Verifica el archivo de la asignación'; end if;
   select * into prior from public.assignment_proofs where event_id=p_event and worker_id=u and title=p_title and not replaced for update;
   if prior.path=p_path then return public.assignment_list(p_event,u);end if;
   if prior.path is distinct from p_previous or (prior.path is not null and prior.status<>'returned') then raise exception 'Actualiza tus entregas';end if;
   update public.assignment_proofs set replaced=true where path=prior.path;
   insert into public.assignment_proofs(event_id,worker_id,title,path) values(p_event,u,p_title,p_path);
 end if;
 return public.assignment_list(p_event,u);
end $$;
revoke all on function public.assignment_files(uuid,text,text,text) from public,anon;
grant execute on function public.assignment_files(uuid,text,text,text) to authenticated;

create function public.review_assignment(p_event uuid,p_worker uuid,p_action text,p_path text default null,p_note text default null)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); docs jsonb; z record;
begin
 perform 1 from public.calendar_events where id=p_event for update;
 if not public.assignment_manager(p_event) or u is null or u=p_worker then raise exception 'Revisión no autorizada';end if;
 select * into strict z from public.assignment_team(public.assignment_key(p_event)) where ev=p_event and person=p_worker;
 if p_action='close' then
   docs:=public.assignment_list(p_event,p_worker);
   if exists(select from public.calendar_events where id=p_event and start_time>statement_timestamp()) then raise exception 'La actividad aún no ha comenzado.';end if;
   if not (coalesce(z.mins,0)>0 and coalesce(z.rate,0)>0) then raise exception 'Publica horas y tarifa antes de cerrar.';end if;
   if docs='[]' or exists(select from jsonb_array_elements(docs) x where x->>'status'<>'approved') then raise exception 'Faltan documentos aprobados';end if;
   update public.assignment_proofs set closed_by=u,closed_at=now() where event_id=p_event and worker_id=p_worker and not replaced and closed_at is null;
 elsif p_action in ('returned','approved') then
   if p_action='returned' and length(trim(coalesce(p_note,'')))<3 then raise exception 'Indica qué debe corregirse';end if;
   update public.assignment_proofs set status=p_action,reviewed_by=u,reviewed_at=now(),note=case when p_action='returned' then left(trim(p_note),600) end
    where event_id=p_event and worker_id=p_worker and path=p_path and not replaced and status='sent' and closed_at is null;
 else raise exception 'Acción inválida';end if;
 if not found then raise exception 'La entrega cambió. Actualiza.';end if;
end $$;
revoke all on function public.review_assignment(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.review_assignment(uuid,uuid,text,text,text) to authenticated;

-- El límite de horas de personal se suma por persona, no por duración del calendario.
create function public.check_individual_hours() returns trigger language plpgsql security definer set search_path='' as $$
declare key1 text; cap numeric; used numeric;
begin
 if new.invalidated_at is not null then return new;end if;
 key1:=public.assignment_key(new.event_id);
 if key1 like 'arl:%' then
   select minutes into cap from public.arl_intake where id=split_part(key1,':',2)::uuid and destination='ludic' for update;
 end if;
 if cap is null then
   select (body->>'totalMinutes')::numeric into cap from public.order_cards where k=key1 for update;
 end if;
 if cap is not null then
   select sum(mins) into used from public.assignment_team(key1);
   if used>cap then raise exception 'Se exceden las horas de personal de la orden. Revisa el reparto.';end if;
 end if;
 return new;
end $$;
revoke all on function public.check_individual_hours() from public,anon,authenticated;
create trigger check_individual_hours after insert or update of minutes,invalidated_at on public.field_plans
 for each row execute function public.check_individual_hours();

create function public.check_assignment_claim() returns trigger language plpgsql security definer set search_path='' as $$
declare worker uuid; ev uuid; checklist jsonb; item jsonb;
begin
 if new.estado='BORRADOR' or (tg_op='UPDATE' and old.estado not in ('BORRADOR','DEVUELTA','REQUIERE_DETALLES') and old.detalles_actividades is not distinct from new.detalles_actividades) then return new;end if;
 select f.user_id into worker from public.facilitadores f where f.id::text=new.facilitador_id or f.user_id::text=new.facilitador_id order by (f.id::text=new.facilitador_id) desc limit 1;
 worker:=coalesce(worker,new.assigned_worker_id);
 for item in select value from jsonb_array_elements(new.detalles_actividades) loop
   ev:=nullif(coalesce(item->>'event_id',item->>'evento_id'),'')::uuid;
   if ev is null then continue;end if;
   perform 1 from public.calendar_events where id=ev for update;
   checklist:=public.assignment_list(ev,worker);
   if exists(select from jsonb_array_elements(checklist) d where d->>'closed'<>'true') then
     raise exception 'La asignación tiene documentos o conclusión pendientes de aprobación.';
   end if;
 end loop;
 return new;
end $$;
revoke all on function public.check_assignment_claim() from public,anon,authenticated;
create trigger check_assignment_claim before insert or update on public.cuentas_cobro_facilitadores for each row execute function public.check_assignment_claim();

-- Excluir únicamente la asignación pendiente del cobro, sin bloquear las demás.
do $migration$
declare src text:=pg_get_functiondef('public.billable_work_internal(text,uuid,text)'::regprocedure);
begin
 if position('AND v.invalidated_at IS NULL' in src)=0 then raise exception 'Verifica la proyección de cobro';end if;
 execute replace(src,'AND v.invalidated_at IS NULL', $filter$AND v.invalidated_at IS NULL
 WHERE NOT EXISTS (select from jsonb_array_elements(public.assignment_list(s.event_id,s.worker)) doc where doc->>'closed'<>'true')$filter$);
end $migration$;
