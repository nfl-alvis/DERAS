"use client";

import { useMemo } from "react";
import { ArrowRight, CheckCircle2, ChevronRight, CloudLightning, CloudRain, Droplets, MapPinned, Navigation, ShieldAlert } from "lucide-react";
import { RISK_COLORS, type Report, type ZoneSnapshot } from "@/types/deras";
import { reportRiskWeight } from "@/lib/risk";
import { formatTime, issueLabel, relativeTime, sourceLabel } from "./formatters";
import styles from "./radar.module.css";

const severityWeight = { parah: 3, sedang: 2, ringan: 1 } as const;

interface CurrentZoneRailProps {
  zone?: ZoneSnapshot;
  zones: ZoneSnapshot[];
  reports: Report[];
  selectedZoneId: string | null;
  referenceTime: string;
  onSelectZone: (id: string) => void;
  onOpenReport: (report: Report) => void;
}

export function CurrentZoneRail({ zone, zones, reports, selectedZoneId, referenceTime, onSelectZone, onOpenReport }: CurrentZoneRailProps) {
  const ordered = [...zones].sort((a, b) => b.risk_score - a.risk_score || a.name.localeCompare(b.name));
  const selectedIndex = ordered.findIndex((item) => item.id === selectedZoneId);
  const stale = zone?.weather_expires_at ? Date.parse(zone.weather_expires_at) < Date.parse(referenceTime) : false;

  return (
    <aside className={styles.zoneRail} aria-label="Detail zona dan operasi saat ini">
      {zone ? (
        <section className={styles.zoneOverview} aria-labelledby="selected-zone-title">
          <p className={styles.eyebrow}>Zona terpilih</p>
          <div className={styles.zoneNameRow}><div><h2 id="selected-zone-title">{zone.name}</h2><p>{zone.district}{zone.city ? `, ${zone.city}` : ""}</p></div><Navigation size={22} aria-hidden="true" /></div>
          <div className={styles.zoneRiskSummary} style={{ "--zone-color": RISK_COLORS[zone.status] } as React.CSSProperties}>
            <span className={styles.riskStatusLabel}><i />{zone.status === "siaga" ? "Siaga banjir" : zone.status}</span>
            <div><strong>{zone.risk_score}</strong><span>Skor risiko<br />saat ini</span></div>
            <div className={styles.riskTrack} aria-label={`Skor risiko ${zone.risk_score}, status ${zone.status}`}><i style={{ width: `${Math.min(zone.risk_score * 10, 100)}%` }} /></div>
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
        <div className={styles.sectionTitle}><CloudRain size={20} aria-hidden="true" /><h2 id="weather-title">Cuaca mikro BMKG</h2>{zone.is_simulated ? <CloudLightning size={22} aria-hidden="true" /> : null}</div>
        <p className={styles.weatherCondition}>{zone.effective_weather_condition}</p>
        <div className={styles.weatherReadings}>
          <div><Droplets size={19} aria-hidden="true" /><span>Skor hujan</span><strong>{zone.effective_rain_score}<small> / 5</small></strong></div>
          <div><ShieldAlert size={19} aria-hidden="true" /><span>Bobot laporan</span><strong>+{zone.report_weight}</strong></div>
        </div>
        <p className={styles.weatherEquation}><span>Skor hujan {zone.effective_rain_score}</span><span aria-hidden="true">+</span><span>Bobot laporan {zone.report_weight}</span><span aria-hidden="true">=</span><strong>Risiko {zone.risk_score}</strong></p>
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
    .filter((report) => report.status === "aktif" && report.ai_verified && report.verification_status === "verified" && (!zoneScoped || (report.zone_id && zoneById.has(report.zone_id))))
    .sort((a, b) => {
      const riskA = a.zone_id ? zoneById.get(a.zone_id)?.risk_score ?? 0 : 0;
      const riskB = b.zone_id ? zoneById.get(b.zone_id)?.risk_score ?? 0 : 0;
      const weightA = reportRiskWeight(a);
      const weightB = reportRiskWeight(b);
      return riskB - riskA || weightB - weightA || Date.parse(a.created_at) - Date.parse(b.created_at);
    }), [reports, zoneById, zoneScoped]);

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
