-- Planning is read-only. Only warehouse movements affect physical stock.
create function public.activity_stock(p_event uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  profile text := public.current_app_role();
  visit public.calendar_events%rowtype;
  notes text;
  lines jsonb;
begin
  if auth.uid() is null or profile is null or profile not in
    ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
    or (p_event is not null and profile not in ('gerencia_general','admin_operaciones'))
  then raise exception 'Sin acceso al inventario' using errcode='42501'; end if;

  if p_event is not null then
    select * into visit from public.calendar_events where id=p_event and status::text<>'cancelled';
    if not found then raise exception 'Visita no disponible'; end if;
    if visit.technical_workspace_id is not null then
      select a->>'description' into notes from public.technical_workspaces w
      cross join lateral jsonb_array_elements(w.payload->'activities') a
      where w.id=visit.technical_workspace_id and a->>'id'=visit.technical_activity_id::text;
    else notes:=visit.description; end if;
    select jsonb_agg(line order by pos) into lines
    from unnest(string_to_array(notes,E'\n')) with ordinality as material(line,pos)
    where line like 'Material para la actividad: %';
  end if;

  return (with quantities as (
    select item->>'sku' sku,
      sum((item->>'cantidad_solicitada')::numeric) filter(where p.estado_pedido='SOLICITADO') reserved,
      sum((item->>'cantidad_solicitada')::numeric) filter(where p_event is not null and
        (p.event_id=p_event or (e.technical_workspace_id=visit.technical_workspace_id
          and e.technical_activity_id=visit.technical_activity_id))) ordered
    from public.pedidos_bodega_actividad p
    left join public.calendar_events e on e.id=p.event_id
    cross join lateral jsonb_array_elements(p.items_pedido) item
    where (p.estado_pedido='SOLICITADO' or (p_event is not null and p.estado_pedido::text in
      ('DESPACHADO_BODEGA','EN_CAMPO','NOVEDAD_PENDIENTE','DEVUELTO_COMPLETO')))
      and item->>'cantidad_solicitada' ~ '^[0-9]+$'
    group by 1
  )
  select jsonb_build_object('lines',coalesce(lines,'[]'::jsonb),'items',
    coalesce(jsonb_agg(jsonb_build_object('sku',c.sku,'name',c.nombre_insumo,'unit',c.unidad_medida,
      'stock',c.stock_actual,'reserved',coalesce(q.reserved,0),'ordered',coalesce(q.ordered,0))
      order by c.nombre_insumo,c.sku),'[]'::jsonb))
  from public.insumos_catalogo c left join quantities q on q.sku=c.sku
  where c.activo and c.sku<>'SOL-EXT');
end $$;
revoke all on function public.activity_stock(uuid) from public,anon,authenticated;
grant execute on function public.activity_stock(uuid) to authenticated;
