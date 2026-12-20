"use client";

import Link from "next/link";
import { useRef } from "react";
import { ArrowDown, ArrowUpRight, MapPin } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useSceneProgress } from "./use-scene-progress";
import { LandingCinematic } from "./landing-cinematic";
import "./landing.css";

function BrandMark() {
  return (
    <svg className="landing-brand-symbol" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M7 13.5c3.5-3.6 6.5-3.6 10 0s6.5 3.6 10 0 5-3.2 6-2.4M7 21c3.5-3.6 6.5-3.6 10 0s6.5 3.6 10 0 5-3.2 6-2.4M7 28.5c3.5-3.6 6.5-3.6 10 0s6.5 3.6 10 0 5-3.2 6-2.4" />
    </svg>
  );
}

export function LandingPage() {
  const storyRef = useRef<HTMLDivElement>(null);
  const progress = useSceneProgress(storyRef);

  return (
    <MotionConfig reducedMotion="user">
      <main className="landing">
        <a className="landing-skip" href="#landing-main">Lewati ke penjelasan dan demo</a>

        <header className="landing-nav">
          <Link className="landing-brand" href="/" aria-label="DERAS, kembali ke beranda">
            <BrandMark />
            <span>DERAS</span>
            <small>Deteksi Risiko<br />Air &amp; Saluran</small>
          </Link>
          <nav className="landing-nav-links" aria-label="Navigasi produk">
            <Link href="/dashboard">Radar</Link>
            <Link className="landing-nav-action" href="/app">Lapor<ArrowUpRight /></Link>
          </nav>
        </header>

        <div className="landing-cinema" ref={storyRef} id="landing-main" tabIndex={-1}>
          <LandingCinematic progress={progress} />

          <motion.section
            className="landing-hero"
            aria-labelledby="landing-hero-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.55 }}
          >
            <motion.div
              className="landing-hero-copy"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.75, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="landing-eyebrow landing-locality"><MapPin />Kota Malang<span aria-hidden="true">/</span>Jawa Timur</p>
              <h1 id="landing-hero-title">
                Banjir dimulai<br /><span>dari saluran.</span>
              </h1>
              <p className="landing-hero-description">
                DERAS mempertemukan foto warga, prakiraan BMKG, dan verifikasi AI untuk membaca risiko air hingga tingkat saluran.
              </p>
              <div className="landing-actions">
                <Link className="landing-button landing-button-primary" href="/dashboard">
                  Jelajahi radar <ArrowUpRight />
                </Link>
                <Link className="landing-text-link" href="/app">
                  Lapor kondisi saluran <ArrowUpRight />
                </Link>
              </div>
            </motion.div>
            <a className="landing-scroll-hint" href="#laporan">
              <span className="landing-scroll-index" aria-hidden="true">01—04</span>
              <span>Bagaimana satu foto menjadi peringatan?</span>
              <ArrowDown />
            </a>
          </motion.section>

          <section className="landing-step" id="laporan" aria-labelledby="landing-report-title">
            <div className="landing-step-copy">
              <p className="landing-step-index"><span>01</span>Laporan warga</p>
              <h2 id="landing-report-title">Temukan hambatan.<br />Sebelum hujan.</h2>
              <p>
                Ambil foto, konfirmasi titik GPS, lalu kirim. Satu alur singkat untuk melaporkan saluran yang tersumbat.
              </p>
              <div className="landing-detail-line" aria-label="Isi laporan: foto dan lokasi GPS, lalu verifikasi temuan">
                <span>Foto + GPS</span><span>Verifikasi temuan</span>
              </div>
            </div>
          </section>

          <section className="landing-step" aria-labelledby="landing-risk-title">
            <div className="landing-step-copy">
              <p className="landing-step-index"><span>02</span>Konteks cuaca</p>
              <h2 id="landing-risk-title">Cuaca bertemu<br /><span className="landing-subtle">hambatan.</span></h2>
              <p>
                Prakiraan mikro BMKG dan laporan sumbatan aktif dalam radius 1 km dibaca bersama. Setiap skor dapat ditelusuri ke sumbernya.
              </p>
              <div className="landing-equation" aria-label="Rumus risiko: hujan ditambah drainase tersumbat menjadi peringatan">
                <span>Hujan</span><b>+</b><span>Sumbatan</span><b>=</b><strong>Risiko</strong>
              </div>
            </div>
          </section>

          <section className="landing-step" aria-labelledby="landing-alert-title">
            <div className="landing-step-copy">
              <p className="landing-step-index"><span>03</span>Peringatan dini</p>
              <h2 id="landing-alert-title">Respons tiba<br />sebelum air naik.</h2>
              <p>
                Pantau perubahan zona, prioritaskan titik yang perlu diperiksa, lalu bagikan peringatan ketika risiko bergerak menuju SIAGA.
              </p>
              <Link className="landing-text-link landing-text-link-large" href="/dashboard">
                Rasakan simulasi peringatan <ArrowUpRight />
              </Link>
            </div>
          </section>
        </div>

        <section className="landing-risk-band" aria-labelledby="landing-status-title">
          <div className="landing-editorial-heading">
            <p className="landing-section-kicker">Membaca risiko</p>
            <div>
              <h2 id="landing-status-title">Setiap warna<br />punya dasar.</h2>
              <p className="landing-section-intro">Skor merangkum kondisi; bukti dan konteksnya tetap dapat diperiksa.</p>
            </div>
          </div>
          <ul className="landing-status-list" aria-label="Band skor risiko DERAS">
            <li className="landing-status-safe">
              <div><strong>AMAN</strong><span>Skor 1—3</span></div>
              <p>Aliran normal atau hujan rendah.</p>
            </li>
            <li className="landing-status-watch">
              <div><strong>WASPADA</strong><span>Skor 4—5</span></div>
              <p>Hujan sedang atau mulai ada sumbatan.</p>
            </li>
            <li className="landing-status-alert">
              <div><strong>SIAGA</strong><span>Skor 6+</span></div>
              <p>Hujan bertemu drainase tersumbat.</p>
            </li>
          </ul>
        </section>

        <section className="landing-roles" aria-labelledby="landing-roles-title">
          <div className="landing-editorial-heading">
            <p className="landing-section-kicker">Pilih pintu masuk</p>
            <h2 id="landing-roles-title">Satu ekosistem.<br />Dua cara ikut serta.</h2>
          </div>
          <div className="landing-role-row">
            <Link className="landing-role" href="/dashboard">
              <span className="landing-role-number" aria-hidden="true">01</span>
              <div>
                <span className="landing-role-product">DERAS Radar</span>
                <h3>Lihat risiko. Tentukan prioritas.</h3>
                <p>Peta interaktif, foto terverifikasi, prioritas pembersihan, dan peringatan berbasis zona untuk RT/RW dan relawan.</p>
              </div>
              <span className="landing-role-action">Buka Radar <ArrowUpRight /></span>
            </Link>
            <Link className="landing-role" href="/app">
              <span className="landing-role-number" aria-hidden="true">02</span>
              <div>
                <span className="landing-role-product">DERAS Lapor</span>
                <h3>Lihat hambatan. Kirim laporan.</h3>
                <p>Kamera, GPS, verifikasi, dan riwayat laporan dalam satu alur ringan untuk warga di lapangan.</p>
              </div>
              <span className="landing-role-action">Buat laporan <ArrowUpRight /></span>
            </Link>
          </div>
        </section>

        <section className="landing-demo" aria-labelledby="landing-demo-title">
          <div className="landing-demo-heading">
            <div className="landing-demo-copy">
              <p className="landing-section-kicker">Radar interaktif</p>
              <h2 id="landing-demo-title">Uji kesiapan.<br />Tanpa menunggu hujan.</h2>
            </div>
            <div className="landing-demo-note">
              <p>Ubah kondisi hujan, lihat zona bergerak menuju SIAGA, lalu reset simulasi ke pengamatan semula.</p>
              <p className="landing-demo-label">Cuaca dalam simulasi adalah demo, bukan data aktual.</p>
              <a className="landing-text-link landing-text-link-large" href="#radar-preview">
                Putar radar langsung di bawah <ArrowDown />
              </a>
            </div>
          </div>
          <div className="landing-preview-shell" id="radar-preview" tabIndex={-1}>
            <div className="landing-preview-bar">
              <span>DERAS Radar · Pratinjau langsung</span>
              <Link href="/dashboard" target="_blank" rel="noreferrer">
                Buka penuh<span className="sr-only"> (tab baru)</span><ArrowUpRight />
              </Link>
            </div>
            <iframe
              src="/dashboard"
              title="DERAS Radar langsung. Peta risiko Kota Malang dan panel simulasi hujan."
              loading="lazy"
              className="landing-preview-iframe"
            />
          </div>
        </section>

        <section className="landing-final" aria-labelledby="landing-final-title">
          <p className="landing-section-kicker">Mulai dari saluran terdekat</p>
          <div className="landing-final-row">
            <h2 id="landing-final-title">Satu foto.<br />Satu langkah lebih siap.</h2>
            <div className="landing-final-actions">
              <Link className="landing-button landing-button-light" href="/app">Mulai melapor <ArrowUpRight /></Link>
              <Link className="landing-text-light" href="/dashboard">Pantau kotamu <ArrowUpRight /></Link>
            </div>
          </div>
        </section>

        <footer className="landing-footer">
          <Link className="landing-brand landing-footer-brand" href="/" aria-label="DERAS, kembali ke beranda"><BrandMark /><span>DERAS</span></Link>
          <p>Prototype civic-tech untuk peringatan awal. Selalu konfirmasi kondisi lapangan dan ikuti arahan petugas setempat.</p>
          <span>Kota Malang, 2026</span>
        </footer>
      </main>
    </MotionConfig>
  );
}
