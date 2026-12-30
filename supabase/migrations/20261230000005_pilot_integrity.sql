-- Only status reports by field staff. Coordinators keep their scheduling workflow.
create function public.guard_field_progress() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if public.current_app_role() is distinct from 'facilitador_externo'
     or new.status is not distinct from old.status then return new; end if;
  if not coalesce(case old.status::text
    when 'pending' then new.status::text in ('confirmed','in_progress')
    when 'scheduled' then new.status::text in ('confirmed','in_progress')
    when 'confirmed' then new.status::text='in_progress'
    when 'in_progress' then new.status::text='on_site'
    when 'on_site' then new.status::text='completed'
    else false end,false)
  then raise exception 'Actualiza la visita y registra los pasos en orden: en ruta, en sitio y cierre.'; end if;
  return new;
end $$;
revoke all on function public.guard_field_progress() from public,anon,authenticated;
create trigger guard_field_progress before update of status on public.calendar_events
for each row execute function public.guard_field_progress();

-- Management projection. No worker IDs, object keys, banking data or document contents.
create function public.pilot_integrity() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Bogota')::date;
begin
 if auth.uid() is null or public.current_app_role() is distinct from 'gerencia_general'
 then raise exception 'Solo Dirección puede consultar este diagnóstico.' using errcode='42501'; end if;
 return (
 with visits as materialized (
   select id,title,status,technical_workspace_id,technical_assignment_id,technical_activity_id,
      assigned_worker_id,co_workers,start_time,end_time
   from public.calendar_events where status::text<>'cancelled'
 ), sessions as (
   select d.intake_id,sum(ceil(extract(epoch from (e.end_time-e.start_time))/60)) mins
   from public.ludic_order_details d join visits e on e.id=d.event_id group by d.intake_id
 ), claims as (
   select c.id,c.numero_consecutivo,c.assigned_worker_id,c.facilitador_id,
     coalesce(nullif(d->>'event_id',''),nullif(d->>'evento_id','')) ev,
     nullif(btrim(d->>'technical_execution_id'),'') execution
   from public.cuentas_cobro_facilitadores c
   cross join lateral jsonb_array_elements(c.detalles_actividades) d
   where c.estado not in ('BORRADOR','RECHAZADA')
 ), findings(area,id,label,issue,priority) as (
  select 'intake',a.id::text,a.reference,flag.issue,flag.priority
  from public.arl_intake a left join sessions s on s.intake_id=a.id
  cross join lateral (values
   ('Definir línea',1,coalesce(a.destination,'pending')='pending'),
   ('Revisar orden',3,a.needs_review),
   ('Orden vencida sin programar',1,a.ends<today and a.order_id is null and a.event_id is null),
   ('Pendiente de planificación',3,not a.needs_review and a.destination in ('technical','ludic') and a.order_id is null and a.event_id is null and (a.ends is null or a.ends>=today)),
   ('Horas de agenda distintas al registro',1,a.destination='ludic' and a.scheduled_minutes<>coalesce(s.mins,0)),
   ('Agenda supera las horas de la orden',1,a.destination='ludic' and s.mins>a.minutes)
  ) flag(issue,priority,found) where flag.found
  union all
  select 'visit',e.id::text,e.title,'Asignación técnica sin vínculo vigente',1
  from visits e left join public.technical_workspaces w on w.id=e.technical_workspace_id
  where e.technical_assignment_id is not null and not exists (
   select from jsonb_array_elements(w.payload->'assignments') a
   where a->>'id'=e.technical_assignment_id::text and a->>'activityId'=e.technical_activity_id::text
   and a->>'status'<>'cancelled' and a->>'userId'=e.assigned_worker_id::text)
  union all
  select 'visit',e.id::text,e.title,'Plan vigente para una persona retirada',1
  from public.field_plans p join public.calendar_events e on e.id=p.event_id
  where p.invalidated_at is null and (e.status::text='cancelled' or
   not coalesce(p.worker_id=any(array_append(e.co_workers,e.assigned_worker_id)),false))
  union all
  select 'visit',e.id::text,e.title,case when o.name is null then 'Falta el archivo registrado'
   when p.status='returned' then 'Documento devuelto' else 'Documento por revisar' end,
   case when o.name is null then 1 else 2 end
  from public.assignment_proofs p join visits e on e.id=p.event_id
  left join storage.objects o on o.bucket_id='assignment-proofs' and o.name=p.path
  where not p.replaced and (o.name is null or p.status in ('returned','sent'))
  union all
  select 'visit',e.id::text,e.title,'Entrega pendiente tras el cierre',2
  from visits e where e.status::text='completed' and exists(
   select from unnest(array_append(e.co_workers,e.assigned_worker_id)) u
   cross join lateral unnest(public.activity_files(e.id)) title_needed
   where u is not null and not public.assignment_declined(e.id,u)
   and not exists(select from public.assignment_proofs p where p.event_id=e.id and p.worker_id=u and p.title=title_needed and not p.replaced))
  union all
  select 'bill',c.id::text,c.numero_consecutivo::text,'Cobro sin visita vigente',1
  from claims c left join visits e on c.ev=e.id::text where c.ev is not null and e.id is null
  union all
  select 'bill',c.id::text,c.numero_consecutivo::text,'Posible cobro repetido',1
  from claims c join (select coalesce(assigned_worker_id::text,facilitador_id) person,ev
    from claims where ev is not null group by 1,2 having count(*)>1 and count(distinct execution)<count(*)) d
   on d.ev=c.ev and d.person=coalesce(c.assigned_worker_id::text,c.facilitador_id)
 ), unique_rows as (select distinct * from findings)
 select jsonb_build_object('at',now(),'storage',public.siggy_storage_summary(),
   'total',(select count(*) from unique_rows),'rows',coalesce((select jsonb_agg(to_jsonb(r) order by priority,issue,id)
   from (select * from unique_rows order by priority,issue,id limit 250) r),'[]'::jsonb)));
end $$;
revoke all on function public.pilot_integrity() from public,anon,authenticated;
grant execute on function public.pilot_integrity() to authenticated;
