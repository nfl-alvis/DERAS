export type RiskStatus = "aman" | "waspada" | "siaga";
export type Severity = "ringan" | "sedang" | "parah";
export type IssueType = "drainase_tersumbat" | "genangan" | "sungai_meluap" | "tidak_valid";
export type ReportStatus = "menunggu_verifikasi" | "aktif" | "ditangani" | "selesai" | "ditolak";
export type VerificationStatus = "menunggu_verifikasi" | "verified" | "review_required" | "rejected";
export type DataMode = "local" | "supabase";
export type VerificationMode = "gemini" | "local-fallback";

export interface ZoneSnapshot {
  id: string;
  name: string;
  district: string;
  city: string;
  adm4_code: string;
  lat: number;
  lng: number;
  radius_meters: number;
  observed_weather_condition: string;
  observed_rain_score: number;
  effective_weather_condition: string;
  effective_rain_score: number;
  report_weight: number;
  risk_score: number;
  status: RiskStatus;
  weather_source: string;
  weather_observed_at: string | null;
  weather_expires_at: string | null;
  is_simulated: boolean;
  simulation_started_at: string | null;
  updated_at: string;
}

export interface Report {
  id: string;
  zone_id: string | null;
  reporter_name: string;
  lat: number;
  lng: number;
  image_url: string;
  description: string;
  verification_status: VerificationStatus;
  ai_verified: boolean;
  issue_type: IssueType;
  severity: Severity | null;
  ai_confidence: number | null;
  ai_summary: string | null;
  recommended_action: string | null;
  rejection_reason?: string | null;
  ai_model?: string | null;
  verification_mode?: VerificationMode;
  status: ReportStatus;
  is_demo: boolean;
  resolved_at?: string | null;
  resolution_image_url?: string | null;
  resolution_note?: string | null;
  status_history?: ReportStatusEntry[];
  created_at: string;
  updated_at?: string;
}

export interface ReportStatusEntry {
  status: ReportStatus;
  at: string;
  actor: string;
  note?: string;
}

export interface Alert {
  id: string;
  zone_id: string;
  title: string;
  message: string;
  severity: "waspada" | "siaga";
  risk_score: number;
  triggered_by: "otomatis" | "simulasi";
  created_at: string;
  zone_name?: string;
}

export interface RiskThresholds {
  waspada: number;
  siaga: number;
}

export interface ZoneRiskHistoryPoint {
  id: string;
  zone_id: string;
  rain_score: number;
  report_weight: number;
  risk_score: number;
  status: RiskStatus;
  source: string;
  recorded_at: string;
}

export interface DashboardSnapshot {
  zones: ZoneSnapshot[];
  reports: Report[];
  alerts: Alert[];
  mode: DataMode;
  thresholds?: RiskThresholds;
  updated_at: string;
}

export interface GeminiVerification {
  is_valid: boolean;
  issue_type: IssueType;
  severity: Severity;
  confidence: number;
  summary: string;
  recommended_action: string;
  rejection_reason?: string;
}

export interface ReportResponse {
  ok: boolean;
  report: Report | null;
  verification: GeminiVerification;
  verification_mode: VerificationMode;
  message: string;
}

export interface WeatherReading {
  adm4: string;
  condition: string;
  rain_score: number;
  temperature_c?: number;
  humidity_percent?: number;
  observed_at: string;
  expires_at: string;
  source: "bmkg" | "cache" | "fallback";
  forecast_hours: number;
}

export interface SimulationRequest {
  enabled: boolean;
  zoneIds?: string[];
}

export interface SimulationResponse {
  ok: boolean;
  snapshot: DashboardSnapshot;
  alertsTriggered: number;
  message: string;
}

export type ManagedReportStatus = "aktif" | "ditangani" | "selesai";
export type ModerationAction = "approve" | "reject";

export interface UpdateReportStatusRequest {
  status?: ManagedReportStatus;
  moderation?: ModerationAction;
  issue_type?: Exclude<IssueType, "tidak_valid">;
  severity?: Severity;
  note?: string;
}

export interface UpdateReportStatusResponse {
  ok: boolean;
  report: Report;
  snapshot: DashboardSnapshot;
  message: string;
}

export interface CreateZoneRequest {
  name: string;
  district: string;
  city: string;
  adm4_code: string;
  lat: number;
  lng: number;
  radius_meters?: number;
}

export type UpdateZoneRequest = Partial<CreateZoneRequest>;

export interface CreateZoneResponse {
  ok: boolean;
  zone: ZoneSnapshot;
  snapshot: DashboardSnapshot;
  message: string;
}

export interface DeleteZoneResponse {
  ok: boolean;
  deletedId: string;
  snapshot: DashboardSnapshot;
  message: string;
}

export type OfficerRole = "petugas" | "admin";

export interface OfficerSession {
  sub: string;
  name: string;
  email?: string;
  role: OfficerRole;
  provider: "officer-key" | "admin-key" | "supabase" | "local-account" | "demo";
  exp: number;
}

export interface OfficerSessionResponse {
  authenticated: boolean;
  session: OfficerSession | null;
  authMode: "supabase" | "key" | "demo-open";
  keyRequired: boolean;
  hasLocalAccounts?: boolean;
}

export interface OfficerAccount {
  id: string;
  name: string;
  email: string;
  role: OfficerRole;
  active: boolean;
  provider: "local" | "supabase";
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
}

export interface AdminAuditEntry {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  target_type: "officer" | "zone" | "report" | "settings" | "auth";
  target_id: string | null;
  summary: string;
  created_at: string;
}

export interface OperationalSettings {
  default_zone_radius_meters: number;
  waspada_threshold: number;
  siaga_threshold: number;
  weather_cache_minutes: number;
  report_rate_limit_max: number;
  public_redact_reporter: boolean;
}

export interface AdminIntegrationFlags {
  supabase: boolean;
  gemini: boolean;
  bmkg: boolean;
  telegram: boolean;
  upstashRedis: boolean;
  cronSecret: boolean;
  officerKey: boolean;
  adminKey: boolean;
  demoKey: boolean;
}

export interface AdminDashboardSummary {
  counts: {
    officers: number;
    activeOfficers: number;
    admins: number;
    zones: number;
    verifiedReports: number;
    reviewQueue: number;
    alerts: number;
  };
  mode: DataMode;
  authMode: "supabase" | "key" | "demo-open";
  integrations: AdminIntegrationFlags;
  settings: OperationalSettings;
  auditLog: AdminAuditEntry[];
  updated_at: string;
}

export interface ApiError {
  error: string;
  details?: string;
}

export const RISK_COLORS: Record<RiskStatus, string> = {
  aman: "#10B981",
  waspada: "#F59E0B",
  siaga: "#EF4444",
};
