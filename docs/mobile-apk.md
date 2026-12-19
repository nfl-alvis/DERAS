# DERAS Lapor: PWA dan pembungkus Android (Capacitor)

DERAS Lapor adalah Next.js PWA pada route `/app`. Aplikasi **bukan static export**: kamera, API snapshot, verifikasi Gemini, dan Riwayat berkomunikasi dengan Next server yang sama. APK bila dibangun nanti merupakan WebView Capacitor yang membuka URL Next server—bukan APK yang berdiri sendiri dengan backend lokal.

## Status implementasi

- PWA mobile-first dengan manifest dan ikon PNG 192/512 px, ikon maskable, serta ikon Apple.
- Service worker `/sw.js` menyimpan halaman `/app` dan aset yang pernah digunakan untuk navigasi offline.
- Offline **tidak berarti dapat mengunggah**. Form membutuhkan internet dan tidak membuat antrean diam-diam. Saat pengiriman gagal, pengguna diberi tahu bahwa laporan belum tersimpan.
- Notification API memeriksa alert baru melalui polling setiap 30 detik ketika aplikasi terlihat. Ini bukan native push/FCM: aplikasi harus terbuka. Alert simulasi selalu diberi label `SIMULASI`/`[SIMULASI]`.
- GPS memakai browser/WebView Geolocation dan dapat dikoreksi melalui peta. Input kamera memakai `capture="environment"` serta menyediakan pemilih file biasa.

## Menjalankan PWA

1. Instal dependensi proyek dan jalankan backend/frontend yang sama:

   ```powershell
   npm install
   npm run dev
   ```

2. Buka `http://localhost:3000/app` melalui browser desktop. Untuk pengujian perangkat di jaringan lokal, gunakan alamat LAN komputer dan konfigurasi Next dev agar menerima koneksi tersebut.
3. HTTPS diperlukan untuk service worker, Notification API, dan geolocation pada perangkat jarak jauh. `localhost` adalah pengecualian pengembangan.
4. Pasang dari menu browser **Install app/Tambahkan ke layar utama**. Prompt otomatis browser tetap berlaku; tombol instal hanya muncul jika `beforeinstallprompt` tersedia.
5. Uji offline setelah aplikasi dibuka online sekali dan service worker aktif. Cache navigasi tidak menggantikan API.

## URL Next server untuk Capacitor

`capacitor.config.ts` membaca:

```powershell
$env:CAPACITOR_SERVER_URL = "https://deras.example.com/app"
```

Gunakan URL HTTPS publik pada build uji/produksi. Untuk emulator Android lokal, default konfigurasi adalah `http://10.0.2.2:3000/app`, yang mengarah ke komputer host. Perangkat fisik tidak memahami `10.0.2.2` sebagai komputer pengembang; gunakan URL HTTPS atau alamat LAN yang dapat dijangkau, serta izinkan cleartext hanya selama pengembangan. Jangan memakai cleartext untuk rilis.

Karena aplikasi membuka origin server tersebut, permintaan `fetch("/api/...")` kamera fallback, manifest, dan service worker mengikuti origin yang sama. Pastikan server dapat diakses sebelum menjalankan aplikasi.

## Menyiapkan proyek Android

Prasyarat yang benar-benar harus tersedia:

- Node.js dan dependensi `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` dengan versi mayor yang sama;
- JDK versi yang disyaratkan versi Capacitor, Android Studio, Android SDK, dan Gradle;
- environment Android/SDK yang valid (`ANDROID_HOME` atau konfigurasi Android Studio).

Jika paket Capacitor belum terpasang, instal versi **7.6.11** untuk core, CLI, dan Android agar konsisten dengan runtime Node 20 proyek. Kemudian:

```powershell
$env:CAPACITOR_SERVER_URL = "http://10.0.2.2:3000/app"
npm run dev
npm run android:init
npm run android:sync
npm run android:open
```

`next build` tidak menghasilkan folder `out` secara otomatis pada konfigurasi ini. Karena Capacitor memakai `server.url`, bundle web remote adalah sumber aplikasi; `webDir: "out"` hanya direktori fallback konfigurasi. Capacitor yang divalidasi dalam pengembangan tetap meminta direktori tersebut saat sync: Script `android:init`/`android:sync` menjalankan `scripts/prepare-capacitor.mjs` untuk menyediakan `out/index.html` statis minimal dan mengarahkannya ke Next server. **Jangan mengaktifkan `output: "export"` untuk seluruh Next app**, karena API routes wajib berjalan di server.

### Izin Android

Tambahkan/validasi izin berikut pada `android/app/src/main/AndroidManifest.xml` setelah proyek native dibuat bila belum tersedia oleh konfigurasi Capacitor:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

Kamera melalui file picker tidak selalu membutuhkan izin kamera aplikasi. Jika sistem meminta `CAMERA` pada perangkat target, deklarasikan dan uji alur runtime permission-nya. Uji geolocation WebView serta `input capture` pada perangkat fisik. Pengguna tetap dapat menolak izin dan memilih pin manual.

Notifikasi Android 13+ memerlukan izin runtime `POST_NOTIFICATIONS` bila dukungan native ditambahkan. Implementasi sekarang memakai Notification API saat WebView/browser mendukungnya, bukan plugin push native; jangan menganggap izin Web PWA otomatis menjadi izin notifikasi native APK.

## Membangun APK/AAB melalui Android Studio

Setelah proyek `android/` tersedia dan server dapat diakses:

1. Buka `npm run android:open`.
2. Tunggu Gradle sync selesai.
3. Pilih **Build > Build Bundle(s) / APK(s) > Build APK(s)** untuk APK debug/pengujian.
4. Untuk distribusi, gunakan signing release dan AAB sesuai kebijakan Play Store.

Perintah Capacitor atau keberadaan `capacitor.config.ts` **tidak menghasilkan APK**. Keberhasilan build hanya boleh diklaim setelah Gradle menghasilkan artefak `.apk`/`.aab` dan aplikasi diuji pada emulator/perangkat. Repository ini tidak menyimpan biner APK.

## Checklist pengujian perangkat

- kamera belakang, galeri, file >5 MB, dan format tidak didukung;
- GPS izin diterima/ditolak/timeout, akurasi buruk, dan koreksi pin;
- kirim sukses, ditolak AI, `review_required`, timeout, koneksi terputus;
- Riwayat setelah reload dan setelah storage browser dihapus;
- alert otomatis dan simulasi, izin notifikasi ditolak, serta service worker tidak tersedia;
- offline saat membuka `/app` dan saat submit (tidak ada klaim antrean);
- safe area dan quick-launch root tidak menutup bottom navigation.
