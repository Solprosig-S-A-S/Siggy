BEGIN;
-- PostgreSQL keeps actual document numbers unique and permits several pending numbers.
ALTER TABLE public.facilitadores ALTER COLUMN documento_identidad DROP NOT NULL;
CREATE UNIQUE INDEX facilitator_document_normalized ON public.facilitadores
  (nullif(regexp_replace(upper(documento_identidad),'[[:space:].-]','','g'),''));
CREATE UNIQUE INDEX facilitator_contact_email ON public.facilitadores
  (nullif(lower(trim(email)),''));
CREATE OR REPLACE FUNCTION public.register_operational_facilitator(p_person jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f public.facilitadores; new_id uuid; period text:=to_char(now() at time zone 'America/Bogota','YYYY-MM');
BEGIN
 IF NOT coalesce(public.current_app_role() IN ('admin_operaciones','gerencia_general'),false) THEN RAISE EXCEPTION 'Acceso restringido.'; END IF;
 SELECT * INTO f FROM jsonb_populate_record(null::public.facilitadores,p_person - 'id' - 'user_id');
 f.documento_identidad:=nullif(trim(f.documento_identidad),'');
 IF coalesce(length(trim(f.nombre_completo)),0)<2 OR (f.documento_identidad IS NOT NULL AND (length(f.documento_identidad) NOT BETWEEN 2 AND 20 OR f.documento_identidad !~ '[a-zA-Z0-9]'))
 OR coalesce(trim(f.especialidad),'')='' OR f.linea_operativa IS NULL OR coalesce(trim(f.municipio_base),'')=''
 OR coalesce(trim(f.telefono),'')='' OR coalesce(trim(f.email),'') !~ '^[^ @]+@[^ @]+[.][^ @]+$'
 OR coalesce(f.tarifa_hora,0)<=0 OR jsonb_typeof(p_person->'tarifa_hora') IS DISTINCT FROM 'number'
 THEN RAISE EXCEPTION 'Revisa nombre, contacto, línea, municipio, especialidad y tarifa. El documento es opcional.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('siggy-register-facilitator'));
 IF EXISTS(SELECT FROM public.facilitadores a WHERE lower(trim(a.email))=lower(trim(f.email))
 OR regexp_replace(upper(a.documento_identidad),'[[:space:].-]','','g')=regexp_replace(upper(f.documento_identidad),'[[:space:].-]','','g'))
 THEN RAISE EXCEPTION 'Ya hay una ficha con ese correo o documento. Revisa el directorio.'; END IF;
 INSERT INTO public.facilitadores(nombre_completo,documento_identidad,especialidad,linea_operativa,municipio_base,telefono,email,tarifa_hora,licencia_sst_numero,eps_nombre,arl_nombre)
 VALUES(trim(f.nombre_completo),trim(f.documento_identidad),trim(f.especialidad),f.linea_operativa,trim(f.municipio_base),trim(f.telefono),lower(trim(f.email)),f.tarifa_hora,nullif(trim(f.licencia_sst_numero),''),coalesce(p_person->>'eps_afiliada',''),coalesce(p_person->>'arl_afiliada','')) RETURNING id INTO new_id;
 IF coalesce(trim(p_person->>'numero_planilla_pila'),'')<>'' THEN
 INSERT INTO public.validaciones_seguridad_social(facilitador_id,periodo_mes_anio,numero_planilla_pila,eps_afiliada,arl_afiliada,soporte_pago_url,verificado_por_operaciones,bloqueado_para_servicio)
 VALUES(new_id,period,trim(p_person->>'numero_planilla_pila'),p_person->>'eps_afiliada',p_person->>'arl_afiliada','',false,true);
 END IF;
 RETURN new_id;
END $$;
COMMIT;
