"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronRight, CloudLightning, CloudRain, Droplets, LoaderCircle, MapPinned, Navigation, RefreshCw, ShieldAlert } from "lucide-react";
import { RISK_COLORS, type Alert, type DashboardSnapshot, type Report, type RiskThresholds, type ZoneSnapshot } from "@/types/deras";
import { DEFAULT_RISK_THRESHOLDS, distanceMeters, effectiveZoneRadius, reportRiskWeight } from "@/lib/risk";
import { formatTime, issueLabel, readApiError, relativeTime, sourceLabel } from "./formatters";
import { ZoneTrendChart } from "./zone-trend-chart";
import styles from "./radar.module.css";

const severityWeight = { parah: 3, sedang: 2, ringan: 1 } as const;

interface CurrentZoneRailProps {
  zone?: ZoneSnapshot;
  zones: ZoneSnapshot[];
  reports: Report[];
  alerts?: Alert[];
  selectedZoneId: string | null;
  referenceTime: string;
  thresholds?: RiskThresholds;
  onSelectZone: (id: string) => void;
  onOpenReport: (report: Report) => void;
  onSnapshot?: (snapshot: DashboardSnapshot) => void;
  onAuthRequired?: () => void;
}

export function CurrentZoneRail({ zone, zones, reports, alerts = [], selectedZoneId, referenceTime, thresholds, onSelectZone, onOpenReport, onSnapshot, onAuthRequired }: CurrentZoneRailProps) {
  const ordered = [...zones].sort((a, b) => b.risk_score - a.risk_score || b.report_weight - a.report_weight || a.name.localeCompare(b.name));
  const selectedIndex = ordered.findIndex((item) => item.id === selectedZoneId);
  const stale = zone?.weather_expires_at ? Date.parse(zone.weather_expires_at) < Date.parse(referenceTime) : false;
  const zoneAlerts = useMemo(
    () => (zone ? alerts.filter((alert) => alert.zone_id === zone.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 3) : []),
    [alerts, zone],
  );
  const siagaThreshold = thresholds?.siaga ?? DEFAULT_RISK_THRESHOLDS.siaga;
  const scaleMax = Math.max(10, siagaThreshold + 4, zone?.risk_score ?? 10);
  const [refreshingWeather, setRefreshingWeather] = useState(false);
  const [weatherNote, setWeatherNote] = useState<string | null>(null);

  const handleWeatherRefresh = async () => {
    if (!zone || refreshingWeather) return;
    setRefreshingWeather(true);
    setWeatherNote(null);
    try {
      const response = await fetch("/api/weather/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ adm4: zone.adm4_code }),
      });
      if (response.status === 401) {
        onAuthRequired?.();
        throw new Error(await readApiError(response));
      }
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as { ok?: boolean; snapshot?: DashboardSnapshot; readings?: Array<{ source: string }> };
      if (body.snapshot) onSnapshot?.(body.snapshot);
      const source = body.readings?.[0]?.source;
      setWeatherNote(source === "fallback" ? "BMKG belum merespons, data fallback digunakan." : "Prakiraan BMKG diperbarui.");
    } catch (reason) {
      setWeatherNote(reason instanceof Error ? reason.message : "Gagal memperbarui cuaca BMKG.");
    } finally {
      setRefreshingWeather(false);
    }
  };

  return (
    <aside className={styles.zoneRail} aria-label="Detail zona dan operasi saat ini">
      {zone ? (
        <section className={styles.zoneOverview} aria-labelledby="selected-zone-title">
          <p className={styles.eyebrow}>Zona terpilih</p>
          <div className={styles.zoneNameRow}><div><h2 id="selected-zone-title">{zone.name}</h2><p>{zone.district}{zone.city ? `, ${zone.city}` : ""}</p></div><Navigation size={22} aria-hidden="true" /></div>
          <div className={styles.zoneRiskSummary} style={{ "--zone-color": RISK_COLORS[zone.status] } as React.CSSProperties}>
            <span className={styles.riskStatusLabel}><i />{zone.status === "siaga" ? "Siaga banjir" : zone.status}</span>
            <div><strong>{zone.risk_score}</strong><span>Skor risiko<br />saat ini</span></div>
            <div className={styles.riskTrack} aria-label={`Skor risiko ${zone.risk_score}, status ${zone.status}`}><i style={{ width: `${Math.min((zone.risk_score / scaleMax) * 100, 100)}%` }} /></div>
          </div>
          {zone.is_simulated && <p className={styles.simulatedNotice}>Simulasi aktif di zona ini. Cuaca pengamatan tetap tersimpan.</p>}
          <div className={styles.zoneStepper} aria-label="Navigasi antar zona">
            <button type="button" disabled={ordered.length < 2} aria-label="Zona dengan prioritas sebelumnya" onClick={() => onSelectZone(ordered[(selectedIndex - 1 + ordered.length) % ordered.length].id)}>Sebelumnya</button>
            <span>{selectedIndex + 1} dari {ordered.length}</span>
            <button type="button" disabled={ordered.length < 2} aria-label="Zona dengan prioritas berikutnya" onClick={() => onSelectZone(ordered[(selectedIndex + 1) % ordered.length].id)}>Berikutnya<ChevronRight size={17} aria-hidden="true" /></button>
          </div>
        </section>
      ) : (
        <div className={styles.railEmpty}><MapPinned size={28} aria-hidden="true" /><h2>Belum ada zona</h2><p>Zona akan muncul setelah data wilayah tersedia.</p></div>
      )}

      {zone && <section className={styles.weatherDetail} aria-labelledby="weather-title">
        <div className={styles.weatherHeaderRow}>
          <div className={styles.sectionTitle}><CloudRain size={20} aria-hidden="true" /><h2 id="weather-title">Cuaca mikro BMKG</h2></div>
          <button type="button" className={styles.weatherRefreshBtn} onClick={() => void handleWeatherRefresh()} disabled={refreshingWeather} aria-label="Perbarui prakiraan BMKG untuk zona ini">
            {refreshingWeather ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
            <span>Perbarui</span>
          </button>
        </div>
        {weatherNote && <p className={styles.weatherFeedback} role="status">{weatherNote}</p>}
        <p className={styles.weatherCondition}>{zone.is_simulated ? <CloudLightning size={18} style={{ display: "inline", marginRight: 6, verticalAlign: "-3px", color: "var(--radar-demo)" }} aria-hidden="true" /> : null}{zone.effective_weather_condition}</p>
        <div className={styles.weatherReadings}>
          <div><Droplets size={19} aria-hidden="true" /><span>Skor hujan</span><strong>{zone.effective_rain_score}<small> / 5</small></strong></div>
          <div><ShieldAlert size={19} aria-hidden="true" /><span>Bobot laporan</span><strong>+{zone.report_weight}</strong></div>
        </div>
        <p className={styles.weatherEquation}><span>Skor hujan {zone.effective_rain_score}</span><span aria-hidden="true">+</span><span>Bobot laporan {zone.report_weight}</span><span aria-hidden="true">=</span><strong>Risiko {zone.risk_score}</strong></p>
        <div className={styles.contributionWrap} aria-label={`Komposisi risiko: hujan ${zone.effective_rain_score} dan laporan ${zone.report_weight}, ambang SIAGA ${siagaThreshold}`}>
          <div className={styles.contributionBar}>
            <span className={styles.contributionRain} style={{ width: `${(zone.effective_rain_score / scaleMax) * 100}%` }} title={`Hujan +${zone.effective_rain_score}`} />
            <span className={styles.contributionReport} style={{ width: `${(zone.report_weight / scaleMax) * 100}%` }} title={`Laporan +${zone.report_weight}`} />
            <i className={styles.contributionThreshold} style={{ left: `${(siagaThreshold / scaleMax) * 100}%` }} aria-hidden="true" />
          </div>
          <div className={styles.contributionLegend}>
            <span><i className={styles.legendRain} />Hujan</span>
            <span><i className={styles.legendReport} />Laporan</span>
            <span>Garis: SIAGA {siagaThreshold}</span>
          </div>
        </div>
        <ZoneTrendChart
          zoneId={zone.id}
          siagaThreshold={siagaThreshold}
          refreshToken={`${zone.risk_score}-${zone.weather_observed_at ?? ""}`}
        />
        {zoneAlerts.length > 0 && (
          <div className={styles.zoneAlertMini}>
            <h3>Riwayat transisi zona</h3>
            <ul>
              {zoneAlerts.map((alert) => (
                <li key={alert.id}>
                  <span>{alert.triggered_by === "simulasi" ? "Simulasi" : "Otomatis"} · skor {alert.risk_score}</span>
                  <time dateTime={alert.created_at}>{relativeTime(alert.created_at)}</time>
                </li>
              ))}
            </ul>
          </div>
        )}
        {zone.is_simulated && <p className={styles.observedWeather}>Pengamatan: {zone.observed_weather_condition} · hujan {zone.observed_rain_score}/5</p>}
        <dl className={styles.weatherMeta}>
          <div><dt>Sumber data</dt><dd className={stale ? styles.weatherStale : ""}>{stale ? "Cache kedaluwarsa" : sourceLabel(zone.weather_source)}</dd></div>
          <div><dt>Diperbarui</dt><dd>{zone.weather_observed_at ? relativeTime(zone.weather_observed_at).toLowerCase() : "Baru saja"}</dd></div>
          <div><dt>Prakiraan</dt><dd>3 jam · {formatTime(zone.weather_expires_at)}</dd></div>
          <div><dt>Kode ADM4</dt><dd>{zone.adm4_code}</dd></div>
        </dl>
      </section>}

      <CleanupQueue reports={reports} zones={zone ? [zone] : zones} onOpenReport={onOpenReport} zoneScoped={Boolean(zone)} />
    </aside>
  );
}

interface CleanupQueueProps {
  reports: Report[];
  zones: ZoneSnapshot[];
  onOpenReport: (report: Report) => void;
  zoneScoped?: boolean;
}

function CleanupQueue({ reports, zones, onOpenReport, zoneScoped = false }: CleanupQueueProps) {
  const zoneById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones]);
  const queue = useMemo(() => reports
    .filter((report) => {
      if ((report.status !== "aktif" && report.status !== "ditangani") || !report.ai_verified || report.verification_status !== "verified") {
        return false;
      }
      if (!zoneScoped) return true;
      return zones.some((zone) => distanceMeters(zone, report) <= effectiveZoneRadius(zone));
    })
    .sort((a, b) => {
      const riskA = a.zone_id ? zoneById.get(a.zone_id)?.risk_score ?? 0 : 0;
      const riskB = b.zone_id ? zoneById.get(b.zone_id)?.risk_score ?? 0 : 0;
      const weightA = reportRiskWeight(a);
      const weightB = reportRiskWeight(b);
      return riskB - riskA || weightB - weightA || Date.parse(a.created_at) - Date.parse(b.created_at);
    }), [reports, zoneById, zones, zoneScoped]);

  return (
    <section className={styles.cleanupPanel} aria-labelledby="cleanup-title">
      <div className={styles.railSectionHeader}><div><p className={styles.eyebrow}>Operasi lapangan</p><h2 id="cleanup-title">Prioritas penanganan</h2></div><span className={styles.sectionCount}>{queue.length}</span></div>
      <p className={styles.railSectionIntro}>{zoneScoped ? "Laporan aktif terverifikasi di zona terpilih." : "Laporan aktif terverifikasi untuk ditangani."}</p>
      <div className={styles.cleanupList}>
        {queue.length > 0 ? queue.slice(0, 5).map((report, index) => {
          const reportZone = report.zone_id ? zoneById.get(report.zone_id) : undefined;
          return (
            <button type="button" key={report.id} className={styles.cleanupItem} onClick={() => onOpenReport(report)}>
              <span className={styles.queueNumber}>{String(index + 1).padStart(2, "0")}</span>
              <span><strong>{issueLabel(report.issue_type)}</strong><span>{reportZone?.name ?? "Lokasi terlapor"} · {report.severity === "parah" ? "Parah" : report.severity === "sedang" ? "Sedang" : "Ringan"} · bobot +{report.issue_type === "genangan" || report.severity === "parah" ? 3 : severityWeight[report.severity ?? "ringan"]}</span></span>
              <ArrowRight size={19} aria-hidden="true" />
            </button>
          );
        }) : <div className={styles.emptyQueue}><CheckCircle2 size={28} aria-hidden="true" /><h3>Antrean zona bersih</h3><p>Tidak ada laporan aktif terverifikasi yang perlu ditangani di sini.</p></div>}
      </div>
      <p className={styles.queueFormula}>Urutan berdasarkan risiko zona, bobot laporan, lalu waktu masuk. Genangan atau parah +3 · Sedang +2 · Ringan +1.</p>
    </section>
  );
}
