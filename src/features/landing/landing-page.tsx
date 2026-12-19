"use client";

import Link from "next/link";
import { useRef } from "react";
import { ArrowDown, ArrowUpRight, BellRing, Camera, CloudRain, MapPin, ShieldCheck, Waves } from "lucide-react";
import { MotionConfig, motion, useScroll } from "motion/react";
import { LandingCinematic } from "./landing-cinematic";
import "./landing.css";

function BrandMark() {
  return (
    <svg className="landing-brand-symbol" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M11 15.6c3.2-3.3 6-3.3 9.2 0s6 3.3 9.2 0M11 22.4c3.2-3.3 6-3.3 9.2 0s6 3.3 9.2 0M11 29c3.2-3.3 6-3.3 9.2 0s6 3.3 9.2 0" />
      <path d="M6 5h28v30H6z" />
    </svg>
  );
}

export function LandingPage() {
  const storyRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: storyRef, offset: ["start start", "end end"] });
  return (
    <MotionConfig reducedMotion="user">
      <main className="landing">
        <a className="landing-skip" href="#landing-main">Lewati ke penjelasan dan demo</a>
        <header className="landing-nav">
          <Link className="landing-brand" href="/" aria-label="DERAS, kembali ke beranda">
            <BrandMark />
            <span>DERAS</span>
            <small>Deteksi Risiko Air &amp; Saluran</small>
          </Link>
          <nav className="landing-nav-links" aria-label="Navigasi produk">
            <Link href="/dashboard">Radar</Link>
            <Link className="landing-nav-action" href="/app">Lapor<ArrowUpRight /></Link>
          </nav>
        </header>

        <div className="landing-cinema" ref={storyRef} id="landing-main">
          <LandingCinematic progress={scrollYProgress} />

          <motion.section
            className="landing-hero"
            aria-labelledby="landing-hero-title"
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.11, delayChildren: 0.13 } },
            }}
          >
            <motion.div variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0, transition: { duration: 0.75, ease: [0.16, 1, 0.3, 1] } } }}>
              <p className="landing-locality"><MapPin /> Kota Malang, Jawa Timur</p>
              <h1 id="landing-hero-title">
                Sebelum air naik, <span className="landing-underlined">selokan</span> bercerita.
              </h1>
              <p className="landing-hero-description">
                Warga mengirim foto. Cuaca memberi konteks. DERAS mengubah keduanya menjadi peringatan dini di kelurahanmu.
              </p>
              <div className="landing-actions">
                <Link className="landing-button landing-button-primary" href="/dashboard">
                  Jelajahi radar <ArrowUpRight />
                </Link>
                <Link className="landing-text-link" href="/app">
                  Lapor kondisi saluran<span className="sr-only"> melalui DERAS Lapor</span> <ArrowUpRight />
                </Link>
              </div>
            </motion.div>
            <motion.a
              className="landing-scroll-hint"
              href="#laporan"
              variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { delay: 0.85, duration: 0.7 } } }}
            >
              <span>Bagaimana satu foto menjadi peringatan?</span>
              <ArrowDown />
            </motion.a>
          </motion.section>

          <section className="landing-step" id="laporan" aria-labelledby="landing-report-title">
            <div className="landing-step-copy">
              <span className="landing-step-index"><Camera /> Warga melihat lebih dulu</span>
              <h2 id="landing-report-title">Satu foto.<br />Seluruh cerita.</h2>
              <p>
                Selokan tersumbat tidak perlu menunggu siaran berita. Warga cukup mengambil foto, mengonfirmasi titik GPS, lalu mengirim dalam satu alur singkat.
              </p>
              <div className="landing-detail-line">
                <span>Foto + GPS</span>
                <span>AI memilah temuan</span>
                <span>Hanya lapisan yang relevan</span>
              </div>
            </div>
          </section>

          <section className="landing-step" aria-labelledby="landing-risk-title">
            <div className="landing-step-copy">
              <span className="landing-step-index"><CloudRain /> Hujan memberi konteks</span>
              <h2 id="landing-risk-title">Risiko dihitung.<br /><span className="landing-subtle">Bukan ditebak.</span></h2>
              <p>
                Prakiraan mikro BMKG bertemu laporan sumbatan aktif dalam radius 1 km. Setiap tambahan skor dapat dijelaskan hingga ke foto sumbernya.
              </p>
              <div className="landing-equation" aria-label="Rumus risiko: hujan ditambah drainase tersumbat menjadi peringatan">
                <span>Hujan</span><b>+</b><span>Sumbatan</span><b>=</b><strong>Risiko</strong>
              </div>
            </div>
          </section>

          <section className="landing-step" aria-labelledby="landing-alert-title">
            <div className="landing-step-copy">
              <span className="landing-step-index"><BellRing /> Saatnya bertindak</span>
              <h2 id="landing-alert-title">Peringatan datang<br />sebelum genangan.</h2>
              <p>
                Zona berubah, relawan tahu titik yang dibersihkan dahulu, dan warga menerima alert ketika kondisi bergerak menuju SIAGA.
              </p>
              <Link className="landing-text-link landing-text-link-large" href="/dashboard">
                Rasakan simulasi peringatan <ArrowUpRight />
              </Link>
            </div>
          </section>
        </div>

        <motion.section
          className="landing-risk-band"
          aria-labelledby="landing-status-title"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="landing-section-heading">
            <p>Risiko yang bisa diaudit</p>
            <ShieldCheck />
          </div>
          <h2 id="landing-status-title">Tidak ada kotak hitam<br />di balik warna peta.</h2>
          <div className="landing-status-list">
            <div className="landing-status-safe">
              <strong>AMAN</strong><span>1—3</span><p>Aliran normal atau hujan rendah.</p>
            </div>
            <div className="landing-status-watch">
              <strong>WASPADA</strong><span>4—5</span><p>Hujan sedang atau mulai ada sumbatan.</p>
            </div>
            <div className="landing-status-alert">
              <strong>SIAGA</strong><span>6+</span><p>Hujan bertemu drainase tersumbat.</p>
            </div>
          </div>
        </motion.section>

        <section className="landing-roles" aria-labelledby="landing-roles-title">
          <div className="landing-section-heading">
            <h2 id="landing-roles-title">Satu ekosistem.<br />Dua cara ikut serta.</h2>
            <Waves />
          </div>
          <div className="landing-role-row">
            <Link className="landing-role" href="/dashboard">
              <span>DERAS Radar</span>
              <h3>Ruang kendali untuk<br />RT/RW dan relawan.</h3>
              <p>Peta interaktif, prioritas pembersihan, foto terverifikasi, dan peringatan berbasis zona.</p>
              <strong>Buka command center <ArrowUpRight /></strong>
            </Link>
            <Link className="landing-role" href="/app">
              <span>DERAS Lapor</span>
              <h3>Pengalaman ringan<br />untuk warga di lapangan.</h3>
              <p>Kamera, GPS, verifikasi, riwayat laporan, dan notifikasi dari satu PWA atau Android shell.</p>
              <strong>Buat laporan <ArrowUpRight /></strong>
            </Link>
          </div>
        </section>

        <section className="landing-demo" aria-labelledby="landing-demo-title">
          <div className="landing-demo-copy">
            <p className="landing-demo-label">Demo, bukan cuaca aktual</p>
            <h2 id="landing-demo-title">Jangan menunggu hujan untuk menguji kesiapan.</h2>
            <p>
              Ubah kondisi hujan secara simulasi. Saksikan zona berubah menjadi SIAGA, munculnya peringatan, lalu reset ke pengamatan semula—tanpa kehilangan data observasi.
            </p>
            <a className="landing-text-link landing-text-link-large" href="#radar-preview" onClick={(event) => {
              event.preventDefault();
              document.getElementById("radar-preview")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
            }}>
              Putar radar langsung di bawah <ArrowDown />
            </a>
          </div>
          <div className="landing-preview-shell" id="radar-preview">
            <div className="landing-preview-bar">
              <span className="landing-preview-window-dots"><i /><i /><i /></span>
              <span>DERAS Radar · Live preview</span>
              <Link href="/dashboard" target="_blank" rel="noreferrer">Buka penuh <ArrowUpRight /></Link>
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
          <div>
            <p>Masuk lewat satu foto. Keluar dengan tindakan.</p>
            <h2 id="landing-final-title">Selokan kecil.<br />Sinyal besar.</h2>
          </div>
          <div className="landing-final-actions">
            <Link className="landing-button landing-button-light" href="/app">Mulai melapor <ArrowUpRight /></Link>
            <Link className="landing-text-light" href="/dashboard">Pantau kotamu <ArrowUpRight /></Link>
          </div>
        </section>

        <footer className="landing-footer">
          <Link className="landing-brand landing-footer-brand" href="/"><BrandMark /><span>DERAS</span></Link>
          <p>Prototype civic-tech untuk peringatan awal. Selalu konfirmasi kondisi lapangan dan ikuti arahan petugas setempat.</p>
          <span>Kota Malang · 2026</span>
        </footer>
      </main>
    </MotionConfig>
  );
}
