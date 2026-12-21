BEGIN;

-- The existing creation default alone does not version later edits. A support,
-- bank account or work item can change without affecting the amount or status.
CREATE FUNCTION public.stamp_billing_review_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.actualizado_en := greatest(clock_timestamp(), OLD.actualizado_en + interval '1 microsecond');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.stamp_billing_review_version() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER stamp_billing_review_version BEFORE UPDATE ON public.cuentas_cobro_facilitadores
  FOR EACH ROW EXECUTE FUNCTION public.stamp_billing_review_version();

COMMIT;
