"use client";

import dynamic from "next/dynamic";
import { Radar } from "lucide-react";

const RadarDashboard = dynamic(() => import("@/features/radar/radar-dashboard"), {
  ssr: false,
  loading: () => (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-300">
      <div className="flex flex-col items-center gap-4" role="status">
        <span className="rounded-2xl border border-cyan-400/20 bg-cyan-400/10 p-4 text-cyan-300">
          <Radar className="size-8 animate-pulse" aria-hidden="true" />
        </span>
        <p className="text-sm font-semibold tracking-wide">Menyiapkan DERAS Radar…</p>
      </div>
    </main>
  ),
});

export default function DashboardPage() {
  return <RadarDashboard />;
}
