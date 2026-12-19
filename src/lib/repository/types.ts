import type { Alert, DashboardSnapshot, Report, WeatherReading } from "@/types/deras";
import type { GeminiVerification } from "@/types/deras";
import type { SupportedImageMime } from "@/lib/validation";

export interface CreateReportInput {
  bytes: Uint8Array;
  mime: SupportedImageMime;
  lat: number;
  lng: number;
  description: string;
  reporterName: string;
  verification: GeminiVerification;
  verificationStatus: "verified" | "review_required" | "rejected";
  verificationMode: "gemini" | "local-fallback";
  aiModel: string;
}

export interface SimulationResult {
  alertsTriggered: number;
  affectedZones: number;
}

export interface DeliveryRecord {
  id: string;
  alert_id: string;
  status: "pending" | "sent" | "failed" | "skipped";
  attempt_count: number;
}

export interface DerasRepository {
  readonly mode: "local" | "supabase";
  snapshot(): Promise<DashboardSnapshot>;
  listReports(): Promise<Report[]>;
  listAlerts(): Promise<Alert[]>;
  createReport(input: CreateReportInput): Promise<Report>;
  setSimulation(enabled: boolean, zoneIds?: string[]): Promise<SimulationResult>;
  applyWeather(reading: WeatherReading): Promise<number>;
  getAlert(id: string): Promise<Alert | null>;
  claimTelegramDelivery(alertId: string, target: string): Promise<{ claimed: boolean; delivery: DeliveryRecord }>;
  finishTelegramDelivery(alertId: string, target: string, status: "sent" | "failed", error?: string): Promise<void>;
}

export function newInAppAlertCount(before: Alert[], after: Alert[]): number {
  const ids = new Set(before.map((alert) => alert.id));
  return after.filter((alert) => !ids.has(alert.id)).length;
}
