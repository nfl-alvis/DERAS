"use client";

import { useMemo } from "react";
import { ArrowUpRight, CheckCircle2, ChevronRight, CloudLightning, CloudRain, Droplets, MapPinned, ShieldAlert, Sparkles, Trash2, Wind } from "lucide-react";
import { RISK_COLORS, type Report, type ZoneSnapshot } from "@/types/deras";
import { formatTime, issueLabel, relativeTime, sourceLabel } from "./formatters";
import styles from "./radar.module.css";

const severityWeight = { parah: 3, sedang: 2, ringan: 1 } as const;

interface ZoneSidebarProps {
  zones: ZoneSnapshot[];
  selectedZoneId: string | null;
  referenceTime: string;
  onSelectZone: (id: string) => void;
}

export function ZoneSidebar({ zones, selectedZoneId, referenceTime, onSelectZone }: ZoneSidebarProps) {
  const ordered = [...zones].sort((a, b) => b.risk_score - a.risk_score || b.report_weight - a.report_weight || a.name.localeCompare(b.name));
  const selected = zones.find((zone) => zone.id === selectedZoneId) ?? ordered[0];
  const stale = selected?.weather_expires_at ? Date.parse(selected.weather_expires_at) < Date.parse(referenceTime) : false;

  return (
    <aside className={styles.zoneSidebar} aria-label="Cuaca dan status wilayah">
      <section className={styles.weatherCard} aria-labelledby="weather-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="weather-title" className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.13em] text-slate-300"><CloudRain size={15} className="text-cyan-300" aria-hidden="true" /> Cuaca Mikro BMKG</h2>
          <span className={selected?.is_simulated ? styles.demoPill : styles.livePill}>{selected?.is_simulated ? "SIMULASI" : "LIVE"}</span>
        </div>
        {selected ? (
          <>
            <div className="mt-5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs text-slate-500">{selected.district}</p>
                <h3 className="mt-0.5 truncate text-lg font-bold text-white">{selected.name}</h3>
              </div>
              {selected.effective_rain_score >= 4 ? <CloudLightning size={34} className="shrink-0 text-cyan-300" aria-hidden="true" /> : <CloudRain size={34} className="shrink-0 text-slate-400" aria-hidden="true" />}
            </div>
            <p className="mt-4 text-2xl font-semibold capitalize tracking-tight text-white">{selected.effective_weather_condition}</p>
            <div className={styles.rainScale} aria-label={`Skor hujan ${selected.effective_rain_score} dari 5`}>
              {[1, 2, 3, 4, 5].map((score) => <i key={score} className={score <= selected.effective_rain_score ? styles.rainScaleActive : ""} />)}
              <span>Hujan {selected.effective_rain_score}/5</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className={styles.weatherStat}><Droplets size={14} aria-hidden="true" /><span>Bobot laporan</span><strong>+{selected.report_weight}</strong></div>
              <div className={styles.weatherStat}><ShieldAlert size={14} aria-hidden="true" /><span>Skor risiko</span><strong>{selected.risk_score}</strong></div>
            </div>
            {selected.is_simulated && <div className={styles.observedWeather}><Wind size={14} aria-hidden="true" /><span>Aktual: {selected.observed_weather_condition} · {selected.observed_rain_score}/5</span></div>}
            <div className={styles.weatherFreshness}>
              <span className={stale ? "text-amber-300" : "text-emerald-300"}><i />{stale ? "Cache kedaluwarsa" : sourceLabel(selected.weather_source)}</span>
              <span>Diperbarui {selected.weather_observed_at ? relativeTime(selected.weather_observed_at).toLowerCase() : "baru saja"}</span>
            </div>
            <p className="mt-2 text-[10px] text-slate-600">Prakiraan 3 jam · ADM4 {selected.adm4_code} · {formatTime(selected.weather_expires_at)}</p>
          </>
        ) : <EmptyZones />}
      </section>
      <section className={styles.zoneListSection} aria-labelledby="zone-list-title">
        <div className="flex items-center justify-between px-4 pb-3">
          <h2 id="zone-list-title" className="text-xs font-bold uppercase tracking-[0.13em] text-slate-400">Status Wilayah</h2>
          <span className="text-[10px] text-slate-500">{zones.length} zona</span>
        </div>
        <div className={styles.zoneList}>
          {ordered.map((zone) => (
            <button key={zone.id} type="button" className={`${styles.zoneRow} ${selectedZoneId === zone.id ? styles.zoneRowSelected : ""}`} onClick={() => onSelectZone(zone.id)} aria-pressed={selectedZoneId === zone.id}>
              <span className={styles.zoneRiskDot} style={{ backgroundColor: RISK_COLORS[zone.status], boxShadow: `0 0 12px ${RISK_COLORS[zone.status]}55` }} />
              <span className="min-w-0 flex-1 text-left">
                <strong>{zone.name}</strong>
                <span>{zone.district} · {zone.effective_weather_condition}</span>
              </span>
              <span className="text-right">
                <b style={{ color: RISK_COLORS[zone.status] }}>{zone.risk_score}</b>
                <small>{zone.status}</small>
              </span>
              <ChevronRight size={14} className="shrink-0 text-slate-600" aria-hidden="true" />
            </button>
          ))}
          {zones.length === 0 && <EmptyZones />}
        </div>
      </section>
    </aside>
  );
}

function EmptyZones() {
  return <div className={styles.smallEmpty}><MapPinned size={24} aria-hidden="true" /><p>Belum ada zona untuk dipantau.</p></div>;
}

interface CleanupQueueProps {
  reports: Report[];
  zones: ZoneSnapshot[];
  onOpenReport: (report: Report) => void;
}

export function CleanupQueue({ reports, zones, onOpenReport }: CleanupQueueProps) {
  const zoneById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones]);
  const queue = useMemo(() => reports
    .filter((report) => report.status === "aktif" && report.ai_verified && report.verification_status === "verified")
    .sort((a, b) => {
      const riskA = a.zone_id ? zoneById.get(a.zone_id)?.risk_score ?? 0 : 0;
      const riskB = b.zone_id ? zoneById.get(b.zone_id)?.risk_score ?? 0 : 0;
      const weightA = severityWeight[a.severity ?? "ringan"];
      const weightB = severityWeight[b.severity ?? "ringan"];
      return riskB - riskA || weightB - weightA || Date.parse(a.created_at) - Date.parse(b.created_at);
    }), [reports, zoneById]);

  return (
    <aside className={styles.cleanupPanel} aria-labelledby="cleanup-title">
      <div className="border-b border-slate-800/90 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-amber-400/10 p-2 text-amber-300"><Trash2 size={17} aria-hidden="true" /></span>
            <div><h2 id="cleanup-title" className="font-bold text-white">Prioritas Penanganan</h2><p className="mt-0.5 text-[11px] text-slate-500">Risiko zona, lalu bobot laporan</p></div>
          </div>
          <span className={styles.countBadge}>{queue.length}</span>
        </div>
      </div>
      <div className={styles.cleanupList}>
        {queue.length > 0 ? queue.slice(0, 15).map((report, index) => {
          const zone = report.zone_id ? zoneById.get(report.zone_id) : undefined;
          return (
            <button type="button" key={report.id} className={styles.cleanupCard} onClick={() => onOpenReport(report)}>
              <span className={styles.queueNumber}>{String(index + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-2">
                  <strong className="truncate text-xs text-slate-100">{zone?.name ?? "Lokasi terlapor"}</strong>
                  {zone && <i className={styles.queueRisk} style={{ color: RISK_COLORS[zone.status] }}>R{zone.risk_score}</i>}
                </span>
                <span className="mt-1 block truncate text-[11px] text-slate-400">{issueLabel(report.issue_type)}</span>
                <span className="mt-2 flex flex-wrap items-center gap-2">
                  <i className={`${styles.statusPill} ${styles[`severity_${report.severity ?? "ringan"}`]}`}>{report.severity ?? "belum dinilai"}</i>
                  <i className={styles.weightPill}>Bobot +{severityWeight[report.severity ?? "ringan"]}</i>
                  <i className="flex items-center gap-1 text-[10px] not-italic text-slate-500"><Sparkles size={10} aria-hidden="true" /> AI</i>
                </span>
              </span>
              <ArrowUpRight size={15} className="mt-1 shrink-0 text-slate-600" aria-hidden="true" />
            </button>
          );
        }) : (
          <div className={styles.emptyQueue}><CheckCircle2 size={28} aria-hidden="true" /><h3>Antrean bersih</h3><p>Tidak ada laporan aktif yang memerlukan penanganan.</p></div>
        )}
      </div>
      <div className={styles.queueFormula}><span>Skor = hujan BMKG + bobot laporan 1 km</span><span>Parah +3 · Sedang +2 · Ringan +1</span></div>
    </aside>
  );
}
