-- DERAS demo seed: Kota Malang.
-- IMPORTANT: These are fictional demonstration incidents with realistic places,
-- not claims about current conditions. AI labels are precomputed seed labels;
-- no Gemini request has been made. Run after the initial migration on a fresh DB.

BEGIN;

INSERT INTO public.zones (
  id, name, district, adm4_code, lat, lng, radius_meters,
  weather_condition, rain_score, weather_source
) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Dinoyo', 'Lowokwaru',
   '35.73.05.1004', -7.9442, 112.6082, 1000, 'Hujan Lebat', 4, 'seed_demo'),
  ('10000000-0000-4000-8000-000000000002', 'Lowokwaru', 'Lowokwaru',
   '35.73.05.1011', -7.9570, 112.6324, 1000, 'Hujan Ringan', 2, 'seed_demo'),
  ('10000000-0000-4000-8000-000000000003', 'Blimbing', 'Blimbing',
   '35.73.01.1005', -7.9446, 112.6460, 1000, 'Hujan Ringan', 2, 'seed_demo'),
  ('10000000-0000-4000-8000-000000000004', 'Sawojajar', 'Kedungkandang',
   '35.73.03.1008', -7.9741, 112.6571, 1000, 'Hujan Sedang', 3, 'seed_demo'),
  ('10000000-0000-4000-8000-000000000005', 'Kedungkandang', 'Kedungkandang',
   '35.73.03.1006', -7.9969, 112.6569, 1000, 'Berawan', 1, 'seed_demo'),
  ('10000000-0000-4000-8000-000000000006', 'Jodipan', 'Blimbing',
   '35.73.01.1011', -7.9882, 112.6407, 1000, 'Hujan Lebat', 4, 'seed_demo')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.reports (
  id, zone_id, reporter_name, lat, lng, image_url, description,
  verification_status, ai_verified, issue_type, severity, ai_confidence,
  ai_summary, recommended_action, ai_model, ai_raw_response, ai_verified_at,
  status, is_demo, resolved_at, created_at
) VALUES
  (
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Relawan Dinoyo', -7.9444, 112.6085,
    '/seed/reports/drainase-tersumbat.jpg',
    'Selokan di tepi Jalan Soekarno-Hatta tertutup sampah plastik dan sedimen; aliran air tersisa sangat kecil.',
    'verified', true, 'drainase_tersumbat', 'parah', 0.940,
    'Tumpukan sampah dan sedimen menutup sebagian besar penampang saluran.',
    'Angkut sampah permukaan dan keruk sedimen sebelum hujan berikutnya.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '18 minutes', 'aktif', true, NULL, now() - interval '18 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000004',
    'Warga Sawojajar', -7.9743, 112.6574,
    '/seed/reports/drainase-tersumbat.jpg',
    'Lubang inlet drainase dekat permukiman Sawojajar terhalang karung dan ranting setelah pembersihan taman.',
    'verified', true, 'drainase_tersumbat', 'sedang', 0.910,
    'Material padat menghalangi sebagian inlet dan berpotensi memperlambat air masuk.',
    'Pindahkan karung dan ranting dari inlet serta pantau saat hujan sedang.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '32 minutes', 'aktif', true, NULL, now() - interval '32 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000004',
    'Kader RW Sawojajar', -7.9739, 112.6568,
    '/seed/reports/drainase-tersumbat.jpg',
    'Endapan pasir menutup sepertiga bagian bawah saluran di gang permukiman Sawojajar.',
    'verified', true, 'drainase_tersumbat', 'ringan', 0.890,
    'Sedimentasi ringan terlihat tetapi air masih dapat mengalir.',
    'Jadwalkan pengerukan ringan dan catat titik ini untuk patroli berikutnya.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '51 minutes', 'aktif', true, NULL, now() - interval '51 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000003',
    'Relawan Blimbing', -7.9448, 112.6462,
    '/seed/reports/genangan-kota-malang.jpg',
    'Genangan dangkal mulai terbentuk di sisi jalan permukiman Blimbing karena air tidak segera masuk ke inlet.',
    'verified', true, 'genangan', 'ringan', 0.920,
    'Genangan aktif terlihat di badan jalan dekat inlet saluran.',
    'Bersihkan gril inlet dan pasang penanda agar pengendara menghindari genangan.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '12 minutes', 'aktif', true, NULL, now() - interval '12 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000002',
    'Warga Lowokwaru', -7.9572, 112.6326,
    '/seed/reports/drainase-tersumbat.jpg',
    'Sampah daun menutup sebagian gril saluran di Lowokwaru, namun aliran di bawah gril masih terlihat.',
    'verified', true, 'drainase_tersumbat', 'ringan', 0.870,
    'Sumbatan permukaan ringan berasal dari daun dan sampah organik.',
    'Sikat gril saluran dan kumpulkan daun agar tidak kembali menyumbat.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '44 minutes', 'aktif', true, NULL, now() - interval '44 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000005',
    'Petugas Kedungkandang', -7.9971, 112.6572,
    '/seed/reports/drainase-tersumbat.jpg',
    'Saluran Kedungkandang tertahan sedimen tebal dan material padat pada pertemuan dua aliran.',
    'verified', true, 'drainase_tersumbat', 'parah', 0.950,
    'Penampang saluran sangat sempit akibat sedimen dan material padat.',
    'Prioritaskan pengerukan dan siapkan alat angkut sebelum puncak hujan.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '27 minutes', 'aktif', true, NULL, now() - interval '27 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000006',
    'Relawan Jodipan', -7.9884, 112.6409,
    '/seed/reports/genangan-kota-malang.jpg',
    'Genangan kecil sebelumnya telah surut setelah gril saluran Jodipan dibersihkan oleh relawan setempat.',
    'verified', true, 'genangan', 'ringan', 0.880,
    'Foto menunjukkan genangan dangkal pada saluran tepi jalan.',
    'Tetap pantau inlet dan dokumentasikan kondisi setelah pembersihan.',
    'seed-demo', '{"seeded":true,"incident":"fiction_for_demo"}'::jsonb,
    now() - interval '3 hours', 'selesai', true, now() - interval '2 hours', now() - interval '3 hours'
  )
ON CONFLICT (id) DO NOTHING;

-- Recalculate after all rows exist. The report triggers already maintain these
-- values; this explicit pass also repairs values when rerunning seed manually.
SELECT public.recalculate_zone_risk(z.id, 'otomatis')
FROM public.zones AS z
WHERE z.id BETWEEN '10000000-0000-4000-8000-000000000000'
              AND '10000000-0000-4000-8000-000000000099'
ORDER BY z.name;

COMMIT;
