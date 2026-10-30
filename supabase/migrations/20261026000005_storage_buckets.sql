-- ==============================================================================
-- CREACIÓN AUTOMÁTICA DE BUCKETS DE STORAGE Y POLÍTICAS DE ACCESO
-- ==============================================================================

-- 1. Insertar buckets en el esquema storage de Supabase si no existen
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
    ('auditoria-operaciones', 'auditoria-operaciones', FALSE, 52428800, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    ('documentos-firmados', 'documentos-firmados', TRUE, 52428800, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET 
    public = EXCLUDED.public,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Políticas para auditoria-operaciones (planillas PILA privadas)
DROP POLICY IF EXISTS "auditoria_operaciones_select_authenticated" ON storage.objects;
CREATE POLICY "auditoria_operaciones_select_authenticated"
ON storage.objects FOR SELECT
USING (bucket_id = 'auditoria-operaciones');

DROP POLICY IF EXISTS "auditoria_operaciones_insert_authenticated" ON storage.objects;
CREATE POLICY "auditoria_operaciones_insert_authenticated"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'auditoria-operaciones');

DROP POLICY IF EXISTS "auditoria_operaciones_delete_authenticated" ON storage.objects;
CREATE POLICY "auditoria_operaciones_delete_authenticated"
ON storage.objects FOR DELETE
USING (bucket_id = 'auditoria-operaciones');

-- 4. Políticas para documentos-firmados (actas y cotizaciones públicas)
DROP POLICY IF EXISTS "documentos_firmados_public_read" ON storage.objects;
CREATE POLICY "documentos_firmados_public_read"
ON storage.objects FOR SELECT
USING (bucket_id = 'documentos-firmados');

DROP POLICY IF EXISTS "documentos_firmados_authenticated_insert" ON storage.objects;
CREATE POLICY "documentos_firmados_authenticated_insert"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'documentos-firmados');

