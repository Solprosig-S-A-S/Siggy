-- Preserve the existing assignment/role checks and field-only projection.
do $migration$
declare
  src text := pg_get_functiondef('public.my_visit_brief(uuid)'::regprocedure);
  prior text := $old$coalesce(nullif(plan.instructions,''),nullif(assignment->>'notes',''),activity->>'description')$old$;
begin
  if strpos(src,prior)=0 or strpos(src,'session_delivery text;')=0
     or strpos(src,'into risk_note')=0 or strpos(src,'return jsonb_build_object(')=0 then
    raise exception 'Versión de ficha de visita incompatible';
  end if;
  src:=replace(src,'session_delivery text;','session_delivery text; source_address text; task_text text; supplies text;');
  src:=replace(src,'into risk_note',', i.address into risk_note, source_address');
  src:=replace(src,prior,'task_text, supplies');
  src:=replace(src,'return jsonb_build_object(',$body$
    task_text:=coalesce(nullif(plan.instructions,''),
      case when nullif(assignment->>'notes','')=source_address
        then concat_ws(E'\n',nullif(activity->>'description',''),source_address)
        else nullif(assignment->>'notes','') end,activity->>'description');
    -- Only explicitly labelled materials from the current activity.
    select string_agg(line,E'\n' order by n) into supplies
    from unnest(string_to_array(case when e.technical_workspace_id is null
      then e.description else activity->>'description' end,E'\n')) with ordinality as items(line,n)
    where line like 'Material para la actividad: %'
      and not (line=any(string_to_array(coalesce(task_text,''),E'\n')));
    return jsonb_build_object($body$);
  execute src;
end
$migration$;
