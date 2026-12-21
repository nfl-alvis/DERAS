import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Admin Console",
  description: "Konsol administrasi akun petugas, pengaturan operasional, dan audit DERAS.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0b0e10" };

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
