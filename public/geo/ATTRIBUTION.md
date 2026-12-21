# Data Batas Administrasi Kota Malang

File GeoJSON di folder ini (`malang-kelurahan.geojson` dan `malang-kecamatan.geojson`) dikonversi dari dataset terbuka **cahyadsn/wilayah_boundaries** (kode wilayah `35.73` Kota Malang, 57 kelurahan). Garis luar 5 kecamatan pada `malang-kecamatan.geojson` diturunkan langsung dari tepi luar poligon kelurahan agar presisi tanpa celah.

- Sumber: https://github.com/cahyadsn/wilayah_boundaries
- Lisensi: MIT License, Copyright (c) 2024 Cahya DSN
- Catatan: poligon kelurahan dipakai untuk visualisasi choropleth batas daerah pada peta DERAS Radar dan DERAS Lapor. Perhitungan skor risiko zona di backend tetap memakai radius geografis dinamis (`radius_meters`, default `1000 m`) di sekitar titik pengamatan zona.
