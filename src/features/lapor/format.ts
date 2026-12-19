import type { IssueType, ReportStatus, RiskStatus, Severity } from "@/types/deras";

export const DEFAULT_CENTER = { lat: -7.9839, lng: 112.6214 } as const;

export const riskLabels: Record<RiskStatus, string> = {
  aman: "AMAN",
  waspada: "WASPADA",
  siaga: "SIAGA BANJIR",
};

export const issueLabels: Record<IssueType, string> = {
  drainase_tersumbat: "Drainase tersumbat",
  genangan: "Genangan",
  sungai_meluap: "Sungai meluap",
  tidak_valid: "Bukan laporan drainase",
};

export const severityLabels: Record<Severity, string> = {
  ringan: "Ringan",
  sedang: "Sedang",
  parah: "Parah",
};

export const reportStatusLabels: Record<ReportStatus, string> = {
  menunggu_verifikasi: "Menunggu verifikasi",
  aktif: "Aktif",
  ditangani: "Sedang ditangani",
  selesai: "Selesai",
  ditolak: "Ditolak",
};

export function distanceInMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radius = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(b.lat - a.lat);
  const longitudeDelta = toRadians(b.lng - a.lng);
  const firstLatitude = toRadians(a.lat);
  const secondLatitude = toRadians(b.lat);
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

export function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Waktu belum tersedia";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatCoordinate(value: number) {
  return value.toFixed(6);
}

export function formatFileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
