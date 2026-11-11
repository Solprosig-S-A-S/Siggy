BEGIN;
ALTER TABLE public.technical_notifications ALTER COLUMN workspace_id DROP NOT NULL;
ALTER TABLE public.technical_notifications ALTER COLUMN workspace_revision DROP NOT NULL;
ALTER TABLE public.technical_notifications ADD COLUMN quote_id uuid REFERENCES public.cotizaciones(id);
CREATE UNIQUE INDEX technical_notification_quote_once ON public.technical_notifications(quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL;
CREATE UNIQUE INDEX technical_notification_standalone_once ON public.technical_notifications(subject_id,workspace_revision,recipient_user_id,kind) WHERE workspace_id IS NULL AND quote_id IS NULL;

CREATE OR REPLACE FUNCTION public.notify_technical_commercial_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE receiver uuid;was_ready boolean:=false;
BEGIN
  IF TG_OP='UPDATE' THEN was_ready:=OLD.estado::text IN ('APROBADO_LIDER','DESPACHADO') AND NOT COALESCE(OLD.requires_financial_review,true);END IF;
  IF NEW.linea_operativa::text='TECNICA_HIGIENE' AND NEW.estado::text IN ('APROBADO_LIDER','DESPACHADO') AND NOT COALESCE(NEW.requires_financial_review,true) AND NOT was_ready THEN
    FOR receiver IN SELECT user_id FROM public.app_user_access WHERE active AND role='tecnica_higiene' LOOP
      INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body,quote_id)
        VALUES(receiver,NULL,NULL,NEW.id,'commercial_entry','Cotización aprobada para recepción técnica',NEW.codigo_consecutivo,NEW.id)
        ON CONFLICT(quote_id,recipient_user_id,kind) WHERE quote_id IS NOT NULL DO UPDATE SET title=excluded.title,body=excluded.body,created_at=now(),read_at=NULL;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_technical_commercial_receipt AFTER INSERT OR UPDATE ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.notify_technical_commercial_receipt();

CREATE OR REPLACE FUNCTION public.notify_technical_standalone_observation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE receiver uuid;
BEGIN
  IF NEW.payload->'issue'->>'severity'='high' AND NEW.payload->'issue'->>'status'<>'closed' THEN
    FOR receiver IN SELECT user_id FROM public.app_user_access WHERE active AND role IN ('gerencia_general','tecnica_higiene') LOOP
      INSERT INTO public.technical_notifications(recipient_user_id,workspace_revision,subject_id,kind,title,body)
        VALUES(receiver,NEW.revision,NEW.id,'standalone_issue','Observación prioritaria sin proyecto',NEW.payload->'issue'->>'title') ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;
  IF TG_OP='UPDATE' AND NEW.payload->'issue'->>'status' IS DISTINCT FROM OLD.payload->'issue'->>'status' THEN
    INSERT INTO public.technical_notifications(recipient_user_id,workspace_revision,subject_id,kind,title,body)
      VALUES(NEW.author_id,NEW.revision,NEW.id,'standalone_update','Seguimiento de tu observación actualizado',NEW.payload->'issue'->>'title') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_technical_standalone_observation AFTER INSERT OR UPDATE ON public.technical_observations FOR EACH ROW EXECUTE FUNCTION public.notify_technical_standalone_observation();
REVOKE ALL ON FUNCTION public.notify_technical_commercial_receipt(),public.notify_technical_standalone_observation() FROM PUBLIC,anon,authenticated;
COMMIT;
