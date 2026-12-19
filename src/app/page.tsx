import type { Metadata } from "next";
import { LandingPage } from "@/features/landing/landing-page";

export const metadata: Metadata = {
  title: "DERAS — Banjir dimulai dari saluran",
  description: "Kenali hambatan drainase sebelum hujan di Kota Malang. Foto warga, cuaca BMKG, dan verifikasi AI menjadi peringatan hiper-lokal.",
  openGraph: {
    title: "DERAS — Banjir dimulai dari saluran",
    description: "Jelajahi dunia 3D pelaporan drainase, risiko, dan peringatan dini hiper-lokal.",
    locale: "id_ID",
    type: "website",
  },
};

export default function Home() {
  return <LandingPage />;
}
