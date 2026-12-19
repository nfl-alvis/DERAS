import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Radar Command Center",
  description: "Pantau risiko drainase, cuaca BMKG, dan peringatan dini banjir hiper-lokal.",
};

export const viewport: Viewport = { themeColor: "#0a1117" };

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
