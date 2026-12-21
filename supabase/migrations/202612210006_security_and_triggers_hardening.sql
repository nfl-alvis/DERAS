-- Additive security & trigger hardening migration:
-- 1. Revoke direct SELECT on public.reports from anon/authenticated so PostgREST
--    cannot bypass public_redact_reporter or expose ai_raw_response/raw storage keys.
--    (Next.js API routes read via service_role and sanitize responses.)
-- 2. Update set_rain_simulation() to respect zones.radius_meters instead of 1000m.
-- 3. Make zone_risk_components() SECURITY DEFINER so operational_settings are always read.
-- 4. Rename zones_log_risk_history -> zzz_zones_log_risk_history so it fires AFTER
--    zones_recalculate_* triggers (PostgreSQL runs same-event triggers alphabetically).
BEGIN;

DROP POLICY IF EXISTS verified_reports_public_read ON public.reports;
REVOKE SELECT ON public.reports FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.zone_risk_components(p_zone_id uuid)
RETURNS TABLE (
  rain_score smallint,
  report_weight integer,
  risk_score integer,
  status public.zone_status
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH cfg AS (
    SELECT
      COALESCE((SELECT os.waspada_threshold FROM public.operational_settings AS os WHERE os.id = 1), 4) AS waspada_threshold,
      COALESCE((SELECT os.siaga_threshold FROM public.operational_settings AS os WHERE os.id = 1), 6) AS siaga_threshold
  ), selected_zone AS (
    SELECT
      z.id,
      z.location,
      z.radius_meters,
      CASE WHEN z.is_simulated THEN 5::smallint ELSE z.rain_score END AS effective_rain_score
    FROM public.zones AS z
    WHERE z.id = p_zone_id
  ), weighted_reports AS (
    SELECT
      sz.effective_rain_score,
      COALESCE(SUM(
        CASE
          WHEN r.id IS NULL THEN 0
          WHEN r.issue_type = 'genangan' OR r.severity = 'parah' THEN 3
          WHEN r.severity = 'sedang' THEN 2
          ELSE 1
        END
      ), 0)::integer AS total_report_weight
    FROM selected_zone AS sz
    LEFT JOIN public.reports AS r
      ON public.ST_DWithin(sz.location, r.location, sz.radius_meters)
      AND r.verification_status = 'verified'
      AND r.status IN ('aktif', 'ditangani')
    GROUP BY sz.effective_rain_score
  )
  SELECT
    wr.effective_rain_score,
    wr.total_report_weight,
    (wr.effective_rain_score + wr.total_report_weight)::integer AS calculated_risk_score,
    CASE
      WHEN wr.effective_rain_score + wr.total_report_weight >= cfg.siaga_threshold THEN 'siaga'::public.zone_status
      WHEN wr.effective_rain_score + wr.total_report_weight >= cfg.waspada_threshold THEN 'waspada'::public.zone_status
      ELSE 'aman'::public.zone_status
    END AS calculated_status
  FROM weighted_reports AS wr
  CROSS JOIN cfg;
$$;

CREATE OR REPLACE FUNCTION public.set_rain_simulation(
  p_enabled boolean,
  p_zone_ids uuid[] DEFAULT NULL
)
RETURNS SETOF public.zones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone record;
  v_updated public.zones;
BEGIN
  FOR v_zone IN
    SELECT z.id
    FROM public.zones AS z
    WHERE (p_zone_ids IS NULL OR z.id = ANY(p_zone_ids))
      AND (
        NOT p_enabled
        OR EXISTS (
          SELECT 1
          FROM public.reports AS r
          WHERE r.verification_status = 'verified'
            AND r.status IN ('aktif', 'ditangani')
            AND public.ST_DWithin(z.location, r.location, z.radius_meters)
        )
      )
  LOOP
    UPDATE public.zones AS z
    SET
      is_simulated = p_enabled,
      simulation_started_at = CASE WHEN p_enabled THEN now() ELSE NULL END
    WHERE z.id = v_zone.id
    RETURNING z.* INTO v_updated;

    RETURN NEXT v_updated;
  END LOOP;
  RETURN;
END;
$$;

DROP TRIGGER IF EXISTS zones_log_risk_history ON public.zones;
DROP TRIGGER IF EXISTS zzz_zones_log_risk_history ON public.zones;
CREATE TRIGGER zzz_zones_log_risk_history
AFTER INSERT OR UPDATE OF rain_score, report_weight, risk_score, status, weather_observed_at, is_simulated ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.log_zone_risk_history();

COMMIT;
