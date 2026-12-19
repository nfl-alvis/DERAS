import type { Metadata } from "next";
import { LandingPage } from "@/features/landing/landing-page";

export const metadata: Metadata = {
  title: "DERAS — Sebelum air naik, selokan bercerita",
  description: "Radar drainase dan peringatan dini banjir hiper-lokal untuk Kota Malang. Foto warga, cuaca BMKG, dan verifikasi AI menjadi tindakan lebih awal.",
  openGraph: {
    title: "DERAS — Sebelum air naik, selokan bercerita",
    description: "Jelajahi dunia 3D pelaporan drainase, risiko, dan peringatan dini hiper-lokal.",
    locale: "id_ID",
    type: "website",
  },
};

export default function Home() {
  return <LandingPage />;
}
