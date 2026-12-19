/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef } from "react";
import { Bot, CheckCircle2, Clock3, MapPin, ShieldCheck, Sparkles, UserRound, Wrench, X } from "lucide-react";
import type { Report, ZoneSnapshot } from "@/types/deras";
import { formatDateTime, issueLabel, sourceLabel } from "./formatters";
import styles from "./radar.module.css";

interface ReportDetailProps {
  report: Report;
  zone?: ZoneSnapshot;
  onClose: () => void;
}

export default function ReportDetail({ report, zone, onClose }: ReportDetailProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  return (
    <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} className={styles.reportDialog} role="dialog" aria-modal="true" aria-labelledby="report-dialog-title">
        <div className={styles.dialogImageWrap}>
          <img src={report.image_url} alt={`Dokumentasi ${issueLabel(report.issue_type).toLowerCase()} dari ${report.reporter_name}`} className={styles.dialogImage} />
          <div className={styles.dialogImageShade} />
          <span className={styles.dialogVerified}><ShieldCheck size={15} aria-hidden="true" /> Terverifikasi AI</span>
          <button ref={closeRef} type="button" className={styles.dialogClose} onClick={onClose} aria-label="Tutup detail laporan"><X size={20} /></button>
          <div className={styles.dialogImageCaption}>
            <p>{zone?.name ?? "Lokasi laporan warga"}</p>
            <h2 id="report-dialog-title">{issueLabel(report.issue_type)}</h2>
          </div>
        </div>
        <div className={styles.dialogContent}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${styles.statusPill} ${styles[`severity_${report.severity ?? "ringan"}`]}`}>{report.severity?.toUpperCase() ?? "BELUM DINILAI"}</span>
            <span className={styles.neutralPill}>{report.status.replaceAll("_", " ").toUpperCase()}</span>
            {report.is_demo && <span className={styles.demoPill}>DATA DEMO</span>}
          </div>
          <div className={styles.aiSummaryCard}>
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-cyan-300"><Sparkles size={15} aria-hidden="true" /> Analisis Gemini</span>
              {report.ai_confidence !== null && <span className="text-xs font-bold text-white tabular-nums">{Math.round(report.ai_confidence * 100)}% yakin</span>}
            </div>
            <p className="text-sm leading-6 text-slate-200">{report.ai_summary ?? report.description}</p>
            {report.ai_confidence !== null && <div className={styles.confidenceTrack} aria-label={`Tingkat keyakinan AI ${Math.round(report.ai_confidence * 100)} persen`}><span style={{ width: `${Math.min(100, Math.max(0, report.ai_confidence * 100))}%` }} /></div>}
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500"><Bot size={13} aria-hidden="true" /> {report.ai_model || "AI multimodal"} · {sourceLabel(report.verification_mode ?? "local-fallback")}</p>
          </div>
          {report.recommended_action && (
            <section className={styles.recommendationCard}>
              <h3><Wrench size={17} aria-hidden="true" /> Rekomendasi penanganan</h3>
              <p>{report.recommended_action}</p>
            </section>
          )}
          <section>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Keterangan pelapor</h3>
            <p className="text-sm leading-6 text-slate-300">{report.description}</p>
          </section>
          <dl className={styles.reportFacts}>
            <div><dt><UserRound size={14} aria-hidden="true" /> Pelapor</dt><dd>{report.reporter_name || "Warga anonim"}</dd></div>
            <div><dt><Clock3 size={14} aria-hidden="true" /> Dilaporkan</dt><dd>{formatDateTime(report.created_at)}</dd></div>
            <div><dt><MapPin size={14} aria-hidden="true" /> Koordinat</dt><dd className="tabular-nums">{report.lat.toFixed(5)}, {report.lng.toFixed(5)}</dd></div>
            <div><dt><CheckCircle2 size={14} aria-hidden="true" /> Risiko zona</dt><dd className="capitalize">{zone ? `${zone.status} · ${zone.risk_score}` : "Di luar zona"}</dd></div>
          </dl>
          <p className="text-[11px] leading-5 text-slate-500">Verifikasi AI membantu memprioritaskan laporan. Kondisi lapangan tetap perlu dikonfirmasi petugas sebelum tindakan berisiko dilakukan.</p>
        </div>
      </div>
    </div>
  );
}
