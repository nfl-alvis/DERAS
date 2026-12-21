# Skenario Demo 90 Detik DERAS

Tujuan: menunjukkan laporan warga → verifikasi → perubahan peta → simulasi hujan → peringatan dini → reset, tanpa bergantung pada kondisi cuaca saat presentasi.

## Sebelum panggung

1. Salin `.env.example` menjadi `.env.local`. Aplikasi dapat dijalankan tanpa kredensial dengan repository lokal dan verifikasi fallback berlabel.
2. Jalankan `npm run dev`, lalu buka `/dashboard` dan `/lapor` pada dua jendela atau perangkat.
3. Klik **Reset Simulasi** agar kondisi awal bersih.
4. Jika menggunakan Supabase, jalankan migrasi dan seed pada database demo terpisah.
5. Jangan menyebut fallback lokal sebagai hasil AI atau cuaca aktual. Label sumber data harus tetap terlihat.

## 00–15 detik — Radar

- Tunjukkan peta Malang beserta lingkaran AMAN/WASPADA/SIAGA.
- Buka satu marker laporan dan sorot foto, jenis masalah, keparahan, ringkasan AI, serta rekomendasi tindakan.
- Jelaskan rumus transparan: skor hujan efektif + bobot laporan terverifikasi dalam radius zona (default 1 km, dapat diatur per zona).

## 15–40 detik — Laporan warga

- Buka `/lapor`, isi formulir laporan, dan pilih salah satu foto ilustrasi di `public/seed/reports/`.
- Izinkan GPS atau pilih titik di dekat Sawojajar pada peta mini.
- Isi deskripsi yang sesuai, misalnya: “Selokan tertutup sampah plastik dan sedimen, aliran air terhambat.”
- Kirim laporan dan tunjukkan status **AI Memverifikasi Foto…** beserta hasil verifikasi.

## 40–60 detik — Realtime

- Kembali ke DERAS Radar.
- Tunjukkan marker/laporan baru dan perubahan bobot laporan tanpa refresh manual; fallback lokal memakai polling singkat, Supabase juga dapat memicu refresh melalui Realtime.
- Buka Riwayat pada DERAS Lapor untuk membuktikan laporan tersimpan terhadap identitas lokal pengguna.

## 60–80 detik — Simulasi dan alert

- Buka panel **Simulasi Demo** di DERAS Radar.
- Aktifkan **Simulasi Hujan Lebat (BMKG)**. Jika `DEMO_SIMULATION_KEY` diisi, masukkan kuncinya.
- Tunjukkan zona berubah menjadi SIAGA, banner peringatan, alert center, dan notifikasi browser.
- Tekankan bahwa badge simulasi membedakannya dari observasi BMKG sebenarnya.

## 80–90 detik — Reset dan penutup

- Klik **Reset Simulasi** dan tunjukkan nilai hujan observasi kembali tanpa kehilangan data.
- Tutup dengan alur keputusan: warga melaporkan → sistem memverifikasi → risiko dihitung transparan → relawan mendapat prioritas pembersihan.

## Jika jaringan gagal

Fallback lokal tidak memerlukan BMKG/Gemini/Telegram. Peta tile daring dapat gagal digambar, tetapi zona, laporan, skor, simulasi, dan alert tetap berfungsi. Untuk panggung, unduh aset foto sebelumnya dan siapkan hotspot cadangan. Telegram hanya diklaim terkirim bila respons API mencatat status `sent`; tanpa konfigurasi statusnya harus `skipped`.
