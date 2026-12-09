BEGIN;

DROP POLICY IF EXISTS fac_read_public ON public.facilitadores;
DROP POLICY IF EXISTS facilitadores_read_internal ON public.facilitadores;
DROP POLICY IF EXISTS facilitadores_auth_select ON public.facilitadores;
CREATE POLICY facilitadores_auth_select ON public.facilitadores FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
    OR (public.current_app_role()='facilitador_externo' AND user_id=auth.uid() AND activo));

REVOKE ALL ON public.facilitadores FROM PUBLIC,anon;
REVOKE SELECT,INSERT,UPDATE ON public.facilitadores FROM authenticated;
REVOKE SELECT (documento_identidad,tipo_documento,rut_numero,regimen_tributario,
  banco_nombre,tipo_cuenta_bancaria,numero_cuenta_bancaria,titular_cuenta,
  eps_nombre,arl_nombre,afp_nombre) ON public.facilitadores FROM PUBLIC,anon,authenticated;
GRANT SELECT (id,user_id,nombre_completo,linea_operativa,especialidad,licencia_sst_numero,
  telefono,email,municipio_base,tarifa_hora,calificacion_promedio,activo,creado_en,technical_level)
  ON public.facilitadores TO authenticated;

DROP POLICY IF EXISTS pila_read_public ON public.validaciones_seguridad_social;
REVOKE ALL ON public.validaciones_seguridad_social FROM anon;

CREATE FUNCTION public.get_facilitator_payment_profiles(p_facilitator uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',f.id,'tarifa_hora',f.tarifa_hora,'documento_identidad',f.documento_identidad,'tipo_documento',f.tipo_documento,
    'rut_numero',f.rut_numero,'regimen_tributario',f.regimen_tributario,
    'banco_nombre',f.banco_nombre,'tipo_cuenta_bancaria',f.tipo_cuenta_bancaria,
    'numero_cuenta_bancaria',f.numero_cuenta_bancaria,'titular_cuenta',f.titular_cuenta,
    'eps_nombre',f.eps_nombre,'arl_nombre',f.arl_nombre,'afp_nombre',f.afp_nombre)), '[]'::jsonb)
  FROM public.facilitadores f
  WHERE f.activo AND (p_facilitator IS NULL OR f.id=p_facilitator)
    AND (public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
      (public.current_app_role()='facilitador_externo' AND f.user_id=auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.get_facilitator_payment_profiles(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_facilitator_payment_profiles(uuid) TO authenticated;

COMMIT;
