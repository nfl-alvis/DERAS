import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Alert, DashboardSnapshot, Report, WeatherReading, ZoneSnapshot } from "@/types/deras";
import { randomUUID } from "node:crypto";
import { nearestZone } from "@/lib/risk";
import { extensionForMime } from "@/lib/validation";
import type { CreateReportInput, DeliveryRecord, DerasRepository, SimulationResult } from "@/lib/repository/types";

function hasRealSecret(value: string | undefined): value is string {
  return Boolean(value && value.trim().length >= 20 && !/replace-with|your-project|example/i.test(value));
}

export function validSupabaseEnvironment(): boolean {
  if (!hasRealSecret(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) || !hasRealSecret(process.env.SUPABASE_SERVICE_ROLE_KEY)) return false;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    return (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) &&
      !/your-project|example/i.test(url.hostname);
  } catch {
    return false;
  }
}

let client: SupabaseClient | null = null;

/** Lazy: importing server modules during build never requires Supabase env. */
export function getSupabaseAdmin(): SupabaseClient {
  if (client) return client;
  if (!validSupabaseEnvironment()) throw new Error("Supabase belum dikonfigurasi dengan kredensial server yang valid.");
  client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.SUPABASE_SERVICE_ROLE_KEY as string,
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  );
  return client;
}

function assertNoError(error: { message: string } | null): void {
  if (error) throw new Error(`Supabase: ${error.message}`);
}

function reportColumns(): string {
  return "id,zone_id,reporter_name,lat,lng,image_url,description,verification_status,ai_verified,issue_type,severity,ai_confidence,ai_summary,recommended_action,rejection_reason,ai_model,status,is_demo,resolved_at,created_at,updated_at";
}

async function signReports(rows: Report[]): Promise<Report[]> {
  const admin = getSupabaseAdmin();
  return Promise.all(rows.map(async (report) => {
    if (report.image_url.startsWith("/") || /^https?:\/\//.test(report.image_url)) return report;
    const { data, error } = await admin.storage.from("report-photos").createSignedUrl(report.image_url, 3600);
    if (error || !data?.signedUrl) throw new Error(`Supabase Storage: ${error?.message || "signed URL tidak tersedia"}`);
    return { ...report, image_url: data.signedUrl };
  }));
}

export class SupabaseRepository implements DerasRepository {
  readonly mode = "supabase" as const;
  private readonly admin: SupabaseClient;

  constructor() {
    this.admin = getSupabaseAdmin();
  }

  async snapshot(): Promise<DashboardSnapshot> {
    const [zonesResult, reportsResult, alertsResult] = await Promise.all([
      this.admin.from("zone_snapshots").select("id,name,district,city,adm4_code,lat,lng,radius_meters,observed_weather_condition,observed_rain_score,effective_weather_condition,effective_rain_score,report_weight,risk_score,status,weather_source,weather_observed_at,weather_expires_at,is_simulated,simulation_started_at,updated_at").order("risk_score", { ascending: false }),
      this.admin.from("reports").select(reportColumns()).eq("verification_status", "verified").order("created_at", { ascending: false }).limit(200),
      this.admin.from("alerts").select("id,zone_id,title,message,severity,risk_score,triggered_by,created_at").order("created_at", { ascending: false }).limit(100),
    ]);
    assertNoError(zonesResult.error);
    assertNoError(reportsResult.error);
    assertNoError(alertsResult.error);
    const zones = (zonesResult.data || []) as ZoneSnapshot[];
    const zoneNames = new Map(zones.map((zone) => [zone.id, zone.name]));
    const reports = await signReports((reportsResult.data || []) as unknown as Report[]);
    const alerts = ((alertsResult.data || []) as Alert[]).map((alert) => ({ ...alert, zone_name: zoneNames.get(alert.zone_id) }));
    return { zones, reports, alerts, mode: "supabase", updated_at: new Date().toISOString() };
  }

  async listReports(): Promise<Report[]> {
    const { data, error } = await this.admin.from("reports").select(reportColumns()).eq("verification_status", "verified").order("created_at", { ascending: false }).limit(200);
    assertNoError(error);
    return signReports((data || []) as unknown as Report[]);
  }

  async listAlerts(): Promise<Alert[]> {
    return (await this.snapshot()).alerts;
  }

  async createReport(input: CreateReportInput): Promise<Report> {
    const { data: zonesData, error: zonesError } = await this.admin.from("zones").select("id,lat,lng");
    assertNoError(zonesError);
    const zoneId = nearestZone((zonesData || []) as Pick<ZoneSnapshot, "id" | "lat" | "lng">[], input);
    const id = randomUUID();
    const key = `${id}.${extensionForMime(input.mime)}`;
    const { error: uploadError } = await this.admin.storage.from("report-photos").upload(key, input.bytes, {
      contentType: input.mime,
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) throw new Error(`Supabase Storage: ${uploadError.message}`);
    const verificationStatus = input.verificationStatus;
    const now = new Date().toISOString();
    const { data, error } = await this.admin.from("reports").insert({
      id,
      zone_id: zoneId,
      reporter_name: input.reporterName,
      lat: input.lat,
      lng: input.lng,
      image_url: key,
      description: input.description,
      verification_status: verificationStatus,
      ai_verified: verificationStatus === "verified",
      issue_type: input.verification.issue_type,
      severity: verificationStatus === "rejected" ? null : input.verification.severity,
      ai_confidence: input.verification.confidence,
      ai_summary: input.verification.summary,
      recommended_action: input.verification.recommended_action,
      rejection_reason: input.verification.rejection_reason ?? null,
      ai_model: input.aiModel,
      ai_raw_response: { verification: input.verification, verification_mode: input.verificationMode },
      ai_verified_at: now,
      status: verificationStatus === "verified" ? "aktif" : verificationStatus === "rejected" ? "ditolak" : "menunggu_verifikasi",
      is_demo: false,
      created_at: now,
      updated_at: now,
    }).select(reportColumns()).single();
    if (error) {
      await this.admin.storage.from("report-photos").remove([key]);
      throw new Error(`Supabase: ${error.message}`);
    }
    const [signed] = await signReports([data as unknown as Report]);
    return signed;
  }

  async setSimulation(enabled: boolean, zoneIds?: string[]): Promise<SimulationResult> {
    const before = await this.listAlerts();
    const { data, error } = await this.admin.rpc("set_rain_simulation", {
      p_enabled: enabled,
      p_zone_ids: zoneIds === undefined ? null : zoneIds,
    });
    assertNoError(error);
    const after = await this.listAlerts();
    const beforeIds = new Set(before.map((alert) => alert.id));
    return {
      alertsTriggered: after.filter((alert) => !beforeIds.has(alert.id)).length,
      affectedZones: (data || []).length,
    };
  }

  async applyWeather(reading: WeatherReading): Promise<number> {
    const { data, error } = await this.admin.from("zones").update({
      weather_condition: reading.condition,
      rain_score: reading.rain_score,
      weather_source: reading.source,
      weather_observed_at: reading.observed_at,
      weather_expires_at: reading.expires_at,
    }).eq("adm4_code", reading.adm4).select("id");
    assertNoError(error);
    return (data || []).length;
  }

  async getAlert(id: string): Promise<Alert | null> {
    const { data, error } = await this.admin.from("alerts").select("id,zone_id,title,message,severity,risk_score,triggered_by,created_at,zones(name)").eq("id", id).maybeSingle();
    assertNoError(error);
    if (!data) return null;
    const row = data as Alert & { zones?: { name?: string } | null };
    return { ...row, zone_name: row.zones?.name };
  }

  private async delivery(alertId: string, target: string): Promise<DeliveryRecord | null> {
    const { data, error } = await this.admin.from("alert_deliveries").select("id,alert_id,status,attempt_count").eq("alert_id", alertId).eq("channel", "telegram").eq("target", target).maybeSingle();
    assertNoError(error);
    return data as DeliveryRecord | null;
  }

  async claimTelegramDelivery(alertId: string, target: string): Promise<{ claimed: boolean; delivery: DeliveryRecord }> {
    const existing = await this.delivery(alertId, target);
    if (existing && (existing.status === "sent" || existing.status === "pending")) return { claimed: false, delivery: existing };
    if (!existing) {
      const { data, error } = await this.admin.from("alert_deliveries").insert({ alert_id: alertId, channel: "telegram", target, status: "pending", attempt_count: 1 }).select("id,alert_id,status,attempt_count").single();
      if (error) {
        const raced = await this.delivery(alertId, target);
        if (raced) return { claimed: false, delivery: raced };
        throw new Error(`Supabase: ${error.message}`);
      }
      return { claimed: true, delivery: data as DeliveryRecord };
    }
    const { data, error } = await this.admin.from("alert_deliveries").update({ status: "pending", attempt_count: existing.attempt_count + 1, last_error: null, sent_at: null }).eq("id", existing.id).eq("status", "failed").select("id,alert_id,status,attempt_count").maybeSingle();
    assertNoError(error);
    if (!data) {
      const raced = await this.delivery(alertId, target);
      if (!raced) throw new Error("Pengiriman Telegram menghilang saat sedang diproses.");
      return { claimed: false, delivery: raced };
    }
    return { claimed: true, delivery: data as DeliveryRecord };
  }

  async finishTelegramDelivery(alertId: string, target: string, status: "sent" | "failed", error?: string): Promise<void> {
    const { error: updateError } = await this.admin.from("alert_deliveries").update({
      status,
      last_error: error ?? null,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    }).eq("alert_id", alertId).eq("channel", "telegram").eq("target", target).eq("status", "pending");
    assertNoError(updateError);
  }
}
