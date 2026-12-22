"use client";

import dynamic from "next/dynamic";
import { RadarLoadingState } from "@/features/radar/radar-loading";

const RadarDashboard = dynamic(() => import("@/features/radar/radar-dashboard"), {
  ssr: false,
  loading: () => <RadarLoadingState />,
});

export default function DashboardPage() {
  return <RadarDashboard />;
}
