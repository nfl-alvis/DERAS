-- Audit v4: partitioned status-history RPC (avoids PostgREST max_rows=1000 cap),
-- duplicate/review/resolved indexes, redundant index cleanup, and length CHECKs.

CREATE OR REPLACE FUNCTION public.fetch_report_status_history(
  p_report_ids uuid[],
  p_limit_per_report integer DEFAULT 20
)
RETURNS TABLE (
  report_id uuid,
  new_status text,
  actor text,
  note text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT sub.report_id, sub.new_status, sub.actor, sub.note, sub.created_at
  FROM (
    SELECT
      h.report_id,
      h.new_status,
      h.actor,
      h.note,
      h.created_at,
      ROW_NUMBER() OVER (PARTITION BY h.report_id ORDER BY h.created_at DESC) AS rn
    FROM public.report_status_history h
    WHERE h.report_id = ANY(p_report_ids)
  ) sub
  WHERE sub.rn <= GREATEST(1, LEAST(COALESCE(p_limit_per_report, 20), 50))
  ORDER BY sub.report_id, sub.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.fetch_report_status_history(uuid[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fetch_report_status_history(uuid[], integer) TO service_role;

DROP INDEX IF EXISTS public.zone_risk_history_zone_recorded_idx;

CREATE INDEX IF NOT EXISTS reports_issue_created_idx
  ON public.reports (issue_type, created_at DESC)
  WHERE verification_status IN ('verified', 'review_required');

CREATE INDEX IF NOT EXISTS reports_review_queue_idx
  ON public.reports (created_at DESC)
  WHERE verification_status = 'review_required';

CREATE INDEX IF NOT EXISTS reports_resolved_feed_idx
  ON public.reports (resolved_at DESC NULLS LAST, created_at DESC)
  WHERE verification_status = 'verified' AND status = 'selesai';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_description_len_chk') THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_description_len_chk CHECK (char_length(description) <= 2000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reporter_name_len_chk') THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_reporter_name_len_chk CHECK (char_length(reporter_name) <= 120) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_ai_summary_len_chk') THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_ai_summary_len_chk CHECK (ai_summary IS NULL OR char_length(ai_summary) <= 2000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_recommended_action_len_chk') THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_recommended_action_len_chk CHECK (recommended_action IS NULL OR char_length(recommended_action) <= 2000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_resolution_note_len_chk') THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_resolution_note_len_chk CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_audit_summary_len_chk') THEN
    ALTER TABLE public.admin_audit_log
      ADD CONSTRAINT admin_audit_summary_len_chk CHECK (char_length(summary) <= 1000) NOT VALID;
  END IF;
END;
$$;
