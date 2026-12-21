# DERAS Aplikasi: PWA dan Android (Capacitor)

Versi aplikasi DERAS membungkus halaman responsif **`/lapor`** (dan menyediakan shortcut langsung ke **`/dashboard`**) sehingga tidak ada dua codebase terpisah antara web dan aplikasi. APK bila dibangun nanti merupakan WebView Capacitor yang membuka URL Next server yang sama, bukan static export dengan backend lokal.

## Isi Versi Aplikasi (PWA & Android)

- **Layar Utama / Ringkasan**: status risiko zona terdekat (`AMAN` / `WASPADA` / `SIAGA`), sumber cuaca BMKG, peringatan terbaru, dan pintasan ke peta Radar.
- **Lapor Drainase**: kamera belakang (`capture="environment"`), galeri, drag-and-drop (desktop), kompresi foto otomatis, GPS/pin manual, dan verifikasi AI.
- **Draf Offline IndexedDB**: saat sinyal hilang, laporan tersimpan lokal di perangkat (dengan thumbnail dan waktu simpan) lalu dapat dikirim ulang manual saat online.
- **Riwayat & Notifikasi Aktif**: memantau status laporan perangkat dan alert baru setiap 30 detik saat aplikasi terbuka (bukan native FCM/VAPID background push).
- **Keamanan Service Worker (`/sw.js`)**: tidak pernah meng-cache `/api/*`, `/admin*`, maupun respons `no-store`/`private`/`set-cookie`, serta memvalidasi URL notifikasi tetap same-origin (`/lapor` atau `/dashboard`).

## Memasang PWA (Ponsel & Desktop)

1. Buka `https://www.derasinfo.xyz/lapor` (atau `http://localhost:3000/lapor` saat pengembangan).
2. Di Chrome/Edge/Android: gunakan tombol **Pasang aplikasi DERAS** atau menu browser **Install app / Tambahkan ke layar utama**.
3. Di Safari iOS: ketuk tombol **Bagikan (Share)** lalu pilih **Tambahkan ke Layar Utama**.
4. Ikon manifest mengarah ke `/lapor` dengan dua shortcut: **Lapor Drainase** (`/lapor`) dan **Buka Radar Risiko** (`/dashboard`).

## URL Next Server untuk Capacitor (Android)

`capacitor.config.ts` membaca `CAPACITOR_SERVER_URL`:

```powershell
$env:CAPACITOR_SERVER_URL = "https://www.derasinfo.xyz/lapor"
```

Gunakan URL HTTPS publik pada build uji/produksi. Untuk emulator Android lokal, default konfigurasi adalah `http://10.0.2.2:3000/lapor`, yang mengarah ke komputer host. Perangkat fisik tidak memahami `10.0.2.2`; gunakan URL HTTPS atau alamat LAN yang dapat dijangkau. Jangan mengaktifkan cleartext untuk rilis.

## Menyiapkan Proyek Android

Prasyarat: Node 20, JDK sesuai versi Capacitor, Android Studio, Android SDK, dan Gradle (`ANDROID_HOME`).

```powershell
$env:CAPACITOR_SERVER_URL = "https://www.derasinfo.xyz/lapor"
npm run android:init
npm run android:sync
npm run android:open
```

`scripts/prepare-capacitor.mjs` membuat `out/index.html` minimal sebagai fallback `webDir` lalu mengarahkan WebView ke URL Next server. **Jangan mengaktifkan `output: "export"`** karena API routes wajib berjalan di server.

### Izin Android (`android/app/src/main/AndroidManifest.xml`)

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

Jika perangkat target meminta izin `CAMERA` runtime untuk `capture="environment"`, tambahkan dan uji pada ponsel fisik. Untuk build APK/AAB, buka **Android Studio > Build > Build Bundle(s) / APK(s)**.

## Checklist Pengujian Perangkat

- kamera belakang, galeri, drag-and-drop desktop, file >5 MB, dan format tidak didukung;
- GPS izin diterima/ditolak/timeout, akurasi buruk, dan koreksi pin manual;
- kirim sukses, ditolak AI, `review_required`, duplikat `409`, timeout, dan simpan draf offline;
- riwayat setelah reload dan setelah storage browser dihapus;
- redirect permanen `/app` ke `/lapor` dan `/app/offline` ke `/lapor/offline`;
- offline saat membuka `/lapor` menampilkan cache atau halaman `/lapor/offline`.
