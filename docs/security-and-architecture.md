# Keamanan, Arsitektur, dan Triage Operasional DERAS

Dokumen ini merangkum batas kepercayaan (*trust boundaries*), kedalaman modul inti (*deep modules*), strategi autentikasi petugas, dan alur triage laporan berdasarkan audit keamanan dan prinsip arsitektur modular.

## 1. Batas Kepercayaan & Kontrol (Model Cloudflare Security Audit)

Setiap temuan keamanan dipetakan ke batas kepercayaan konkret dan dampak yang dapat diamati:

| Batas Kepercayaan | Sumber -> Target | Masalah Sebelumnya | Mitigasi Saat Ini |
| --- | --- | --- | --- |
| Anonim internet -> Mutasi petugas | Publik -> `/api/reports/[id]`, `/api/zones*`, `/api/weather/refresh`, `/api/alerts/[id]/deliveries/telegram`, `/api/reports/review` | Fail-open saat env var kosong; refresh cuaca & Telegram tanpa auth maupun rate limit | `requireOfficer(request, purpose)` di `src/lib/auth.ts`; fail-closed (`503`/`401`) di produksi; rate limit per namespace |
| Anonim internet -> Simulasi | Publik -> `/api/simulation*` | Fail-open saat `DEMO_SIMULATION_KEY` kosong | `requireDemoOrOfficer(request)` dengan timing-safe compare dan fail-closed di produksi |
| Cookie sesi -> Mutasi lintas situs | Browser tab lain -> Endpoint mutasi | Risiko CSRF saat autentikasi memakai cookie | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` (HTTPS prod), plus validasi `Origin` & `Sec-Fetch-Site` di `isSameOriginRequest()` |
| Publik -> PII Pelapor | Pengunjung tanpa login -> `GET /api/reports`, `GET /api/snapshot` | Nama pelapor asli dikembalikan mentah | `projectReportsForViewer()` di `src/lib/privacy.ts` menyamarkan nama pribadi bagi non-petugas |
| Server -> Browser | Respons HTML -> Framing/XSS/MIME | Header keamanan dasar belum dipasang | `next.config.ts` memasang `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, dan `Content-Security-Policy` |
| Client Auth -> RLS Database | Token `authenticated` -> `report_status_history` | RLS aktif tanpa `CREATE POLICY` (hasil baca selalu kosong) | Migrasi `202612210002_rls_audit_and_zone_radius.sql` menambahkan policy `SELECT` eksplisit |
| Ekspor CSV -> Spreadsheet | Data warga -> File `.csv` petugas | Risiko CSV formula injection (CWE-1236) | `escapeCsvCell()` di `src/features/radar/export-data.ts` menetralkan awalan `=`, `+`, `-`, `@` |
| Crash proses -> Retry Telegram | Lock `pending` -> Pengiriman alert | Baris `pending` dapat macet permanen | `claimTelegramDelivery()` mengambil alih kembali lock `pending` yang berusia >2 menit |
| Gangguan BMKG -> Skor Risiko | Fallback cuaca -> Alert SIAGA | Sintesis hujan sedang dapat memicu SIAGA palsu | `fallbackReading()` mempertahankan bacaan terakhir yang dilabeli fallback atau `rain_score = 1` netral |
| Service Worker -> Cache & Redirect | Respons API/Admin -> Cache browser / notifikasi | Risiko menyimpan data privat atau open redirect notifikasi | `public/sw.js` v6 memisahkan `PAGES_CACHE`, `STATIC_CACHE`, dan `IMAGE_CACHE`, menolak redirect/non-basic/referrer `/admin*`/`/api/*`/`set-cookie`/`no-store`, dan membatasi target `notificationclick` ke path same-origin (`/lapor`, `/dashboard`) |
| Rute lama `/app` -> `/lapor` | Bookmark lama / QR -> 404 | Halaman `/app` terhapus | Redirect permanen `308` internal statis di `next.config.ts` (tanpa parameter eksternal / open redirect) |

## 2. Modul Inti (Seams & Module Secrets)

- **`src/lib/auth.ts`**: menyembunyikan signing HMAC cookie sesi `deras_officer_session` dan `deras_admin_session` dengan derivasi kunci terpisah per scope (`deras-session:officer:v1` dan `deras-session:admin:v1`), melarang `OFFICER_API_KEY` menandatangani cookie scope `admin`, memvalidasi ulang status provider (`admin-key`, `officer-key`, `demo`, `supabase`, `local-account`), menangani cookie malformed dengan aman (`try/catch`), perbandingan secret timing-safe (`safeSecretEqual`), verifikasi Bearer token Supabase Auth, cek allowlist email petugas (`OFFICER_EMAILS`) dan admin (`ADMIN_EMAILS`), proteksi CSRF same-origin, dan kebijakan fail-closed produksi. Route API hanya memanggil `requireOfficer()`, `requireAdmin()`, `lookupOfficerSession()`, atau `requireDemoOrOfficer()`.
- **`src/lib/privacy.ts`**: satu titik proyeksi data pelapor berdasarkan status otorisasi (`redactReporterName`, `projectReportsForViewer`, termasuk penyamaran `status_history[].actor`).
- **`src/lib/rate-limit.ts`**: pembatasan laju ber-namespace (`reports`, `auth-login`, `admin-login`, `weather-refresh`, `telegram-retry`, `bmkg-read`, `zone-history`) dengan dukungan **Upstash Redis REST** via skrip Lua atomik `EVAL` (`INCR` + `PEXPIRE` + `PTTL`) untuk deployment multi-instance/serverless serta fallback otomatis ke in-memory saat env Redis kosong atau timeout.
- **`src/lib/validation.ts`**: validasi magic bytes gambar JPEG/PNG/WebP dengan batas maksimum `4 MB` agar tetap di bawah batas payload `4,5 MB` Vercel.
- **`src/lib/repository/types.ts`**: kontrak domain tunggal yang diimplementasikan setara oleh `LocalRepository` dan `SupabaseRepository` (termasuk `listReviewReports`, `moderateReport`, `deleteReport`, `updateZone`, `deleteZone`).
- **`src/lib/risk.ts`**: rumus geografis tunggal dengan `effectiveZoneRadius(zone)` agar radius kustom zona selalu konsisten di backend lokal, SQL PostGIS, dan tampilan peta.
- **`src/features/radar/export-data.ts`**: formatter murni CSV (anti formula injection) dan GeoJSON.
- **`src/features/lapor/image-compress.ts`**: resize/kompresi gambar client-side sebelum unggah atau penyimpanan IndexedDB.

## 3. Alur Triage Laporan Warga

```text
Masuk (POST /api/reports)
  ├─ verified        -> status: aktif      (menambah bobot risiko radius zona)
  ├─ review_required -> status: menunggu_verifikasi (antrean "Perlu tinjauan" petugas)
  │     ├─ approve   -> verified / aktif   (dihitung dalam risiko + audit status_history)
  │     └─ reject    -> rejected / ditolak (dikeluarkan dari antrean)
  └─ rejected        -> status: ditolak    (tidak tampil di peta publik)

Tindak lanjut petugas (status verified):
  aktif -> ditangani -> selesai (resolved_at terisi, bobot risiko turun ke 0)
  (setiap perubahan dicatat bersama actor + note opsional pada status_history)
```

## 4. Batas Saat Ini (Transparansi)

- Rate limiter memakai in-memory jika `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` tidak diset; aktifkan Upstash Redis pada deployment multi-instance/serverless.
- Notifikasi browser & perubahan status memakai `ServiceWorkerRegistration.showNotification` (dengan fallback `Notification`) lewat polling saat tab terbuka (belum memakai Web Push VAPID / FCM background push).
- Mode fallback teks lokal (`localFallbackVerification`) selalu mengarahkan laporan ke `review_required` (bukan auto-verify) sampai ditinjau petugas atau dianalisis Gemini Vision.
- Verifikasi Docker PostGIS (`npm run test:db`), kredensial live Supabase/Gemini/BMKG/Telegram, dan uji FPS fisik ponsel harus dijalankan pada lingkungan dengan layanan dan perangkat tersebut.
