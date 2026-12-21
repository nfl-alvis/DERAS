-- Additive hardening migration (Audit v3):
-- 1. Add monotonic seq identity column to zone_risk_history so tie-breaking inside
--    a single transaction (where now() is constant) is strictly deterministic.
-- 2. Skip no-op UPDATEs on public.zones inside recalculate_zone_risk() to avoid
--    redundant Realtime broadcasts on unchanged heartbeat refreshes.
-- 3. Prefix SQL alert title/message with SIMULASI when triggered by simulation.
-- 4. Order multi-zone locks by unique z.id across set_rain_simulation,
--    refresh_risk_nearby_report, and handle_operational_settings_change.
-- 5. Revoke direct EXECUTE on SECURITY DEFINER helper zone_risk_components()
--    from PUBLIC, anon, and authenticated.
-- 6. Remove public.reports from supabase_realtime publication.
-- 7. Revoke unused TRUNCATE/TRIGGER/REFERENCES default grants from anon/authenticated.
BEGIN;

ALTER TABLE public.zone_risk_history
  ADD COLUMN IF NOT EXISTS seq bigint GENERATED ALWAYS AS IDENTITY;

CREATE INDEX IF NOT EXISTS zone_risk_history_zone_recorded_seq_idx
  ON public.zone_risk_history (zone_id, recorded_at DESC, seq DESC);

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
  v_is_sim boolean;
BEGIN
  SELECT z.*
  INTO v_zone
  FROM public.zones AS z
  WHERE z.id = p_zone_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Zona dengan id % tidak ditemukan', p_zone_id;
  END IF;

  v_previous_status := v_zone.status;
  v_zone_is_simulated := v_zone.is_simulated;

  IF v_zone_is_simulated THEN
    p_triggered_by := 'simulasi';
  END IF;
  v_is_sim := (p_triggered_by = 'simulasi');

  SELECT * INTO v_components
  FROM public.zone_risk_components(p_zone_id);

  IF v_zone.report_weight IS DISTINCT FROM v_components.report_weight
     OR v_zone.risk_score IS DISTINCT FROM v_components.risk_score
     OR v_zone.status IS DISTINCT FROM v_components.status THEN
    UPDATE public.zones AS z
    SET
      report_weight = v_components.report_weight,
      risk_score = v_components.risk_score,
      status = v_components.status
    WHERE z.id = p_zone_id
    RETURNING z.* INTO v_zone;
  END IF;

  SELECT h.recorded_at, h.risk_score, h.rain_score, h.status
  INTO v_last_at, v_last_score, v_last_rain, v_last_status
  FROM public.zone_risk_history AS h
  WHERE h.zone_id = p_zone_id
  ORDER BY h.recorded_at DESC, h.seq DESC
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
        (CASE WHEN v_is_sim THEN 'SIMULASI ' ELSE '' END) || 'SIAGA BANJIR - ' || v_zone.name,
        format(
          '%sSkor risiko %s: hujan %s + bobot drainase %s. Warga dalam radius %s m diminta waspada dan petugas perlu memeriksa prioritas pembersihan.',
          CASE WHEN v_is_sim THEN 'SIMULASI DEMO, bukan keadaan darurat aktual. ' ELSE '' END,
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
    ORDER BY z.id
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

CREATE OR REPLACE FUNCTION public.refresh_risk_nearby_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, NEW.location, z.radius_meters)
      ORDER BY z.id
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  ELSIF TG_OP = 'DELETE' THEN
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, OLD.location, z.radius_meters)
      ORDER BY z.id
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  ELSE
    FOR v_zone_id IN
      SELECT id FROM (
        SELECT z.id FROM public.zones AS z
        WHERE public.ST_DWithin(z.location, OLD.location, z.radius_meters)
        UNION
        SELECT z.id FROM public.zones AS z
        WHERE public.ST_DWithin(z.location, NEW.location, z.radius_meters)
      ) AS affected
      ORDER BY id
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_operational_settings_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone_id uuid;
BEGIN
  FOR v_zone_id IN SELECT z.id FROM public.zones AS z ORDER BY z.id LOOP
    PERFORM public.recalculate_zone_risk(v_zone_id);
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.zone_risk_components(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zone_risk_components(uuid) TO service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'reports'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.reports;
  END IF;
END;
$$;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.zones,
  public.reports,
  public.alerts,
  public.alert_deliveries,
  public.zone_status_history,
  public.report_status_history,
  public.admin_audit_log,
  public.operational_settings,
  public.zone_risk_history
FROM anon, authenticated;

COMMIT;
