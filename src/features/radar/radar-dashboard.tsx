"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { Activity, BellRing, CheckCircle2, CloudRain, Database, Gauge, Layers3, LoaderCircle, MapPin, Radar, RefreshCw, ShieldAlert, Siren, TriangleAlert, Waves, X } from "lucide-react";
import { RISK_COLORS, type Report } from "@/types/deras";
import AlertCenter from "./alert-center";
import { CleanupQueue, ZoneSidebar } from "./operations-panels";
import ReportDetail from "./report-detail";
import ReportFeed from "./report-feed";
import SimulationPanel from "./simulation-panel";
import { formatTime, relativeTime } from "./formatters";
import { useRadarData } from "./use-radar-data";
import styles from "./radar.module.css";

const RadarMap = dynamic(() => import("./radar-map"), {
  ssr: false,
  loading: () => <div className={styles.mapLoading}><LoaderCircle className="animate-spin" aria-hidden="true" /><span>Memuat peta wilayah…</span></div>,
});

export default function RadarDashboard() {
  const { snapshot, loading, refreshing, error, newAlerts, realtime, refresh, applySnapshot, dismissAlert } = useRadarData();
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const closeReport = useCallback(() => setSelectedReport(null), []);
  const zones = useMemo(() => snapshot?.zones ?? [], [snapshot]);
  const reports = useMemo(() => snapshot?.reports ?? [], [snapshot]);
  const alerts = useMemo(() => snapshot?.alerts ?? [], [snapshot]);
  const orderedZones = useMemo(() => [...zones].sort((a, b) => b.risk_score - a.risk_score || b.report_weight - a.report_weight), [zones]);
  const effectiveSelectedZoneId = zones.some((zone) => zone.id === selectedZoneId) ? selectedZoneId : orderedZones[0]?.id ?? null;
  const selectedReportZone = selectedReport?.zone_id ? zones.find((zone) => zone.id === selectedReport.zone_id) : undefined;
  const criticalCount = zones.filter((zone) => zone.status === "siaga").length;
  const warningCount = zones.filter((zone) => zone.status === "waspada").length;
  const safeCount = zones.filter((zone) => zone.status === "aman").length;
  const activeReports = reports.filter((report) => report.status === "aktif" && report.ai_verified).length;

  if (loading && !snapshot) return <DashboardSkeleton />;

  if (!snapshot) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-24 text-white">
        <section className={styles.fatalError} role="alert">
          <span><TriangleAlert size={30} aria-hidden="true" /></span>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-red-300">Radar belum tersambung</p>
          <h1>Data operasional tidak dapat dimuat</h1>
          <p>{error ?? "Layanan snapshot belum merespons. Pastikan API aktif lalu coba kembali."}</p>
          <button type="button" onClick={() => void refresh(true)} disabled={refreshing}><RefreshCw size={16} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> Coba Muat Ulang</button>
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
          <div className={styles.brandMark}><Waves size={27} strokeWidth={2.2} aria-hidden="true" /><i /></div>
          <div>
            <div className="flex items-baseline gap-2"><h1>DERAS</h1><span>RADAR</span></div>
            <p>Deteksi Risiko Air &amp; Saluran</p>
          </div>
        </div>
        <div className={styles.headerLocation}>
          <MapPin size={15} aria-hidden="true" />
          <div><span>Wilayah operasional</span><strong>Kota Malang, Jawa Timur</strong></div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.connectionStatus}>
            <span><i className={snapshot.mode === "supabase" ? styles.onlineDot : styles.localDot} />{snapshot.mode === "supabase" ? "Supabase" : "Data lokal"}</span>
            <small>{realtime === "active" ? "Realtime + polling" : "Polling 4 detik"}</small>
          </div>
          <div className="hidden text-right md:block">
            <span className="block text-[10px] uppercase tracking-[0.12em] text-slate-500">Sinkronisasi terakhir</span>
            <time className="text-xs font-semibold text-slate-300 tabular-nums" dateTime={snapshot.updated_at}>{formatTime(snapshot.updated_at)}</time>
          </div>
          <button type="button" className={styles.refreshButton} onClick={() => void refresh()} disabled={refreshing} aria-label="Muat ulang snapshot sekarang" title="Muat ulang snapshot">
            <RefreshCw size={17} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className={styles.statusStrip}>
        <div><Activity size={13} aria-hidden="true" /><span>Command Center</span><i />Situasi {criticalCount > 0 ? "perlu respons segera" : warningCount > 0 ? "dalam pemantauan" : "terkendali"}</div>
        <span>Diperbarui {relativeTime(snapshot.updated_at).toLowerCase()}</span>
      </div>

      {error && (
        <div className={styles.staleWarning} role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span><strong>Pembaruan tertunda.</strong> {error} Data terakhir tetap ditampilkan.</span>
          <button type="button" onClick={() => void refresh()}>Coba lagi</button>
        </div>
      )}

      <main id="radar-main" className={styles.dashboardMain}>
        <section className={styles.metricsGrid} aria-label="Ringkasan situasi">
          <MetricCard icon={<Layers3 size={19} />} label="Zona Terpantau" value={zones.length} detail={`${safeCount} aman · ${warningCount} waspada`} tone="cyan" />
          <MetricCard icon={<Siren size={19} />} label="Zona Siaga" value={criticalCount} detail={criticalCount > 0 ? "Respons segera diperlukan" : "Tidak ada zona kritis"} tone="red" alert={criticalCount > 0} />
          <MetricCard icon={<CloudRain size={19} />} label="Laporan Aktif" value={activeReports} detail="Sumbatan & genangan valid" tone="amber" />
          <MetricCard icon={<BellRing size={19} />} label="Peringatan Dini" value={alerts.filter((alert) => alert.severity === "siaga").length} detail={`${alerts.length} total riwayat alert`} tone="violet" />
        </section>

        <div className={styles.primaryGrid}>
          <ZoneSidebar zones={zones} selectedZoneId={effectiveSelectedZoneId} referenceTime={snapshot.updated_at} onSelectZone={setSelectedZoneId} />
          <section className={styles.mapPanel} aria-labelledby="map-panel-title">
            <div className={styles.mapPanelHeader}>
              <div>
                <div className="flex items-center gap-2"><Radar size={17} className="text-cyan-300" aria-hidden="true" /><h2 id="map-panel-title">Peta Risiko Hiper-Lokal</h2></div>
                <p>Titik rawan dan laporan terverifikasi dalam radius 1 km</p>
              </div>
              <div className={styles.mapStatusSummary}>
                <span><i className="bg-emerald-400" />{safeCount}</span>
                <span><i className="bg-amber-400" />{warningCount}</span>
                <span><i className="bg-red-400" />{criticalCount}</span>
              </div>
            </div>
            <RadarMap zones={zones} reports={reports} selectedZoneId={effectiveSelectedZoneId} onSelectZone={setSelectedZoneId} onOpenReport={setSelectedReport} />
            {zones.length === 0 && <div className={styles.mapEmpty}><MapPin size={26} aria-hidden="true" /><strong>Belum ada zona risiko</strong><span>Peta akan terisi setelah data wilayah tersedia.</span></div>}
            <div className={styles.mapFooter}>
              <span><Database size={12} aria-hidden="true" /> {snapshot.mode === "local" ? "Repositori demo lokal" : "Database Supabase"}</span>
              <span><Gauge size={12} aria-hidden="true" /> Risk Engine v1 · BMKG + laporan AI</span>
            </div>
          </section>
          <CleanupQueue reports={reports} zones={zones} onOpenReport={setSelectedReport} />
        </div>

        <div className={styles.secondaryGrid}>
          <ReportFeed reports={reports} zones={zones} onOpenReport={setSelectedReport} />
          <AlertCenter alerts={alerts} />
        </div>
      </main>

      <footer className={styles.dashboardFooter}>
        <span><CheckCircle2 size={13} aria-hidden="true" /> Pemantauan berjalan otomatis setiap 4 detik</span>
        <span>DERAS · Informasi untuk respons awal, selalu konfirmasi kondisi lapangan.</span>
      </footer>

      <SimulationPanel zones={zones} onSnapshot={applySnapshot} />

      {newAlerts.length > 0 && (
        <aside className={styles.emergencyStack} aria-label="Peringatan baru" aria-live="assertive">
          {newAlerts.map((alert) => (
            <div key={alert.id} className={`${styles.emergencyToast} ${alert.severity === "siaga" ? styles.emergencyCritical : styles.emergencyWarning}`} role="alert">
              <span className={styles.emergencyIcon}><ShieldAlert size={23} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p>{alert.triggered_by === "simulasi" ? "ALERT SIMULASI" : "PERINGATAN BARU"} · {alert.zone_name ?? "Zona terpantau"}</p>
                <h2>{alert.title}</h2>
                <span>{alert.message}</span>
                <button type="button" onClick={() => { setSelectedZoneId(alert.zone_id); dismissAlert(alert.id); document.getElementById("radar-main")?.scrollIntoView({ behavior: "smooth" }); }}>Lihat zona di radar →</button>
              </div>
              <button type="button" className={styles.dismissToast} aria-label={`Tutup alert ${alert.title}`} onClick={() => dismissAlert(alert.id)}><X size={17} /></button>
            </div>
          ))}
        </aside>
      )}

      {selectedReport && <ReportDetail report={selectedReport} zone={selectedReportZone} onClose={closeReport} />}
    </div>
  );
}

function MetricCard({ icon, label, value, detail, tone, alert = false }: { icon: React.ReactNode; label: string; value: number; detail: string; tone: "cyan" | "red" | "amber" | "violet"; alert?: boolean }) {
  const colors = { cyan: "text-cyan-300 bg-cyan-400/10", red: "text-red-300 bg-red-400/10", amber: "text-amber-300 bg-amber-400/10", violet: "text-violet-300 bg-violet-400/10" };
  return (
    <article className={`${styles.metricCard} ${alert ? styles.metricCritical : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div><p>{label}</p><strong className="tabular-nums">{value}</strong></div>
        <span className={`rounded-xl p-2.5 ${colors[tone]}`}>{icon}</span>
      </div>
      <span className="mt-1 block text-[11px] text-slate-500">{detail}</span>
      {alert && <i className={styles.metricPulse} style={{ background: RISK_COLORS.siaga }} />}
    </article>
  );
}

function DashboardSkeleton() {
  return (
    <main className={styles.skeletonShell} aria-busy="true" aria-label="Memuat data radar">
      <div className="flex items-center gap-3"><span className="rounded-2xl bg-cyan-400/10 p-3 text-cyan-300"><Radar size={28} className="animate-pulse" /></span><div><div className="h-5 w-36 animate-pulse rounded bg-slate-800" /><div className="mt-2 h-3 w-48 animate-pulse rounded bg-slate-900" /></div></div>
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/80" />)}</div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[260px_1fr_320px]"><div className="h-[560px] animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" /><div className="flex h-[560px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 text-sm text-slate-500" role="status"><LoaderCircle className="animate-spin text-cyan-400" /><span>Mengambil snapshot risiko dan laporan…</span></div><div className="h-[560px] animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" /></div>
    </main>
  );
}
