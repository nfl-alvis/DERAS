"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#0b1012",
          color: "#f2f0eb",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: 24,
        }}
      >
        <main
          style={{
            maxWidth: 460,
            width: "100%",
            border: "1px solid rgba(255,255,255,0.16)",
            borderRadius: 6,
            background: "#121a1e",
            padding: 24,
          }}
        >
          <p style={{ margin: 0, fontSize: 12, color: "#aab6b6", letterSpacing: "0.08em", textTransform: "uppercase" }}>
            DERAS
          </p>
          <h1 style={{ margin: "8px 0 10px", fontSize: 24 }}>Terjadi gangguan tak terduga</h1>
          <p style={{ margin: "0 0 18px", color: "#d7dfdc", lineHeight: 1.55, fontSize: 14 }}>
            Halaman tidak dapat dimuat dengan benar. Coba muat ulang aplikasi untuk melanjutkan pemantauan.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              minHeight: 44,
              padding: "0 18px",
              borderRadius: 4,
              border: 0,
              background: "#f2f0eb",
              color: "#0b1012",
              fontWeight: 650,
              cursor: "pointer",
            }}
          >
            Muat ulang
          </button>
        </main>
      </body>
    </html>
  );
}
