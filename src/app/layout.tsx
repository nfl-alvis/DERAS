import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "DERAS", template: "%s · DERAS" },
  description: "Radar Drainase & Peringatan Dini Banjir Hiper-Lokal Berbasis AI.",
  applicationName: "DERAS",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0284c7",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>
        {children}
        <nav className="quick-launch" aria-label="Navigasi deras">
          <Link href="/dashboard">Radar</Link>
          <Link href="/app">Lapor</Link>
          <Link href="/" aria-label="Beranda DERAS">Der</Link>
        </nav>
      </body>
    </html>
  );
}
