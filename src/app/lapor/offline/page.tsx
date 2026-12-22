import type { Metadata } from "next";
import Link from "next/link";
import { CloudOff, Waves, Wifi } from "lucide-react";

export const metadata: Metadata = {
  title: "Sedang offline",
  description: "DERAS Lapor membutuhkan koneksi untuk memperbarui risiko dan mengirim laporan.",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="lapor-offline-page">
      <section className="lapor-result lapor-offline-panel">
        <span className="lapor-brand">
          <span className="lapor-brand-mark"><Waves size={25} aria-hidden="true" /></span>
          <span><strong>DERAS</strong><small>LAPOR</small></span>
        </span>
        <CloudOff size={44} className="lapor-offline-icon" aria-hidden="true" />
        <h1>Kamu sedang offline</h1>
        <p className="lapor-result-message">
          DERAS tidak dapat mengambil status risiko atau mengirim foto sekarang. Jika halaman Lapor sudah ter-cache, laporan dapat disimpan sebagai draf lokal di perangkat dan dikirim ulang manual saat online.
        </p>
        <p className="lapor-safety-note">
          <Wifi size={20} aria-hidden="true" />
          <span>Aktifkan data seluler atau Wi-Fi lalu buka ulang halaman Lapor. Tidak ada unggah otomatis di latar belakang.</span>
        </p>
        <Link className="lapor-button lapor-button-primary" href="/lapor">
          Coba buka DERAS Lapor lagi
        </Link>
      </section>
    </main>
  );
}
