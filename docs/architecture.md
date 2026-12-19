# Arsitektur DERAS

## 1. Batas Langkah 1

Dokumen ini mengunci fondasi bersama sebelum UI dan integrasi eksternal dibuat. Yang sudah direalisasikan adalah skema, fungsi database, RLS, seed, dan pengujian SQL. API route serta antarmuka pada struktur folder adalah kontrak untuk langkah berikutnya.

## 2. Komponen dan tanggung jawab

### DERAS Radar — `/dashboard`

- Next.js App Router dengan dark command-center UI.
- `react-leaflet` dimuat sebagai client component dinamis tanpa SSR karena Leaflet membutuhkan browser.
- Zona divisualkan sebagai lingkaran berdasarkan `location` dan `radius_meters`.
- Marker hanya menampilkan laporan `verified`; URL foto privat diterjemahkan menjadi signed URL oleh server.
- Supabase Realtime berlangganan perubahan `zones`, `reports`, dan `alerts`.
- Prioritas pembersihan diurutkan dari `risk_score`, `report_weight`, lalu waktu laporan.

### DERAS Lapor — `/app`

- Responsive PWA light mode, bottom navigation, target laporan selesai dalam 10 detik.
- Input kamera memakai `capture="environment"`; browser tetap menyediakan fallback file picker.
- GPS diminta setelah tindakan pengguna, disertai pilihan titik manual jika izin ditolak atau akurasi buruk.
- File dibatasi JPEG/PNG/WebP maksimum 5 MB; pemeriksaan server tetap wajib.
- Status pengiriman: mengunggah → AI memverifikasi → diterima/ditolak/perlu tinjauan.
- Shell PWA yang sama dapat dibungkus menggunakan Capacitor menjadi APK Android.

### Backend — Next.js server routes

```text
POST /api/reports
POST /api/reports/verify
GET  /api/reports
GET  /api/weather/bmkg?adm4=...
POST /api/weather/refresh
POST /api/simulation
POST /api/simulation/reset
GET  /api/alerts
POST /api/alerts/:id/deliveries/telegram
```

Kontrak akhir dapat dirapikan saat implementasi, tetapi batas keamanan dan kontrak data tidak berubah.

### Supabase

- **Postgres + PostGIS:** zona, laporan, skor, audit, alert, fungsi geospasial.
- **Storage:** bucket privat `report-photos`; server mengunggah dan membuat signed URL.
- **Realtime:** perubahan committed pada `zones`, `reports`, `alerts`.
- **RLS:** `anon`/`authenticated` hanya memiliki SELECT pada zona, alert, histori, dan laporan terverifikasi.

## 3. Trust boundary dan kunci rahasia

Browser hanya menerima `NEXT_PUBLIC_SUPABASE_URL` dan anon key. Nilai berikut wajib tetap di server:

- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`
- secret autentikasi kontrol simulasi/operasional

Klien publik tidak dapat INSERT langsung ke tabel laporan atau mengaktifkan simulasi. Semua mutasi melalui route server. Fungsi SQL mutator dibatasi ke `service_role`, memakai `SECURITY DEFINER` dengan `search_path=''` dan nama objek fully-qualified.

Sebelum produksi, route simulasi harus dilindungi autentikasi petugas; tombol yang samar di UI bukan mekanisme keamanan.

## 4. Alur laporan dan Gemini

1. Client mengirim foto, koordinat, deskripsi, dan nama opsional ke server.
2. Server memvalidasi MIME berdasarkan isi file, ukuran, koordinat, dan panjang input.
3. Foto disimpan di bucket privat dengan object key berbasis UUID.
4. Server mengirim gambar ke Gemini Flash dengan `responseMimeType=application/json` dan response schema.
5. Server mem-parse dan memvalidasi ulang JSON; output model tidak pernah langsung dipercaya.
6. Foto `is_valid=false` ditandai `rejected` dan tidak muncul di peta publik maupun skor.
7. Confidence rendah/kontradiktif masuk `review_required`, bukan otomatis dianggap valid.
8. Laporan valid disimpan sebagai `verified`, `aktif`, lalu trigger geografis menghitung ulang semua zona dalam 1 km.
9. Perubahan zona dan alert sampai ke dashboard melalui Realtime.

AI adalah penyaring laporan, bukan sumber prakiraan. Skor hujan berasal dari BMKG/fallback berlabel dan bobot berasal dari aturan SQL yang dapat diaudit.

## 5. Kontrak hasil verifikasi

```json
{
  "is_valid": true,
  "issue_type": "drainase_tersumbat",
  "severity": "parah",
  "confidence": 0.92,
  "summary": "Selokan tertutup tumpukan sampah plastik dan sedimen.",
  "recommended_action": "Bersihkan sampah permukaan sebelum hujan sore."
}
```

`issue_type` dibatasi ke `drainase_tersumbat | genangan | sungai_meluap | tidak_valid`. `severity` dibatasi ke `ringan | sedang | parah`. Jika tidak valid, model dapat memberi alasan penolakan, tetapi nilai severity/issue tidak dihitung sebagai risiko.

## 6. Risiko hiper-lokal

Fungsi `zone_risk_components(zone_id)` melakukan:

- `ST_DWithin(zone.location, report.location, 1000)` pada kolom geography agar jarak dihitung dalam meter.
- Hanya `verification_status='verified'` dan `status IN ('aktif','ditangani')`.
- Ringan `+1`, sedang `+2`, parah `+3`; genangan aktif selalu `+3`.
- Hujan dari 1–5; simulasi mengganti **nilai efektif** menjadi 5.
- AMAN 1–3, WASPADA 4–5, SIAGA ≥6.

`zone_id` pada laporan berguna untuk feed/administratif, tetapi sengaja tidak menentukan skor. Laporan yang salah dikaitkan ke kelurahan tetap memengaruhi zona berdasarkan koordinat aktualnya.

Trigger pada INSERT/UPDATE/DELETE laporan menghitung ulang zona lama dan baru. Perubahan hujan juga menghitung ulang zona. Fungsi mengunci baris zona sebelum perhitungan agar transisi SIAGA tidak menggandakan alert pada proses bersaing.

## 7. BMKG dan fallback

- Kode `adm4` disimpan per kelurahan.
- Cache membaca ulang data maksimal sekali per 15 menit per wilayah.
- Peta menyimpan `weather_observed_at`, `weather_expires_at`, dan `weather_source` agar kesegaran data terlihat.
- Jika BMKG timeout, server boleh memakai fallback realistis, tetapi UI wajib menampilkan label “fallback/simulasi”, bukan mengklaim observasi langsung.
- Timeout, payload kosong, dan perubahan format tidak boleh menjatuhkan dashboard.
- Integrasi PetaBencana.id adalah tambahan setelah alur inti stabil.

## 8. Mode simulasi 90 detik

`set_rain_simulation(enabled, zone_ids)` hanya tersedia untuk service role.

Saat aktif:

1. Pilih zona yang memiliki laporan aktif terverifikasi.
2. Simpan `is_simulated=true` dan waktu mulai.
3. Nilai hujan efektif menjadi 5; nilai BMKG tersimpan tidak berubah.
4. Fungsi risiko yang sama menghitung status dan memicu alert ketika masuk SIAGA.
5. Realtime mengubah zona menjadi merah dan menampilkan banner alert.

Saat reset, `is_simulated=false`, nilai BMKG asli kembali dipakai, dan status dihitung ulang. Histori menandai trigger `simulasi`; dashboard dan Telegram harus memberi label simulasi agar tidak dianggap keadaan darurat nyata.

## 9. Alert dan delivery idempoten

Alert dibuat hanya pada transisi status menuju SIAGA, bukan setiap polling. `zone_status_history` menyimpan komponen skor dan `alerts.dedupe_key` mengikat alert ke transisi tersebut. `alert_deliveries` memiliki unique constraint `(alert_id, channel, target)` untuk mencegah pengiriman ulang ke tujuan yang sama.

Alert center dapat langsung membaca `alerts`. Pekerja Telegram pada tahap berikutnya memperbarui `alert_deliveries`, mencatat error tanpa menggagalkan alur peta.

## 10. Seed Malang

Enam zona: Dinoyo, Lowokwaru, Blimbing, Sawojajar, Kedungkandang, dan Jodipan. Nama dan kode administratif menggunakan struktur `adm4` Kota Malang; koordinat adalah titik pusat demo yang masih dapat dikalibrasi dengan batas kelurahan resmi.

Seed dirancang menghasilkan AMAN/WASPADA/SIAGA dan mencakup laporan selesai yang tidak lagi dihitung. Semua kejadian fiktif, berlabel demo, dan bukan berita banjir aktual.

Pusat peta awal mengikuti brief: **`-7.9839, 112.6214`**.

## 11. Keputusan yang sengaja ditunda

- Autentikasi petugas dan keanggotaan RT/RW.
- Token perangkat Web Push/FCM dan segmentasi pelanggan zona.
- Batas polygon kelurahan; MVP memakai lingkaran 1 km.
- Moderasi manual berperan dan koreksi hasil AI.
- Capacitor native permissions dan build APK.

Keputusan tersebut tidak mengubah rumus risiko atau kontrak inti di atas.
