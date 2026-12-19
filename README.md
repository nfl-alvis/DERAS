# DERAS — Deteksi Risiko Air & Saluran

**Radar drainase dan peringatan dini banjir hiper-lokal berbasis laporan warga, prakiraan BMKG, dan verifikasi AI.**

DERAS memiliki satu backend, satu beranda sinematik, dan dua antarmuka operasional dalam satu Next.js App Router:

- **Beranda (`/`)** — cerita visual culvert beton, gril, dan aliran air berbasis WebGL dengan kamera yang mengikuti scroll serta fallback statis untuk preferensi reduced-motion. CTA mengarah langsung ke Radar dan Lapor.
- **DERAS Radar (`/dashboard`)** — dark-slate command center untuk relawan/RT/RW: peta risiko, foto laporan terverifikasi, prioritas pembersihan, alert center, dan kontrol simulasi.
- **DERAS Lapor (`/app`)** — light mobile-first PWA untuk warga: kamera/galeri, auto-GPS atau pin manual, verifikasi laporan, risiko terdekat, riwayat perangkat, dan notifikasi.

## Menjalankan tanpa API key

Prasyarat: **Node 20** dan npm.

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Buka:

- `http://localhost:3000/`
- `http://localhost:3000/dashboard`
- `http://localhost:3000/app`

Tanpa kredensial, server menggunakan repository JSON lokal di `.data/` dengan enam zona demo Kota Malang. Perubahan laporan/simulasi tetap persisten dan tampil pada antarmuka lain melalui polling singkat.

> **Transparansi fallback:** `local-fallback` melakukan penapisan berdasarkan deskripsi, **bukan analisis visual AI**. Ringkasan dan confidence fallback diberi label agar tidak disalahartikan sebagai hasil Gemini. Cuaca fallback juga dibedakan dari observasi BMKG langsung.

Untuk mengembalikan data awal, hentikan server lalu hapus `.data/`. Repository akan membuat seed lokal kembali pada permintaan berikutnya.

## Fitur MVP

- Peta Leaflet real-time dengan zona AMAN/WASPADA/SIAGA dan marker laporan.
- Form multipart server-side: signature JPEG/PNG/WebP, ukuran maksimum 5 MB, rentang koordinat Indonesia, dan deskripsi.
- Gemini multimodal dengan strict JSON response schema dan validasi ulang output.
- Private Supabase Storage/signed URL atau media lokal bertanda tangan.
- BMKG adm4, prakiraan hingga tiga jam, cache 15 menit, timeout, dan fallback berlabel.
- Skor geografis radius 1 km; `zone_id` tidak menentukan bobot geografis.
- Alert hanya saat transisi baru menuju SIAGA; browser notifications dan label simulasi.
- Simulasi hujan ekstrem/reset yang mempertahankan observasi asli.
- Delivery Telegram opsional, idempoten, dengan status `sent`, `skipped`, atau `failed`.
- Repository JSON lokal dengan atomic write dan inter-process lock.
- PWA offline-safe: tidak mengklaim antrean upload/offline; riwayat laporan disimpan sebagai ID lokal.
- Konfigurasi Capacitor untuk membungkus URL Next server sebagai shell Android.

## Skor risiko

```text
skor = skor_hujan_efektif (1–5) + total bobot laporan (radius 1 km)

ringan                 +1
sedang                 +2
parah/genangan aktif   +3

AMAN       1–3     #10B981
WASPADA    4–5     #F59E0B
SIAGA      ≥6      #EF4444
```

Hanya laporan `verified` berstatus `aktif` atau `ditangani` yang dihitung. Simulasi mengganti skor hujan **efektif** menjadi 5, bukan menimpa observasi aslinya.

## Konfigurasi layanan asli

Salin `.env.example` ke `.env.local` dan isi hanya layanan yang digunakan.

### Supabase

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
```

Jalankan [migrasi](supabase/migrations/202612190001_initial_schema.sql) melalui Supabase CLI/SQL Editor, kemudian [seed Malang](supabase/seed.sql) pada database demo. Seed berisi data fiktif berlabel, bukan kejadian aktual.

Skema mencakup PostGIS, RLS, Storage privat, Realtime, histori status, alert, dan delivery idempoten. Browser hanya memiliki read grants yang diizinkan; semua mutasi dilakukan server.

### Gemini

```dotenv
GEMINI_API_KEY=<server-only-key>
GEMINI_MODEL=gemini-2.5-flash
```

Gemini/API timeout jatuh ke fallback berlabel. Jangan menaruh service-role/Gemini/Telegram key pada variabel `NEXT_PUBLIC_`.

### BMKG

```dotenv
BMKG_WEATHER_BASE_URL=https://api.bmkg.go.id/publik/prakiraan-cuaca
BMKG_CACHE_MINUTES=15
BMKG_TIMEOUT_MS=8000
```

`GET /api/weather/bmkg?adm4=35.73.05.1011` membaca prakiraan kelurahan; `POST /api/weather/refresh` memperbarui snapshot zona terkait.

### Simulasi dan Telegram

`DEMO_SIMULATION_KEY` opsional. Jika diisi, request simulasi wajib mengirim header `x-demo-key` yang sama. Jangan membiarkan kontrol demo tanpa autentikasi pada deployment produksi.

```dotenv
TELEGRAM_BOT_TOKEN=<bot-token>
TELEGRAM_CHAT_ID=<chat-id>
```

Tanpa token/chat, Telegram dikembalikan sebagai `skipped`; API utama dan demo tetap berhasil. Alert simulasi selalu diberi label **[SIMULASI]**. Saat alert SIAGA baru terbentuk dari laporan atau simulasi, server otomatis mencoba delivery ke Telegram; retry/transisi duplikat tidak mengirim ulang pesan. Endpoint manual tersedia untuk retry yang diaudit.

## PWA dan Android

Panduan lengkap ada di [docs/mobile-apk.md](docs/mobile-apk.md).

- Pasang PWA melalui **Install app/Tambahkan ke layar utama**.
- Notification API memeriksa alert setiap 30 detik ketika aplikasi terlihat; ini bukan FCM/native background push.
- Capacitor membuka URL Next.js; `/api/*` tetap berjalan di server. Jangan mengaktifkan static export untuk seluruh aplikasi.
- Paket `@capacitor/core`, `@capacitor/cli`, dan `@capacitor/android` dipin ke **7.6.11**, kompatibel dengan Node 20.

```powershell
$env:CAPACITOR_SERVER_URL = "http://10.0.2.2:3000/app"
npm run android:init
npm run android:sync
npm run android:open
```

`android:init`/`android:sync` menjalankan `scripts/prepare-capacitor.mjs` untuk menyiapkan `out/`. Build APK memerlukan Android Studio/SDK/JDK yang cocok; `cap add`/`cap sync` bukan build APK. Dokumentasi tidak mengklaim bundel APK siap distribusi.

## Struktur penting

```text
src/
├── app/
│   ├── dashboard/           # DERAS Radar
│   ├── app/                 # DERAS Lapor + offline route
│   └── api/                 # snapshot, reports, weather, simulation, alerts
├── features/radar/          # live map, feed, simulasi, alert center
├── features/lapor/          # kamera, GPS, PWA, riwayat
├── lib/                     # risk, repository, Gemini, BMKG, security
└── types/deras.ts           # kontrak bersama
supabase/
├── migrations/
├── tests/
└── seed.sql
public/
├── icons/                   # ikon PWA/maskable
└── seed/reports/            # ilustrasi demo + atribusi
```

Dokumentasi teknis: [architecture.md](docs/architecture.md), [implementation-contract.md](docs/implementation-contract.md), [landing-design.md](docs/landing-design.md), dan [demo-script.md](docs/demo-script.md).

## Validasi

```powershell
npm run typecheck
npm run lint
npm test
npm run test:db
npm run test:e2e
npm run build
```

- Unit test memakai Node test melalui `tsx`; tidak memanggil layanan eksternal.
- `test:db` membutuhkan Docker Desktop dan menjalankan PostGIS sementara, lalu membersihkannya. Kegagalan mencetak status/log container untuk diagnosis.
- `test:e2e` menjalankan build produksi, membuka server terisolasi di Chrome, lalu menguji API, foto, signed media, simulasi/reset, dashboard desktop, dan laporan GPS mobile. Atur `PLAYWRIGHT_PORT=3022` agar tidak berbenturan dengan development server. Service worker diblokir agar test fungsional tidak menyajikan aset lama; perilaku cache/offline PWA diuji terpisah. Desktop dan mobile dijalankan sebagai proses Playwright terpisah agar lifecycle Chrome antar-project tidak saling bertabrakan. Edge dapat dipilih eksplisit via `PLAYWRIGHT_CHANNEL=msedge`.
- Hasil browser/screenshot berada di `test-results/` dan tidak disimpan ke Git.

## Batas demo

- Alert browser/PWA berfungsi saat aplikasi terbuka; push native/FCM belum merupakan bagian prototype.
- OpenStreetMap/CARTO tile memerlukan jaringan; data dan alur simulasi tetap lokal.
- Kredensial live tidak disertakan. Keberhasilan mode lokal bukan bukti integrasi layanan eksternal.
- Sebelum produksi: tambahkan autentikasi petugas, kebijakan operasional/rate limit, autentikasi kontrol simulasi, background push, observability, serta pengujian perangkat fisik.
