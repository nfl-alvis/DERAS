"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ArrowRight, CloudRain, Database, LoaderCircle, MapPin, MapPinPlus, Radar, RefreshCw, Search, ShieldAlert, TriangleAlert, Waves, X } from "lucide-react";
import { loadMalangBoundaries, type KelurahanProperties } from "@/lib/malang-boundaries";
import type { Report, RiskStatus } from "@/types/deras";
import AlertCenter from "./alert-center";
import { OfficerAuthButton, OfficerLoginModal, useOfficerSession } from "./officer-auth";
import { CurrentZoneRail } from "./operations-panels";
import ReportDetail from "./report-detail";
import ReportFeed from "./report-feed";
import SimulationPanel from "./simulation-panel";
import ZoneManager from "./zone-manager";
import { formatTime, relativeTime } from "./formatters";
import { useRadarData } from "./use-radar-data";
import styles from "./radar.module.css";

const RadarMap = dynamic(() => import("./radar-map"), {
  ssr: false,
  loading: () => <div className={styles.mapLoading} role="status"><LoaderCircle size={24} className="animate-spin" aria-hidden="true" /><span>Memuat peta wilayah...</span></div>,
});

export default function RadarDashboard() {
  const { snapshot, loading, refreshing, error, newAlerts, realtime, refresh, applySnapshot, dismissAlert } = useRadarData();
  const officer = useOfficerSession();
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [statusFilter, setStatusFilter] = useState<"semua" | RiskStatus>("semua");
  const [regionQuery, setRegionQuery] = useState("");
  const [allKelurahan, setAllKelurahan] = useState<KelurahanProperties[]>([]);
  const [pendingKelurahan, setPendingKelurahan] = useState<KelurahanProperties | null>(null);
  const [prefillZone, setPrefillZone] = useState<KelurahanProperties | null>(null);
  const [reviewVersion, setReviewVersion] = useState(0);
  const closeReport = useCallback(() => setSelectedReport(null), []);
  const clearPrefill = useCallback(() => setPrefillZone(null), []);
  const zones = useMemo(() => snapshot?.zones ?? [], [snapshot]);
  const reports = useMemo(() => snapshot?.reports ?? [], [snapshot]);
  const alerts = useMemo(() => snapshot?.alerts ?? [], [snapshot]);
  const orderedZones = useMemo(() => [...zones].sort((a, b) => b.risk_score - a.risk_score || b.report_weight - a.report_weight || a.name.localeCompare(b.name)), [zones]);
  const filteredZones = useMemo(
    () => (statusFilter === "semua" ? orderedZones : orderedZones.filter((z) => z.status === statusFilter)),
    [orderedZones, statusFilter],
  );
  const searchMatches = useMemo(() => {
    const q = regionQuery.trim().toLowerCase();
    if (!q || allKelurahan.length === 0) return [];
    return allKelurahan
      .filter((k) => k.name.toLowerCase().includes(q) || k.district.toLowerCase().includes(q) || k.adm4_code.includes(q))
      .slice(0, 6);
  }, [allKelurahan, regionQuery]);
  const handleSelectUnmonitored = useCallback((kel: KelurahanProperties) => {
    setPendingKelurahan(kel);
  }, []);
  const loadKelurahanIndex = useCallback(() => {
    if (allKelurahan.length > 0) return;
    void loadMalangBoundaries().then((loaded) => {
      if (loaded) setAllKelurahan(loaded.kelurahan.features.map((f) => f.properties));
    });
  }, [allKelurahan.length]);
  const effectiveSelectedZoneId = zones.some((zone) => zone.id === selectedZoneId) ? selectedZoneId : orderedZones[0]?.id ?? null;
  const selectedZone = zones.find((zone) => zone.id === effectiveSelectedZoneId);
  const activeSelectedReport = useMemo(() => {
    if (!selectedReport) return null;
    return reports.find((item) => item.id === selectedReport.id) ?? selectedReport;
  }, [reports, selectedReport]);
  const selectedReportZone = activeSelectedReport?.zone_id ? zones.find((zone) => zone.id === activeSelectedReport.zone_id) : undefined;
  const criticalCount = zones.filter((zone) => zone.status === "siaga").length;
  const warningCount = zones.filter((zone) => zone.status === "waspada").length;
  const safeCount = zones.filter((zone) => zone.status === "aman").length;
  const activeReports = reports.filter((report) => (report.status === "aktif" || report.status === "ditangani") && report.ai_verified && report.verification_status === "verified").length;

  if (loading && !snapshot) return <DashboardSkeleton />;

  if (!snapshot) {
    return (
      <main className={styles.fatalShell}>
        <section className={styles.fatalError} role="alert">
          <TriangleAlert size={32} aria-hidden="true" />
          <p className={styles.eyebrow}>Radar belum tersambung</p>
          <h1>Data operasional tidak dapat dimuat</h1>
          <p>{error ?? "Layanan snapshot belum merespons. Pastikan API aktif lalu coba kembali."}</p>
          <button type="button" onClick={() => void refresh(true)} disabled={refreshing}><RefreshCw size={18} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />Muat ulang data</button>
          <small>DERAS akan mencoba kembali otomatis setiap 4 detik.</small>
        </section>
      </main>
    );
  }

  return (
    <div className={styles.dashboardShell}>
      <a href="#radar-main" className={styles.skipLink}>Lewati ke peta dan data utama</a>
      <header className={styles.commandHeader}>
        <div className={styles.brandBlock}>
          <Link href="/" className={styles.brandHomeLink} aria-label="DERAS, kembali ke beranda">
            <span className={styles.brandMark}><Waves size={28} strokeWidth={1.8} aria-hidden="true" /></span>
            <div className={styles.brandName}><strong>DERAS <span>Radar</span></strong><p>Deteksi Risiko Air &amp; Saluran</p></div>
          </Link>
        </div>
        <nav className={styles.headerNav} aria-label="Navigasi antar antarmuka DERAS">
          <Link href="/">Beranda</Link>
          <Link href="/dashboard" aria-current="page">Radar</Link>
          <Link href="/lapor">Lapor</Link>
        </nav>
        <div className={styles.headerActions}>
          <div className={styles.connectionStatus}>
            <span><i className={snapshot.mode === "supabase" ? styles.onlineDot : styles.localDot} />{snapshot.mode === "supabase" ? "Supabase" : "Data lokal"}</span>
            <small>{realtime === "active" ? "Realtime + polling" : "Polling 4 detik"}</small>
          </div>
          <div className={styles.syncTime}><span>Sinkronisasi terakhir</span><time dateTime={snapshot.updated_at}>{formatTime(snapshot.updated_at)}</time></div>
          <OfficerAuthButton
            session={officer.session}
            loading={officer.loading}
            onOpen={officer.openModal}
            onLogout={officer.logout}
          />
          <button type="button" className={styles.refreshButton} onClick={() => void refresh()} disabled={refreshing} aria-label="Muat ulang snapshot sekarang" title="Muat ulang snapshot">
            <RefreshCw size={19} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /><span>Muat ulang</span>
          </button>
        </div>
      </header>

      {error && (
        <div className={styles.staleWarning} role="alert">
          <TriangleAlert size={20} aria-hidden="true" />
          <span><strong>Pembaruan tertunda.</strong> {error} Data terakhir tetap ditampilkan.</span>
          <button type="button" onClick={() => void refresh()}>Coba lagi</button>
        </div>
      )}

      {newAlerts.length > 0 && (
        <section className={styles.emergencyStack} aria-label="Peringatan baru">
          {newAlerts.map((alert) => (
            <article key={alert.id} className={`${styles.emergencyToast} ${styles[alert.severity === "siaga" ? "emergencyCritical" : "emergencyWarning"]}`} role="alert">
              <ShieldAlert size={24} aria-hidden="true" />
              <div>
                <p>{alert.triggered_by === "simulasi" ? "Alert simulasi" : "Peringatan baru"} · {alert.zone_name ?? "Zona terpantau"}</p>
                <h2>{alert.title}</h2>
                <span>{alert.message}</span>
                <button type="button" onClick={() => { setStatusFilter("semua"); setSelectedZoneId(alert.zone_id); dismissAlert(alert.id); document.getElementById("map-panel-title")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); }}>Lihat zona di radar<ArrowRight size={18} aria-hidden="true" /></button>
              </div>
              <button type="button" className={styles.dismissToast} aria-label={`Tutup alert ${alert.title}`} onClick={() => dismissAlert(alert.id)}><X size={20} aria-hidden="true" /></button>
            </article>
          ))}
        </section>
      )}

      <main id="radar-main" className={styles.dashboardMain}>
        <section className={styles.situationHeading} aria-labelledby="radar-title">
          <div><p className={styles.eyebrow}>Pusat pemantauan kota</p><h1 id="radar-title">Situasi drainase saat ini</h1><p className={styles.situationDescription}>{criticalCount > 0 ? `${criticalCount} zona memerlukan respons segera.` : warningCount > 0 ? `${warningCount} zona memerlukan pemantauan lebih dekat.` : "Seluruh zona berada dalam kondisi aman."} {activeReports} laporan aktif telah terverifikasi.</p></div>
          <div className={styles.situationMeta}><MapPin size={18} aria-hidden="true" /><span>Kota Malang</span><span className={styles.situationTime}>Diperbarui {relativeTime(snapshot.updated_at).toLowerCase()}</span></div>
        </section>
        <div className={styles.statusSummary} aria-label="Ringkasan status zona">
          <span><i className={styles.safeDot} /><strong>{safeCount}</strong> zona aman</span>
          <span><i className={styles.warningDot} /><strong>{warningCount}</strong> zona waspada</span>
          <span><i className={styles.criticalDot} /><strong>{criticalCount}</strong> zona siaga</span>
        </div>

        <div className={styles.primaryGrid}>
          <section className={styles.mapPanel} aria-labelledby="map-panel-title">
            <div className={styles.mapPanelHeader}>
              <div><div className={styles.sectionTitle}><Radar size={21} aria-hidden="true" /><h2 id="map-panel-title">Peta Risiko Hiper-Lokal</h2></div><p>Pilih zona untuk membaca kondisi dan prioritasnya.</p></div>
              <div className={styles.zonePicker}>
                <label htmlFor="radar-zone">Zona terpantau</label>
                <select id="radar-zone" value={effectiveSelectedZoneId ?? ""} onChange={(event) => setSelectedZoneId(event.target.value)} disabled={zones.length === 0}>
                  {zones.length === 0 && <option value="">Belum ada zona</option>}
                  {orderedZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name} · {zone.status} · risiko {zone.risk_score}</option>)}
                </select>
              </div>
            </div>
            <div className={styles.mapToolbarRow}>
              <div className={styles.statusFilterGroup} role="group" aria-label="Filter status zona">
                {(["semua", "aman", "waspada", "siaga"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={statusFilter === status}
                    className={statusFilter === status ? styles.statusFilterActive : styles.statusFilterBtn}
                    onClick={() => setStatusFilter(status)}
                  >
                    {status === "semua" ? `Semua (${zones.length})` : status === "aman" ? `Aman (${safeCount})` : status === "waspada" ? `Waspada (${warningCount})` : `Siaga (${criticalCount})`}
                  </button>
                ))}
              </div>
              <div className={styles.kelSearchBox}>
                <Search size={14} aria-hidden="true" />
                <input
                  type="search"
                  value={regionQuery}
                  onFocus={loadKelurahanIndex}
                  onChange={(e) => {
                    loadKelurahanIndex();
                    setRegionQuery(e.target.value);
                  }}
                  placeholder="Cari 57 kelurahan..."
                  aria-label="Cari kelurahan di Kota Malang"
                />
                {searchMatches.length > 0 && (
                  <ul className={styles.kelSearchResults} role="listbox">
                    {searchMatches.map((item) => {
                      const existing = zones.find((z) => z.adm4_code === item.adm4_code || z.name.toLowerCase() === item.name.toLowerCase());
                      return (
                        <li key={item.adm4_code} role="presentation">
                          <button
                            type="button"
                            role="option"
                            aria-selected={false}
                            onClick={() => {
                              if (existing) {
                                setStatusFilter("semua");
                                setSelectedZoneId(existing.id);
                                setPendingKelurahan(null);
                              } else {
                                setPendingKelurahan(item);
                              }
                              setRegionQuery("");
                            }}
                          >
                            <strong>{item.name}</strong>
                            <span>Kec. {item.district} · {existing ? `${existing.status.toUpperCase()} (${existing.risk_score})` : "Belum dipantau"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
            {pendingKelurahan && (
              <div className={styles.unmonitoredBanner} role="status">
                <div>
                  <strong>{pendingKelurahan.name}</strong>
                  <span>Kec. {pendingKelurahan.district} · {pendingKelurahan.adm4_code} · Belum dipantau aktif</span>
                </div>
                <div className={styles.unmonitoredActions}>
                  <button
                    type="button"
                    className={styles.activateZoneBtn}
                    onClick={() => {
                      if (!officer.authenticated) {
                        officer.openModal();
                        return;
                      }
                      setPrefillZone(pendingKelurahan);
                      setPendingKelurahan(null);
                    }}
                  >
                    <MapPinPlus size={14} aria-hidden="true" />
                    Pantau kelurahan ini
                  </button>
                  <button type="button" className={styles.dismissUnmonitoredBtn} onClick={() => setPendingKelurahan(null)} aria-label="Tutup info kelurahan">
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
            <div className={styles.mapWorkspace}>
              <RadarMap
                zones={filteredZones}
                reports={reports}
                selectedZoneId={effectiveSelectedZoneId}
                highlightedAdm4={pendingKelurahan?.adm4_code ?? null}
                isFiltered={statusFilter !== "semua"}
                onSelectZone={(id) => {
                  setPendingKelurahan(null);
                  setSelectedZoneId(id);
                }}
                onSelectUnmonitored={handleSelectUnmonitored}
                onOpenReport={setSelectedReport}
              />
              {zones.length === 0 && <div className={styles.mapEmpty}><MapPin size={32} aria-hidden="true" /><strong>Belum ada zona risiko</strong><span>Peta akan terisi setelah data wilayah tersedia.</span></div>}
            </div>
            <div className={styles.mapFooter}>
              <span><Database size={17} aria-hidden="true" />{snapshot.mode === "local" ? "Repositori demo lokal" : "Database Supabase"}</span>
              <span><CloudRain size={17} aria-hidden="true" />Cuaca BMKG + laporan terverifikasi</span>
              <span>Area: radius risiko · Titik: laporan warga</span>
            </div>
          </section>
          <CurrentZoneRail
            key={effectiveSelectedZoneId ?? "empty"}
            zone={selectedZone}
            zones={zones}
            reports={reports}
            alerts={alerts}
            selectedZoneId={effectiveSelectedZoneId}
            referenceTime={snapshot.updated_at}
            thresholds={snapshot.thresholds}
            onSelectZone={setSelectedZoneId}
            onOpenReport={setSelectedReport}
            onSnapshot={applySnapshot}
            onAuthRequired={officer.openModal}
          />
        </div>

        <SimulationPanel zones={zones} onSnapshot={applySnapshot} />
        <ZoneManager zones={zones} prefill={prefillZone} onPrefillConsumed={clearPrefill} onSnapshot={applySnapshot} onAuthRequired={officer.openModal} />

        <div className={styles.secondaryGrid}>
          <ReportFeed
            reports={reports}
            zones={zones}
            officerAuthenticated={officer.authenticated}
            reviewRefreshKey={reviewVersion}
            onAuthRequired={officer.openModal}
            onOpenReport={setSelectedReport}
          />
          <AlertCenter alerts={alerts} />
        </div>
      </main>

      <footer className={styles.dashboardFooter}>
        <span>Pemantauan otomatis setiap 4 detik</span>
        <p>Informasi untuk respons awal. Selalu konfirmasi kondisi lapangan sebelum bertindak.</p>
      </footer>

      {activeSelectedReport && (
        <ReportDetail
          key={activeSelectedReport.id}
          report={activeSelectedReport}
          zone={selectedReportZone}
          onClose={closeReport}
          onAuthRequired={officer.openModal}
          onStatusUpdated={(updatedReport, nextSnapshot) => {
            applySnapshot(nextSnapshot);
            setSelectedReport(updatedReport);
            setReviewVersion((v) => v + 1);
          }}
          onDeleted={(_, nextSnapshot) => {
            applySnapshot(nextSnapshot);
            setReviewVersion((v) => v + 1);
          }}
        />
      )}

      {officer.modalOpen && (
        <OfficerLoginModal
          authMode={officer.authMode}
          keyRequired={officer.keyRequired}
          hasLocalAccounts={officer.hasLocalAccounts}
          onClose={officer.closeModal}
          onSuccess={() => {
            void officer.refresh();
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <main className={styles.skeletonShell} aria-busy="true" aria-label="Memuat data radar">
      <div className={styles.skeletonHeader}><Radar size={28} aria-hidden="true" /><span>DERAS Radar</span></div>
      <div className={styles.skeletonLine} />
      <section className={styles.skeletonWorkbench}><div className={styles.skeletonMap} role="status"><LoaderCircle size={28} className="animate-spin" aria-hidden="true" /><span>Mengambil snapshot risiko dan laporan...</span></div><div className={styles.skeletonRail} /></section>
    </main>
  );
}
