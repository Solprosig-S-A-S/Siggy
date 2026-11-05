-- ==============================================================================
-- MIGRATION: 20261104000004_storage_cuentas_cobro_policies.sql
-- DESCRIPCIÓN: Garantiza permisos universales de subida y lectura en el bucket
-- 'documentos-firmados' para cuentas de cobro, soportes PILA y actas comprimidas.
-- ==============================================================================

BEGIN;

-- 1. Asegurar que el bucket documentos-firmados exista y sea público
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'documentos-firmados',
    'documentos-firmados',
    TRUE,
    52428800,
    ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET 
    public = TRUE,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Políticas de lectura universal (para previsualización en Admin SIGGY y App Móvil)
DROP POLICY IF EXISTS "documentos_firmados_universal_select" ON storage.objects;
CREATE POLICY "documentos_firmados_universal_select"
ON storage.objects FOR SELECT
TO anon, authenticated, service_role
USING (bucket_id = 'documentos-firmados');

-- 3. Políticas de inserción y actualización
DROP POLICY IF EXISTS "documentos_firmados_universal_insert" ON storage.objects;
CREATE POLICY "documentos_firmados_universal_insert"
ON storage.objects FOR INSERT
TO anon, authenticated, service_role
WITH CHECK (bucket_id = 'documentos-firmados');

DROP POLICY IF EXISTS "documentos_firmados_universal_update" ON storage.objects;
CREATE POLICY "documentos_firmados_universal_update"
ON storage.objects FOR UPDATE
TO anon, authenticated, service_role
USING (bucket_id = 'documentos-firmados');

COMMIT;

