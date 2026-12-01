BEGIN;
CREATE TABLE public.quotation_logistics_mail (
  quote_id uuid PRIMARY KEY REFERENCES public.cotizaciones(id),
  last_attempt timestamptz NOT NULL DEFAULT now(),
  receipt text
);
ALTER TABLE public.quotation_logistics_mail ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_logistics_mail FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.claim_quotation_logistics_mail(p_quote uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.cotizaciones; claimed uuid;
BEGIN
  IF public.quotation_accepted(p_quote) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT * INTO q FROM public.cotizaciones WHERE id=p_quote;
  INSERT INTO public.quotation_logistics_mail(quote_id) VALUES(p_quote)
    ON CONFLICT (quote_id) DO UPDATE SET last_attempt=now()
    WHERE quotation_logistics_mail.receipt IS NULL
      AND quotation_logistics_mail.last_attempt < now()-interval '30 seconds'
    RETURNING quote_id INTO claimed;
  IF claimed IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('code',q.codigo_consecutivo,'company',
    q.propuesta_tecnica_payload->'empresa_usuaria'->>'razon_social','topic',q.tematica);
END;
$$;

CREATE FUNCTION public.finish_quotation_logistics_mail(p_quote uuid,p_receipt text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.quotation_logistics_mail SET receipt=p_receipt WHERE quote_id=p_quote AND receipt IS NULL AND length(p_receipt) BETWEEN 1 AND 200
$$;

REVOKE ALL ON FUNCTION public.claim_quotation_logistics_mail(uuid), public.finish_quotation_logistics_mail(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_quotation_logistics_mail(uuid), public.finish_quotation_logistics_mail(uuid,text) TO service_role;
COMMIT;
