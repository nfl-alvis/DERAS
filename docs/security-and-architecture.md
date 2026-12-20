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

## 2. Modul Inti (Seams & Module Secrets)

- **`src/lib/auth.ts`**: menyembunyikan signing HMAC cookie sesi `deras_officer_session`, perbandingan secret timing-safe (`safeSecretEqual`), verifikasi Bearer token Supabase Auth, cek allowlist email petugas (`OFFICER_EMAILS`), proteksi CSRF same-origin, dan kebijakan fail-closed produksi. Route API hanya memanggil `requireOfficer()`, `lookupOfficerSession()`, atau `requireDemoOrOfficer()`.
- **`src/lib/privacy.ts`**: satu titik proyeksi data pelapor berdasarkan status otorisasi (`redactReporterName`, `projectReportsForViewer`).
- **`src/lib/rate-limit.ts`**: pembatasan laju ber-namespace (`reports`, `auth-login`, `weather-refresh`, `telegram-retry`, `bmkg-read`). Implementasi in-memory cocok untuk satu node; untuk multi-instance/serverless produksi, sambungkan adapter terdistribusi (Redis/Upstash).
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

- Rate limiter bawaan masih in-memory; restart server mereset hitungan.
- Notifikasi browser & perubahan status berjalan lewat polling saat tab terbuka (belum memakai Web Push VAPID / FCM background push).
- Verifikasi Docker PostGIS (`npm run test:db`), kredensial live Supabase/Gemini/BMKG/Telegram, dan uji FPS fisik ponsel harus dijalankan pada lingkungan dengan layanan dan perangkat tersebut.
