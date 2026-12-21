"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useSceneProgress } from "./use-scene-progress";
import { LandingCinematic } from "./landing-cinematic";
import { formatWibClock, getWibLightingPreset } from "./wib-lighting";
import "./landing.css";

function BrandMark() {
  return (
    <svg className="landing-brand-symbol" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M6 13.5c3.8-3.5 7-3.5 10.8 0s7 3.5 10.8 0 5.4-3 6.4-2.2M6 21c3.8-3.5 7-3.5 10.8 0s7 3.5 10.8 0 5.4-3 6.4-2.2M6 28.5c3.8-3.5 7-3.5 10.8 0s7 3.5 10.8 0 5.4-3 6.4-2.2" />
    </svg>
  );
}

const RISK_ROWS = [
  {
    key: "safe",
    status: "AMAN",
    range: "1 sampai 3",
    condition: "Curah hujan rendah dan saluran mengalir tanpa sumbatan besar.",
    action: "Pemantauan rutin setiap pembaruan prakiraan cuaca.",
  },
  {
    key: "watch",
    status: "WASPADA",
    range: "4 sampai 5",
    condition: "Hujan sedang atau ditemukan laporan sumbatan yang mulai menahan debit air.",
    action: "Petugas mengecek titik laporan sebelum hujan bertambah deras.",
  },
  {
    key: "alert",
    status: "SIAGA",
    range: "6 ke atas",
    condition: "Hujan lebat bertemu saluran tersumbat di dalam radius zona pemantauan (default 1 km).",
    action: "Peringatan dini diterbitkan untuk RT/RW dan warga di zona terkait.",
  },
] as const;

export function LandingPage() {
  const storyRef = useRef<HTMLDivElement>(null);
  const [livePreviewLoaded, setLivePreviewLoaded] = useState(false);
  const [wibSummary, setWibSummary] = useState<string>("");
  const progress = useSceneProgress(storyRef);

  useEffect(() => {
    const sync = () => {
      const now = new Date();
      const preset = getWibLightingPreset(now);
      setWibSummary(`${formatWibClock(now)} WIB · ${preset.label}`);
    };
    sync();
    const timer = window.setInterval(sync, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <main className="landing">
        <a className="landing-skip" href="#landing-main">
          Lewati ke penjelasan dan demo
        </a>

        <header className="landing-nav">
          <div className="landing-nav-inner">
            <Link className="landing-brand" href="/" aria-label="DERAS, kembali ke beranda">
              <BrandMark />
              <span className="landing-brand-word">DERAS</span>
              <span className="landing-brand-desc">Deteksi Risiko Air &amp; Saluran</span>
            </Link>

            <nav className="landing-nav-links" aria-label="Navigasi produk">
              <a className="landing-nav-anchor" href="#risiko">Skor Risiko</a>
              <a className="landing-nav-anchor" href="#radar-preview">Simulasi</a>
              <Link className="landing-nav-anchor" href="/dashboard">Radar</Link>
              <Link className="landing-nav-action" href="/lapor">
                Lapor
                <ArrowUpRight />
              </Link>
            </nav>
          </div>
        </header>

        <div className="landing-cinema" ref={storyRef} id="landing-main" tabIndex={-1}>
          <LandingCinematic progress={progress} />

          <motion.section
            className="landing-hero"
            aria-labelledby="landing-hero-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45 }}
          >
            <motion.div
              className="landing-hero-copy"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="landing-locality">Kota Malang, Jawa Timur{wibSummary ? ` · ${wibSummary}` : ""}</p>

              <h1 id="landing-hero-title">
                Banjir dimulai
                <br />
                dari saluran.
              </h1>

              <p className="landing-hero-description">
                Sistem peringatan dini drainase yang menggabungkan laporan foto warga, prakiraan cuaca BMKG tiga jam ke depan, dan verifikasi AI pada satu peta wilayah.
              </p>

              <div className="landing-actions">
                <Link className="landing-button landing-button-primary" href="/dashboard">
                  <span>Jelajahi radar</span>
                  <ArrowUpRight />
                </Link>
                <Link className="landing-link-inline" href="/lapor">
                  <span>Lapor kondisi saluran</span>
                  <ArrowUpRight />
                </Link>
              </div>
            </motion.div>

            <a className="landing-scroll-hint" href="#laporan">
              <span>Bagaimana satu foto menjadi peringatan?</span>
              <ArrowDown />
            </a>
          </motion.section>

          <section className="landing-step" id="laporan" aria-labelledby="landing-report-title">
            <div className="landing-step-copy">
              <p className="landing-step-label">Laporan warga</p>
              <h2 id="landing-report-title">
                Laporkan saluran tersumbat sebelum hujan turun
              </h2>
              <p>
                Ambil foto saluran yang tersumbat atau mulai tergenang, pastikan titik GPS sudah sesuai, lalu kirim. Sistem memeriksa relevansi foto agar laporan yang masuk dapat ditindaklanjuti.
              </p>
            </div>
          </section>

          <section className="landing-step" aria-labelledby="landing-risk-title">
            <div className="landing-step-copy">
              <p className="landing-step-label">Perhitungan risiko</p>
              <h2 id="landing-risk-title">Skor hujan dan sumbatan dihitung bersama</h2>
              <p>
                Prakiraan cuaca mikro BMKG per kelurahan dijumlahkan dengan bobot laporan aktif dalam radius zona pemantauan (default 1 km). Sumber data tiap zona tetap dicantumkan secara terbuka.
              </p>
              <p className="landing-formula-inline">
                Hujan (1 sampai 5) + bobot sumbatan = skor risiko
              </p>
            </div>
          </section>

          <section className="landing-step" aria-labelledby="landing-alert-title">
            <div className="landing-step-copy">
              <p className="landing-step-label">Tindak lanjut</p>
              <h2 id="landing-alert-title">Peringatan keluar sebelum air meluap</h2>
              <p>
                Ketika skor sebuah wilayah melewati ambang SIAGA, alert otomatis muncul di panel Radar dan dapat diteruskan ke grup relawan atau RT/RW untuk pengecekan lapangan.
              </p>
              <Link className="landing-link-inline landing-link-space" href="/dashboard">
                <span>Buka panel simulasi peringatan</span>
                <ArrowUpRight />
              </Link>
            </div>
          </section>
        </div>

        <section className="landing-risk-band" id="risiko" aria-labelledby="landing-status-title">
          <div className="landing-container">
            <div className="landing-section-head">
              <h2 id="landing-status-title">Cara membaca status wilayah</h2>
              <p>
                Bobot dihitung dari laporan yang sudah lolos verifikasi dan masih berstatus aktif atau sedang ditangani. Genangan aktif atau sumbatan parah menambah +3, sedang +2, dan ringan +1.
              </p>
            </div>

            <div className="landing-risk-table" role="region" aria-label="Tabel ambang skor risiko DERAS">
              {RISK_ROWS.map((row) => (
                <div key={row.key} className={`landing-risk-row landing-risk-${row.key}`}>
                  <div className="landing-risk-status">
                    <span className="landing-risk-bar" aria-hidden="true" />
                    <strong>{row.status}</strong>
                  </div>
                  <div className="landing-risk-range tabular-nums">Skor {row.range}</div>
                  <p className="landing-risk-condition">{row.condition}</p>
                  <p className="landing-risk-action">{row.action}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-roles" aria-labelledby="landing-roles-title">
          <div className="landing-container">
            <div className="landing-section-head">
              <h2 id="landing-roles-title">Dua alat untuk lapangan dan pemantauan</h2>
              <p>
                Warga mengirim bukti langsung dari jalan melalui ponsel; pengurus RT/RW dan relawan memantau prioritas pembersihan dari satu halaman peta.
              </p>
            </div>

            <div className="landing-role-grid">
              <Link className="landing-role-card landing-role-dark" href="/dashboard">
                <span className="landing-role-tag">DERAS Radar</span>
                <h3>Peta risiko dan antrean prioritas</h3>
                <p>
                  Pantau enam zona demo Kota Malang, lihat foto laporan terverifikasi, periksa rincian prakiraan BMKG, serta jalankan simulasi hujan lebat untuk menguji alur alert.
                </p>
                <span className="landing-role-cta">
                  Buka Radar
                  <ArrowUpRight />
                </span>
              </Link>

              <Link className="landing-role-card landing-role-light" href="/lapor">
                <span className="landing-role-tag">DERAS Lapor</span>
                <h3>Kirim laporan drainase dari ponsel</h3>
                <p>
                  Antarmuka ringan dengan kamera atau galeri, deteksi GPS otomatis atau pilih pin manual di peta, hasil verifikasi langsung, dan riwayat laporan perangkat.
                </p>
                <span className="landing-role-cta">
                  Buat laporan
                  <ArrowUpRight />
                </span>
              </Link>
            </div>
          </div>
        </section>

        <section className="landing-demo" aria-labelledby="landing-demo-title">
          <div className="landing-container">
            <div className="landing-demo-head">
              <div>
                <h2 id="landing-demo-title">Coba simulasi hujan langsung</h2>
                <p>
                  Aktifkan skenario hujan lebat pada panel di bawah untuk melihat perubahan status zona menjadi SIAGA, lalu tekan reset untuk mengembalikan pengamatan semula. Cuaca simulasi bersifat demo dan diberi label jelas.
                </p>
              </div>
              <a className="landing-link-inline landing-link-dark" href="#radar-preview">
                <span>Ke pratinjau peta</span>
                <ArrowDown />
              </a>
            </div>

            <div className="landing-preview-shell" id="radar-preview" tabIndex={-1}>
              <div className="landing-preview-bar">
                <span>DERAS Radar · Data demo Kota Malang</span>
                <Link href="/dashboard" target="_blank" rel="noreferrer">
                  Buka layar penuh
                  <span className="sr-only"> (tab baru)</span>
                  <ArrowUpRight />
                </Link>
              </div>
              {livePreviewLoaded ? (
                <iframe
                  src="/dashboard"
                  title="DERAS Radar langsung. Peta risiko Kota Malang dan panel simulasi hujan."
                  className="landing-preview-iframe"
                />
              ) : (
                <div className="landing-preview-placeholder">
                  <div className="landing-preview-cover" />
                  <div className="landing-preview-overlay">
                    <p>Pratinjau langsung memuat peta interaktif dan memperbarui data setiap 4 detik.</p>
                    <div className="landing-preview-actions">
                      <button
                        type="button"
                        className="landing-button landing-button-primary"
                        onClick={() => setLivePreviewLoaded(true)}
                      >
                        Muat pratinjau langsung
                      </button>
                      <Link className="landing-link-inline" href="/dashboard">
                        <span>Buka Radar penuh</span>
                        <ArrowUpRight />
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="landing-final" aria-labelledby="landing-final-title">
          <div className="landing-container landing-final-inner">
            <div>
              <h2 id="landing-final-title">Laporkan saluran tersumbat di sekitar Anda</h2>
              <p>
                Semakin awal hambatan dicatat sebelum hujan turun, semakin banyak waktu warga dan petugas untuk membersihkan aliran.
              </p>
            </div>
            <div className="landing-final-actions">
              <Link className="landing-button landing-button-primary" href="/lapor">
                <span>Mulai melapor</span>
                <ArrowUpRight />
              </Link>
              <Link className="landing-link-inline" href="/dashboard">
                <span>Pantau peta risiko</span>
                <ArrowUpRight />
              </Link>
            </div>
          </div>
        </section>

        <footer className="landing-footer">
          <div className="landing-container landing-footer-inner">
            <Link className="landing-brand landing-footer-brand" href="/" aria-label="DERAS, kembali ke beranda">
              <BrandMark />
              <span className="landing-brand-word">DERAS</span>
            </Link>
            <p>
              Prototipe peringatan awal berbasis laporan warga dan prakiraan cuaca. Selalu periksa kondisi lapangan dan ikuti arahan resmi petugas setempat.
            </p>
            <span>Kota Malang, 2026</span>
          </div>
        </footer>
      </main>
    </MotionConfig>
  );
}
