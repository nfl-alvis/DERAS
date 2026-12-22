"use client";

import { Radar } from "lucide-react";

export function RadarLoadingState() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        background: "#0b0e10",
        color: "#d6dcd9",
        font: "16px var(--font-work-sans), sans-serif",
      }}
      role="status"
      aria-busy="true"
      aria-label="Menyiapkan DERAS Radar"
    >
      <Radar size={28} className="animate-pulse" aria-hidden="true" />
      <p style={{ margin: 0 }}>Menyiapkan DERAS Radar...</p>
    </main>
  );
}
