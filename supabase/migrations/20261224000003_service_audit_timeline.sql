-- Read existing versions only. Do not disclose account identifiers or banking details.
create function public.service_audit_timeline(p_quote uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin_operaciones','gerencia_general')
     or not coalesce(public.quotation_accepted(p_quote),false) then
    raise exception 'Se requiere acceso al cierre de un servicio aprobado.';
  end if;
  if p_offset is null or p_offset<0 then raise exception 'Página inválida.'; end if;
  with history as (
    select 'plan' as source, v.revision, v.author as actor,v.created_at as moment,
      jsonb_build_object('items',(select coalesce(jsonb_agg(jsonb_build_object(
        'label',i->>'label','kind',i->>'kind','quantity',i->'quantity','cost',i->'cost','paid',i->'paid',
        'recognized',i->'recognized','returned',i->'returned','settled',i->'settled') order by n),'[]'::jsonb)
        from jsonb_array_elements(v.items) with ordinality as x(i,n))) as detail
      from public.line_plan_versions v where v.quote_id=p_quote
    union all
    select 'movement',m.revision,m.author_id,m.logged_at,
      jsonb_build_object('reference',m.reference,'kind',m.kind,'cancelled',m.cancelled,'amount',m.amount,'net',m.net,'paid',m.paid)
      from public.service_movement_history m where m.quote_id=p_quote
  ), page as (
    select * from history order by moment desc,source,revision desc limit 20 offset p_offset
  )
  select coalesce(jsonb_agg(jsonb_build_object('source',p.source,'revision',p.revision,'moment',p.moment,
    'author',coalesce(nullif(btrim(a.display_name),''),'Sin nombre registrado'),'detail',p.detail)
    order by p.moment desc,p.source,p.revision desc),'[]'::jsonb)
    into result from page p left join public.app_user_access a on a.user_id=p.actor;
  return result;
end;
$$;
revoke all on function public.service_audit_timeline(uuid,integer) from public,anon;
grant execute on function public.service_audit_timeline(uuid,integer) to authenticated;
notify pgrst,'reload schema';
