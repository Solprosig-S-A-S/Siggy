-- Commit enum additions before functions/rows in the next migration use them.
ALTER TYPE public.event_status ADD VALUE IF NOT EXISTS 'on_site';
ALTER TYPE public.event_status ADD VALUE IF NOT EXISTS 'scheduled';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'auditoria_sst';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'mision_despacho';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'inspeccion';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'auditoria';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'despacho';
