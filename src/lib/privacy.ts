import type { Report } from "@/types/deras";

const INSTITUTIONAL_LABEL_RE =
  /^(warga|relawan|petugas|kader|tim|admin)(\s+(deras|sistem|utama|rw|rt|kelurahan|kota|lapangan|siaga|posko|dinoyo|lowokwaru|blimbing|sawojajar|kedungkandang|jodipan|klojen|sukun)(\s+\d{1,3})?)?$/i;

/**
 * Redacts personal identifying reporter names for unauthenticated public viewers
 * while keeping concise institutional labels and authenticated officer views intact.
 */
export function redactReporterName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "Warga DERAS";
  const looksLikeEmailOrPhone = trimmed.includes("@") || (trimmed.match(/\d/g)?.length ?? 0) >= 6;
  if (!looksLikeEmailOrPhone && INSTITUTIONAL_LABEL_RE.test(trimmed)) {
    return trimmed;
  }
  const cleanSource = looksLikeEmailOrPhone && trimmed.includes("@")
    ? trimmed.split("@")[0]
    : trimmed;
  const parts = cleanSource
    .split(/\s+/)
    .map((p) => p.replace(/^[^a-zA-Z0-9]+/, ""))
    .filter(Boolean);
  if (parts.length === 0) return "W***";
  if (parts.length === 1) {
    return `${parts[0].slice(0, 1).toUpperCase()}***`;
  }
  return `${parts[0]} ${parts[1].slice(0, 1).toUpperCase()}.`;
}

export function projectReportForViewer(report: Report, isOfficer: boolean): Report {
  if (isOfficer) return report;
  return {
    ...report,
    reporter_name: redactReporterName(report.reporter_name),
    ...(report.status_history
      ? {
          status_history: report.status_history.map((entry) => ({
            ...entry,
            actor: redactReporterName(entry.actor),
          })),
        }
      : {}),
  };
}

export function projectReportsForViewer(reports: Report[], isOfficer: boolean): Report[] {
  if (isOfficer) return reports;
  return reports.map((report) => projectReportForViewer(report, false));
}
