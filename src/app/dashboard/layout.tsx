import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Radar Command Center",
  description: "Pantau risiko drainase, cuaca BMKG, dan peringatan dini banjir hiper-lokal.",
};

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
