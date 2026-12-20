"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("DERAS route error:", error);
  }, [error]);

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
          border: "1px solid rgba(217, 107, 67, 0.45)",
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
            color: "#e29a7c",
          }}
        >
          Gangguan aplikasi
        </p>
        <h1
          style={{
            margin: "12px 0 0",
            fontFamily: "var(--font-outfit), ui-sans-serif, system-ui, sans-serif",
            fontSize: "clamp(26px, 5vw, 34px)",
            fontWeight: 600,
            lineHeight: 1.15,
            letterSpacing: "-0.025em",
          }}
        >
          Tampilan gagal dimuat
        </h1>
        <p
          style={{
            margin: "14px 0 0",
            fontSize: "15px",
            lineHeight: 1.6,
            color: "#b7c2c6",
          }}
        >
          Terjadi kesalahan saat memproses halaman ini. Muat ulang tampilan atau kembali ke Radar dan Beranda.
        </p>
        {error.digest ? (
          <p
            style={{
              margin: "12px 0 0",
              fontSize: "12px",
              color: "#8f9ea3",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            Kode referensi: {error.digest}
          </p>
        ) : null}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
            marginTop: "26px",
          }}
        >
          <button
            type="button"
            onClick={() => reset()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "42px",
              padding: "0 16px",
              border: 0,
              borderRadius: "2px",
              background: "#f2f0eb",
              color: "#0b1012",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Coba lagi
          </button>
          <Link
            href="/"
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
        </div>
      </div>
    </main>
  );
}
