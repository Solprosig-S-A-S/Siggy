BEGIN;
CREATE TABLE public.quotation_access_mail (
  quote_id uuid NOT NULL REFERENCES public.cotizaciones(id),
  revision integer NOT NULL,
  sent_by uuid NOT NULL,
  recipient text NOT NULL,
  content_hash text NOT NULL,
  last_attempt timestamptz NOT NULL DEFAULT now(),
  receipt text,
  PRIMARY KEY(quote_id,revision)
);
ALTER TABLE public.quotation_access_mail ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_access_mail FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.quotation_access_packet(p_quote uuid,p_revision integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT jsonb_build_object('email',l.recipient_email,'code',q.codigo_consecutivo,'venue',
    COALESCE(q.propuesta_tecnica_payload->'empresa_usuaria'->>'ubicacion', ''),'access',p.preparation->'access')
  FROM public.cotizaciones q
  JOIN public.quotation_logistics p ON p.quote_id=q.id AND p.revision=p_revision
  JOIN public.quotation_acceptance_links l ON l.quote_id=q.id AND l.recipient_kind='empresa'
  WHERE q.id=p_quote AND q.estado::text='DESPACHADO' AND public.quotation_accepted(q.id)
$$;

CREATE FUNCTION public.claim_quotation_access_mail(p_quote uuid,p_revision integer,p_actor uuid,p_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE packet jsonb; existing public.quotation_access_mail;
BEGIN
  PERFORM 1 FROM public.quotation_logistics WHERE quote_id=p_quote AND revision=p_revision FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  packet:=public.quotation_access_packet(p_quote,p_revision);
  IF packet->>'email' IS NULL OR NULLIF(trim(packet->'access'->>'requirements'),'') IS NULL THEN RETURN 'unavailable'; END IF;
  INSERT INTO public.quotation_access_mail AS mail(quote_id,revision,sent_by,recipient,content_hash)
    VALUES(p_quote,p_revision,p_actor,packet->>'email',p_hash)
  ON CONFLICT(quote_id,revision) DO UPDATE SET last_attempt=now(),sent_by=p_actor
    WHERE mail.content_hash=p_hash AND mail.receipt IS NULL AND mail.last_attempt<now()-interval '30 seconds';
  IF FOUND THEN RETURN 'claimed'; END IF;
  SELECT * INTO existing FROM public.quotation_access_mail WHERE quote_id=p_quote AND revision=p_revision;
  IF existing.receipt IS NOT NULL THEN RETURN 'recorded'; END IF;
  IF existing.content_hash<>p_hash THEN RETURN 'different'; END IF;
  RETURN 'pending';
END;
$$;

CREATE FUNCTION public.finish_quotation_access_mail(p_quote uuid,p_revision integer,p_receipt text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.quotation_access_mail SET receipt=p_receipt
  WHERE quote_id=p_quote AND revision=p_revision AND receipt IS NULL AND length(p_receipt) BETWEEN 1 AND 200
$$;
REVOKE ALL ON FUNCTION public.quotation_access_packet(uuid,integer),public.claim_quotation_access_mail(uuid,integer,uuid,text),
  public.finish_quotation_access_mail(uuid,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.quotation_access_packet(uuid,integer),public.claim_quotation_access_mail(uuid,integer,uuid,text),
  public.finish_quotation_access_mail(uuid,integer,text) TO service_role;
COMMIT;
