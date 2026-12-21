# ADR 0001: Portal Admin Berbasis Subdomain via Next.js 16 `proxy.ts`

- **Status**: Diterima
- **Tanggal**: 2026-12-21

## Konteks
DERAS membutuhkan konsol administrasi terpisah untuk mengelola akun petugas (tambah, edit peran, aktif/nonaktif, reset kata sandi, hapus), mengatur parameter operasional (radius zona default, ambang risiko, TTL cache cuaca, batas laju, privasi publik), serta meninjau log audit admin tanpa mencampur UI operasional Radar maupun aplikasi warga Lapor.

## Keputusan
1. **Routing subdomain menggunakan `src/proxy.ts`** (pengganti `middleware.ts` pada Next.js 16):
   - Permintaan ke `admin.*` (contoh: `admin.localhost:3000` atau `admin.deras.id`, atau host yang tercantum di `ADMIN_SUBDOMAIN_HOSTS`) di-rewrite ke `/admin*` dan diberi header `X-Robots-Tag: noindex, nofollow`.
   - Bila `ADMIN_ENFORCE_SUBDOMAIN=true`, akses `/admin*` dari domain utama diarahkan `308` ke origin subdomain admin.
   - Secara default di development lokal, `/admin` juga tetap bisa dibuka sebagai fallback langsung.
2. **Isolasi sesi & batas kepercayaan (`src/lib/auth.ts`)**:
   - Cookie sesi admin (`deras_admin_session`) dipisahkan dari cookie petugas (`deras_officer_session`), sama-sama `HttpOnly`, `SameSite=Lax`, `Secure` saat HTTPS produksi, dan dilindungi cek CSRF `isSameOriginRequest()`.
   - Sesi `petugas` biasa selalu mendapat `403 Forbidden` pada endpoint `/api/admin/*`.
   - Produksi berjalan *fail-closed* (`503`/`401` bila `ADMIN_API_KEY` dan Supabase Auth belum diset, kecuali `ALLOW_UNAUTHENTICATED_DEMO=true` khusus lingkungan uji).
3. **Penyimpanan kata sandi aman (`src/lib/passwords.ts`)**:
   - Mode lokal memakai `scryptSync` bawaan Node + random 16-byte salt per akun + `timingSafeEqual`. `password_hash` tidak pernah dikembalikan pada API mana pun.
   - Mode Supabase langsung memakai `admin.auth.admin.*` dan RLS ketat pada `admin_audit_log` serta `operational_settings` (`app_metadata.role = 'admin'`).

## Konsekuensi
- **Positif**: satu codebase & deploy, pemisahan batas keamanan admin/petugas tegas, subdomain langsung berfungsi di `admin.localhost:3000` dan domain produksi cukup menambahkan DNS wildcard/CNAME `admin` ke deployment yang sama.
- **Catatan**: di produksi multi-instance, rate limiter login tetap disarankan memakai backing Redis/Upstash; akun admin awal di mode Supabase sebaiknya diberi `app_metadata.role = "admin"` atau dicantumkan di `ADMIN_EMAILS`.
