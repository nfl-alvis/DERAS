import type { Report, RiskStatus, RiskThresholds, ZoneSnapshot } from "@/types/deras";

const EARTH_RADIUS_METERS = 6_371_000;

export const DEFAULT_RISK_THRESHOLDS: RiskThresholds = {
  waspada: 4,
  siaga: 6,
};

function normalizeThresholds(thresholds?: Partial<RiskThresholds>): RiskThresholds {
  const waspada = Number.isFinite(thresholds?.waspada) ? Math.max(2, Math.floor(thresholds!.waspada!)) : DEFAULT_RISK_THRESHOLDS.waspada;
  const rawSiaga = Number.isFinite(thresholds?.siaga) ? Math.floor(thresholds!.siaga!) : DEFAULT_RISK_THRESHOLDS.siaga;
  return { waspada, siaga: Math.max(waspada + 1, rawSiaga) };
}

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const deltaLat = toRadians(b.lat - a.lat);
  const deltaLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function effectiveZoneRadius(zone: { radius_meters?: number | null }): number {
  const value = Number(zone.radius_meters);
  if (!Number.isFinite(value)) return 1000;
  return Math.min(5000, Math.max(100, Math.round(value)));
}

export function reportRiskWeight(report: Pick<Report,
  "verification_status" | "status" | "issue_type" | "severity"
>): number {
  if (
    report.verification_status !== "verified" ||
    (report.status !== "aktif" && report.status !== "ditangani")
  ) {
    return 0;
  }
  if (report.issue_type === "genangan" || report.severity === "parah") return 3;
  if (report.severity === "sedang") return 2;
  return 1;
}

export function statusForRisk(score: number, thresholds?: Partial<RiskThresholds>): RiskStatus {
  const { waspada, siaga } = normalizeThresholds(thresholds);
  if (score >= siaga) return "siaga";
  if (score >= waspada) return "waspada";
  return "aman";
}

export interface RiskComponents {
  rain_score: number;
  report_weight: number;
  risk_score: number;
  status: RiskStatus;
}

/** Geographic score: report.zone_id is deliberately not used. */
export function calculateZoneRisk(
  zone: Pick<ZoneSnapshot, "lat" | "lng" | "observed_rain_score" | "is_simulated"> & { radius_meters?: number },
  reports: Report[],
  radiusMeters?: number,
  thresholds?: Partial<RiskThresholds>,
): RiskComponents {
  const radius = radiusMeters ?? effectiveZoneRadius(zone);
  const rainScore = zone.is_simulated ? 5 : zone.observed_rain_score;
  const reportWeight = reports.reduce((total, report) => {
    if (distanceMeters(zone, report) > radius) return total;
    return total + reportRiskWeight(report);
  }, 0);
  const score = rainScore + reportWeight;
  return {
    rain_score: rainScore,
    report_weight: reportWeight,
    risk_score: score,
    status: statusForRisk(score, thresholds),
  };
}

export function nearestZone(
  zones: Pick<ZoneSnapshot, "id" | "lat" | "lng">[],
  point: { lat: number; lng: number },
): string | null {
  let nearest: { id: string; distance: number } | null = null;
  for (const zone of zones) {
    const distance = distanceMeters(zone, point);
    if (!nearest || distance < nearest.distance) nearest = { id: zone.id, distance };
  }
  return nearest?.id ?? null;
}
