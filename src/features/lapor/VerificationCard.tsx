import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, RotateCcw, ShieldAlert, XCircle } from "lucide-react";
import type { ReportResponse } from "@/types/deras";
import { formatCoordinate, issueLabels, severityLabels } from "./format";

type VerificationCardProps = {
  result: ReportResponse;
  onReset: () => void;
  onEdit: () => void;
  onHistory: () => void;
};

export function VerificationCard({ result, onReset, onEdit, onHistory }: VerificationCardProps) {
  const { verification, report } = result;
  const rejected = report?.verification_status === "rejected" || (!report && !result.ok);
  const needsReview =
    !rejected &&
    (report?.verification_status === "review_required" ||
      report?.verification_status === "menunggu_verifikasi" ||
      report?.verification_status !== "verified");
  const Icon = rejected ? XCircle : needsReview ? ShieldAlert : CheckCircle2;
  const title = rejected ? "Foto belum dapat diverifikasi" : needsReview ? "Laporan perlu ditinjau" : "Laporan berhasil dikirim";
  const issue = verification.issue_type ? issueLabels[verification.issue_type] : "Belum ditentukan";
  const severity = verification.severity ? severityLabels[verification.severity] : "Belum ditentukan";
  const confidence = Number.isFinite(verification.confidence)
    ? `${Math.round(Math.max(0, Math.min(1, verification.confidence)) * 100)}%`
    : "Belum tersedia";
  const localFallback = result.verification_mode === "local-fallback";

  return (
    <section id="hasil-verifikasi" className={`lapor-result lapor-view-enter lapor-result-${rejected ? "rejected" : needsReview ? "review" : "success"}`} aria-live="polite">
      <div className="lapor-result-heading">
        <span className="lapor-result-icon"><Icon size={26} aria-hidden="true" /></span>
        <div>
          <p className="lapor-eyebrow">{localFallback ? "Hasil penapisan lokal" : "Hasil verifikasi AI"}</p>
          <h2>{title}</h2>
        </div>
      </div>
      <p className="lapor-result-message">{result.message}</p>
      <div className={`lapor-verification-source ${localFallback ? "lapor-source-fallback" : "lapor-source-ai"}`}>
        <ClipboardCheck size={18} aria-hidden="true" />
        <div><strong>{localFallback ? "Mode fallback lokal" : "Verifikasi visual Gemini AI"}</strong><p>{localFallback ? "Penapisan memakai deskripsi laporan, bukan analisis visual AI." : "Foto dan deskripsi diperiksa oleh AI visual."}</p></div>
      </div>

      {!rejected && report ? (
        <div className="lapor-report-id">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>ID laporan: <strong>{report.id}</strong></span>
        </div>
      ) : null}

      <dl className="lapor-verification-grid">
        <div><dt>Jenis temuan</dt><dd>{issue}</dd></div>
        <div><dt>Tingkat keparahan</dt><dd>{rejected ? "Tidak dihitung" : severity}</dd></div>
        <div><dt>{localFallback ? "Keyakinan penapisan" : "Keyakinan AI"}</dt><dd>{confidence}</dd></div>
      </dl>

      <div className="lapor-ai-note">
        <ClipboardCheck size={20} aria-hidden="true" />
        <div>
          <h3>Ringkasan</h3>
          <p>{verification.summary || result.report?.ai_summary || "AI belum memberikan ringkasan."}</p>
        </div>
      </div>
      {verification.recommended_action || result.report?.recommended_action ? (
        <div className="lapor-ai-note">
          <ArrowRight size={20} aria-hidden="true" />
          <div>
            <h3>Tindakan yang disarankan</h3>
            <p>{verification.recommended_action || result.report?.recommended_action}</p>
          </div>
        </div>
      ) : null}
      {rejected && (verification.rejection_reason || result.report?.rejection_reason) ? (
        <div className="lapor-rejection-reason">
          <AlertTriangle size={19} aria-hidden="true" />
          <p>{verification.rejection_reason || result.report?.rejection_reason}</p>
        </div>
      ) : null}

      <p className="lapor-ai-disclaimer">{localFallback ? "Fallback lokal hanya menapis kata kunci pada deskripsi dan perlu ditinjau bila konteks tidak jelas. " : "Hasil AI membantu penyaringan awal dan dapat ditinjau oleh petugas. "}Jangan masuk ke area genangan untuk mengambil foto.</p>

      <div className="lapor-result-actions">
        {rejected ? (
          <button className="lapor-button lapor-button-primary" type="button" onClick={onEdit}>
            <RotateCcw size={18} aria-hidden="true" /> Perbaiki laporan
          </button>
        ) : (
          <button className="lapor-button lapor-button-primary" type="button" onClick={onHistory}>
            Lihat riwayat <ArrowRight size={18} aria-hidden="true" />
          </button>
        )}
        <button className="lapor-button lapor-button-secondary" type="button" onClick={onReset}>Buat laporan baru</button>
      </div>
      {report ? (
        <p className="lapor-coordinate-note">Titik tersimpan: {formatCoordinate(report.lat)}, {formatCoordinate(report.lng)}</p>
      ) : null}
    </section>
  );
}
