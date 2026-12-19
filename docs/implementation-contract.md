# Kontrak implementasi MVP

Semua komponen memakai tipe bersama di `src/types/deras.ts`.

## Data

- `GET /api/snapshot` → `DashboardSnapshot` berisi zona, laporan publik, alert, mode data, dan waktu respons.
- `GET /api/reports` → `Report[]`; `GET /api/alerts` → `Alert[]`.
- Supabase bila ketiga env Supabase valid; selain itu repository demo lokal dengan perilaku formula yang sama.
- Dashboard memakai polling 3–5 detik dan Supabase Realtime bila tersedia. Jangan mengandalkan Realtime untuk mode lokal.

## Laporan

`POST /api/reports` menerima `multipart/form-data`:

- `image`: JPEG/PNG/WebP, maksimum 5 MB, wajib.
- `lat`, `lng`: koordinat Indonesia, wajib.
- `description`: minimal 10 karakter.
- `reporter_name`: opsional.

Respons `ReportResponse`, termasuk penolakan yang sopan (`ok=false`, `report` dapat berisi laporan ditolak). `POST /api/reports/verify` adalah alias alur yang sama.

## Simulasi dan alert

- `POST /api/simulation` body `{ enabled: boolean, zoneIds?: string[] }` → `SimulationResponse`.
- `POST /api/simulation/reset` setara `{enabled:false}`.
- Header `x-demo-key` dibandingkan dengan `DEMO_SIMULATION_KEY` bila env diisi; mode lokal tanpa key tetap dapat didemokan dan diberi label simulasi.
- `POST /api/alerts/:id/deliveries/telegram` mengirim alert bila Telegram dikonfigurasi, atau mengembalikan status skipped yang jelas.
- `GET /api/weather/bmkg?adm4=...` → `WeatherReading`; `POST /api/weather/refresh` menerima `{adm4}` opsional.

## Batas UI

- Dashboard mengubah `/dashboard` dan `src/features/radar/**` saja.
- Lapor mengubah `/app`, `src/features/lapor/**`, manifest/service worker/aset PWA, dan konfigurasi Capacitor.
- Backend mengubah `src/lib/**`, `src/app/api/**`, dan `src/types/**` hanya bila perubahan kontrak benar-benar dibutuhkan—hindari perubahan tipe yang sudah disepakati.
- Root UI, `globals.css`, dan `types/deras.ts` dimiliki integrator. Semua layout harus mengikuti gaya brief dan tetap responsif.
