/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Download, FileCheck2, ImageOff, LoaderCircle, Search, ShieldCheck, ShieldQuestion } from "lucide-react";
import type { Report, ZoneSnapshot } from "@/types/deras";
import { downloadTextFile, reportsToCsv, reportsToGeoJson } from "./export-data";
import { issueLabel, readApiError, relativeTime } from "./formatters";
import styles from "./radar.module.css";

type FeedFilter = "aktif" | "ditangani" | "selesai" | "semua" | "tinjauan";

const PAGE_SIZE = 12;

interface ReportFeedProps {
  reports: Report[];
  zones: ZoneSnapshot[];
  officerAuthenticated: boolean;
  reviewRefreshKey?: number;
  onAuthRequired: () => void;
  onOpenReport: (report: Report) => void;
}

export default function ReportFeed({ reports, zones, officerAuthenticated, reviewRefreshKey = 0, onAuthRequired, onOpenReport }: ReportFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>("aktif");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [reviewReports, setReviewReports] = useState<Report[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const reviewAbortRef = useRef<AbortController | null>(null);
  const zoneById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones]);
  const verified = useMemo(() => reports.filter((report) => report.ai_verified && report.verification_status === "verified"), [reports]);

  const loadReviewQueue = useCallback(async (promptLoginOn401: boolean) => {
    reviewAbortRef.current?.abort();
    const controller = new AbortController();
    reviewAbortRef.current = controller;
    setReviewLoading(true);
    setReviewError(null);
    try {
      const response = await fetch("/api/reports/review", { cache: "no-store", signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        setReviewReports([]);
        setReviewError("Masuk sebagai petugas untuk meninjau antrean laporan.");
        if (promptLoginOn401) onAuthRequired();
        return;
      }
      if (!response.ok) throw new Error(await readApiError(response));
      setReviewReports((await response.json()) as Report[]);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setReviewError(reason instanceof Error ? reason.message : "Gagal memuat antrean tinjauan.");
    } finally {
      if (!controller.signal.aborted) setReviewLoading(false);
    }
  }, [onAuthRequired]);

  useEffect(() => {
    if (!officerAuthenticated) {
      const timer = window.setTimeout(() => {
        setReviewReports([]);
        if (filter === "tinjauan") setReviewError("Masuk sebagai petugas untuk meninjau antrean laporan.");
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (filter !== "tinjauan") return;
    const timer = window.setTimeout(() => void loadReviewQueue(false), 0);
    return () => {
      window.clearTimeout(timer);
      reviewAbortRef.current?.abort();
    };
  }, [filter, officerAuthenticated, reviewRefreshKey, loadReviewQueue]);

  const sourceList = filter === "tinjauan" ? reviewReports : verified;

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return sourceList
      .filter((report) => filter === "semua" || filter === "tinjauan" || report.status === filter)
      .filter((report) => {
        if (!normalized) return true;
        const zone = report.zone_id ? zoneById.get(report.zone_id) : undefined;
        return [report.description, report.ai_summary, report.reporter_name, zone?.name, zone?.district, issueLabel(report.issue_type)]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(normalized));
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }, [filter, query, sourceList, zoneById]);

  const displayed = visible.slice(0, visibleCount);

  return (
    <section className={styles.feedPanel} aria-labelledby="report-feed-title">
      <div className={styles.sectionHeader}>
        <div>
          <div className={styles.sectionTitle}>
            <FileCheck2 size={22} aria-hidden="true" />
            <h2 id="report-feed-title">Laporan warga</h2>
            <span className={styles.sectionCount}>{filter === "tinjauan" ? reviewReports.length : verified.length}</span>
          </div>
          <p>Dokumentasi warga yang lolos verifikasi AI, penapisan lokal, atau menunggu tinjauan petugas.</p>
        </div>
        <div className={styles.feedToolbar}>
          <label className={styles.searchBox}>
            <Search size={20} aria-hidden="true" />
            <span className={styles.srOnly}>Cari laporan atau wilayah</span>
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Cari laporan atau wilayah"
            />
            {query && <button type="button" onClick={() => { setQuery(""); setVisibleCount(PAGE_SIZE); }} aria-label="Hapus pencarian">Hapus</button>}
          </label>
          <div className={styles.exportGroup} role="group" aria-label="Ekspor laporan">
            <button
              type="button"
              className={styles.exportBtn}
              disabled={visible.length === 0}
              onClick={() => downloadTextFile("deras-laporan.csv", reportsToCsv(visible, zones), "text/csv;charset=utf-8")}
            >
              <Download size={14} aria-hidden="true" /> CSV
            </button>
            <button
              type="button"
              className={styles.exportBtn}
              disabled={visible.length === 0}
              onClick={() => downloadTextFile("deras-laporan.geojson", reportsToGeoJson(visible, zones), "application/geo+json;charset=utf-8")}
            >
              <Download size={14} aria-hidden="true" /> GeoJSON
            </button>
          </div>
        </div>
      </div>
      <div className={styles.feedFilters} role="group" aria-label="Filter status laporan">
        {(["aktif", "ditangani", "selesai", "semua", "tinjauan"] as FeedFilter[]).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filter === status}
            className={filter === status ? styles.filterActive : ""}
            onClick={() => {
              setFilter(status);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            {status === "semua" ? "Semua" : status === "tinjauan" ? "Perlu tinjauan" : status.charAt(0).toUpperCase() + status.slice(1)}
            {status !== "tinjauan" && (
              <span>{status === "semua" ? verified.length : verified.filter((report) => report.status === status).length}</span>
            )}
            {status === "tinjauan" && reviewReports.length > 0 && <span>{reviewReports.length}</span>}
          </button>
        ))}
      </div>

      {filter === "tinjauan" && reviewLoading ? (
        <div className={styles.emptyFeed} role="status">
          <LoaderCircle size={26} className="animate-spin" aria-hidden="true" />
          <p>Memuat antrean tinjauan petugas...</p>
        </div>
      ) : filter === "tinjauan" && reviewError ? (
        <div className={styles.emptyFeed} role="alert">
          <ShieldQuestion size={30} aria-hidden="true" />
          <h3>Antrean tinjauan terkunci</h3>
          <p>{reviewError}</p>
          <button type="button" onClick={onAuthRequired}>Masuk Petugas</button>
        </div>
      ) : displayed.length > 0 ? (
        <>
          <div className={styles.reportGrid}>
            {displayed.map((report) => {
              const zone = report.zone_id ? zoneById.get(report.zone_id) : undefined;
              const isReview = report.verification_status === "review_required";
              return (
                <button key={report.id} type="button" className={styles.reportCard} onClick={() => onOpenReport(report)}>
                  <div className={styles.reportThumbnailWrap}>
                    <img src={report.image_url} alt={`Dokumentasi ${issueLabel(report.issue_type).toLowerCase()}`} loading="lazy" className={styles.reportThumbnail} />
                    <span className={`${styles.severityLabel} ${styles[`severity_${report.severity ?? "ringan"}`]}`}>{isReview ? "tinjauan" : report.severity ?? "belum dinilai"}</span>
                  </div>
                  <div className={styles.reportCardBody}>
                    <p className={styles.reportLocation}>{zone?.name ?? "Titik terlapor"}<time dateTime={report.created_at}>{relativeTime(report.created_at)}</time></p>
                    <h3>{issueLabel(report.issue_type)}</h3>
                    <p className={styles.reportDescription}>{report.ai_summary ?? report.description}</p>
                    <div className={styles.reportCardFooter}>
                      <span>
                        <ShieldCheck size={18} aria-hidden="true" />
                        {isReview ? "Menunggu tinjauan" : `${report.verification_mode === "gemini" ? "AI" : "Lokal"} ${report.ai_confidence !== null ? `${Math.round(report.ai_confidence * 100)}% yakin` : report.verification_mode === "gemini" ? "terverifikasi" : "ditapis"}`}
                      </span>
                      <span>Lihat detail<ArrowRight size={18} aria-hidden="true" /></span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          {visible.length > visibleCount && (
            <div className={styles.paginationRow}>
              <button type="button" className={styles.loadMoreBtn} onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
                Tampilkan lebih banyak ({visible.length - visibleCount} tersisa)
              </button>
            </div>
          )}
        </>
      ) : (
        <div className={styles.emptyFeed}>
          {query ? <Search size={32} aria-hidden="true" /> : <ImageOff size={32} aria-hidden="true" />}
          <h3>{query ? "Tidak ada laporan yang cocok" : "Belum ada laporan pada status ini"}</h3>
          <p>{query ? "Coba kata kunci atau filter status yang berbeda." : filter === "tinjauan" ? "Tidak ada laporan yang menunggu tinjauan manual saat ini." : "Laporan terverifikasi akan muncul otomatis di sini."}</p>
          {(query || filter !== "aktif") && <button type="button" onClick={() => { setQuery(""); setFilter("aktif"); }}>Tampilkan laporan aktif</button>}
        </div>
      )}
    </section>
  );
}
