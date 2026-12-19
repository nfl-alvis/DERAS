import type { Metadata, Viewport } from "next";
import "@/features/lapor/lapor.css";

export const metadata: Metadata = {
  title: "Lapor",
  description: "Laporkan saluran tersumbat dan genangan dengan kamera, GPS, serta verifikasi AI.",
  applicationName: "DERAS Lapor",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "DERAS Lapor" },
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
  themeColor: "#0b514c",
};

export default function LaporLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
