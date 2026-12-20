# Arah visual landing DERAS

## Revisi V2 — drainage observatory

Arah V2 menggantikan light-clay kota mini: satu culvert 3D full-bleed dengan beton bertekstur, gril logam, air mengalir, dan kamera yang melewati alur deteksi hingga peringatan. Layout memakai satu hierarki; navigasi global ganda dihapus. Radar menjadi operations workspace map-first dan Lapor menjadi antarmuka lapangan.

Rujukan tambahan: [Hallmark](https://github.com/Nutlope/hallmark), [Impeccable](https://github.com/pbakaus/impeccable), dan [Jakub’s Skills](https://github.com/jakubkrehel/skills). Kualitas dievaluasi dengan hasil render desktop/mobile, hierarki, overlap, reduced-motion, dan regresi alur nyata.

## Rujukan terverifikasi

- [Scroll World](https://github.com/oso95/scroll-world) — prinsip scroll-scrub camera dan narasi berkelanjutan. Pipeline video berbayarnya **tidak** digunakan; DERAS memakai geometri WebGL lokal, gratis dan dapat tersaji offline.
- [UI UX Pro Max Skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — search `civic flood emergency immersive 3D landing` menghasilkan arah Accessible & Ethical, light dengan alert red + safety blue, Outfit/Work Sans, serta checklist kontras, target sentuh, dan reduced-motion.
- [Taste Skill](https://github.com/Leonxlnx/taste-skill) — satu subjek kuat, bahasa langsung, komposisi berbeda dari pola halaman AI generik, dan review browser pada desktop serta ponsel.

Library implementasi: Three.js, React Three Fiber, Drei, dan Motion. Seluruh geometri, model kota, efek air, hujan, dan SVG fallback ditulis lokal untuk DERAS, bukan model berbayar atau aset stok yang sengaja disamakan dengan dokumentasi kejadian nyata.

## Komposisi dan bahasa

- **Tema:** light clay dengan satu culvert full-bleed—bukan diorama kota atau dashboard gelap generik.
- **Subjek utama:** culvert beton, air mengalir, gril logam, dan kamera scroll melalui deteksi → laporan → analisis → peringatan.
- **Tipografi:** Outfit untuk hierarki display, Work Sans untuk isi; keduanya self-hosted melalui `next/font`.
- **Warna:** tinta navy, air biru/cyan, status darurat merah yang dibedakan dari aksen merek.
- **Interaksi:** gerak berasal dari alur berpikir dan lokasi tindakan, bukan efek melayang dekoratif atau rotasi tanpa tujuan.

## Batas implementasi

- Reduced-motion memakai ilustrasi SVG statis; tidak menjalankan animasi WebGL.
- Canvas menerima role dan deskripsi alternatif. Ringkasan visual tersedia dalam teks dan seluruh alur kerja tetap berupa link/section HTML.
- Scroll native dan input sentuh dipertahankan; tidak ada pemaksaan momentum scroll atau video berukuran besar.
- Scene di-mount hanya ketika viewport terlihat dan setelah browser idle untuk menghindari pekerjaan rendering tak berguna atau interaksi awal yang terhambat.
- Target interaksi minimal 44 px, fokus terlihat, pembaca tidak bergantung pada warna saja, dan frame preview punya judul.
- Diwajibkan terverifikasi pada desktop/ponsel dengan screenshot, navigasi nyata, scroll kamera, reduced-motion, `typecheck`, lint, build, dan regresi alur nyata; hasil aktual dilampirkan saat integrasi dan tidak diasumsikan lulus dari desain ini.

Dokumentasi ini menjelaskan keputusan visual; tidak mengubah kontrak data, laporan, simulasi, atau antarmuka operasional Radar/Lapor.

## V3 — kota–drainase sinematik

V3 mengganti culvert besar yang terasa kosong dengan **cutaway kota–drainase yang detail**: fasad berjendela, atap, pepohonan, lampu, kendaraan, lapisan tanah, beton basah, serta sampah yang tersangkut di saluran. Semua geometri tetap dibuat lokal.

- **Perjalanan kamera:** orbit kota → dekat gril → inspeksi aliran di dalam saluran → naik melewati bagian belakang kota → orbit kembali ke tampilan kota. Bukan zoom masuk/mundur di sekitar satu titik.
- **Bukaan inspeksi:** gril berputar dengan engsel saat kamera mendekat, sehingga struktur air terlihat tanpa pagar yang menutupi frame. Transisi berbasis scroll progress native, dengan peredam berbasis waktu—bukan animasi dekoratif yang berjalan tanpa hubungan dengan cerita.
- **Lorong berkelanjutan:** bagian dalam culvert diperpanjang agar kamera tidak melewati akhir tabung terlalu dini; jalur keluar dinaikkan agar tidak menerobos fasad kota.
- **Pencahayaan:** HDRI disajikan dari aset lokal `public/hdri/spruit_sunrise_1k.hdr`. Sumber dan lisensi CC0 tercatat di `public/hdri/ATTRIBUTION.md`. Tidak ada video generator/model berbayar.
- **Material air:** reflektor resolusi terbatas lebih diutamakan daripada post-processing berat. Gril yang bergerak tidak diikutsertakan dalam shadow pass statis agar tidak meninggalkan bayangan palsu.
- **Tipografi:** pada desktop, scrim lokal mengikuti sisi teks—bukan panel kartu mengambang—agar judul dan penjelasan tetap terbaca di atas material terang maupun gelap.
- **Aksesibilitas:** fallback SVG untuk reduced-motion tidak dijalankan sebagai animasi WebGL. Link navigasi dan HTML tetap tersedia di luar canvas.

Prinsip gerakan juga ditinjau dari [Emil Kowalski Skills](https://github.com/emilkowalski/skills): setiap gerakan harus punya tujuan, perubahan berlangsung pada transformasi/kamera, dan konsumsi rendering tidak boleh mengorbankan interaksi utama. **Nilai objektif hasil visual tidak diasumsikan dari jumlah geometri; tiap fase diperiksa lewat screenshot browser.**
