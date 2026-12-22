/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, Clock3, ImagePlus, LoaderCircle, MapPin, ShieldCheck, Sparkles, Trash2, UserRound, Wrench, X } from "lucide-react";
import type { DashboardSnapshot, IssueType, ManagedReportStatus, ModerationAction, Report, Severity, UpdateReportStatusResponse, ZoneSnapshot } from "@/types/deras";
import { compressReportImage } from "@/features/lapor/image-compress";
import { formatDateTime, issueLabel, readApiError, sourceLabel } from "./formatters";
import styles from "./radar.module.css";

interface ReportDetailProps {
  report: Report;
  zone?: ZoneSnapshot;
  onClose: () => void;
  onAuthRequired?: () => void;
  onStatusUpdated?: (report: Report, snapshot: DashboardSnapshot) => void;
  onDeleted?: (deletedId: string, snapshot: DashboardSnapshot) => void;
}

const STATUS_OPTIONS: { value: ManagedReportStatus; label: string; hint: string }[] = [
  { value: "aktif", label: "Aktif", hint: "Dihitung dalam skor risiko" },
  { value: "ditangani", label: "Ditangani", hint: "Tim sedang menuju lokasi" },
  { value: "selesai", label: "Selesai", hint: "Dikeluarkan dari beban risiko" },
];

export default function ReportDetail({ report, zone, onClose, onAuthRequired, onStatusUpdated, onDeleted }: ReportDetailProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofCompressing, setProofCompressing] = useState(false);
  const [activeMedia, setActiveMedia] = useState<"before" | "after">("before");
  const proofInputRef = useRef<HTMLInputElement>(null);
  const proofThumbRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!proofFile) return;
    const img = proofThumbRef.current;
    if (!img) return;
    const url = URL.createObjectURL(proofFile);
    img.src = url;
    return () => {
      img.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [proofFile]);
  const [modIssue, setModIssue] = useState<Exclude<IssueType, "tidak_valid">>(
    report.issue_type === "tidak_valid" ? "drainase_tersumbat" : report.issue_type,
  );
  const [modSeverity, setModSeverity] = useState<Severity>(report.severity ?? "ringan");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const isGemini = report.verification_mode === "gemini";
  const isReview = report.verification_status === "review_required";

  const busyRef = useRef(false);
  useEffect(() => { busyRef.current = busyAction !== null; }, [busyAction]);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) onClose();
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

  const handleProofPick = async (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      if (proofInputRef.current) proofInputRef.current.value = "";
      setFeedback({ kind: "error", text: "Foto bukti harus JPEG, PNG, atau WebP." });
      return;
    }
    if (file.size === 0) {
      if (proofInputRef.current) proofInputRef.current.value = "";
      setFeedback({ kind: "error", text: "File foto bukti kosong." });
      return;
    }
    setProofCompressing(true);
    setFeedback(null);
    try {
      const processed = await compressReportImage(file);
      if (processed.file.size > 4 * 1024 * 1024) {
        if (proofInputRef.current) proofInputRef.current.value = "";
        setFeedback({ kind: "error", text: "Ukuran foto bukti masih melebihi 4 MB setelah kompresi." });
        return;
      }
      setProofFile(processed.file);
    } finally {
      setProofCompressing(false);
    }
  };

  const handleStatusChange = async (nextStatus: ManagedReportStatus) => {
    if (busyAction || proofCompressing || !report.ai_verified || report.verification_status !== "verified") return;
    if (report.status === nextStatus && !proofFile) return;
    setBusyAction(nextStatus);
    setFeedback(null);
    try {
      let response: Response;
      if (proofFile) {
        const formData = new FormData();
        formData.append("status", nextStatus);
        if (note.trim()) formData.append("note", note.trim());
        formData.append("resolution_image", proofFile, proofFile.name || "bukti-penanganan.jpg");
        response = await fetch(`/api/reports/${report.id}`, {
          method: "PATCH",
          headers: { Accept: "application/json" },
          body: formData,
        });
      } else {
        response = await fetch(`/api/reports/${report.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ status: nextStatus, ...(note.trim() ? { note: note.trim() } : {}) }),
        });
      }
      if (response.status === 401) {
        onAuthRequired?.();
        throw new Error(await readApiError(response));
      }
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as UpdateReportStatusResponse;
      if (!body.ok || !body.report || !body.snapshot) {
        throw new Error(body.message || "Status laporan gagal diperbarui.");
      }
      setNote("");
      setProofFile(null);
      if (proofInputRef.current) proofInputRef.current.value = "";
      if (body.report.resolution_image_url) setActiveMedia("after");
      setFeedback({ kind: "ok", text: body.message });
      onStatusUpdated?.(body.report, body.snapshot);
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal memperbarui status laporan." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleModeration = async (action: ModerationAction) => {
    if (busyAction) return;
    setBusyAction(action);
    setFeedback(null);
    try {
      const response = await fetch(`/api/reports/${report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          moderation: action,
          ...(action === "approve" ? { issue_type: modIssue, severity: modSeverity } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      });
      if (response.status === 401) {
        onAuthRequired?.();
        throw new Error(await readApiError(response));
      }
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as UpdateReportStatusResponse;
      setNote("");
      setFeedback({ kind: "ok", text: body.message });
      onStatusUpdated?.(body.report, body.snapshot);
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal memproses tinjauan laporan." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    if (busyAction) return;
    setBusyAction("delete");
    setFeedback(null);
    try {
      const response = await fetch(`/api/reports/${report.id}`, { method: "DELETE" });
      if (response.status === 401) {
        onAuthRequired?.();
        throw new Error(await readApiError(response));
      }
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as { deletedId: string; snapshot: DashboardSnapshot };
      onDeleted?.(body.deletedId, body.snapshot);
      onClose();
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal menghapus laporan." });
      setConfirmDelete(false);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !busyAction) onClose(); }}>
      <div ref={dialogRef} className={styles.reportDialog} role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" aria-describedby="report-dialog-description">
        <header className={styles.dialogHeader}>
          <div><p className={styles.eyebrow}>{zone?.name ?? "Lokasi laporan warga"}</p><h2 id="report-dialog-title">{issueLabel(report.issue_type)}</h2></div>
          <button ref={closeRef} type="button" className={styles.dialogClose} onClick={onClose} aria-label="Tutup detail laporan"><X size={22} aria-hidden="true" /></button>
        </header>
        <div className={styles.dialogLayout}>
          <div className={styles.dialogMedia}>
            {report.resolution_image_url && (
              <div className={styles.mediaTabs} role="tablist" aria-label="Perbandingan foto sebelum dan sesudah">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMedia === "before"}
                  className={activeMedia === "before" ? styles.mediaTabActive : styles.mediaTab}
                  onClick={() => setActiveMedia("before")}
                >
                  Sebelum
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMedia === "after"}
                  className={activeMedia === "after" ? styles.mediaTabActive : styles.mediaTab}
                  onClick={() => setActiveMedia("after")}
                >
                  Sesudah ditangani
                </button>
              </div>
            )}
            <img
              src={activeMedia === "after" && report.resolution_image_url ? report.resolution_image_url : report.image_url}
              alt={
                activeMedia === "after" && report.resolution_image_url
                  ? `Bukti sesudah penanganan ${issueLabel(report.issue_type).toLowerCase()}`
                  : `Dokumentasi ${issueLabel(report.issue_type).toLowerCase()} dari ${report.reporter_name}`
              }
              className={styles.dialogImage}
            />
            {report.resolution_image_url && report.resolution_note && activeMedia === "after" && (
              <p className={styles.resolutionCaption}>Catatan petugas: {report.resolution_note}</p>
            )}
            <div className={styles.dialogMediaMeta}>
              <span><ShieldCheck size={18} aria-hidden="true" />{isReview ? "Menunggu tinjauan petugas" : isGemini ? "Terverifikasi AI" : "Lolos penapisan lokal"}</span>
              <p>Tingkat keparahan: <strong>{report.severity ?? "belum dinilai"}</strong></p>
              <p>Status laporan: <strong>{report.status.replaceAll("_", " ")}</strong></p>
              {report.is_demo && <p>Data demo</p>}
            </div>
          </div>
          <div className={styles.dialogContent}>
            {isReview && onStatusUpdated && (
              <section className={styles.statusWorkflow} aria-labelledby="moderation-title">
                <h3 id="moderation-title">Moderasi petugas</h3>
                <p>Setujui laporan ini agar masuk ke skor risiko, atau tolak bila foto/deskripsi tidak relevan.</p>
                <div className={styles.zoneManagerForm} style={{ paddingInline: 0 }}>
                  <label>
                    <span>Jenis masalah</span>
                    <select className={styles.select} value={modIssue} onChange={(e) => setModIssue(e.target.value as Exclude<IssueType, "tidak_valid">)}>
                      <option value="drainase_tersumbat">Drainase tersumbat</option>
                      <option value="genangan">Genangan aktif</option>
                      <option value="sungai_meluap">Sungai meluap</option>
                    </select>
                  </label>
                  <label>
                    <span>Keparahan</span>
                    <select className={styles.select} value={modSeverity} onChange={(e) => setModSeverity(e.target.value as Severity)}>
                      <option value="ringan">Ringan (+1)</option>
                      <option value="sedang">Sedang (+2)</option>
                      <option value="parah">Parah (+3)</option>
                    </select>
                  </label>
                </div>
                <label className={styles.officerKeyField}>
                  <span>Catatan keputusan (opsional)</span>
                  <input type="text" value={note} maxLength={240} onChange={(e) => setNote(e.target.value)} placeholder="Alasan persetujuan atau penolakan" />
                </label>
                <div className={styles.authActions}>
                  <button type="button" className={styles.statusButtonActive} disabled={busyAction !== null} onClick={() => void handleModeration("approve")}>
                    {busyAction === "approve" && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
                    Setujui laporan
                  </button>
                  <button type="button" className={styles.dangerButton} disabled={busyAction !== null} onClick={() => void handleModeration("reject")}>
                    {busyAction === "reject" && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
                    Tolak laporan
                  </button>
                </div>
                {feedback && <p className={feedback.kind === "ok" ? styles.statusFeedbackOk : styles.statusFeedbackError} role={feedback.kind === "ok" ? "status" : "alert"}>{feedback.text}</p>}
                {onDeleted && (
                  <div className={styles.deleteRow}>
                    {confirmDelete ? (
                      <>
                        <span>Yakin hapus laporan ini secara permanen?</span>
                        <button type="button" className={styles.dangerButton} disabled={busyAction !== null} onClick={() => void handleDelete()}>
                          {busyAction === "delete" && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
                          Ya, hapus
                        </button>
                        <button type="button" className={styles.resetButton} onClick={() => setConfirmDelete(false)}>Batal</button>
                      </>
                    ) : (
                      <button type="button" className={styles.textDangerBtn} onClick={() => setConfirmDelete(true)}>
                        <Trash2 size={14} aria-hidden="true" /> Hapus laporan
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {!isReview && report.ai_verified && report.verification_status === "verified" && onStatusUpdated && (
              <section className={styles.statusWorkflow} aria-labelledby="status-workflow-title">
                <h3 id="status-workflow-title">Tindak lanjut petugas</h3>
                <p>Ubah status laporan untuk memperbarui antrean lapangan dan menghitung ulang skor risiko zona sesuai radius zona.</p>
                <label className={styles.officerKeyField}>
                  <span>Catatan penanganan (opsional)</span>
                  <input
                    type="text"
                    value={note}
                    maxLength={240}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Contoh: tim kelurahan sudah mengangkat sampah plastik"
                    disabled={busyAction !== null}
                  />
                </label>
                <div className={styles.proofPicker}>
                  <input
                    ref={proofInputRef}
                    type="file"
                    tabIndex={-1}
                    aria-label="Pilih foto bukti sesudah penanganan"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    className="sr-only"
                    onChange={(e) => void handleProofPick(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className={styles.proofBtn}
                    disabled={busyAction !== null || proofCompressing}
                    onClick={() => proofInputRef.current?.click()}
                  >
                    {proofCompressing ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={14} aria-hidden="true" />}
                    <span>{proofFile ? proofFile.name : "Lampirkan foto bukti sesudah (opsional)"}</span>
                  </button>
                  {proofFile && (
                    <button
                      type="button"
                      className={styles.proofClearBtn}
                      aria-label="Hapus lampiran foto bukti"
                      onClick={() => {
                        setProofFile(null);
                        if (proofInputRef.current) proofInputRef.current.value = "";
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                {proofFile && (
                  <div className={styles.proofPreviewRow}>
                    <img ref={proofThumbRef} alt="Pratinjau foto bukti sesudah penanganan" className={styles.proofThumb} />
                    <span>Siap diunggah bersama perubahan status ({Math.round(proofFile.size / 1024)} KB)</span>
                  </div>
                )}
                <div className={styles.statusButtons} role="group" aria-label="Ubah status penanganan laporan">
                  {STATUS_OPTIONS.map((option) => {
                    const active = report.status === option.value;
                    const loading = busyAction === option.value;
                    const disabled = busyAction !== null || proofCompressing || (active && !proofFile);
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        disabled={disabled}
                        className={active ? styles.statusButtonActive : styles.statusButton}
                        onClick={() => void handleStatusChange(option.value)}
                      >
                        {loading && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
                        <span>{active && proofFile ? `Simpan bukti (${option.label})` : option.label}</span>
                        <small>{option.hint}</small>
                      </button>
                    );
                  })}
                </div>
                {feedback && (
                  <p className={feedback.kind === "ok" ? styles.statusFeedbackOk : styles.statusFeedbackError} role={feedback.kind === "ok" ? "status" : "alert"}>
                    {feedback.text}
                  </p>
                )}
                {report.status_history && report.status_history.length > 0 && (
                  <div className={styles.auditList}>
                    <h4>Riwayat perubahan status</h4>
                    <ul>
                      {[...report.status_history].reverse().slice(0, 5).map((entry, idx) => (
                        <li key={`${entry.at}-${idx}`}>
                          <strong>{entry.status}</strong> · {entry.actor} · {formatDateTime(entry.at)}
                          {entry.note ? <span>{entry.note}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {onDeleted && (
                  <div className={styles.deleteRow}>
                    {confirmDelete ? (
                      <>
                        <span>Yakin hapus laporan ini secara permanen?</span>
                        <button type="button" className={styles.dangerButton} disabled={busyAction !== null} onClick={() => void handleDelete()}>
                          {busyAction === "delete" && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
                          Ya, hapus
                        </button>
                        <button type="button" className={styles.resetButton} onClick={() => setConfirmDelete(false)}>Batal</button>
                      </>
                    ) : (
                      <button type="button" className={styles.textDangerBtn} onClick={() => setConfirmDelete(true)}>
                        <Trash2 size={14} aria-hidden="true" /> Hapus laporan
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            <section className={styles.aiSummary} aria-labelledby="analysis-title">
              <div className={styles.analysisTitle}>
                <h3 id="analysis-title">
                  {isGemini ? <Sparkles size={19} aria-hidden="true" /> : <Bot size={19} aria-hidden="true" />}
                  {isGemini ? "Analisis Gemini" : "Penapisan lokal"}
                </h3>
                {report.ai_confidence !== null && <strong>{Math.round(report.ai_confidence * 100)}% yakin</strong>}
              </div>
              <p>{report.ai_summary ?? report.description}</p>
              {report.ai_confidence !== null && <div className={styles.confidenceTrack} role="meter" aria-label={isGemini ? "Tingkat keyakinan AI" : "Tingkat keyakinan penapisan lokal"} aria-valuenow={Math.round(report.ai_confidence * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.min(100, Math.max(0, report.ai_confidence * 100))}%` }} /></div>}
              <p className={styles.analysisSource}>
                <Bot size={18} aria-hidden="true" />
                {isGemini ? `${report.ai_model || "Gemini multimodal"} · Analisis visual AI` : "Mode fallback · Penapisan deskripsi teks, bukan analisis visual AI"}
              </p>
            </section>
            {report.recommended_action && <section className={styles.recommendation}><h3><Wrench size={20} aria-hidden="true" />Rekomendasi penanganan</h3><p>{report.recommended_action}</p></section>}
            <section aria-labelledby="reporter-description-title"><h3 id="reporter-description-title">Keterangan pelapor</h3><p id="report-dialog-description">{report.description}</p></section>
            <dl className={styles.reportFacts}>
              <div><dt><UserRound size={18} aria-hidden="true" />Pelapor</dt><dd>{report.reporter_name || "Warga anonim"}</dd></div>
              <div><dt><Clock3 size={18} aria-hidden="true" />Dilaporkan</dt><dd>{formatDateTime(report.created_at)}</dd></div>
              <div><dt><MapPin size={18} aria-hidden="true" />Koordinat</dt><dd className="tabular-nums">{report.lat.toFixed(5)}, {report.lng.toFixed(5)}</dd></div>
              <div><dt><CheckCircle2 size={18} aria-hidden="true" />Risiko zona</dt><dd>{zone ? `${zone.status} · ${zone.risk_score}` : "Di luar zona"} · {zone ? sourceLabel(zone.weather_source) : "Tanpa zona"}</dd></div>
            </dl>
            <p className={styles.verificationNote}>Hasil penyaringan membantu memprioritaskan laporan. Kondisi lapangan tetap perlu dikonfirmasi petugas sebelum tindakan berisiko dilakukan.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
