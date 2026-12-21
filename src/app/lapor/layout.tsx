import type { Metadata, Viewport } from "next";
import "@/features/lapor/lapor.css";

export const metadata: Metadata = {
  title: "Lapor",
  description: "Laporkan saluran tersumbat dan genangan dari laptop atau ponsel dengan foto, titik peta/GPS, serta verifikasi AI.",
  applicationName: "DERAS",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "DERAS" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#0b1012",
};

export default function LaporLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
