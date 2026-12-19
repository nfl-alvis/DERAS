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
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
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
      <div ref={dialogRef} className={styles.reportDialog} role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" aria-describedby="report-dialog-description">
        <header className={styles.dialogHeader}>
          <div><p className={styles.eyebrow}>{zone?.name ?? "Lokasi laporan warga"}</p><h2 id="report-dialog-title">{issueLabel(report.issue_type)}</h2></div>
          <button ref={closeRef} type="button" className={styles.dialogClose} onClick={onClose} aria-label="Tutup detail laporan"><X size={22} aria-hidden="true" /></button>
        </header>
        <div className={styles.dialogLayout}>
          <div className={styles.dialogMedia}>
            <img src={report.image_url} alt={`Dokumentasi ${issueLabel(report.issue_type).toLowerCase()} dari ${report.reporter_name}`} className={styles.dialogImage} />
            <div className={styles.dialogMediaMeta}><span><ShieldCheck size={18} aria-hidden="true" />Terverifikasi AI</span><p>Tingkat keparahan: <strong>{report.severity ?? "belum dinilai"}</strong></p><p>Status laporan: <strong>{report.status.replaceAll("_", " ")}</strong></p>{report.is_demo && <p>Data demo</p>}</div>
          </div>
          <div className={styles.dialogContent}>
            <section className={styles.aiSummary} aria-labelledby="analysis-title">
              <div className={styles.analysisTitle}><h3 id="analysis-title"><Sparkles size={19} aria-hidden="true" />Analisis Gemini</h3>{report.ai_confidence !== null && <strong>{Math.round(report.ai_confidence * 100)}% yakin</strong>}</div>
              <p>{report.ai_summary ?? report.description}</p>
              {report.ai_confidence !== null && <div className={styles.confidenceTrack} role="meter" aria-label="Tingkat keyakinan AI" aria-valuenow={Math.round(report.ai_confidence * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.min(100, Math.max(0, report.ai_confidence * 100))}%` }} /></div>}
              <p className={styles.analysisSource}><Bot size={18} aria-hidden="true" />{report.ai_model || "AI multimodal"} · {sourceLabel(report.verification_mode ?? "local-fallback")}</p>
            </section>
            {report.recommended_action && <section className={styles.recommendation}><h3><Wrench size={20} aria-hidden="true" />Rekomendasi penanganan</h3><p>{report.recommended_action}</p></section>}
            <section aria-labelledby="reporter-description-title"><h3 id="reporter-description-title">Keterangan pelapor</h3><p id="report-dialog-description">{report.description}</p></section>
            <dl className={styles.reportFacts}>
              <div><dt><UserRound size={18} aria-hidden="true" />Pelapor</dt><dd>{report.reporter_name || "Warga anonim"}</dd></div>
              <div><dt><Clock3 size={18} aria-hidden="true" />Dilaporkan</dt><dd>{formatDateTime(report.created_at)}</dd></div>
              <div><dt><MapPin size={18} aria-hidden="true" />Koordinat</dt><dd className="tabular-nums">{report.lat.toFixed(5)}, {report.lng.toFixed(5)}</dd></div>
              <div><dt><CheckCircle2 size={18} aria-hidden="true" />Risiko zona</dt><dd>{zone ? `${zone.status} · ${zone.risk_score}` : "Di luar zona"}</dd></div>
            </dl>
            <p className={styles.verificationNote}>Verifikasi AI membantu memprioritaskan laporan. Kondisi lapangan tetap perlu dikonfirmasi petugas sebelum tindakan berisiko dilakukan.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
