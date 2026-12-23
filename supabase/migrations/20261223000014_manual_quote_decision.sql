BEGIN;

-- Preserve older agreements. For a new manual handoff the line receives the
-- full pre-tax amount. Withholding is optional accounting information.
ALTER TABLE public.service_briefs ADD COLUMN full_net_handoff boolean NOT NULL DEFAULT false;
ALTER TABLE public.service_briefs ALTER COLUMN withholding_pct DROP NOT NULL;
ALTER TABLE public.service_briefs DROP CONSTRAINT service_briefs_check1;
ALTER TABLE public.service_briefs ADD CONSTRAINT service_briefs_amount_limit CHECK (
  (full_net_handoff AND quote_id IS NOT NULL AND resource=base)
  OR (NOT full_net_handoff AND withholding_pct IS NOT NULL AND resource<=base-round(base*withholding_pct/100,2))
);

CREATE TABLE public.quotation_decisions (
  quote_id uuid PRIMARY KEY REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
  approved boolean NOT NULL, actor uuid NOT NULL, decided_at timestamptz NOT NULL DEFAULT now(),
  quote_revision timestamptz NOT NULL, manual_delivery boolean NOT NULL
);
ALTER TABLE public.quotation_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_decisions FROM PUBLIC,anon,authenticated;

-- A refused version cannot later enter scheduling by opening an old email link.
CREATE FUNCTION public.check_quote_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF EXISTS(SELECT FROM public.quotation_decisions WHERE quote_id=NEW.quote_id AND NOT approved) THEN
    RAISE EXCEPTION 'Esta versión figura como no aprobada. Revisa la decisión en el cotizador.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_quote_decision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER check_quote_decision BEFORE INSERT ON public.quotation_acceptances
FOR EACH ROW EXECUTE FUNCTION public.check_quote_decision();

CREATE FUNCTION public.decide_quote(p_id uuid,p_revision timestamptz,p_actor uuid,p_approved boolean,p_hours numeric,p_retention numeric,p_scope_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.cotizaciones; s public.service_scopes; b public.service_briefs; d public.quotation_decisions;
  net numeric; minutes bigint; manual boolean; result jsonb;
BEGIN
  IF p_approved IS NULL OR NOT EXISTS(SELECT FROM public.app_user_access WHERE user_id=p_actor AND active
       AND role IN ('gerencia_general','admin_operaciones')) THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(p_id)::text,2));
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE id=p_id FOR UPDATE;
  SELECT * INTO d FROM public.quotation_decisions WHERE quote_id=q.id;
  IF d.approved IS TRUE AND p_approved THEN RETURN jsonb_build_object('accepted',true,'id',q.id); END IF;
  IF q.actualizado_en IS DISTINCT FROM p_revision OR q.estado::text NOT IN ('BORRADOR_IA','APROBADO_LIDER','DESPACHADO')
    OR q.requires_financial_review IS NOT FALSE OR q.propuesta_tecnica_payload->'flujo_presupuesto' IS DISTINCT FROM 'true'::jsonb
    OR NOT public.quotation_available_for_acceptance(q.id) THEN
    RAISE EXCEPTION 'La versión cambió o está cerrada. Vuelve a abrirla antes de decidir.';
  END IF;
  manual:=q.estado::text<>'DESPACHADO';
  IF manual AND EXISTS(SELECT FROM public.quotation_acceptance_links WHERE quote_id=q.id) THEN
    RAISE EXCEPTION 'Hay un envío en curso. Termínalo antes de registrar la respuesta.';
  END IF;
  IF NOT p_approved AND (public.quotation_accepted(q.id) OR d.approved IS TRUE) THEN
    RAISE EXCEPTION 'La cotización ya fue aceptada. No se puede rechazar.';
  END IF;
  INSERT INTO public.quotation_decisions(quote_id,approved,actor,quote_revision,manual_delivery)
    VALUES(q.id,p_approved,p_actor,q.actualizado_en,manual)
    ON CONFLICT(quote_id) DO UPDATE SET approved=excluded.approved,actor=excluded.actor,
      quote_revision=excluded.quote_revision,manual_delivery=excluded.manual_delivery,decided_at=now();
  IF NOT p_approved THEN RETURN jsonb_build_object('accepted',false,'id',q.id); END IF;
  net:=round(q.total_propuesta-q.valor_iva,2);
  IF net IS NULL OR net<=0 OR net<>q.base_gravable OR q.empresa_id IS NULL THEN
    RAISE EXCEPTION 'Revisa la empresa y los totales de la cotización.';
  END IF;
  SELECT * INTO s FROM public.service_scopes WHERE quote_id=q.id;
  IF coalesce(s.revision,0) IS DISTINCT FROM p_scope_revision OR (s.beneficiary IS NOT NULL AND s.beneficiary<>q.empresa_id)
    THEN RAISE EXCEPTION 'El alcance o la empresa cambió. Actualiza la ficha.'; END IF;
  SELECT * INTO b FROM public.service_briefs WHERE quote_id=q.id;
  IF b.id IS NOT NULL AND b.resource<>net THEN
    RAISE EXCEPTION 'La versión tiene un presupuesto anterior autorizado por otro monto. Abre una nueva versión para usar el total sin IVA.';
  END IF;
  IF b.id IS NULL THEN
    minutes:=public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto');
    IF minutes IS NOT NULL THEN p_hours:=round(minutes::numeric/60,4); END IF;
    IF p_hours IS NULL OR p_hours<=0 OR p_hours<>round(p_hours,4) THEN RAISE EXCEPTION 'Confirma las horas del equipo.'; END IF;
    INSERT INTO public.service_briefs(quote_id,payer,beneficiary,kind,modality,service_type,description,
      base,vat,withholding_pct,resource,hours,approved_by,full_net_handoff)
    VALUES(q.id,coalesce(s.payer,q.empresa_id),q.empresa_id,coalesce(s.kind,'single'),s.modality,
      coalesce(s.service_type,left(q.tematica,160)),coalesce(s.description,q.tematica),
      net,q.valor_iva,p_retention,net,p_hours,p_actor,true);
  END IF;
  -- Use the existing closed-version lifecycle. Do not fabricate mail receipts or PDF links.
  IF manual THEN
    UPDATE public.cotizaciones SET estado='DESPACHADO' WHERE id=q.id
      RETURNING * INTO q;
    IF q.total_propuesta-q.valor_iva<>net THEN RAISE EXCEPTION 'Cambió el importe. Revisa la versión.'; END IF;
  END IF;
  IF NOT public.quotation_accepted(q.id) THEN
    PERFORM public.save_quotation_acceptance(q.id,'empresa','interno',p_actor,'Aprobación de la empresa confirmada manualmente en el cotizador');
    IF q.canal::text='ARL_SURA' THEN
      PERFORM public.save_quotation_acceptance(q.id,'arl','interno',p_actor,'Aprobación de la ARL confirmada manualmente en el cotizador');
    END IF;
  END IF;
  IF NOT public.quotation_accepted(q.id) THEN RAISE EXCEPTION 'No se pudo confirmar la aceptación.'; END IF;
  PERFORM public.enqueue_accepted_quotation(q.id);
  RETURN jsonb_build_object('id',q.id,'accepted',true,'total',q.total_propuesta,'net',net);
END $$;
REVOKE ALL ON FUNCTION public.decide_quote(uuid,timestamptz,uuid,boolean,numeric,numeric,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decide_quote(uuid,timestamptz,uuid,boolean,numeric,numeric,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.quotation_acceptance_history(p_code text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.cotizaciones; d public.quotation_decisions; s public.service_scopes; b public.service_briefs;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE codigo_consecutivo=p_code;
  SELECT * INTO d FROM public.quotation_decisions WHERE quote_id=q.id;
  SELECT * INTO s FROM public.service_scopes WHERE quote_id=q.id;
  SELECT * INTO b FROM public.service_briefs WHERE quote_id=q.id;
  RETURN jsonb_build_object('accepted',public.quotation_accepted(q.id),'available',q.estado::text='DESPACHADO'
    AND d.approved IS DISTINCT FROM false AND NOT COALESCE(q.requires_financial_review,true) AND public.quotation_available_for_acceptance(q.id),
    'id',q.id,'revision',q.actualizado_en,'scopeRevision',coalesce(s.revision,0),'line',q.linea_operativa,
    'decision',d.approved,'manual',coalesce(d.manual_delivery AND d.approved,false),'resource',b.resource,
    'hours',coalesce(b.hours,round(public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto')::numeric/60,4)),
    'total',q.total_propuesta,'vat',q.valor_iva,'net',q.total_propuesta-q.valor_iva,'arl',q.canal::text='ARL_SURA',
    'responses',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.accepted_at) FROM public.quotation_acceptances a WHERE a.quote_id=q.id),'[]'::jsonb));
END $$;

-- Only the already authorized service list receives the two requested totals.
ALTER FUNCTION public.line_plan_list(text) RENAME TO line_plan_list_before_totals;
REVOKE ALL ON FUNCTION public.line_plan_list_before_totals(text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.line_plan_list(p_line text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(t.item || jsonb_build_object('total',q.total_propuesta,'net',q.total_propuesta-q.valor_iva) ORDER BY t.ord),'[]'::jsonb)
  FROM jsonb_array_elements(public.line_plan_list_before_totals(p_line)) WITH ORDINALITY t(item,ord)
  JOIN public.cotizaciones q ON q.id=(t.item->>'id')::uuid
$$;
REVOKE ALL ON FUNCTION public.line_plan_list(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.line_plan_list(text) TO authenticated;
create or replace function public.get_service_brief(p_code text, p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.service_briefs; w jsonb; q uuid; r text:=public.current_app_role();
begin
  if r is null or r not in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial') then raise exception 'Acceso restringido.'; end if;
  if p_workspace is not null then
    if r='ludica_vivencial' then raise exception 'Acceso restringido.'; end if;
    select payload into strict w from public.technical_workspaces where id=p_workspace;
    q:=(w->'core'->>'quoteId')::uuid;
  else
    select id into q from public.cotizaciones where codigo_consecutivo=p_code and
      (public.app_can_use_line(linea_operativa::text) or (r='tecnica_higiene' and linea_operativa::text='MIXTA' and public.quotation_accepted(id)));
  end if;
  select * into b from public.service_briefs where quote_id=q or workspace_id=p_workspace;
  if not found then return null; end if;
  return (to_jsonb(b)-array['approved_by','base','vat','withholding_pct']) ||
    case when b.full_net_handoff then jsonb_build_object('total',b.base+b.vat,'net',b.base) else '{}'::jsonb end ||
    case when r in ('gerencia_general','admin_operaciones') then
      jsonb_build_object('base',b.base,'vat',b.vat,'withholding_pct',b.withholding_pct) else '{}'::jsonb end;
end $$;
COMMIT;
