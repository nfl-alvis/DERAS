-- Additive fix migration:
-- 1. Log zone_risk_history inside public.recalculate_zone_risk() using post-update
--    values so no stale outer AFTER-trigger row can overwrite the latest point.
-- 2. Include weather_observed_at in zones_recalculate_on_weather_or_simulation so
--    15-minute BMKG refreshes record trend heartbeats even when rain_score is unchanged.
-- 3. Drop legacy zzz_zones_log_risk_history trigger and log_zone_risk_history().
-- 4. Format alert messages with the zone's actual radius_meters instead of 'radius 1 km'.
-- 5. Restore ORDER BY z.name in set_rain_simulation() to avoid lock-order deadlocks.
BEGIN;

CREATE OR REPLACE FUNCTION public.recalculate_zone_risk(
  p_zone_id uuid,
  p_triggered_by public.alert_trigger DEFAULT 'otomatis'
)
RETURNS public.zones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_previous_status public.zone_status;
  v_zone_is_simulated boolean;
  v_components record;
  v_zone public.zones;
  v_history_id bigint;
  v_last_at timestamptz;
  v_last_score integer;
  v_last_rain smallint;
  v_last_status public.zone_status;
  v_source text;
BEGIN
  -- Serialize recalculation per zone so simultaneous report submissions cannot
  -- both observe the same previous status and emit duplicate SIAGA alerts.
  SELECT z.status, z.is_simulated
  INTO v_previous_status, v_zone_is_simulated
  FROM public.zones AS z
  WHERE z.id = p_zone_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Zona dengan id % tidak ditemukan', p_zone_id;
  END IF;

  IF v_zone_is_simulated THEN
    p_triggered_by := 'simulasi';
  END IF;

  SELECT * INTO v_components
  FROM public.zone_risk_components(p_zone_id);

  UPDATE public.zones AS z
  SET
    report_weight = v_components.report_weight,
    risk_score = v_components.risk_score,
    status = v_components.status
  WHERE z.id = p_zone_id
  RETURNING z.* INTO v_zone;

  SELECT h.recorded_at, h.risk_score, h.rain_score, h.status
  INTO v_last_at, v_last_score, v_last_rain, v_last_status
  FROM public.zone_risk_history AS h
  WHERE h.zone_id = p_zone_id
  ORDER BY h.recorded_at DESC
  LIMIT 1;

  IF v_last_at IS NULL
     OR v_last_score IS DISTINCT FROM v_zone.risk_score
     OR v_last_rain IS DISTINCT FROM v_components.rain_score
     OR v_last_status IS DISTINCT FROM v_zone.status
     OR (now() - v_last_at) >= interval '14 minutes' THEN
    v_source := CASE
      WHEN v_zone.is_simulated THEN 'simulasi'
      ELSE COALESCE(v_zone.weather_source, 'otomatis')
    END;

    INSERT INTO public.zone_risk_history (
      zone_id,
      rain_score,
      report_weight,
      risk_score,
      status,
      source,
      recorded_at
    ) VALUES (
      p_zone_id,
      v_components.rain_score,
      v_zone.report_weight,
      v_zone.risk_score,
      v_zone.status,
      v_source,
      now()
    );
  END IF;

  IF v_previous_status IS DISTINCT FROM v_zone.status THEN
    INSERT INTO public.zone_status_history (
      zone_id,
      previous_status,
      new_status,
      rain_score,
      report_weight,
      risk_score,
      triggered_by
    ) VALUES (
      p_zone_id,
      v_previous_status,
      v_zone.status,
      v_components.rain_score,
      v_components.report_weight,
      v_zone.risk_score,
      p_triggered_by
    )
    RETURNING id INTO v_history_id;

    IF v_zone.status = 'siaga' THEN
      INSERT INTO public.alerts (
        zone_id,
        title,
        message,
        severity,
        risk_score,
        triggered_by,
        dedupe_key
      ) VALUES (
        p_zone_id,
        'SIAGA BANJIR - ' || v_zone.name,
        format(
          'Skor risiko %s: hujan %s + bobot drainase %s. Warga dalam radius %s m diminta waspada dan petugas perlu memeriksa prioritas pembersihan.',
          v_zone.risk_score,
          v_components.rain_score,
          v_components.report_weight,
          v_zone.radius_meters
        ),
        'siaga',
        v_zone.risk_score,
        p_triggered_by,
        'zone:' || p_zone_id::text || ':status-transition:' || v_history_id::text
      );

      INSERT INTO public.alert_deliveries (alert_id, channel, target)
      SELECT a.id, 'in_app', 'dashboard'
      FROM public.alerts AS a
      WHERE a.dedupe_key = 'zone:' || p_zone_id::text || ':status-transition:' || v_history_id::text;
    END IF;
  END IF;

  RETURN v_zone;
END;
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
    ORDER BY z.name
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
DROP FUNCTION IF EXISTS public.log_zone_risk_history();

DROP TRIGGER IF EXISTS zones_recalculate_on_weather_or_simulation ON public.zones;
CREATE TRIGGER zones_recalculate_on_weather_or_simulation
AFTER UPDATE OF lat, lng, radius_meters, rain_score, weather_observed_at, is_simulated ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.handle_zone_risk_inputs();

COMMIT;
