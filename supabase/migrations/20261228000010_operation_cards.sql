create table public.order_arrivals (k text primary key, received date not null default (now() at time zone 'America/Bogota')::date);
alter table public.order_arrivals enable row level security;
revoke all on public.order_arrivals from public,anon,authenticated;
create function public.order_arrival() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='technical_workspaces' then
   insert into public.order_arrivals(k) select 'technical:'||new.id||':'||(o->>'id') from jsonb_array_elements(new.payload->'orders') o where o->>'id' is not null on conflict do nothing;
 else
   if tg_op='INSERT' then insert into public.order_arrivals(k) values ('event:'||new.id) on conflict do nothing;end if;
   if new.status::text is distinct from 'cancelled' then
     insert into public.notificaciones_facilitador(id,facilitador_id,user_id,tipo,titulo,mensaje,leida,creado_en)
     select gen_random_uuid()::text,f.id::text,f.user_id,'INFO','Nueva actividad asignada',
       left(new.title,150)||' · '||to_char(new.start_time at time zone 'America/Bogota','DD/MM/YYYY HH24:MI')||' · Revisa tu agenda y los documentos solicitados.',false,now()
     from public.facilitadores f where f.activo and f.user_id=any(array_append(coalesce(new.co_workers,'{}'),new.assigned_worker_id))
       and (tg_op='INSERT' or old.status::text='cancelled' or not coalesce(f.user_id=any(array_append(coalesce(old.co_workers,'{}'),old.assigned_worker_id)),false));
   end if;
 end if;
 return new;
end $$;
revoke all on function public.order_arrival() from public,anon,authenticated;
create trigger order_calendar_notice after insert or update of assigned_worker_id,co_workers,status on public.calendar_events for each row execute function public.order_arrival();
create trigger order_workspace_arrival after insert or update of payload on public.technical_workspaces for each row execute function public.order_arrival();
create table public.order_cards (
 k text primary key, revision int not null, body jsonb not null, changed_by uuid not null, changed_at timestamptz not null default now()
);
alter table public.order_cards enable row level security;
revoke all on public.order_cards from public,anon,authenticated;
create unique index order_card_number on public.order_cards(lower(trim(body->>'client')),lower(trim(body->>'number'))) where k<>'defaults';

create function public.operation_card(p_kind text,p_id uuid,p_body jsonb default null,p_rev integer default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 role_name text:=public.current_app_role(); key_name text; line text; received date; base jsonb:='{}'; settings jsonb;
 r public.arl_intake; q public.cotizaciones; b public.service_briefs; e public.calendar_events; d public.ludic_order_details;
 w jsonb; o jsonb; aid uuid; oid text; c public.order_cards; field_user boolean:=false; n text; activity text;
begin
 if role_name is null or auth.uid() is null then raise exception 'Acceso restringido'; end if;
 if p_kind='manual' then
   oid:=p_id::text;
   select t.id,t.payload,x into strict p_id,w,o from public.technical_workspaces t cross join lateral jsonb_array_elements(t.payload->'orders') x where x->>'id'=oid;
   select id into aid from public.arl_intake where project_id=p_id and order_id::text=oid;
   if aid is null then p_kind:='technical';else p_kind:='arl';p_id:=aid;end if;
 end if;
 if p_kind='event' then
   select * into strict e from public.calendar_events where id=p_id;
   field_user:=(e.assigned_worker_id=auth.uid() or auth.uid()=any(e.co_workers)) and e.status::text<>'cancelled';
   activity:='ACT-'||upper(left(coalesce(e.technical_activity_id,e.id)::text,8));
   select * into d from public.ludic_order_details where event_id=e.id;
   if e.technical_workspace_id is not null then
     select payload into w from public.technical_workspaces where id=e.technical_workspace_id;
     select a->>'orderId' into oid from jsonb_array_elements(w->'activities') a where a->>'id'=e.technical_activity_id::text;
     select x into o from jsonb_array_elements(w->'orders') x where x->>'id'=oid;
     select id into aid from public.arl_intake where project_id=e.technical_workspace_id and order_id::text=oid;
   end if;
   if coalesce(aid,d.intake_id) is not null then
     p_kind:='arl';p_id:=coalesce(aid,d.intake_id);
   elsif o is not null then
     p_kind:='technical';p_id:=e.technical_workspace_id;
   elsif e.cotizacion_id is not null or w#>>'{core,quoteId}' is not null then
     p_kind:='quote';p_id:=coalesce(e.cotizacion_id,(w#>>'{core,quoteId}')::uuid);
   end if;
 end if;
 key_name:=p_kind||':'||p_id;
 select body into settings from public.order_cards where k='defaults';
 if p_kind='defaults' then
   if role_name not in ('admin_operaciones','gerencia_general') then raise exception 'Solo administración';end if;
   key_name:='defaults';
 elsif p_kind='arl' then
   select * into strict r from public.arl_intake where id=p_id and not needs_review;
   line:=r.destination;received:=(r.received_at at time zone 'America/Bogota')::date;
   base:=jsonb_build_object('number',r.reference,'client',coalesce(nullif(r.details->>'client',''),r.issuer),'company',r.company,
     'description',concat_ws(E'\n',r.service,nullif(r.instructions,'')),'documents',r.delivery,'report',coalesce(r.details->>'report','Pendiente'),
     'schedule',r.details->>'schedule','pact',r.details->>'pact','travel',r.transport,'suggested',r.details->>'suggested','value',r.budget);
 elsif p_kind='quote' then
   select * into strict q from public.cotizaciones where id=p_id and public.quotation_accepted(id);
   select * into b from public.service_briefs where quote_id=p_id;
   line:=case when q.linea_operativa::text='LUDICA_VIVENCIAL' then 'ludic' else 'technical' end;
   select (created_at at time zone 'America/Bogota')::date into received from public.activity_scheduling_requests where quote_code=q.codigo_consecutivo;
   received:=coalesce(received,(q.creado_en at time zone 'America/Bogota')::date);
   base:=jsonb_build_object('company',(select nombre_razon_social from public.empresas where id=q.empresa_id),
     'client',coalesce((select nombre_razon_social from public.empresas where id=b.payer),case when q.canal::text='ARL_SURA' then q.nombre_arl else (select nombre_razon_social from public.empresas where id=q.empresa_id) end),
     'description',coalesce(nullif(b.description,''),q.tematica),'value',q.total_propuesta);
 elsif p_kind='technical' and o is not null then
   key_name:='technical:'||p_id||':'||oid;line:='technical';
   received:=(select received_date.received from public.order_arrivals received_date where k=key_name);
   base:=jsonb_build_object('number',o->>'reference','client',o->>'arl','company',w#>>'{core,company}','description',o->>'notes');
 elsif p_kind='event' and e.id is not null then
   line:=case when e.category::text in ('ludica_arl','pausa_activa') then 'ludic' else 'technical' end;
   received:=(select a.received from public.order_arrivals a where k=key_name);
   base:=jsonb_build_object('number',nullif(d.reference,''),'client',e.arl_name,'company',e.company_name_snapshot,
     'description',e.description,'documents',d.deliverable,'travel',d.transport,'value',d.budget);
 else raise exception 'Origen no válido';end if;
 if role_name not in ('admin_operaciones','gerencia_general') and not
    ((role_name='ludica_vivencial' and line='ludic') or (role_name='tecnica_higiene' and line='technical')) then
   if not coalesce(field_user,false) or p_body is not null then raise exception 'Acceso restringido';end if;
   role_name:='field';
 end if;
 if p_body is not null then
   if p_kind='arl' and exists(select from public.arl_intake i where i.id<>p_id and lower(trim(i.issuer))=lower(trim(r.issuer)) and lower(trim(i.reference))=lower(trim(p_body->>'number'))) then raise exception 'Ese número de orden ya existe';end if;
   if jsonb_typeof(p_body)<>'object' or octet_length(p_body::text)>18000 or
     p_body-array['admin','reserve','profit','vat','retention','number','client','company','description','report','documents','travel','value','schedule','pact','suggested','due']<>'{}'::jsonb then raise exception 'Revisa la ficha';end if;
   foreach n in array array['admin','reserve','profit','vat','retention'] loop
     if p_body->>n is not null and (p_body->>n)::numeric not between 1 and 100 then raise exception 'Usa porcentajes entre 1 y 100';end if;
   end loop;
   if key_name='defaults' then
     if p_body-array['admin','reserve','profit','vat','retention']<>'{}'::jsonb then raise exception 'Revisa los porcentajes';end if;
   elsif coalesce(trim(p_body->>'number'),'')='' or coalesce(trim(p_body->>'company'),'')='' or coalesce(trim(p_body->>'client'),'')='' or
     (p_body->>'due')::date<received or (p_body->>'travel')::numeric<0 or (p_body->>'value')::numeric<0 then raise exception 'Revisa empresas, número, valores y vencimiento';end if;
   if p_rev=0 then
     insert into public.order_cards values(key_name,1,p_body,auth.uid(),now());
   else
     update public.order_cards set body=p_body,revision=revision+1,changed_by=auth.uid(),changed_at=now() where k=key_name and revision=p_rev;
     if not found then raise exception 'La ficha cambió. Vuelve a abrirla.';end if;
   end if;
 end if;
 select * into c from public.order_cards where k=key_name;
 if key_name<>'defaults' then
   base:=coalesce(settings,'{}')||jsonb_strip_nulls(base)||jsonb_build_object('due',(received+interval '1 month')::date);
   if not base?'number' then base:=base||jsonb_build_object('number','PROV-'||upper(left(md5(key_name),12)));end if;
 end if;
 base:=base||coalesce(c.body,'{}');
 if role_name='field' then base:=base-array['admin','reserve','profit','vat','retention','travel','value','suggested'];end if;
 return jsonb_build_object('body',base,'revision',coalesce(c.revision,0),'received',received,'activity',activity);
end $$;
revoke all on function public.operation_card(text,uuid,jsonb,integer) from public,anon;
grant execute on function public.operation_card(text,uuid,jsonb,integer) to authenticated;

