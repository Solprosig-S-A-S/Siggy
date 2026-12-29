-- A suspension is reversible. Replacing the underlying role still revokes prior grants.
drop trigger reset_staff_profiles on public.app_user_access;
create trigger reset_staff_profiles after update on public.app_user_access
 for each row when (new.role is distinct from old.role)
 execute function public.reset_staff_profiles();

-- Keep the existing revision lock, company validation and quotation guards.
do $migration$
declare
 src text:=pg_get_functiondef('public.save_ludica_quotation_draft(jsonb,jsonb,timestamptz)'::regprocedure);
 needle text:=$old$IF actor <> 'ludica_vivencial' AND previous.propuesta_tecnica_payload ? 'cantidades_ludica'$old$;
begin
 if strpos(src,needle)=0 then raise exception 'Revisar versión del guardado de cantidades';end if;
 src:=replace(src,needle,$new$
  IF p_quote->'quantities_only'='true'::jsonb OR actor='ludica_vivencial' THEN
    IF target_line IS DISTINCT FROM 'LUDICA_VIVENCIAL'
       OR (previous.id is not null and previous.linea_operativa::text IS DISTINCT FROM target_line)
       OR (actor='admin_operaciones' AND NOT EXISTS (
         SELECT FROM public.staff_profiles WHERE user_id=auth.uid() AND 'ludica_vivencial'=any(roles)
       )) THEN
      RAISE EXCEPTION 'No tienes acceso a las cantidades de esta línea.';
    END IF;
    -- Never accept financial data from a quantities-only edit.
    p_quote:=p_quote || jsonb_build_object(
      'requires_financial_review',true,
      'facilitador_asignado_id',previous.facilitador_asignado_id,
      'propuesta_economica_payload',coalesce(previous.propuesta_economica_payload,'{}'::jsonb),
      'subtotal_honorarios',coalesce(previous.subtotal_honorarios,0),
      'subtotal_insumos',coalesce(previous.subtotal_insumos,0),
      'costo_transporte',coalesce(previous.costo_transporte,0),
      'subtotal_operativo',coalesce(previous.subtotal_operativo,0),
      'margen_comercial_porcentaje',coalesce(previous.margen_comercial_porcentaje,0),
      'valor_margen_comercial',coalesce(previous.valor_margen_comercial,0),
      'base_gravable',coalesce(previous.base_gravable,0),
      'iva_porcentaje',coalesce(previous.iva_porcentaje,0),
      'valor_iva',coalesce(previous.valor_iva,0),
      'total_propuesta',coalesce(previous.total_propuesta,0));
  ELSIF previous.id IS NOT NULL AND previous.propuesta_economica_payload ? 'matriz_presupuesto'
      AND (p_quote->'propuesta_economica_payload'->'matriz_presupuesto' IS NULL
        OR p_quote->'propuesta_economica_payload'->'matriz_presupuesto'='null'::jsonb) THEN
    RAISE EXCEPTION 'Recarga la cotización antes de guardar. Se conservó el presupuesto.' USING ERRCODE='40001';
  ELSIF previous.propuesta_tecnica_payload ? 'cantidades_ludica'$new$);
 -- The downstream save function already masks restricted financial fields.
 if strpos(src,$guard$IF actor='ludica_vivencial' THEN
    p_quote := p_quote ||$guard$)=0 then raise exception 'Revisar protección económica';end if;
 src:=replace(src,$guard$IF actor='ludica_vivencial' THEN
    p_quote := p_quote ||$guard$,$replace$IF actor='ludica_vivencial' AND previous.id IS NULL THEN
    p_quote := p_quote ||$replace$);
 execute src;
end $migration$;