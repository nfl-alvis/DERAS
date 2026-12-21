import Link from "next/link";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        background: "#0b1012",
        color: "#f2f0eb",
        display: "grid",
        placeItems: "center",
        padding: "32px 24px",
        fontFamily: "var(--font-work-sans), ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          width: "min(560px, 100%)",
          border: "1px solid rgba(242, 240, 235, 0.16)",
          borderRadius: "2px",
          background: "#101619",
          padding: "36px 32px",
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: "12px",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: "#9aa8ad",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          HTTP 404
        </p>
        <h1
          style={{
            margin: "12px 0 0",
            fontFamily: "var(--font-outfit), ui-sans-serif, system-ui, sans-serif",
            fontSize: "clamp(28px, 5vw, 38px)",
            fontWeight: 600,
            lineHeight: 1.15,
            letterSpacing: "-0.025em",
          }}
        >
          Halaman tidak ditemukan
        </h1>
        <p
          style={{
            margin: "14px 0 0",
            fontSize: "15px",
            lineHeight: 1.6,
            color: "#b7c2c6",
          }}
        >
          Alamat yang dibuka tidak tersedia di DERAS. Kembali ke beranda, pantau peta risiko di Radar, atau kirim laporan lewat aplikasi warga.
        </p>
        <nav
          aria-label="Navigasi pemulihan"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
            marginTop: "26px",
          }}
        >
          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "42px",
              padding: "0 16px",
              borderRadius: "2px",
              background: "#f2f0eb",
              color: "#0b1012",
              fontSize: "14px",
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Beranda
          </Link>
          <Link
            href="/dashboard"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "42px",
              padding: "0 16px",
              borderRadius: "2px",
              border: "1px solid rgba(242, 240, 235, 0.28)",
              color: "#f2f0eb",
              fontSize: "14px",
              fontWeight: 500,
              textDecoration: "none",
            }}
          >
            Buka Radar
          </Link>
          <Link
            href="/lapor"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "42px",
              padding: "0 16px",
              borderRadius: "2px",
              border: "1px solid rgba(242, 240, 235, 0.28)",
              color: "#f2f0eb",
              fontSize: "14px",
              fontWeight: 500,
              textDecoration: "none",
            }}
          >
            Buka Lapor
          </Link>
        </nav>
      </div>
    </main>
  );
}
