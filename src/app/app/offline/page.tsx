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
    <main className="lapor-shell" style={{ display: "grid", minHeight: "100dvh", placeItems: "center", padding: "24px" }}>
      <section className="lapor-result" style={{ width: "100%", textAlign: "center" }}>
        <span className="lapor-brand" style={{ justifyContent: "center", color: "#0b514c", marginBottom: "24px" }}>
          <span className="lapor-brand-mark"><Waves size={25} /></span>
          <span><strong>DERAS</strong><small style={{ color: "#0f766e", borderColor: "#b8dad1" }}>LAPOR</small></span>
        </span>
        <CloudOff size={45} style={{ margin: "0 auto", color: "#63877d" }} aria-hidden="true" />
        <h1 style={{ margin: "16px 0 8px", fontSize: "25px" }}>Kamu sedang offline</h1>
        <p className="lapor-result-message" style={{ margin: "0 auto 20px", maxWidth: "360px" }}>
          DERAS tidak dapat mengambil status risiko atau mengirim foto sekarang. Laporan tidak disimpan dalam antrean dan tidak akan terkirim otomatis.
        </p>
        <p className="lapor-safety-note" style={{ textAlign: "left" }}><Wifi size={20} /><span>Aktifkan data seluler atau Wi-Fi, lalu kembali ke aplikasi. Isian yang belum dikirim dapat hilang saat halaman dimuat ulang.</span></p>
        <Link className="lapor-button lapor-button-primary" href="/app" style={{ marginTop: "18px", textDecoration: "none" }}>Coba buka DERAS lagi</Link>
      </section>
    </main>
  );
}
