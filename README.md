# DERAS: Deteksi Risiko Air & Saluran

[![CI](https://github.com/nfl-alvis/DERAS/actions/workflows/ci.yml/badge.svg)](https://github.com/nfl-alvis/DERAS/actions/workflows/ci.yml)

**Radar drainase dan peringatan dini banjir hiper-lokal berbasis laporan warga, prakiraan BMKG, dan verifikasi AI.**

DERAS memiliki satu backend, satu beranda sinematik, dan dua antarmuka operasional dalam satu Next.js App Router:

- **Beranda (`/`)**: cerita visual culvert beton, gril, dan aliran air berbasis WebGL dengan kamera mengikuti scroll, pencahayaan dinamis mengikuti waktu WIB (`Asia/Jakarta`: Pagi, Siang, Senja, Malam dengan lampu jembatan dan jalan menyala), adaptasi mode hemat data (`Save-Data` / `2g`), dan fallback statis reduced-motion.
- **DERAS Radar (`/dashboard`)**: command center gelap untuk relawan/RT/RW dengan login petugas, peta risiko (layer `Gelap` / `Jalan` / `Satelit` dengan fallback otomatis ke OSM), pembaruan prakiraan BMKG per zona, CRUD zona pemantauan (`radius_meters` dinamis), antrean moderasi laporan `Perlu tinjauan`, audit perubahan status, ekspor CSV/GeoJSON, paginasi, dan kontrol simulasi.
- **DERAS Lapor (`/lapor`)**: halaman pelaporan warga responsif (kanvas peta penuh + panel kaca mengambang di desktop, serta bottom sheet touch-friendly di mobile). Mendukung kamera/galeri, kompresi foto otomatis di perangkat, auto-GPS atau pin manual, draf offline lokal IndexedDB (thumbnail, timestamp, edit ulang ke formulir, kirim ulang), riwayat perangkat, dan notifikasi perubahan status saat tab aktif. Alamat lama `/app` otomatis diarahkan permanen (`308`) ke `/lapor`.
- **DERAS Admin (subdomain `admin.*`, lokal `http://admin.localhost:3000` atau fallback `/admin`)**: konsol admin terpisah melalui Next.js 16 [proxy.ts](src/proxy.ts) untuk manajemen akun petugas (`petugas`/`admin`, aktif/nonaktif, reset kata sandi scrypt atau Supabase Auth), ringkasan integrasi, pengaturan operasional, dan log audit. Lihat [docs/adr-admin-subdomain.md](docs/adr-admin-subdomain.md).

## Menjalankan tanpa API key

Prasyarat: **Node 20** dan npm.

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Buka `http://localhost:3000/`, `http://localhost:3000/dashboard`, dan `http://localhost:3000/lapor`.

Tanpa kredensial, server memakai repository JSON lokal di `.data/` dengan enam zona demo Kota Malang. Di development lokal (ketika `OFFICER_API_KEY` dan Supabase kosong), mode login petugas demo tersedia sehingga alur login/logout dan nama aktor pada `status_history` langsung bisa diuji.

> **Transparansi fallback:** `local-fallback` menapis deskripsi teks, bukan analisis visual AI. Heading, badge, dan confidence diberi label **"Penapisan lokal"** / **"Lokal"**. Fallback cuaca BMKG mempertahankan data terakhir atau `rain_score = 1` netral agar gangguan API BMKG tidak memicu alert SIAGA palsu.

## Fitur Utama

- **Keamanan & Login Petugas**: `src/lib/auth.ts` mendukung cookie sesi HMAC `HttpOnly` (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`), `OFFICER_API_KEY` timing-safe, dan akun **Supabase Auth** (`email`/`password` + allowlist `OFFICER_EMAILS`). Proteksi CSRF same-origin, mode *fail-closed* di produksi (`ALLOW_UNAUTHENTICATED_DEMO=false`), header keamanan HTTP di `next.config.ts`, dan penyamaran nama pribadi pelapor bagi publik (`src/lib/privacy.ts`).
- **API & Triage Lengkap**:
  - `GET /api/health`: status layanan ringan.
  - `GET /api/alerts`: mengembalikan daftar alert zona terbaru.
  - `GET/POST /api/reports`: validasi MIME signature, rate limit (`REPORT_RATE_LIMIT_MAX`), dan deteksi duplikat (`409` untuk jenis masalah sama dalam radius 30 m / 10 menit). `POST /api/reports/verify` tetap tersedia sebagai alias dengan header `Deprecation: true`.
  - `GET /api/reports/review`: antrean laporan `review_required` khusus petugas.
  - `PATCH/DELETE /api/reports/[id]`: ubah status (`aktif` / `ditangani` / `selesai`), unggah foto bukti sesudah ditangani (`multipart/form-data` opsional `resolution_image`), moderasi (`approve` / `reject`), catatan dan jejak audit `status_history`, atau hapus laporan.
  - `GET/POST /api/zones`, `PATCH/DELETE /api/zones/[id]`, & `GET /api/zones/[id]/history?range=24h|7d`: CRUD zona pemantauan dengan `radius_meters` dinamis dan grafik tren risiko/hujan 24 jam serta 7 hari.
  - `GET /api/weather/bmkg` & `POST /api/weather/refresh`: prakiraan BMKG dengan `BMKG_CACHE_MINUTES`, rate limit, dan proteksi petugas pada refresh.
  - `GET /api/cron/weather`: sinkronisasi terjadwal cuaca BMKG seluruh zona (wajib `Authorization: Bearer <CRON_SECRET>` atau `x-admin-key`; *fail-closed* `503`/`401` di produksi). `vercel.json` mem-pin region `sin1` dan jadwal harian `0 0 * * *` agar kompatibel dengan Vercel Hobby; untuk refresh tiap 15 sampai 30 menit gunakan Vercel Pro atau penjadwal eksternal seperti `cron-job.org`.
  - `POST /api/alerts/[id]/deliveries/telegram`: retry Telegram idempoten dengan pemulihan lock `pending` basi (>2 menit), rate limit, dan proteksi petugas.
- **Ekspor & Skala**: paginasi bertahap di feed laporan dan riwayat alert, plus ekspor CSV (aman dari formula injection) dan GeoJSON.
- **Versi Aplikasi (PWA & Android Capacitor)**: manifest `start_url: "/lapor"`, `scope: "/"`, dua shortcut (`Lapor Drainase` dan `Buka Radar`), service worker `/sw.js` (`v7`, didaftarkan dengan scope `/lapor` dan mengecualikan `/api/*`, `/admin*`, serta aset 3D/geo), plus pembungkus Android Capacitor yang membuka URL `/lapor` yang sama. Lihat [docs/mobile-apk.md](docs/mobile-apk.md).
- **SEO & Offline**: `robots.ts`, `sitemap.ts`, gambar OpenGraph/Twitter (`drainage-poster.jpg`), `not-found.tsx`, `error.tsx`, dan halaman offline `/lapor/offline`.

Dokumentasi arsitektur & batas kepercayaan ada di [docs/security-and-architecture.md](docs/security-and-architecture.md).

## Migrasi Supabase

Jalankan secara berurutan di Supabase CLI/SQL Editor:
1. [202612190001_initial_schema.sql](supabase/migrations/202612190001_initial_schema.sql)
2. [202612210001_report_status_audit.sql](supabase/migrations/202612210001_report_status_audit.sql)
3. [202612210002_rls_audit_and_zone_radius.sql](supabase/migrations/202612210002_rls_audit_and_zone_radius.sql)
4. [202612210003_admin_officer_accounts.sql](supabase/migrations/202612210003_admin_officer_accounts.sql)
5. [202612210004_wire_operational_settings.sql](supabase/migrations/202612210004_wire_operational_settings.sql)
6. [202612210005_resolution_proof_and_trends.sql](supabase/migrations/202612210005_resolution_proof_and_trends.sql)
7. [202612210006_security_and_triggers_hardening.sql](supabase/migrations/202612210006_security_and_triggers_hardening.sql)
8. [202612220001_fix_history_logging_and_sim_order.sql](supabase/migrations/202612220001_fix_history_logging_and_sim_order.sql)
9. [202612220002_hardening_seq_grants_realtime.sql](supabase/migrations/202612220002_hardening_seq_grants_realtime.sql)
10. [202612220003_audit_v4_rpc_indexes.sql](supabase/migrations/202612220003_audit_v4_rpc_indexes.sql)
11. Opsional demo: [seed.sql](supabase/seed.sql)

## Variabel Lingkungan Penting

Salin [.env.example](.env.example) ke `.env.local`. Variabel produksi utama:
- `NEXT_PUBLIC_SITE_URL`: URL kanonis untuk `metadataBase`, `sitemap.xml`, dan `robots.txt`.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: koneksi database PostGIS, Storage, dan Supabase Auth.
- `NEXT_PUBLIC_DEFAULT_MAP_LAT`, `NEXT_PUBLIC_DEFAULT_MAP_LNG`, `NEXT_PUBLIC_DEFAULT_MAP_ZOOM`: titik tengah default peta.
- `OFFICER_API_KEY`, `OFFICER_SESSION_SECRET`, `OFFICER_EMAILS`: kontrol akses petugas.
- `ADMIN_API_KEY`, `ADMIN_SESSION_SECRET`, `ADMIN_EMAILS`, `ADMIN_SUBDOMAIN_HOSTS`, `ADMIN_ENFORCE_SUBDOMAIN`: kontrol akses subdomain admin.
- `DEMO_SIMULATION_KEY`: kunci endpoint simulasi hujan ekstrem.
- `CRON_SECRET`: rahasia bearer token untuk `GET /api/cron/weather` (Vercel Cron atau penjadwal eksternal).
- `ALLOW_UNAUTHENTICATED_DEMO=false`: biarkan `false` di produksi nyata agar *fail-closed* aktif.
- `DERAS_DATA_DIR`: direktori repositori JSON lokal saat Supabase belum dikonfigurasi.
- `REPORT_RATE_LIMIT_MAX=15`, `BMKG_CACHE_MINUTES=15`, `BMKG_TIMEOUT_MS=8000`, `BMKG_WEATHER_BASE_URL`: batas rate dan integrasi cuaca BMKG.
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: opsional untuk rate limit terdistribusi multi-instance (fallback otomatis ke in-memory jika kosong).
- `GEMINI_API_KEY`, `GEMINI_MODEL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `CAPACITOR_SERVER_URL`: opsional untuk AI visual, alert Telegram, dan APK Android.

## Validasi

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:db
```

Untuk E2E di port terpisah:

```powershell
$env:PLAYWRIGHT_PORT="3022"; $env:DERAS_TEST_DATA_DIR=".data-e2e-desktop"; npx playwright test --project=desktop --trace=off
$env:PLAYWRIGHT_PORT="3022"; $env:DERAS_TEST_DATA_DIR=".data-e2e-mobile"; npx playwright test --project=mobile --trace=off
```

## Batas Demo & Langkah Produksi Lanjut

- Rate limiter memakai in-memory jika `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` tidak diisi (isi pada deployment serverless/multi-instance).
- Notifikasi alert dan perubahan status berjalan via polling saat tab terlihat (bukan Web Push VAPID / FCM background push).
- `npm run test:db` memerlukan Docker Desktop aktif; kredensial live Supabase/Gemini/BMKG/Telegram dan uji FPS fisik ponsel dijalankan di lingkungan dengan akses layanan dan perangkat nyata.

## Lisensi

Kode sumber proyek ini dilisensikan di bawah [MIT License](LICENSE) (Copyright (c) 2026 nfl-alvis). Aset pihak ketiga tetap mengikuti lisensi aslinya masing-masing sebagaimana tercantum di [public/geo/ATTRIBUTION.md](public/geo/ATTRIBUTION.md), [public/seed/reports/ATTRIBUTION.md](public/seed/reports/ATTRIBUTION.md), [public/textures/ATTRIBUTION.md](public/textures/ATTRIBUTION.md), dan [public/hdri/ATTRIBUTION.md](public/hdri/ATTRIBUTION.md).
