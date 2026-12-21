import type { Report, ZoneSnapshot } from "@/types/deras";

/** Neutralizes spreadsheet formula injection (CWE-1236) before RFC 4180 quoting. */
function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function reportsToCsv(reports: Report[], zones: ZoneSnapshot[]): string {
  const zoneById = new Map(zones.map((zone) => [zone.id, zone.name]));
  const header = [
    "id",
    "zona",
    "jenis_masalah",
    "keparahan",
    "status",
    "verifikasi",
    "mode_verifikasi",
    "keyakinan",
    "lat",
    "lng",
    "pelapor",
    "deskripsi",
    "dibuat_pada",
  ];
  const rows = reports.map((report) =>
    [
      report.id,
      report.zone_id ? zoneById.get(report.zone_id) ?? "" : "",
      report.issue_type,
      report.severity ?? "",
      report.status,
      report.verification_status,
      report.verification_mode ?? "",
      report.ai_confidence ?? "",
      report.lat,
      report.lng,
      report.reporter_name,
      report.description,
      report.created_at,
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}

export function reportsToGeoJson(reports: Report[], zones: ZoneSnapshot[]): string {
  const zoneById = new Map(zones.map((zone) => [zone.id, zone.name]));
  const collection = {
    type: "FeatureCollection",
    features: reports.map((report) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [report.lng, report.lat],
      },
      properties: {
        id: report.id,
        zone: report.zone_id ? zoneById.get(report.zone_id) ?? null : null,
        issue_type: report.issue_type,
        severity: report.severity,
        status: report.status,
        verification_status: report.verification_status,
        verification_mode: report.verification_mode ?? null,
        confidence: report.ai_confidence,
        reporter_name: report.reporter_name,
        description: report.description,
        created_at: report.created_at,
      },
    })),
  };
  return JSON.stringify(collection, null, 2);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
