BEGIN;
CREATE TABLE public.technical_support_findings (
  workspace_id uuid NOT NULL REFERENCES public.technical_workspaces(id) ON DELETE CASCADE,
  document_id uuid NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  checks jsonb NOT NULL CHECK (jsonb_typeof(checks) = 'object'),
  analyzed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,document_id,fingerprint)
);
ALTER TABLE public.technical_support_findings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_support_findings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.technical_support_findings TO service_role;
COMMIT;
