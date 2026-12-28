alter table public.arl_formats add column documents text not null default '' check(char_length(documents)<=500);
grant update(documents) on public.arl_formats to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('siggy-order-originals','siggy-order-originals',false,15000000,array['application/pdf']);
-- A PDF follows the same visibility as its intake. No replacement or deletion from clients.
create policy order_pdf_read on storage.objects for select to authenticated using(
 bucket_id='siggy-order-originals' and exists(select from public.arl_intake i where i.id::text||'.pdf'=storage.objects.name)
);
create policy order_pdf_write on storage.objects for insert to authenticated with check(
 bucket_id='siggy-order-originals' and exists(select from public.arl_intake i where i.id::text||'.pdf'=storage.objects.name and i.received_by=auth.uid() and i.needs_review)
);
create policy no_anonymous_order_files on storage.objects as restrictive for all to anon using(bucket_id<>'siggy-order-originals') with check(bucket_id<>'siggy-order-originals');
create policy restrict_order_files on storage.objects as restrictive for all to authenticated using(
 bucket_id<>'siggy-order-originals' or (public.current_app_role() in ('admin_operaciones','gerencia_general','tecnica_higiene','ludica_vivencial')
 and exists(select from public.arl_intake i where i.id::text||'.pdf'=storage.objects.name))
) with check(
 bucket_id<>'siggy-order-originals' or exists(select from public.arl_intake i where i.id::text||'.pdf'=storage.objects.name and i.received_by=auth.uid() and i.needs_review)
);
create policy no_order_file_delete on storage.objects as restrictive for delete to public using(bucket_id<>'siggy-order-originals');
create policy no_order_file_update on storage.objects as restrictive for update to public using(bucket_id<>'siggy-order-originals');

create table public.order_change_log(
  id bigint generated always as identity primary key,
  intake_id uuid not null references public.arl_intake(id) on delete cascade,
  at_time timestamptz not null default now(), actor uuid, action text not null, fields text[] not null
);
create index order_changes_by_id on public.order_change_log(intake_id,at_time desc);
alter table public.order_change_log enable row level security;
revoke all on public.order_change_log from public,anon,authenticated;
grant select on public.order_change_log to authenticated;
create policy view_order_changes on public.order_change_log for select to authenticated using(
 exists(select from public.arl_intake i where i.id=intake_id));
create function public.log_order_change() returns trigger language plpgsql security definer set search_path='' as $$
declare changed text[]; target uuid; kind text;
begin
 if tg_table_name='order_cards' then
   if new.k not like 'arl:%' then return new;end if;
   target:=substring(new.k from 5)::uuid;
   kind:='Ficha actualizada';
   select array_agg(k order by k) into changed from jsonb_object_keys(new.body||coalesce(old.body,'{}')) k where new.body->k is distinct from old.body->k;
 else
   target:=new.id;
   kind:=case when tg_op='INSERT' then 'Orden recibida' when old.needs_review and not new.needs_review then 'Orden aprobada' else 'Planificación actualizada' end;
   if tg_op='UPDATE' then
     select array_agg(k order by k) into changed from jsonb_object_keys(to_jsonb(new)) k where to_jsonb(new)->k is distinct from to_jsonb(old)->k;
     if changed is null then return new;end if;
   end if;
 end if;
 insert into public.order_change_log(intake_id,actor,action,fields) values(target,auth.uid(),kind,coalesce(changed,'{}'));
 return new;
end $$;
revoke all on function public.log_order_change() from public,anon,authenticated;
create trigger log_order_change after insert or update on public.arl_intake for each row execute function public.log_order_change();
create trigger log_order_card_change after insert or update on public.order_cards for each row execute function public.log_order_change();
