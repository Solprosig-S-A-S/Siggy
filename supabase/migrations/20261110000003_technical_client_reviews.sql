BEGIN;
CREATE TABLE IF NOT EXISTS public.technical_client_reviews (
  id uuid PRIMARY KEY,workspace_id uuid NOT NULL REFERENCES public.technical_workspaces(id),
  document_id uuid NOT NULL,document_version integer NOT NULL,token_hash text NOT NULL UNIQUE,
  recipient_email text NOT NULL,snapshot jsonb NOT NULL,expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
  response_notes text NOT NULL DEFAULT '',responded_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now(),
  delivery_note text NOT NULL DEFAULT '',delivery_channel text,sent_at timestamptz,sent_by uuid REFERENCES auth.users(id),
  email_provider_id text,email_sent_at timestamptz
);
ALTER TABLE public.technical_client_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_client_reviews FROM anon,authenticated;
GRANT ALL ON public.technical_client_reviews TO service_role;
CREATE INDEX technical_client_reviews_project_idx ON public.technical_client_reviews(workspace_id,created_at DESC);

CREATE OR REPLACE FUNCTION public.create_technical_client_review(p_id uuid,p_workspace uuid,p_document uuid,p_version integer,p_token_hash text,p_email text,p_snapshot jsonb,p_expires timestamptz,p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE project public.technical_workspaces%ROWTYPE; actor_role text;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id=p_actor AND active;
  SELECT * INTO project FROM public.technical_workspaces WHERE id=p_workspace FOR UPDATE;
  IF actor_role IS NULL OR (actor_role<>'gerencia_general' AND NOT(actor_role IN ('admin_operaciones','tecnica_higiene') AND project.payload->'core'->>'directorId'=p_actor::text)) THEN RAISE EXCEPTION 'La solicitud de revisión corresponde al director.'; END IF;
  IF project.id IS NULL OR project.payload->>'state'='closed' THEN RAISE EXCEPTION 'El proyecto no está disponible para nuevas revisiones.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(project.payload->'documents') d WHERE d->>'id'=p_document::text AND (d->>'version')::integer=p_version AND d->>'status'='approved' AND d->>'officialTemplatePending'='false') THEN RAISE EXCEPTION 'Selecciona una versión documental aprobada y con formato recibido.'; END IF;
  IF p_expires<=now() OR p_expires>now()+interval '31 days' OR length(p_token_hash)<>64 THEN RAISE EXCEPTION 'Enlace inválido.'; END IF;
  UPDATE public.technical_client_reviews SET status='revoked',response_notes='Sustituido por un nuevo enlace del mismo documento',responded_at=now() WHERE workspace_id=p_workspace AND document_id=p_document AND document_version=p_version AND status='pending';
  INSERT INTO public.technical_client_reviews(id,workspace_id,document_id,document_version,token_hash,recipient_email,snapshot,expires_at,created_by) VALUES(p_id,p_workspace,p_document,p_version,p_token_hash,p_email,p_snapshot,p_expires,p_actor);
END;
$$;
CREATE OR REPLACE FUNCTION public.respond_technical_client_review(p_id uuid,p_hash text,p_response text,p_notes text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_row public.technical_client_reviews%ROWTYPE;
BEGIN
  IF p_response NOT IN ('approved','rejected') OR length(p_notes)>10000 OR (p_response='rejected' AND length(trim(p_notes))=0) THEN RAISE EXCEPTION 'Completa una respuesta válida y explica el rechazo.'; END IF;
  SELECT * INTO current_row FROM public.technical_client_reviews WHERE id=p_id AND token_hash=p_hash FOR UPDATE;
  IF current_row.id IS NULL OR current_row.status='revoked' OR current_row.expires_at<=now() THEN RAISE EXCEPTION 'El enlace no está disponible o ha caducado.'; END IF;
  IF current_row.status<>'pending' THEN RETURN current_row.status; END IF;
  UPDATE public.technical_client_reviews SET status=p_response,response_notes=p_notes,responded_at=now() WHERE id=p_id;
  RETURN p_response;
END;
$$;
CREATE OR REPLACE FUNCTION public.guard_technical_client_review_closure() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.payload->>'state'='closed' AND OLD.payload->>'state'<>'closed' AND EXISTS(SELECT 1 FROM public.technical_client_reviews WHERE workspace_id=NEW.id AND status='pending') THEN RAISE EXCEPTION 'Hay una revisión del cliente pendiente, incluso si su enlace caducó. Resuélvela o revócala con justificación antes de cerrar.'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_technical_client_review_closure BEFORE UPDATE ON public.technical_workspaces FOR EACH ROW EXECUTE FUNCTION public.guard_technical_client_review_closure();
REVOKE ALL ON FUNCTION public.create_technical_client_review(uuid,uuid,uuid,integer,text,text,jsonb,timestamptz,uuid),public.respond_technical_client_review(uuid,text,text,text),public.guard_technical_client_review_closure() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_technical_client_review(uuid,uuid,uuid,integer,text,text,jsonb,timestamptz,uuid),public.respond_technical_client_review(uuid,text,text,text) TO service_role;
COMMIT;
