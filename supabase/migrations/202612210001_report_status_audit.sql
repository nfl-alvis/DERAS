-- Additive audit trail table for officer report status changes.
BEGIN;

CREATE TABLE IF NOT EXISTS public.report_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  new_status public.report_status NOT NULL,
  actor text NOT NULL DEFAULT 'petugas',
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS report_status_history_report_idx
  ON public.report_status_history (report_id, created_at DESC);

ALTER TABLE public.report_status_history ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.report_status_history TO authenticated;
GRANT ALL ON public.report_status_history TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.report_status_history_id_seq TO service_role;

COMMIT;
