# Arah visual landing DERAS

# Arah visual landing DERAS

## Versi aktif — perjalanan drainase terarah (V4)

Bagian sebelumnya yang membahas orbit kota atau gerbang berengsel adalah riwayat eksperimen, bukan perilaku versi aktif. Implementasi sekarang mengikuti umpan balik utama: **gerbang tetap, kamera melewati celah jeruji, lalu bergerak maju sampai ujung seberang**. Tidak ada animasi pintu terbuka atau trigger tersembunyi untuk menyingkirkan penghalang.

### Kontrak geometri dan gerak

- [scene-contract.ts](../src/features/landing/scene-contract.ts) dan [trajectory.ts](../src/features/landing/trajectory.ts) adalah sumber satu konvensi dimensi kamera, jeruji, air, dan kanal.
- Celah tengah jeruji berukuran **0,565 m** di antara batang di `x=±0,32`. Dengan radius virtual kamera `0,09 m`, toleransi lintasan terhadap pusat celah adalah **0,1925 m**. Palang horizontal berada di luar tinggi kamera saat melintasi.
- Pada progress sekitar `0,26`, kamera melintasi sela jeruji pada sekitar `(0, -0.4, 5.88)`. Bukan melalui gerbang yang membuka.
- Kamera turun dari depan pintu masuk hingga kanal sepanjang **z=6..−12**, lalu berlanjut keluar ke **z≈−15**. Rectangular/extruded arch ring bersifat terbuka pada aperture; tidak bergerak melalui end-cap atau tetapi diduga melintasi dinding.
- Posisi diperoleh dari **interpolasi stasiun linear** dengan damping eksponensial, bukan spline yang overshoot atau orbit kota. FOV desktop/mobile hanya mengikuti viewport dan tidak mengubah posisi celah kamera. Native document scroll dan pan-y tetap dipertahankan.
- [Pemeriksaan geometri](../tests/drainage-camera.test.ts) memeriksa dimensi, forward progression yang monoton, dan keluar dari sistem. Bukti posisi aktual browser juga direkam saat verifikasi integrasi; instrumentasi sementara tidak disimpan dalam produk.

### Air, sampah, dan ruang

- Material air memakai [implementasi physical shader](../src/features/landing/channel-water.tsx) dari agent khusus air: normal riak multi-skala, displacement kecil, clearcoat/ior 1.333 dan foam yang dibatasi pada tepi serta dekat hambatan. Arah fase gelombang diarahkan ke `+Z`, menuju jeruji.
- Ada **74 objek sampah visual** dalam 5 InstancedMesh: daun, kertas, kantong, botol dan ranting. Sebanyak 15 tetap tertahan; sisanya bergerak, melambat dan berhenti sebelum jeruji. Tidak ada ilusi sampah yang lewat menembus jeruji. Siklus ulang hanya dilakukan ketika skala objek sudah nol.
- Material baja dengan bevel dan baut pondasi memberi struktur yang berbeda dari palang polos. Lantai beton dan terrain disesuaikan dengan permukaan air (`waterY=-1.55`, lantai `-1.62`) sehingga tidak ada penyalahgunaan material sebagai pengganti geometri yang terbuka.
- HDR `spruit_sunrise_1k.hdr` lokal menyediakan pencahayaan dahulu serta lingkungan luar saat keluar di sisi seberang. Lisensi CC0 tercatat di [atribusi HDR](../public/hdri/ATTRIBUTION.md). Ini bukan dokumentasi lokasi nyata Malang.

**Batas realisme:** air adalah aproksimasi visual, bukan simulasi CFD/refraction. Jumlah objek adalah populasi visual demo, bukan jumlah laporan warga nyata. Tidak ada klaim pemantauan lapangan yang hidup dari tampilan 3D ini.

### Layout, fallback, dan aksesibilitas

- Sistem editorial dari agent layout mengutamakan ruang baca yang tenang, hierarki tipografi presisi, bagian warm-paper, dan lebih sedikit kartu dekoratif. Chapter tetap dalam normal flow, bukan fase teks bergantian yang saling bertabrakan. Panjang scene desktop sekitar **226vh**, sekitar **43,5% lebih pendek** dibanding bentuk sebelumnya (~400vh).
- Pintu masuk global ke Radar/Lapor, judul section, anchor, iframe Radar yang nyata, dan penjelasan rumus risiko tetap ada. Kualitas gerak hidup dipilih berdasarkan tujuan dari [Three.js](https://threejs.org/), [60fps.design](https://60fps.design/), [Magic UI](https://magicui.design/), dan [Godly](https://godly.website/), bukan menyalin website atau kode shader tanpa izin.
- Reduced-motion memakai **still lokal dari render scene aktual** di `public/illustrations/drainage-poster.jpg`, dengan teks alternatif; alur utama tetap berupa HTML. File tersebut bukan foto lapangan atau bukti sensor.
- Reduced-motion memang tidak membuat Canvas. Peningkatan WebGL terjadi setelah browser idle dan hanya ketika scene terlihat; True navigasi HTML/route tidak diblokir oleh pointer-events canvas.
- Pengalaman ini wajib diperiksa dengan screenshot desktop/mobile, posisi kamera aktual, reduced-motion, navigasi perangkat, build, dan regresi alur. Validasi ini bukan pengujian simulasi fluida atau bukti ketersediaan data lapangan secara langsung.

### Riwayat V2 — drainage observatory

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

## Riwayat V3 — kota–drainase sinematik

V3 mengganti culvert besar yang terasa kosong dengan **cutaway kota–drainase yang detail**: fasad berjendela, atap, pepohonan, lampu, kendaraan, lapisan tanah, beton basah, serta sampah yang tersangkut di saluran. Semua geometri tetap dibuat lokal.

- **Perjalanan kamera:** orbit kota → dekat gril → inspeksi aliran di dalam saluran → naik melewati bagian belakang kota → orbit kembali ke tampilan kota. Bukan zoom masuk/mundur di sekitar satu titik.
- **Bukaan inspeksi:** gril berputar dengan engsel saat kamera mendekat, sehingga struktur air terlihat tanpa pagar yang menutupi frame. Transisi berbasis scroll progress native, dengan peredam berbasis waktu—bukan animasi dekoratif yang berjalan tanpa hubungan dengan cerita.
- **Lorong berkelanjutan:** bagian dalam culvert diperpanjang agar kamera tidak melewati akhir tabung terlalu dini; jalur keluar dinaikkan agar tidak menerobos fasad kota.
- **Pencahayaan:** HDRI disajikan dari aset lokal `public/hdri/spruit_sunrise_1k.hdr`. Sumber dan lisensi CC0 tercatat di `public/hdri/ATTRIBUTION.md`. Tidak ada video generator/model berbayar.
- **Material air:** reflektor resolusi terbatas lebih diutamakan daripada post-processing berat. Gril yang bergerak tidak diikutsertakan dalam shadow pass statis agar tidak meninggalkan bayangan palsu.
- **Tipografi:** pada desktop, scrim lokal mengikuti sisi teks—bukan panel kartu mengambang—agar judul dan penjelasan tetap terbaca di atas material terang maupun gelap.
- **Aksesibilitas:** fallback SVG untuk reduced-motion tidak dijalankan sebagai animasi WebGL. Link navigasi dan HTML tetap tersedia di luar canvas.

Prinsip gerakan juga ditinjau dari [Emil Kowalski Skills](https://github.com/emilkowalski/skills): setiap gerakan harus punya tujuan, perubahan berlangsung pada transformasi/kamera, dan konsumsi rendering tidak boleh mengorbankan interaksi utama. **Nilai objektif hasil visual tidak diasumsikan dari jumlah geometri; tiap fase diperiksa lewat screenshot browser.**
