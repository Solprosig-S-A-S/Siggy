-- Remove exact demonstration rows from earlier releases, preserving linked operational records.
BEGIN;
ALTER TABLE public.calendar_events
    ALTER COLUMN latitude DROP NOT NULL, ALTER COLUMN latitude DROP DEFAULT,
    ALTER COLUMN longitude DROP NOT NULL, ALTER COLUMN longitude DROP DEFAULT;

DO $$
DECLARE
    candidate RECORD;
    reference RECORD;
    referenced BOOLEAN;
    has_reference BOOLEAN;
BEGIN
    FOR candidate IN SELECT * FROM (VALUES
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PILA-SOI-99481203', 'facilitador_id', '44444444-4444-4444-8444-000000000001'),
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PILA-SOI-99481209', 'facilitador_id', '44444444-4444-4444-8444-000000000002'),
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PENDIENTE-PAGO-OCTUBRE', 'facilitador_id', '44444444-4444-4444-8444-000000000003'),
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PILA-SOI-99481255', 'facilitador_id', '44444444-4444-4444-8444-000000000004'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000001', 'codigo_zona', 'ZONA-01-ABURRA'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000002', 'codigo_zona', 'ZONA-02-ORIENTE'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000003', 'codigo_zona', 'ZONA-03-OCCIDENTE'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000004', 'codigo_zona', 'ZONA-04-URABA'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000001', 'sku', 'INS-CUERDA-01'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000002', 'sku', 'INS-BALDE-02'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000003', 'sku', 'INS-GACHE-03'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000004', 'sku', 'INS-LIENZO-04'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000005', 'sku', 'INS-ERGO-05'),
        ('dinamicas_ludicas', 'id', '33333333-3333-4333-8333-000000000001', 'codigo_dinamica', 'DIN-LUD-001'),
        ('dinamicas_ludicas', 'id', '33333333-3333-4333-8333-000000000002', 'codigo_dinamica', 'DIN-LUD-002'),
        ('dinamicas_ludicas', 'id', '33333333-3333-4333-8333-000000000003', 'codigo_dinamica', 'DIN-LUD-003'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000004', 'codigo_servicio', 'TEC-SST-001'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000005', 'codigo_servicio', 'TEC-SST-002'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000006', 'codigo_servicio', 'TEC-SST-003'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000007', 'codigo_servicio', 'TEC-SST-004'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000001', 'documento_identidad', '1037612890'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000002', 'documento_identidad', '1017209341'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000003', 'documento_identidad', '71389450'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000004', 'documento_identidad', '43901234'),
        ('client_companies', 'id', '11111111-1111-1111-1111-111111111111', 'company_name', 'Refinería de Cartagena (Reficar)'),
        ('client_companies', 'id', '22222222-2222-2222-2222-222222222222', 'company_name', 'Terminal de Contenedores Contecar'),
        ('client_companies', 'id', '33333333-3333-3333-3333-333333333333', 'company_name', 'Hotel Hilton Cartagena'),
        ('client_companies', 'id', '44444444-4444-4444-4444-444444444444', 'company_name', 'Sociedad Portuaria Regional de Cartagena (SPRC)'),
        ('kits_insumos_actividad', 'codigo_kit', 'KIT-LUD-CUERDAS', 'nombre_kit', 'Kit Vivencial de Cohesión y Trabajo Seguro en Equipo (Entrega en Planta)'),
        ('kits_insumos_actividad', 'codigo_kit', 'KIT-LUD-PSICO', 'nombre_kit', 'Kit Experiencial de Regulación Emocional y Salud Mental SST (Entrega en Planta)'),
        ('kits_insumos_actividad', 'codigo_kit', 'KIT-LUD-VIAL', 'nombre_kit', 'Kit Circuito Vivencial de Percepción del Riesgo Vial y Microsueño')
    ) AS fixtures(table_name, identity_column, identity_value, fingerprint_column, fingerprint_value)
    LOOP
        referenced := FALSE;
        FOR reference IN
            SELECT c.conrelid::regclass AS child_table, a.attname AS child_column, parent.attname AS parent_column
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
            JOIN pg_attribute parent ON parent.attrelid = c.confrelid AND parent.attnum = c.confkey[1]
            WHERE c.contype = 'f' AND c.confrelid = to_regclass('public.' || candidate.table_name)
        LOOP
            EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s child JOIN public.%I parent ON child.%I = parent.%I WHERE parent.%I::text = $1 AND parent.%I::text = $2)',
                reference.child_table, candidate.table_name, reference.child_column, reference.parent_column, candidate.identity_column, candidate.fingerprint_column)
                INTO has_reference USING candidate.identity_value, candidate.fingerprint_value;
            referenced := referenced OR has_reference;
        END LOOP;
        IF NOT referenced THEN
            EXECUTE format('DELETE FROM public.%I WHERE %I::text = $1 AND %I::text = $2', candidate.table_name, candidate.identity_column, candidate.fingerprint_column)
                USING candidate.identity_value, candidate.fingerprint_value;
        ELSE
            RAISE NOTICE 'Preserved referenced fixture %.% = %', candidate.table_name, candidate.identity_column, candidate.identity_value;
        END IF;
    END LOOP;
END $$;

-- Unknown locations stay unknown; no default GPS coordinates are generated.
-- Real changes are audited by the database, including reprogramming and cancellation.
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS change_reason TEXT;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS updated_by TEXT;
ALTER TABLE public.event_reschedule_logs
    ALTER COLUMN previous_date DROP NOT NULL,
    ALTER COLUMN previous_start_time DROP NOT NULL,
    ALTER COLUMN previous_end_time DROP NOT NULL;
ALTER TABLE public.event_reschedule_logs ADD COLUMN IF NOT EXISTS action_type TEXT;
ALTER TABLE public.event_reschedule_logs ADD COLUMN IF NOT EXISTS facilitator_name TEXT;
ALTER TABLE public.event_reschedule_logs ADD COLUMN IF NOT EXISTS details JSONB;
CREATE OR REPLACE FUNCTION public.audit_ludica_calendar_change() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    INSERT INTO public.event_reschedule_logs (event_id, event_title, company, facilitator_id, facilitator_name, action_type,
        previous_date, previous_start_time, previous_end_time, new_date, new_start_time, new_end_time, rescheduled_by, reason, details)
    VALUES (NEW.id::text, NEW.title, NEW.company_name_snapshot, NEW.assigned_worker_id::text, NEW.assigned_worker_name,
        CASE WHEN TG_OP = 'INSERT' THEN 'AGENDADO' WHEN NEW.status = 'cancelled' THEN 'DESAGENDADO' ELSE 'REPROGRAMADO' END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.start_time AT TIME ZONE 'America/Bogota')::date END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.start_time AT TIME ZONE 'America/Bogota')::time END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.end_time AT TIME ZONE 'America/Bogota')::time END,
        (NEW.start_time AT TIME ZONE 'America/Bogota')::date,
        (NEW.start_time AT TIME ZONE 'America/Bogota')::time, (NEW.end_time AT TIME ZONE 'America/Bogota')::time,
        COALESCE(auth.jwt()->>'email', auth.uid()::text, NEW.updated_by), NEW.change_reason,
        jsonb_build_object('status', NEW.status, 'consecutivo_siggy', NEW.consecutivo_siggy));
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS audit_ludica_calendar_change ON public.calendar_events;
CREATE TRIGGER audit_ludica_calendar_change AFTER INSERT OR UPDATE ON public.calendar_events
    FOR EACH ROW EXECUTE FUNCTION public.audit_ludica_calendar_change();
-- Serialize concurrent assignments so different administrators cannot double-book a worker.
CREATE OR REPLACE FUNCTION public.check_ludica_calendar_availability() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.assigned_worker_id IS NOT NULL AND NEW.status <> 'cancelled' THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(NEW.assigned_worker_id::text, 0));
        IF EXISTS (SELECT 1 FROM public.calendar_events e WHERE e.id <> NEW.id
            AND e.assigned_worker_id = NEW.assigned_worker_id AND e.status <> 'cancelled'
            AND e.start_time < NEW.end_time AND e.end_time > NEW.start_time) THEN
            RAISE EXCEPTION 'El facilitador ya tiene una actividad en ese horario.';
        END IF;
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS check_ludica_calendar_availability ON public.calendar_events;
CREATE TRIGGER check_ludica_calendar_availability BEFORE INSERT OR UPDATE ON public.calendar_events
    FOR EACH ROW EXECUTE FUNCTION public.check_ludica_calendar_availability();
COMMIT;
