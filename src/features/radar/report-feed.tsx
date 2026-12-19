/* eslint-disable @next/next/no-img-element */
"use client";

import { useMemo, useState } from "react";
import { ArrowRight, FileCheck2, ImageOff, Search, ShieldCheck } from "lucide-react";
import type { Report, ZoneSnapshot } from "@/types/deras";
import { issueLabel, relativeTime } from "./formatters";
import styles from "./radar.module.css";

type FeedFilter = "aktif" | "ditangani" | "selesai" | "semua";

interface ReportFeedProps {
  reports: Report[];
  zones: ZoneSnapshot[];
  onOpenReport: (report: Report) => void;
}

export default function ReportFeed({ reports, zones, onOpenReport }: ReportFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>("aktif");
  const [query, setQuery] = useState("");
  const zoneById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones]);
  const verified = useMemo(() => reports.filter((report) => report.ai_verified && report.verification_status === "verified"), [reports]);
  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return verified
      .filter((report) => filter === "semua" || report.status === filter)
      .filter((report) => {
        if (!normalized) return true;
        const zone = report.zone_id ? zoneById.get(report.zone_id) : undefined;
        return [report.description, report.ai_summary, report.reporter_name, zone?.name, zone?.district, issueLabel(report.issue_type)]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(normalized));
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }, [filter, query, verified, zoneById]);

  return (
    <section className={styles.feedPanel} aria-labelledby="report-feed-title">
      <div className={styles.sectionHeader}>
        <div><div className={styles.sectionTitle}><FileCheck2 size={22} aria-hidden="true" /><h2 id="report-feed-title">Laporan terverifikasi</h2><span className={styles.sectionCount}>{verified.length}</span></div><p>Dokumentasi warga yang telah lolos validasi AI.</p></div>
        <label className={styles.searchBox}><Search size={20} aria-hidden="true" /><span className={styles.srOnly}>Cari laporan atau wilayah</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari laporan atau wilayah" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Hapus pencarian">Hapus</button>}</label>
      </div>
      <div className={styles.feedFilters} aria-label="Filter status laporan">
        {(["aktif", "ditangani", "selesai", "semua"] as FeedFilter[]).map((status) => (
          <button key={status} type="button" aria-pressed={filter === status} className={filter === status ? styles.filterActive : ""} onClick={() => setFilter(status)}>
            {status === "semua" ? "Semua" : status.charAt(0).toUpperCase() + status.slice(1)}
            <span>{status === "semua" ? verified.length : verified.filter((report) => report.status === status).length}</span>
          </button>
        ))}
      </div>
      {visible.length > 0 ? (
        <div className={styles.reportGrid}>
          {visible.map((report) => {
            const zone = report.zone_id ? zoneById.get(report.zone_id) : undefined;
            return (
              <button key={report.id} type="button" className={styles.reportCard} onClick={() => onOpenReport(report)}>
                <div className={styles.reportThumbnailWrap}><img src={report.image_url} alt={`Dokumentasi ${issueLabel(report.issue_type).toLowerCase()}`} loading="lazy" className={styles.reportThumbnail} /><span className={`${styles.severityLabel} ${styles[`severity_${report.severity ?? "ringan"}`]}`}>{report.severity ?? "belum dinilai"}</span></div>
                <div className={styles.reportCardBody}>
                  <p className={styles.reportLocation}>{zone?.name ?? "Titik terlapor"}<time dateTime={report.created_at}>{relativeTime(report.created_at)}</time></p>
                  <h3>{issueLabel(report.issue_type)}</h3>
                  <p className={styles.reportDescription}>{report.ai_summary ?? report.description}</p>
                  <div className={styles.reportCardFooter}><span><ShieldCheck size={18} aria-hidden="true" />AI {report.ai_confidence !== null ? `${Math.round(report.ai_confidence * 100)}% yakin` : "terverifikasi"}</span><span>Lihat detail<ArrowRight size={18} aria-hidden="true" /></span></div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={styles.emptyFeed}>
          {query ? <Search size={32} aria-hidden="true" /> : <ImageOff size={32} aria-hidden="true" />}
          <h3>{query ? "Tidak ada laporan yang cocok" : "Belum ada laporan pada status ini"}</h3>
          <p>{query ? "Coba kata kunci atau filter status yang berbeda." : "Laporan terverifikasi akan muncul otomatis di sini."}</p>
          {(query || filter !== "aktif") && <button type="button" onClick={() => { setQuery(""); setFilter("aktif"); }}>Tampilkan laporan aktif</button>}
        </div>
      )}
    </section>
  );
}
