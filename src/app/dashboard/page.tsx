"use client";

import dynamic from "next/dynamic";
import { Radar } from "lucide-react";

const RadarDashboard = dynamic(() => import("@/features/radar/radar-dashboard"), {
  ssr: false,
  loading: () => (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", gap: "12px", background: "#0b0e10", color: "#d6dcd9", font: "16px var(--font-work-sans), sans-serif" }} role="status">
      <Radar size={28} className="animate-pulse" aria-hidden="true" />
      <p>Menyiapkan DERAS Radar…</p>
    </main>
  ),
});

export default function DashboardPage() {
  return <RadarDashboard />;
}
