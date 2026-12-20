import type {
  Alert,
  CreateZoneRequest,
  DashboardSnapshot,
  GeminiVerification,
  IssueType,
  ManagedReportStatus,
  ModerationAction,
  Report,
  Severity,
  UpdateZoneRequest,
  WeatherReading,
  ZoneSnapshot,
} from "@/types/deras";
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

export interface ModerateReportInput {
  action: ModerationAction;
  actor: string;
  note?: string;
  issue_type?: Exclude<IssueType, "tidak_valid">;
  severity?: Severity;
}

export interface DerasRepository {
  readonly mode: "local" | "supabase";
  snapshot(): Promise<DashboardSnapshot>;
  listReports(): Promise<Report[]>;
  listReviewReports(): Promise<Report[]>;
  listAlerts(): Promise<Alert[]>;
  createReport(input: CreateReportInput): Promise<Report>;
  findNearbyDuplicate(
    lat: number,
    lng: number,
    issueType: IssueType,
    windowMinutes?: number,
    radiusMeters?: number,
  ): Promise<Report | null>;
  updateReportStatus(
    id: string,
    status: ManagedReportStatus,
    note?: string,
    actor?: string,
  ): Promise<Report | null>;
  moderateReport(id: string, input: ModerateReportInput): Promise<Report | null>;
  deleteReport(id: string): Promise<boolean>;
  createZone(input: CreateZoneRequest): Promise<ZoneSnapshot>;
  updateZone(id: string, input: UpdateZoneRequest): Promise<ZoneSnapshot | null>;
  deleteZone(id: string): Promise<boolean>;
  setSimulation(enabled: boolean, zoneIds?: string[]): Promise<SimulationResult>;
  applyWeather(reading: WeatherReading): Promise<number>;
  getAlert(id: string): Promise<Alert | null>;
  claimTelegramDelivery(
    alertId: string,
    target: string,
  ): Promise<{ claimed: boolean; delivery: DeliveryRecord }>;
  finishTelegramDelivery(
    alertId: string,
    target: string,
    status: "sent" | "failed",
    error?: string,
  ): Promise<void>;
}

export function newInAppAlertCount(before: Alert[], after: Alert[]): number {
  const ids = new Set(before.map((alert) => alert.id));
  return after.filter((alert) => !ids.has(alert.id)).length;
}
