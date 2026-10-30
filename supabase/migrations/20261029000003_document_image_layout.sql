-- Kept outside the methodological text so binary image data is not scanned as prose.
ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS document_images JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.cotizaciones ADD CONSTRAINT cotizaciones_document_images_array CHECK (jsonb_typeof(document_images) = 'array');
