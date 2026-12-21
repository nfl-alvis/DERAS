import type { Report } from "@/types/deras";

/**
 * Redacts personal identifying reporter names for unauthenticated public viewers
 * while keeping institutional labels and authenticated officer views intact.
 */
export function redactReporterName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "Warga DERAS";
  if (/^(warga|relawan|petugas|kader|tim|admin)\b/i.test(trimmed)) return trimmed;
  const parts = trimmed.split(/\s+/).filter(Boolean);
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
