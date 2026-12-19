# DERAS

**Deteksi Risiko Air & Saluran** — radar drainase dan peringatan dini banjir hiper-lokal berbasis laporan warga, cuaca BMKG, dan verifikasi AI.

## Status implementasi

**Langkah 1 selesai secara kode:** arsitektur, struktur proyek, skema Supabase/PostgreSQL, dan seed demo Kota Malang. UI Next.js dan integrasi Gemini/BMKG belum dibuat pada tahap ini.

Dokumentasi keputusan teknis ada di [docs/architecture.md](docs/architecture.md).

## Prinsip produk

- **Satu kode, dua peran:** `/dashboard` untuk DERAS Radar dan `/app` untuk DERAS Lapor.
- **Satu sumber kebenaran:** Supabase Postgres, Storage, dan Realtime.
- **Risiko transparan:** skor hujan 1–5 + bobot laporan terverifikasi dalam radius geografis 1 km.
- **Demo tanpa memalsukan observasi:** simulasi memakai nilai hujan efektif 5, tetapi nilai BMKG asli tetap tersimpan dan dapat dipulihkan.
- **Server sebagai trust boundary:** service role Supabase dan API key Gemini/Telegram tidak pernah dikirim ke browser.

## Struktur folder

```text
DERAS/
├── docs/
│   └── architecture.md              # Arsitektur, alur data, keamanan, kontrak inti
├── public/
│   └── seed/reports/                # Aset visual lokal khusus data demo
├── scripts/
│   └── test-database.ps1            # Integrasi SQL dengan PostGIS sekali pakai
├── src/
│   ├── app/
│   │   ├── dashboard/               # Langkah DERAS Radar (berikutnya)
│   │   ├── app/                     # Langkah DERAS Lapor PWA (berikutnya)
│   │   └── api/
│   │       ├── reports/             # Upload, verifikasi Gemini, riwayat
│   │       ├── weather/bmkg/        # Cache + fallback cuaca adm4
│   │       ├── simulation/          # Kontrol demo, hanya server
│   │       └── alerts/              # Alert center dan delivery
│   ├── components/                  # Komponen UI lintas fitur
│   ├── features/
│   │   ├── reports/components/      # Kamera/GPS, kartu AI, detail laporan
│   │   ├── risk/components/         # Peta, badge skor, prioritas zona
│   │   ├── weather/components/      # Panel BMKG dan status cache
│   │   └── alerts/components/       # Banner SIAGA dan pusat notifikasi
│   ├── lib/server/                  # Supabase admin, Gemini, BMKG, Telegram
│   └── types/                       # Kontrak API dan tipe database generated
├── supabase/
│   ├── migrations/                  # Skema, RLS, fungsi risiko, Realtime
│   ├── tests/                       # Bootstrap test dan assertion SQL
│   └── seed.sql                     # Seed realistis Kota Malang
├── .env.example
└── README.md
```

Folder `src/app/*` adalah struktur tujuan; file aplikasi Next.js dibuat pada langkah implementasi berikutnya.

## Model data utama

| Tabel/view | Peran |
| --- | --- |
| `zones` | Kelurahan, kode `adm4`, koordinat, cuaca, bobot, skor, status, simulasi |
| `reports` | Foto, lokasi PostGIS, hasil AI, status penanganan, penanda demo |
| `alerts` | Alert hanya saat transisi baru menuju SIAGA |
| `zone_status_history` | Audit perubahan status beserta komponen skornya |
| `alert_deliveries` | Status delivery in-app/Telegram dan idempotensi target |
| `zone_snapshots` | Read model peta yang memisahkan cuaca observasi dan simulasi |

### Rumus risiko

```text
skor = skor_hujan_efektif (1–5) + total_bobot_laporan (radius 1 km)

ringan                    = +1
sedang                    = +2
parah                     = +3
genangan aktif apa pun    = +3
```

Hanya laporan `verified` dengan status `aktif` atau `ditangani` yang dihitung. Laporan selesai/ditolak/menunggu verifikasi tidak memengaruhi skor.

| Skor | Status | Warna |
| --- | --- | --- |
| 1–3 | AMAN | `#10B981` |
| 4–5 | WASPADA | `#F59E0B` |
| ≥ 6 | SIAGA | `#EF4444` |

## Menjalankan skema

Dengan Supabase CLI setelah proyek Next.js dimulai:

```powershell
supabase link --project-ref <project-ref>
supabase db push
# Jalankan supabase/seed.sql melalui SQL Editor pada database development/demo.
```

Seed menggunakan UUID deterministik dan `ON CONFLICT DO NOTHING`, tetapi alur yang disarankan adalah database demo baru. Seluruh laporan seed memiliki `is_demo=true`, `weather_source='seed_demo'`, dan `ai_model='seed-demo'`; data tersebut bukan laporan kejadian nyata atau hasil panggilan Gemini.

## Validasi database

Prasyarat: Docker Desktop dan PowerShell.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/test-database.ps1
```

Script membuat container PostGIS sementara, menjalankan migrasi dan seed, menguji skor/radius/alert/simulasi/reset, lalu menghapus container. Bootstrap kompatibilitas di `supabase/tests/00_test_bootstrap.sql` hanya untuk container uji dan tidak boleh dijalankan di Supabase produksi.

## Urutan berikutnya

1. Setup Next.js App Router, TypeScript, Tailwind, generated database types.
2. API BMKG dengan cache 15 menit dan fallback berlabel.
3. Upload privat + Gemini strict JSON validation dan penolakan spam.
4. DERAS Radar dan Realtime.
5. DERAS Lapor PWA kamera + GPS.
6. Simulasi 90 detik, push/Telegram, lalu wrapper Capacitor APK.
