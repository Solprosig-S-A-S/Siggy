-- Run once in the Supabase SQL editor as the project owner, after the access migrations.
-- Create/invite the real account in Authentication > Users first. Do not use the public anon client.
DO $$
DECLARE target_email text := 'REEMPLAZA_CON_TU_CORREO'; target_id uuid;
BEGIN
  IF target_email='REEMPLAZA_CON_TU_CORREO' THEN RAISE EXCEPTION 'Reemplaza el correo de este archivo por el de tu cuenta real de Supabase Auth.'; END IF;
  IF EXISTS(SELECT 1 FROM public.app_user_access WHERE active AND role='gerencia_general') THEN RAISE EXCEPTION 'Ya existe una cuenta de Dirección activa. Usa Usuarios y permisos desde esa cuenta.'; END IF;
  SELECT id INTO target_id FROM auth.users WHERE lower(email)=lower(trim(target_email));
  IF target_id IS NULL THEN RAISE EXCEPTION 'Primero crea o invita esta cuenta en Authentication > Users.'; END IF;
  INSERT INTO public.app_user_access(user_id,role,active,display_name) VALUES(target_id,'gerencia_general',true,'Dirección')
    ON CONFLICT(user_id) DO UPDATE SET role='gerencia_general',active=true;
END;
$$;
