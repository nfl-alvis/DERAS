# Arah visual landing DERAS

## Rujukan terverifikasi

- [Scroll World](https://github.com/oso95/scroll-world) — prinsip scroll-scrub camera dan narasi berkelanjutan. Pipeline video berbayarnya **tidak** digunakan; DERAS memakai geometri WebGL lokal, gratis dan dapat tersaji offline.
- [UI UX Pro Max Skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — search `civic flood emergency immersive 3D landing` menghasilkan arah Accessible & Ethical, light dengan alert red + safety blue, Outfit/Work Sans, serta checklist kontras, target sentuh, dan reduced-motion.
- [Taste Skill](https://github.com/Leonxlnx/taste-skill) — satu subjek kuat, bahasa langsung, komposisi berbeda dari pola halaman AI generik, dan review browser pada desktop serta ponsel.

Library implementasi: Three.js, React Three Fiber, Drei, dan Motion. Seluruh geometri, model kota, efek air, hujan, dan SVG fallback ditulis lokal untuk DERAS, bukan model berbayar atau aset stok yang sengaja disamakan dengan dokumentasi kejadian nyata.

## Komposisi dan bahasa

- **Tema:** light clay diorama—bukan dashboard gelap generik atau neon generatif.
- **Subjek utama:** kanal biru melintasi kota mini, laporan beacon, dan kamera scroll yang berpindah dari gambaran kota → titik laporan → analisis → peringatan.
- **Tipografi:** Outfit untuk hierarki display, Work Sans untuk isi; keduanya self-hosted melalui `next/font`.
- **Warna:** tinta navy, air biru/cyan, status darurat merah yang dibedakan dari aksen merek.
- **Interaksi:** gerak berasal dari alur berpikir dan lokasi tindakan, bukan efek melayang dekoratif atau rotasi tanpa tujuan.

## Batas implementasi

- Reduced-motion memakai ilustrasi SVG statis; tidak menjalankan animasi WebGL.
- Canvas menerima role dan deskripsi alternatif. Ringkasan visual tersedia dalam teks dan seluruh alur kerja tetap berupa link/section HTML.
- Scroll native dan input sentuh dipertahankan; tidak ada pemaksaan momentum scroll atau video berukuran besar.
- Scene di-mount hanya ketika viewport terlihat dan setelah browser idle untuk menghindari pekerjaan rendering tak berguna atau interaksi awal yang terhambat.
- Target interaksi minimal 44 px, fokus terlihat, pembaca tidak bergantung pada warna saja, dan frame preview punya judul.
- Diuji pada desktop/ponsel dengan screenshot, navigasi nyata, scroll kamera, reduced-motion, `typecheck`, lint, dan build.

Dokumentasi ini menjelaskan keputusan visual; tidak mengubah kontrak data, laporan, simulasi, atau antarmuka operasional Radar/Lapor.
