import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, ChevronDown, Clock3, FileClock, LoaderCircle, MapPin, RefreshCw, ShieldQuestion, XCircle } from "lucide-react";
import type { Report } from "@/types/deras";
import { formatDateTime, issueLabels, reportStatusLabels, severityLabels } from "./format";

type HistoryViewProps = {
  reports: Report[];
  pendingReports?: Report[];
  storedCount: number;
  loading: boolean;
  error: string | null;
  online: boolean;
  onRefresh: () => void;
  onReport: () => void;
};

function StatusIcon({ report }: { report: Report }) {
  if (report.verification_status === "rejected" || report.status === "ditolak") return <XCircle size={19} aria-hidden="true" />;
  if (report.verification_status === "review_required" || report.status === "menunggu_verifikasi") return <ShieldQuestion size={19} aria-hidden="true" />;
  if (report.status === "selesai") return <CheckCircle2 size={19} aria-hidden="true" />;
  return <Clock3 size={19} aria-hidden="true" />;
}

function verificationLabel(report: Report) {
  const localFallback = report.verification_mode === "local-fallback";
  switch (report.verification_status) {
    case "verified": return localFallback ? "Lolos penapisan lokal" : "Terverifikasi AI";
    case "review_required": return "Perlu tinjauan";
    case "rejected": return localFallback ? "Ditolak penapisan lokal" : "Ditolak AI";
    default: return "Menunggu verifikasi";
  }
}

export function HistoryView({ reports, pendingReports = [], storedCount, loading, error, online, onRefresh, onReport }: HistoryViewProps) {
  const byId = new Map<string, Report>();
  for (const item of pendingReports) byId.set(item.id, item);
  for (const item of reports) byId.set(item.id, item);
  const combined = [...byId.values()].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  return (
    <div className="lapor-history lapor-view-enter">
      <div className="lapor-history-toolbar">
        <p><strong>{combined.length}</strong> laporan dari perangkat ini</p>
        <button type="button" onClick={onRefresh} disabled={loading || !online}><RefreshCw className={loading ? "lapor-spin" : ""} size={17} /> Perbarui</button>
      </div>
      {!online ? <div className="lapor-history-notice"><AlertCircle size={19} /><p>Kamu sedang offline. Riwayat tidak dapat diperbarui dan laporan baru tidak dikirim otomatis.</p></div> : null}
      {error ? <div className="lapor-inline-error" role="alert"><AlertCircle size={22} /><div><strong>Riwayat belum dapat diperbarui</strong><p>{error}</p></div><button type="button" onClick={onRefresh} disabled={!online}>Coba lagi</button></div> : null}

      {loading && combined.length === 0 ? (
        <div className="lapor-loading-state" role="status"><FileClock size={25} /><LoaderCircle className="lapor-spin" size={20} /><span>Mengambil status laporanmu...</span></div>
      ) : combined.length > 0 ? (
        <div className="lapor-history-list">
          {combined.map((report) => (
            <article className="lapor-history-card" key={report.id}>
              <div className="lapor-history-heading">
                <span className={`lapor-verification-chip lapor-verification-${report.verification_status}`}><StatusIcon report={report} /> {verificationLabel(report)}</span>
                <time dateTime={report.created_at}>{formatDateTime(report.created_at)}</time>
              </div>
              <h2>{issueLabels[report.issue_type]}</h2>
              <p className="lapor-history-description">{report.description}</p>
              <div className="lapor-history-tags">
                <span className={`lapor-report-status lapor-status-text-${report.status}`}>{reportStatusLabels[report.status]}</span>
                {report.severity && report.verification_status !== "rejected" ? <span>Keparahan: {severityLabels[report.severity]}</span> : null}
                {report.ai_confidence !== null ? <span>{report.verification_mode === "local-fallback" ? "Penapisan" : "AI"} {Math.round(Math.max(0, Math.min(1, report.ai_confidence)) * 100)}%</span> : null}
              </div>
              <details className="lapor-report-details">
                <summary>Detail dan titik laporan <ChevronDown size={16} aria-hidden="true" /></summary>
                {report.ai_summary ? <p className="lapor-history-summary"><strong>{report.verification_mode === "local-fallback" ? "Ringkasan penapisan lokal" : "Ringkasan AI"}</strong>{report.ai_summary}</p> : null}
                {report.rejection_reason ? <p className="lapor-history-rejection"><strong>Alasan penolakan</strong>{report.rejection_reason}</p> : null}
                <div className="lapor-history-location"><MapPin size={15} /><span>{report.lat.toFixed(5)}, {report.lng.toFixed(5)}</span><code>{report.id.slice(0, 8)}</code></div>
                {report.resolution_image_url ? (
                  <p className="lapor-history-summary">
                    <strong>Bukti penanganan petugas tersedia</strong>
                    {report.resolution_note || "Dokumentasi sesudah penanganan dapat dilihat pada "}{" "}
                    <Link href="/dashboard">panel Radar</Link>.
                  </p>
                ) : null}
                {report.is_demo ? <span className="lapor-demo-note">DATA DEMO</span> : null}
              </details>
            </article>
          ))}
        </div>
      ) : storedCount > 0 && !loading ? (
        <div className="lapor-empty-state">
          <ShieldQuestion size={31} />
          <h2>Laporan belum ditemukan</h2>
          <p>ID laporan tersimpan di perangkat ini, tetapi server belum mengembalikan datanya. Coba perbarui saat koneksi stabil.</p>
          <button type="button" className="lapor-button lapor-button-secondary" onClick={onRefresh} disabled={!online}>Periksa kembali</button>
        </div>
      ) : (
        <div className="lapor-empty-state">
          <FileClock size={34} />
          <h2>Belum ada laporan</h2>
          <p>Laporan yang kamu kirim dari perangkat ini akan muncul di sini beserta status verifikasi dan penanganannya.</p>
          <button className="lapor-button lapor-button-primary" type="button" onClick={onReport}>Buat laporan pertama <ArrowRight size={18} /></button>
        </div>
      )}
      <p className="lapor-history-privacy">Riwayat ini memakai ID yang tersimpan lokal. Menghapus data browser atau berpindah perangkat dapat membuat laporan tidak tampil.</p>
    </div>
  );
}
