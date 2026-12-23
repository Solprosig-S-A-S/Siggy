BEGIN;
-- Individual defaults, separate from contractual rates and approved quotes.
CREATE TABLE public.saved_line_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile text NOT NULL,
  line text NOT NULL CHECK(line IN ('TECNICA_HIGIENE','LUDICA_VIVENCIAL')),
  kind text NOT NULL CHECK(kind IN ('personal','material','transporte','hospedaje','otro')),
  label text NOT NULL CHECK(length(label) BETWEEN 1 AND 150),
  amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9999999999),
  preferred boolean NOT NULL DEFAULT false CHECK(NOT preferred OR kind='personal'),
  revision integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX saved_line_prices_name ON public.saved_line_prices(owner_id,profile,line,kind,lower(label));
CREATE UNIQUE INDEX saved_line_prices_default ON public.saved_line_prices(owner_id,profile,line) WHERE preferred;
ALTER TABLE public.saved_line_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_line_prices FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.my_line_prices(p_scope text,p_line text,p_action text DEFAULT 'list',
  p_id uuid DEFAULT NULL,p_revision integer DEFAULT NULL,p_kind text DEFAULT NULL,
  p_label text DEFAULT NULL,p_amount numeric DEFAULT NULL,p_preferred boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); who text:=public.current_app_role(); title text:=trim(regexp_replace(p_label,'[[:space:]]+',' ','g'));
BEGIN
  IF me IS NULL OR who IS NULL OR p_scope IS DISTINCT FROM me::text||':'||who OR p_line IS NULL
    OR p_line NOT IN ('LUDICA_VIVENCIAL','TECNICA_HIGIENE') OR NOT coalesce(public.app_can_use_line(p_line),false)
  THEN RAISE EXCEPTION 'Acceso no autorizado para esta línea.'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('list','save','delete') THEN RAISE EXCEPTION 'Acción no válida.'; END IF;
  IF p_action<>'list' THEN
    PERFORM pg_advisory_xact_lock(hashtext('saved_prices:'||p_scope||p_line));
    IF p_id IS NOT NULL OR p_action='delete' THEN
      IF NOT EXISTS(SELECT FROM public.saved_line_prices WHERE id=p_id AND profile=who AND owner_id=me AND line=p_line AND revision=p_revision)
      THEN RAISE EXCEPTION 'El precio cambió. Actualiza la lista y vuelve a intentarlo.'; END IF;
    END IF;
    IF p_action='delete' THEN
      DELETE FROM public.saved_line_prices WHERE id=p_id AND owner_id=me AND profile=who AND line=p_line;
    ELSE
      IF coalesce(length(title),0) NOT BETWEEN 1 AND 150 OR coalesce(p_amount,0) NOT BETWEEN 1 AND 9999999999
        OR p_amount<>round(p_amount) OR coalesce(p_kind,'') NOT IN ('personal','material','transporte','hospedaje','otro')
        OR p_preferred IS NULL OR (p_preferred AND p_kind<>'personal')
      THEN RAISE EXCEPTION 'Revisa el nombre, el tipo y el valor entero en pesos.'; END IF;
      IF p_preferred THEN
        UPDATE public.saved_line_prices SET preferred=false,revision=revision+1
        WHERE owner_id=me AND profile=who AND line=p_line AND preferred AND id IS DISTINCT FROM p_id;
      END IF;
      IF p_id IS NULL THEN
        INSERT INTO public.saved_line_prices(owner_id,profile,line,kind,label,amount,preferred) VALUES(me,who,p_line,p_kind,title,p_amount,p_preferred);
      ELSE
        UPDATE public.saved_line_prices SET label=title,kind=p_kind,amount=p_amount,preferred=p_preferred,revision=revision+1
        WHERE id=p_id AND owner_id=me AND profile=who AND line=p_line;
      END IF;
    END IF;
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'label',label,'amount',amount,'preferred',preferred,'revision',revision)
    ORDER BY preferred DESC,lower(label)),'[]') FROM public.saved_line_prices WHERE owner_id=me AND profile=who AND line=p_line);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Ya tienes ese precio. Edítalo o elige otro nombre.';
END $$;
REVOKE ALL ON FUNCTION public.my_line_prices(text,text,text,uuid,integer,text,text,numeric,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_line_prices(text,text,text,uuid,integer,text,text,numeric,boolean) TO authenticated;
-- A group may hold only whole, unassigned places. The existing RPC checks
-- permissions, revisions, payment evidence and the rest of each resource.
CREATE FUNCTION public.check_line_team_slots()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item jsonb; places numeric; minutes numeric;
BEGIN
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.items) WHERE value ? 'slots' LOOP
    IF item->>'kind'<>'personal' OR jsonb_typeof(item->'slots') IS DISTINCT FROM 'number'
    THEN RAISE EXCEPTION 'Revisa las plazas del equipo.'; END IF;
    places:=(item->>'slots')::numeric;
    minutes:=round((item->>'quantity')::numeric*60);
    IF places NOT BETWEEN 1 AND 100000 OR places<>trunc(places) OR minutes<places
      OR mod(minutes,places)<>0 OR (places>1 AND item->>'person'<>'')
    THEN RAISE EXCEPTION 'Revisa las plazas, los minutos y la asignación del equipo.'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_line_team_slots() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER check_line_team_slots BEFORE INSERT ON public.line_plan_versions
FOR EACH ROW EXECUTE FUNCTION public.check_line_team_slots();

-- Reuse the existing field budget version check. Never post a field plan automatically.
ALTER FUNCTION public.field_plan_budget(public.calendar_events,boolean) RENAME TO field_plan_budget_before_line;
REVOKE ALL ON FUNCTION public.field_plan_budget_before_line(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.field_plan_budget(ev public.calendar_events,lock_quote boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE budget jsonb; plan public.line_plan_versions; members jsonb;
BEGIN
  budget:=public.field_plan_budget_before_line(ev,lock_quote);
  IF budget IS NULL OR ev.technical_workspace_id IS NOT NULL THEN RETURN budget; END IF;
  SELECT v.* INTO plan FROM public.line_plan_versions v JOIN public.cotizaciones q ON q.id=v.quote_id
    WHERE q.id=(budget->>'quote')::uuid AND q.linea_operativa::text='LUDICA_VIVENCIAL'
    ORDER BY v.revision DESC LIMIT 1;
  IF NOT FOUND THEN RETURN budget; END IF;
  SELECT jsonb_agg(jsonb_build_object('worker',f.user_id,'kind',r->>'kind','task',r->>'label',
           'quantity',r->'quantity','cost',r->'cost') ORDER BY ord)
    INTO members FROM jsonb_array_elements(plan.items) WITH ORDINALITY rows(r,ord)
    JOIN public.facilitadores f ON f.id::text=r->>'person' AND f.activo AND f.user_id IS NOT NULL
    WHERE r->>'kind' IN ('personal','transporte') AND (f.user_id=ev.assigned_worker_id OR f.user_id=ANY(ev.co_workers));
  RETURN budget||jsonb_build_object('plan_revision',plan.revision,'proposed',coalesce(members,'[]'::jsonb),
    'has_travel',EXISTS(SELECT FROM jsonb_array_elements(plan.items) t WHERE t->>'kind'='transporte'));
END $$;
REVOKE ALL ON FUNCTION public.field_plan_budget(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;
-- Narrow the legacy internal-role policies to the quotation's operational line.
-- Mixed projects are handled by Technical. Operations and management retain
-- access to historical plans that predate the quotation link.
CREATE FUNCTION public.can_manage_quote_supplies(p_code text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(public.current_app_role() IN ('admin_operaciones','gerencia_general') OR EXISTS (
    SELECT FROM public.cotizaciones q WHERE q.codigo_consecutivo=p_code
      AND public.app_can_use_line(CASE WHEN q.linea_operativa::text='MIXTA' THEN 'TECNICA_HIGIENE' ELSE q.linea_operativa::text END)
  ),false);
$$;
REVOKE ALL ON FUNCTION public.can_manage_quote_supplies(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_manage_quote_supplies(text) TO authenticated;
ALTER TABLE public.logistica_ordenes_insumos ENABLE ROW LEVEL SECURITY;
CREATE POLICY supplies_by_quote_line ON public.logistica_ordenes_insumos AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.can_manage_quote_supplies(consecutivo_cotizacion))
  WITH CHECK (public.can_manage_quote_supplies(consecutivo_cotizacion));
COMMIT;
