BEGIN;

CREATE TABLE public.quotation_logistics (
  quote_id uuid PRIMARY KEY REFERENCES public.cotizaciones(id),
  revision integer NOT NULL DEFAULT 1,
  preparation jsonb NOT NULL,
  purchase_status text NOT NULL DEFAULT 'draft' CHECK (purchase_status IN ('draft','requested','approved','paid')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL,
  approved_at timestamptz,
  approved_by uuid,
  payment_reference text
);
ALTER TABLE public.quotation_logistics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_logistics FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.quotation_logistics_inbox() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(entry) ORDER BY entry.accepted_at DESC)
    FROM (
      SELECT q.id,q.codigo_consecutivo,q.tematica,e.nombre_razon_social AS company,
        COALESCE(q.activity_location->>'label',q.municipio_destino) AS venue,
        (SELECT max(accepted_at) FROM public.quotation_acceptances a WHERE a.quote_id=q.id) AS accepted_at,
        l.purchase_status
      FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
      LEFT JOIN public.quotation_logistics l ON l.quote_id=q.id
      WHERE q.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}' AND public.quotation_accepted(q.id)
      ORDER BY accepted_at DESC LIMIT 100
    ) entry
  ),'[]'::jsonb);
END;
$$;

CREATE FUNCTION public.open_quotation_logistics(p_quote uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE OR NOT public.quotation_accepted(p_quote) THEN RAISE EXCEPTION 'La cotización todavía no está disponible para Logística.'; END IF;
  SELECT to_jsonb(l) INTO result FROM public.quotation_logistics l WHERE l.quote_id=p_quote;
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT jsonb_build_object('revision',0,'purchase_status','draft','preparation',jsonb_build_object(
    'materials',COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id',r->>'id','name',r->>'description','needed',(r->>'quantity')::integer,
        'unitCost',(r->>'unitCost')::numeric,'stock',NULL))
      FROM jsonb_array_elements(COALESCE(q.propuesta_economica_payload->'matriz_presupuesto'->'rows','[]'::jsonb)) r
      WHERE r->>'kind'='material' AND r->>'quantity' ~ '^[0-9]{1,6}$' AND r->>'unitCost' ~ '^[0-9]{1,13}$'
    ),'[]'::jsonb)
  )) INTO result FROM public.cotizaciones q WHERE q.id=p_quote;
  RETURN result;
END;
$$;

CREATE FUNCTION public.save_quotation_logistics(p_quote uuid,p_revision integer,p_preparation jsonb,p_action text,p_reference text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.quotation_logistics; previous_status text; next_status text;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE OR auth.uid() IS NULL OR NOT public.quotation_accepted(p_quote) THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_quote::text,8));
  SELECT * INTO l FROM public.quotation_logistics WHERE quote_id=p_quote FOR UPDATE;
  IF COALESCE(l.revision,0) IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Otro usuario actualizó este plan. Recarga antes de guardar.'; END IF;
  previous_status:=COALESCE(l.purchase_status,'draft');
  next_status:=previous_status;
  IF p_action='save' THEN
    IF p_preparation IS NULL OR jsonb_typeof(p_preparation)<>'object' OR octet_length(p_preparation::text)>80000
      OR jsonb_typeof(p_preparation->'materials') IS DISTINCT FROM 'array' OR jsonb_array_length(p_preparation->'materials')>100
      OR jsonb_typeof(p_preparation->'commitments') IS DISTINCT FROM 'array' OR jsonb_array_length(p_preparation->'commitments')>100
      OR jsonb_typeof(p_preparation->'access') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Revisa el contenido del plan.'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_preparation->'materials') i WHERE
      COALESCE(length(trim(i->>'name')),0) NOT BETWEEN 1 AND 180 OR COALESCE(i->>'needed','') !~ '^[1-9][0-9]{0,5}$'
      OR (i->>'stock' IS NOT NULL AND i->>'stock' !~ '^[0-9]{1,6}$')
      OR COALESCE(i->>'unitCost','') !~ '^[0-9]{1,13}$') THEN RAISE EXCEPTION 'Hay insumos con cantidades o costos inválidos.'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_preparation->'commitments') c WHERE
      COALESCE(length(trim(c->>'task')),0) NOT BETWEEN 1 AND 180
      OR COALESCE(length(trim(c->>'owner')),0) NOT BETWEEN 1 AND 180
      OR COALESCE(length(trim(c->>'deliverable')),0) NOT BETWEEN 1 AND 180
      OR COALESCE(c->>'due','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    THEN RAISE EXCEPTION 'Completa el compromiso, responsable, fecha y entregable de cada fila del acta.'; END IF;
    IF previous_status<>'draft' AND p_preparation->'materials' IS DISTINCT FROM l.preparation->'materials' THEN
      RAISE EXCEPTION 'Los insumos quedan fijados mientras la solicitud de compra está en trámite.';
    END IF;
  ELSIF p_action='request' AND previous_status='draft' AND l.revision IS NOT NULL THEN
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(l.preparation->'materials') i WHERE i->>'stock' IS NULL) THEN
      RAISE EXCEPTION 'Registra la existencia verificada de cada insumo.';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(l.preparation->'materials') i WHERE (i->>'needed')::integer>(i->>'stock')::integer) THEN
      RAISE EXCEPTION 'El inventario cubre los insumos. No hay compra por solicitar.';
    END IF;
    next_status:='requested';
  ELSIF p_action='approve' AND previous_status='requested' AND public.current_app_role()='gerencia_general' THEN
    next_status:='approved';
  ELSIF p_action='return' AND previous_status='requested' AND public.current_app_role()='gerencia_general' THEN
    next_status:='draft';
  ELSIF p_action='pay' AND previous_status='approved' AND COALESCE(length(trim(p_reference)),0) BETWEEN 1 AND 180 THEN
    next_status:='paid';
  ELSE RAISE EXCEPTION 'La acción no corresponde al estado de la compra o a tus permisos.'; END IF;
  INSERT INTO public.quotation_logistics(quote_id,revision,preparation,purchase_status,updated_by)
    VALUES(p_quote,1,p_preparation,next_status,auth.uid())
  ON CONFLICT (quote_id) DO UPDATE SET revision=quotation_logistics.revision+1,
    preparation=CASE WHEN p_action='save' THEN EXCLUDED.preparation ELSE quotation_logistics.preparation END,
    purchase_status=next_status,updated_by=auth.uid(),updated_at=now(),
    approved_at=CASE WHEN p_action='approve' THEN now() ELSE quotation_logistics.approved_at END,
    approved_by=CASE WHEN p_action='approve' THEN auth.uid() ELSE quotation_logistics.approved_by END,
    payment_reference=CASE WHEN p_action='pay' THEN trim(p_reference) ELSE quotation_logistics.payment_reference END
  RETURNING * INTO l;
  IF next_status='requested' AND previous_status='draft' THEN
    INSERT INTO public.technical_notifications(recipient_user_id,subject_id,kind,title,body,quote_id)
    SELECT a.user_id,q.id,'logistics_purchase','Compra pendiente de aprobación',q.codigo_consecutivo,q.id
    FROM public.cotizaciones q CROSS JOIN public.app_user_access a
    WHERE q.id=p_quote AND a.active AND a.role='gerencia_general'
    ON CONFLICT (quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL
    DO UPDATE SET read_at=NULL,created_at=now();
  END IF;
  RETURN to_jsonb(l);
END;
$$;

CREATE FUNCTION public.notify_quotation_logistics() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF public.quotation_accepted(NEW.quote_id) THEN
    INSERT INTO public.technical_notifications(recipient_user_id,subject_id,kind,title,body,quote_id)
    SELECT a.user_id,q.id,'logistics_entry','Cotización aceptada para preparar logística',q.codigo_consecutivo,q.id
    FROM public.cotizaciones q CROSS JOIN public.app_user_access a
    WHERE q.id=NEW.quote_id AND a.active AND a.role IN ('admin_operaciones','gerencia_general')
    ON CONFLICT (quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_quotation_logistics AFTER INSERT ON public.quotation_acceptances
FOR EACH ROW EXECUTE FUNCTION public.notify_quotation_logistics();

REVOKE ALL ON FUNCTION public.quotation_logistics_inbox(),public.open_quotation_logistics(uuid),
  public.save_quotation_logistics(uuid,integer,jsonb,text,text),public.notify_quotation_logistics() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.quotation_logistics_inbox(),public.open_quotation_logistics(uuid),
  public.save_quotation_logistics(uuid,integer,jsonb,text,text) TO authenticated;
COMMIT;
