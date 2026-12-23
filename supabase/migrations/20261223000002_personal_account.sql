BEGIN;

-- The mobile directory can be read by coordinators. Keep personal details separate.
CREATE TABLE public.account_details (
  account uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 1,
  birthday date,
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  position_title text NOT NULL DEFAULT '',
  about text NOT NULL DEFAULT '',
  emergency_name text NOT NULL DEFAULT '',
  emergency_phone text NOT NULL DEFAULT '',
  portrait text NOT NULL DEFAULT ''
);
ALTER TABLE public.account_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_details FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_account_profile(p_account uuid, p_changes jsonb DEFAULT NULL, p_version jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me uuid:=auth.uid(); a public.app_user_access; f public.facilitadores;
  d public.account_details; phone text; version_key jsonb; birth date; k text;
  clean jsonb:='{}'; limits jsonb:='{"displayName":150,"phone":50,"city":100,"specialty":150,"birthday":10,"address":220,"position":100,"about":600,"emergencyName":150,"emergencyPhone":50,"portrait":120000}';
BEGIN
  IF me IS NULL OR me IS DISTINCT FROM p_account THEN RAISE EXCEPTION 'Sesión no válida.'; END IF;
  IF p_changes IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('siggy_access_administration'));
    PERFORM 1 FROM public.app_user_access WHERE user_id=me AND active FOR UPDATE;
  END IF;
  SELECT * INTO a FROM public.app_user_access WHERE user_id=me AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta no está activa.'; END IF;
  IF p_changes IS NOT NULL THEN
    PERFORM 1 FROM public.profiles WHERE id=me FOR UPDATE;
    PERFORM 1 FROM public.facilitadores WHERE user_id=me AND activo FOR UPDATE;
  END IF;
  SELECT * INTO f FROM public.facilitadores WHERE user_id=me AND activo ORDER BY creado_en LIMIT 1;
  SELECT * INTO d FROM public.account_details WHERE account=me;
  SELECT phone_number INTO phone FROM public.profiles WHERE id=me;
  version_key:=jsonb_build_array(coalesce(d.revision,0),a.display_name,phone,f.id,f.telefono,f.municipio_base,f.especialidad);
  IF p_changes IS NULL THEN
    RETURN jsonb_build_object('version',version_key,'linked',f.id IS NOT NULL,'fields',jsonb_build_object(
      'displayName',coalesce(a.display_name,''),'phone',coalesce(nullif(f.telefono,''),phone,''),
      'city',coalesce(f.municipio_base,d.city,''),'specialty',coalesce(f.especialidad,''),
      'birthday',coalesce(to_char(d.birthday,'YYYY-MM-DD'),''),'address',coalesce(d.address,''),
      'position',coalesce(d.position_title,''),'about',coalesce(d.about,''),
      'emergencyName',coalesce(d.emergency_name,''),'emergencyPhone',coalesce(d.emergency_phone,''),
      'portrait',coalesce(d.portrait,'')));
  END IF;
  IF p_version IS DISTINCT FROM version_key THEN RAISE EXCEPTION 'El perfil cambió. Revisa la versión guardada antes de continuar.' USING ERRCODE='40001'; END IF;
  IF jsonb_typeof(p_changes)<>'object' OR octet_length(p_changes::text)>150000
    OR (p_changes - ARRAY(SELECT jsonb_object_keys(limits)))<>'{}'::jsonb THEN RAISE EXCEPTION 'Campos de perfil inválidos.'; END IF;
  FOR k IN SELECT jsonb_object_keys(limits) LOOP
    IF jsonb_typeof(p_changes->k) IS DISTINCT FROM 'string' OR length(p_changes->>k)>(limits->>k)::int
      THEN RAISE EXCEPTION 'Revisa los campos del perfil.'; END IF;
    clean:=clean||jsonb_build_object(k,trim(p_changes->>k));
  END LOOP;
  IF length(clean->>'displayName')<2 OR clean->>'displayName' ~ '[[:cntrl:]]'
    OR (f.id IS NOT NULL AND (clean->>'city'='' OR clean->>'specialty'='' OR clean->>'phone'=''))
    OR (f.id IS NULL AND clean->>'specialty'<>'') THEN RAISE EXCEPTION 'Revisa el nombre y los datos profesionales.'; END IF;
  FOREACH k IN ARRAY ARRAY['phone','emergencyPhone'] LOOP
    IF clean->>k<>'' AND (clean->>k !~ '^[+0-9 ().-]+$' OR length(regexp_replace(clean->>k,'[^0-9]','','g')) NOT BETWEEN 7 AND 15)
    THEN RAISE EXCEPTION 'El teléfono debe tener entre 7 y 15 dígitos.'; END IF;
  END LOOP;
  IF clean->>'birthday'<>'' THEN
    IF clean->>'birthday' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Fecha inválida.'; END IF;
    birth:=(clean->>'birthday')::date;
    IF birth<date '1900-01-01' OR birth>(now() AT TIME ZONE 'America/Bogota')::date THEN RAISE EXCEPTION 'Fecha inválida.'; END IF;
  END IF;
  IF clean->>'portrait'<>'' AND clean->>'portrait' !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*[[:space:]]*$'
    THEN RAISE EXCEPTION 'Imagen de perfil inválida.'; END IF;
  INSERT INTO public.account_details(account,birthday,address,city,position_title,about,emergency_name,emergency_phone,portrait)
  VALUES(me,birth,clean->>'address',clean->>'city',clean->>'position',clean->>'about',clean->>'emergencyName',clean->>'emergencyPhone',clean->>'portrait')
  ON CONFLICT(account) DO UPDATE SET revision=public.account_details.revision+1,birthday=excluded.birthday,
    address=excluded.address,city=excluded.city,position_title=excluded.position_title,about=excluded.about,
    emergency_name=excluded.emergency_name,emergency_phone=excluded.emergency_phone,portrait=excluded.portrait;
  UPDATE public.app_user_access SET display_name=clean->>'displayName' WHERE user_id=me AND active;
  -- The existing approved-mobile-profile trigger upserts full_name and the verified email.
  UPDATE public.profiles SET phone_number=nullif(clean->>'phone',''),updated_at=now() WHERE id=me;
  IF f.id IS NOT NULL THEN
    UPDATE public.facilitadores SET telefono=clean->>'phone',municipio_base=clean->>'city',especialidad=clean->>'specialty'
    WHERE id=f.id AND user_id=me AND activo;
  END IF;
  RETURN public.my_account_profile(me);
END $$;
REVOKE ALL ON FUNCTION public.my_account_profile(uuid,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_account_profile(uuid,jsonb,jsonb) TO authenticated;

-- Only mirror the effective address, never the pending email_change value.
CREATE FUNCTION public.sync_confirmed_account_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.email IS NULL OR NEW.email_confirmed_at IS NULL OR NEW.email IS NOT DISTINCT FROM OLD.email
    OR NOT EXISTS(SELECT FROM public.app_user_access WHERE user_id=NEW.id) THEN RETURN NEW; END IF;
  UPDATE public.profiles SET email=NEW.email,updated_at=now() WHERE id=NEW.id;
  IF length(NEW.email)<=150 AND NOT EXISTS(SELECT FROM public.facilitadores WHERE user_id IS DISTINCT FROM NEW.id AND lower(email)=lower(NEW.email)) THEN
    UPDATE public.facilitadores SET email=NEW.email WHERE user_id=NEW.id AND lower(email)=lower(OLD.email);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_confirmed_account_email() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sync_confirmed_account_email AFTER UPDATE OF email ON auth.users
FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email) EXECUTE FUNCTION public.sync_confirmed_account_email();

COMMIT;
