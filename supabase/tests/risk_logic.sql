\set ON_ERROR_STOP on
\echo 'DERAS: asserting seed risk scores'

DO $$
DECLARE
  expected record;
  actual_score integer;
  actual_status public.zone_status;
  initial_alert_count integer;
BEGIN
  FOR expected IN
    SELECT * FROM (VALUES
      ('Dinoyo', 7, 'siaga'),
      ('Lowokwaru', 3, 'aman'),
      ('Blimbing', 5, 'waspada'),
      ('Sawojajar', 6, 'siaga'),
      ('Kedungkandang', 4, 'waspada'),
      ('Jodipan', 4, 'waspada')
    ) AS t(zone_name, score, status)
  LOOP
    SELECT z.risk_score, z.status INTO actual_score, actual_status
    FROM public.zones AS z WHERE z.name = expected.zone_name;

    IF actual_score <> expected.score OR actual_status::text <> expected.status THEN
      RAISE EXCEPTION 'Seed mismatch for %: expected %/%, got %/%',
        expected.zone_name, expected.score, expected.status, actual_score, actual_status;
    END IF;
  END LOOP;

  SELECT count(*) INTO initial_alert_count FROM public.alerts;
  IF initial_alert_count <> 2 THEN
    RAISE EXCEPTION 'Expected two seeded SIAGA alerts, got %', initial_alert_count;
  END IF;

  IF (SELECT count(*) FROM public.alert_deliveries WHERE channel = 'in_app') <> 2 THEN
    RAISE EXCEPTION 'Expected one in-app delivery per seeded SIAGA alert';
  END IF;

  IF (SELECT public FROM storage.buckets WHERE id = 'report-photos') THEN
    RAISE EXCEPTION 'Report photo bucket must be private';
  END IF;
END;
$$;

\echo 'DERAS: asserting idempotent recalculation and alert deduplication'
DO $$
DECLARE
  alert_count_before integer;
BEGIN
  SELECT count(*) INTO alert_count_before FROM public.alerts;
  PERFORM public.recalculate_zone_risk(z.id, 'otomatis') FROM public.zones AS z;
  IF (SELECT count(*) FROM public.alerts) <> alert_count_before THEN
    RAISE EXCEPTION 'Recalculation emitted duplicate alerts without a new transition';
  END IF;
END;
$$;

\echo 'DERAS: asserting 1 km geographic matching independent of zone_id'
DO $$
DECLARE
  dinoyo_id constant uuid := '10000000-0000-4000-8000-000000000001';
  lowokwaru_id constant uuid := '10000000-0000-4000-8000-000000000002';
  report_id constant uuid := '20000000-0000-4000-8000-000000000099';
  dinoyo_score integer;
  lowokwaru_score integer;
BEGIN
  INSERT INTO public.reports (
    id, zone_id, reporter_name, lat, lng, image_url, description,
    verification_status, ai_verified, issue_type, severity,
    ai_summary, recommended_action, ai_verified_at, status
  ) VALUES (
    report_id, lowokwaru_id, 'Pengujian Radius DERAS', -7.9443, 112.6083,
    '/seed/reports/drainase-tersumbat.jpg',
    'Laporan uji untuk memastikan radius geospasial menghitung koordinat aktual.',
    'verified', true, 'drainase_tersumbat', 'parah',
    'Ringkasan pengujian geospasial.', 'Tindak lanjut pengujian.',
    now(), 'aktif'
  );

  SELECT risk_score INTO dinoyo_score FROM public.zones WHERE id = dinoyo_id;
  SELECT risk_score INTO lowokwaru_score FROM public.zones WHERE id = lowokwaru_id;
  IF dinoyo_score <> 10 OR lowokwaru_score <> 3 THEN
    RAISE EXCEPTION 'Radius test failed: Dinoyo %, Lowokwaru %', dinoyo_score, lowokwaru_score;
  END IF;

  DELETE FROM public.reports WHERE id = report_id;
  IF (SELECT risk_score FROM public.zones WHERE id = dinoyo_id) <> 7 THEN
    RAISE EXCEPTION 'Deleting report did not restore Dinoyo risk';
  END IF;
END;
$$;

\echo 'DERAS: asserting zone coordinate changes recalculate geographic risk'
DO $$
DECLARE
  lowokwaru_id constant uuid := '10000000-0000-4000-8000-000000000002';
BEGIN
  UPDATE public.zones
  SET lat = -7.9442, lng = 112.6082
  WHERE id = lowokwaru_id;

  IF (SELECT risk_score FROM public.zones WHERE id = lowokwaru_id) <> 5 THEN
    RAISE EXCEPTION 'Moving Lowokwaru to Dinoyo did not recalculate nearby reports';
  END IF;

  UPDATE public.zones
  SET lat = -7.9570, lng = 112.6324
  WHERE id = lowokwaru_id;

  IF (SELECT risk_score FROM public.zones WHERE id = lowokwaru_id) <> 3 THEN
    RAISE EXCEPTION 'Restoring Lowokwaru coordinates did not restore geographic risk';
  END IF;
END;
$$;

\echo 'DERAS: asserting resolved and rejected reports do not contribute risk'
DO $$
DECLARE
  lowokwaru_id constant uuid := '10000000-0000-4000-8000-000000000002';
  sawojajar_id constant uuid := '10000000-0000-4000-8000-000000000004';
BEGIN
  UPDATE public.reports
  SET status = 'selesai', resolved_at = now()
  WHERE id = '20000000-0000-4000-8000-000000000003';

  IF (SELECT risk_score FROM public.zones WHERE id = sawojajar_id) <> 5 THEN
    RAISE EXCEPTION 'Resolved report still contributes to Sawojajar risk';
  END IF;

  INSERT INTO public.reports (
    id, zone_id, reporter_name, lat, lng, image_url, description,
    verification_status, ai_verified, issue_type, status
  ) VALUES (
    '20000000-0000-4000-8000-000000000098', lowokwaru_id,
    'Pengujian Penolakan DERAS', -7.9571, 112.6325,
    'rejected:omitted',
    'Foto pengujian yang ditolak agar tidak memengaruhi skor zona.',
    'rejected', false, 'tidak_valid', 'ditolak'
  );

  IF (SELECT risk_score FROM public.zones WHERE id = lowokwaru_id) <> 3 THEN
    RAISE EXCEPTION 'Rejected report changed risk score';
  END IF;
END;
$$;

\echo 'DERAS: asserting extreme rain simulation and lossless reset'
DO $$
DECLARE
  lowokwaru_id constant uuid := '10000000-0000-4000-8000-000000000002';
  observed smallint;
BEGIN
  SELECT rain_score INTO observed FROM public.zones WHERE id = lowokwaru_id;
  PERFORM public.set_rain_simulation(true, ARRAY[lowokwaru_id]);

  IF (SELECT risk_score FROM public.zones WHERE id = lowokwaru_id) <> 6 THEN
    RAISE EXCEPTION 'Simulation did not raise Lowokwaru to SIAGA score 6';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.alerts
    WHERE zone_id = lowokwaru_id AND triggered_by = 'simulasi'
  ) THEN
    RAISE EXCEPTION 'Simulation did not emit an audited alert';
  END IF;
  IF (SELECT effective_rain_score FROM public.zone_snapshots WHERE id = lowokwaru_id) <> 5 THEN
    RAISE EXCEPTION 'Snapshot does not expose simulated rain score 5';
  END IF;

  PERFORM public.set_rain_simulation(false, ARRAY[lowokwaru_id]);
  IF (SELECT risk_score FROM public.zones WHERE id = lowokwaru_id) <> 3 THEN
    RAISE EXCEPTION 'Reset did not restore Lowokwaru score 3';
  END IF;
  IF (SELECT rain_score FROM public.zones WHERE id = lowokwaru_id) <> observed THEN
    RAISE EXCEPTION 'Simulation overwrote the original BMKG rain score';
  END IF;
  IF (
    SELECT triggered_by
    FROM public.zone_status_history
    WHERE zone_id = lowokwaru_id
    ORDER BY id DESC
    LIMIT 1
  ) <> 'simulasi' THEN
    RAISE EXCEPTION 'Simulation reset was not labeled as a simulation in history';
  END IF;
  IF (
    SELECT risk_score
    FROM public.zone_risk_history
    WHERE zone_id = lowokwaru_id
    ORDER BY recorded_at DESC, seq DESC
    LIMIT 1
  ) <> 3 THEN
    RAISE EXCEPTION 'Latest zone_risk_history row is stale after simulation reset';
  END IF;
END;
$$;

\echo 'DERAS: asserting public read access and privileged write denial'
SET ROLE anon;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.zones) <> 6 THEN
    RAISE EXCEPTION 'Anonymous map client cannot read seeded zones';
  END IF;

  BEGIN
    PERFORM 1 FROM public.reports LIMIT 1;
    RAISE EXCEPTION 'Anonymous client can directly SELECT public.reports';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM public.zone_risk_components('10000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Anonymous client executed SECURITY DEFINER zone_risk_components';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.zones (name, district, adm4_code, lat, lng)
    VALUES ('Akses Ilegal', 'Blimbing', '35.73.01.1001', -7.94, 112.64);
    RAISE EXCEPTION 'Anonymous client inserted a zone';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM public.set_rain_simulation(true, NULL);
    RAISE EXCEPTION 'Anonymous client activated rain simulation';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
RESET ROLE;

\echo 'DERAS: all database integration assertions passed'
SELECT name, rain_score, report_weight, risk_score, status
FROM public.zones
ORDER BY name;
