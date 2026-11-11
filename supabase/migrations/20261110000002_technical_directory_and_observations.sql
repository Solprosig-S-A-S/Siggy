BEGIN;
ALTER TABLE public.facilitadores ADD COLUMN IF NOT EXISTS technical_level text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS public.technical_observations (
  id uuid PRIMARY KEY,payload jsonb NOT NULL,revision bigint NOT NULL,
  author_id uuid NOT NULL REFERENCES auth.users(id),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.technical_directory_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id uuid NOT NULL REFERENCES auth.users(id),
  subject_id uuid NOT NULL,kind text NOT NULL,before_value jsonb,after_value jsonb NOT NULL,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.technical_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technical_directory_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_observations,public.technical_directory_audit FROM anon,authenticated;
GRANT ALL ON public.technical_observations,public.technical_directory_audit TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.technical_directory_audit_id_seq TO service_role;
CREATE OR REPLACE FUNCTION public.save_technical_observation(p_id uuid,p_actor uuid,p_expected_revision bigint,p_payload jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE previous public.technical_observations%ROWTYPE; actor_role text; new_revision bigint;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id=p_actor AND active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general','admin_operaciones','tecnica_higiene','facilitador_externo') THEN RAISE EXCEPTION 'No tienes acceso activo.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,4));
  SELECT * INTO previous FROM public.technical_observations WHERE id=p_id FOR UPDATE;
  IF COALESCE(previous.revision,0)<>p_expected_revision THEN RAISE EXCEPTION 'La observación cambió en otro dispositivo. Recarga y concilia los cambios.'; END IF;
  IF actor_role='facilitador_externo' AND ((previous.id IS NOT NULL AND previous.author_id<>p_actor) OR p_payload->'issue'->>'status'='closed') THEN RAISE EXCEPTION 'Solo puedes registrar tus observaciones; coordinación registra el cierre.'; END IF;
  new_revision:=COALESCE(previous.revision,0)+1;
  INSERT INTO public.technical_observations(id,payload,revision,author_id) VALUES(p_id,p_payload,new_revision,COALESCE(previous.author_id,p_actor))
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated_at=now();
  INSERT INTO public.technical_directory_audit(actor_id,subject_id,kind,before_value,after_value,reason) VALUES(p_actor,p_id,'observation',previous.payload,p_payload,'Registro o seguimiento de observación independiente');
  RETURN new_revision;
END;
$$;
CREATE OR REPLACE FUNCTION public.set_technical_consultant(p_id uuid,p_actor uuid,p_active boolean,p_level text,p_rate numeric,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE previous public.facilitadores%ROWTYPE; actor_role text;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id=p_actor AND active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general','admin_operaciones') THEN RAISE EXCEPTION 'Solo Dirección y Operaciones administran consultores.'; END IF;
  IF length(trim(p_reason))=0 OR length(p_reason)>10000 OR length(p_level)>120 OR p_rate<0 OR p_rate>1000000000 THEN RAISE EXCEPTION 'Revisa nivel, tarifa y motivo.'; END IF;
  SELECT * INTO previous FROM public.facilitadores WHERE id=p_id AND linea_operativa::text IN ('TECNICA_HIGIENE','MIXTA') FOR UPDATE;
  IF previous.id IS NULL THEN RAISE EXCEPTION 'La ficha técnica no existe.'; END IF;
  UPDATE public.facilitadores SET activo=p_active,technical_level=p_level,tarifa_hora=COALESCE(p_rate,tarifa_hora) WHERE id=p_id;
  INSERT INTO public.technical_directory_audit(actor_id,subject_id,kind,before_value,after_value,reason) VALUES(p_actor,p_id,'consultant',jsonb_build_object('active',previous.activo,'level',previous.technical_level,'rate',previous.tarifa_hora),jsonb_build_object('active',p_active,'level',p_level,'rate',COALESCE(p_rate,previous.tarifa_hora)),p_reason);
END;
$$;
REVOKE ALL ON FUNCTION public.save_technical_observation(uuid,uuid,bigint,jsonb),public.set_technical_consultant(uuid,uuid,boolean,text,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_technical_observation(uuid,uuid,bigint,jsonb),public.set_technical_consultant(uuid,uuid,boolean,text,numeric,text) TO service_role;
COMMIT;
