import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type {
  AdminAuditEntry,
  Alert,
  CreateZoneRequest,
  DashboardSnapshot,
  IssueType,
  ManagedReportStatus,
  OfficerAccount,
  OfficerRole,
  OperationalSettings,
  Report,
  ReportStatus,
  ReportStatusEntry,
  UpdateZoneRequest,
  VerificationMode,
  WeatherReading,
  ZoneRiskHistoryPoint,
  ZoneSnapshot,
} from "@/types/deras";
import { DEFAULT_OPERATIONAL_SETTINGS } from "@/lib/demo-data";
import { distanceMeters, effectiveZoneRadius, nearestZone } from "@/lib/risk";
import { extensionForMime } from "@/lib/validation";
import type {
  AppendAuditInput,
  CreateOfficerInput,
  CreateReportInput,
  DeliveryRecord,
  DerasRepository,
  ModerateReportInput,
  ProofImageInput,
  SimulationResult,
  UpdateOfficerInput,
} from "@/lib/repository/types";

const STALE_PENDING_DELIVERY_MS = 2 * 60_000;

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
  return "id,zone_id,reporter_name,lat,lng,image_url,description,verification_status,ai_verified,issue_type,severity,ai_confidence,ai_summary,recommended_action,rejection_reason,ai_model,ai_raw_response,status,is_demo,resolved_at,resolution_image_url,resolution_note,created_at,updated_at";
}

type RawReportRow = Report & { ai_raw_response?: { verification_mode?: unknown } | null };

export function normalizeSupabaseReportRow(row: RawReportRow, history?: ReportStatusEntry[]): Report {
  const rawMode = row.ai_raw_response?.verification_mode;
  const verification_mode: VerificationMode | undefined =
    rawMode === "gemini" || rawMode === "local-fallback"
      ? rawMode
      : row.ai_model?.includes("gemini")
        ? "gemini"
        : row.ai_model
          ? "local-fallback"
          : undefined;
  const cleaned = { ...row } as RawReportRow;
  delete cleaned.ai_raw_response;
  return {
    ...cleaned,
    verification_mode,
    ...(history && history.length > 0 ? { status_history: history } : {}),
  };
}

const SIGNED_URL_CACHE_TTL_MS = 5 * 60_000;
const SIGNED_URL_CACHE_MAX = 1000;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function isStorageKey(value: string | null | undefined): value is string {
  return Boolean(value && !value.startsWith("/") && !value.startsWith("rejected:") && !/^https?:\/\//.test(value));
}

async function batchSignStorageKeys(admin: SupabaseClient, keys: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const now = Date.now();
  const uncached = new Set<string>();
  for (const key of keys) {
    if (!isStorageKey(key)) continue;
    const hit = signedUrlCache.get(key);
    if (hit && hit.expiresAt > now) {
      result.set(key, hit.url);
    } else {
      uncached.add(key);
    }
  }
  if (uncached.size === 0) return result;
  const list = [...uncached];
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const { data, error } = await admin.storage.from("report-photos").createSignedUrls(chunk, 3600);
    if (error || !data) {
      console.warn("[DERAS storage] batch createSignedUrls error:", error?.message ?? "empty");
      continue;
    }
    for (const entry of data) {
      if (entry.path && entry.signedUrl && !entry.error) {
        if (signedUrlCache.size >= SIGNED_URL_CACHE_MAX) {
          const oldest = signedUrlCache.keys().next().value;
          if (oldest !== undefined) signedUrlCache.delete(oldest);
        }
        signedUrlCache.set(entry.path, { url: entry.signedUrl, expiresAt: now + SIGNED_URL_CACHE_TTL_MS });
        result.set(entry.path, entry.signedUrl);
      }
    }
  }
  return result;
}

async function fetchStatusHistory(admin: SupabaseClient, ids: string[]): Promise<Map<string, ReportStatusEntry[]>> {
  const grouped = new Map<string, ReportStatusEntry[]>();
  if (ids.length === 0) return grouped;
  try {
    const appendRows = (rows: Array<{ report_id: string; new_status: ReportStatus; actor: string; note: string | null; created_at: string }>) => {
      for (const row of rows) {
        const list = grouped.get(row.report_id) ?? [];
        if (list.length >= 20) continue;
        list.push({
          status: row.new_status,
          at: row.created_at,
          actor: row.actor,
          ...(row.note ? { note: row.note } : {}),
        });
        grouped.set(row.report_id, list);
      }
    };

    const { data: rpcData, error: rpcError } = await admin.rpc("fetch_report_status_history", {
      p_report_ids: ids,
      p_limit_per_report: 20,
    });
    if (!rpcError && Array.isArray(rpcData)) {
      appendRows(rpcData as Array<{ report_id: string; new_status: ReportStatus; actor: string; note: string | null; created_at: string }>);
    } else {
      // Fallback for databases prior to migration 202612220003 (stay under PostgREST max_rows=1000).
      for (let i = 0; i < ids.length; i += 40) {
        const chunk = ids.slice(i, i + 40);
        const { data, error } = await admin
          .from("report_status_history")
          .select("report_id,new_status,actor,note,created_at")
          .in("report_id", chunk)
          .order("created_at", { ascending: false })
          .limit(chunk.length * 20);
        if (error || !data) continue;
        appendRows(data as Array<{ report_id: string; new_status: ReportStatus; actor: string; note: string | null; created_at: string }>);
      }
    }
    for (const list of grouped.values()) {
      list.reverse();
    }
  } catch {
    // Migration 202612210001_report_status_audit.sql may not yet be applied on older deployments.
  }
  return grouped;
}

async function signAndNormalizeReports(admin: SupabaseClient, rows: RawReportRow[]): Promise<Report[]> {
  if (rows.length === 0) return [];
  const keysToSign: string[] = [];
  for (const row of rows) {
    if (isStorageKey(row.image_url)) keysToSign.push(row.image_url);
    if (isStorageKey(row.resolution_image_url)) keysToSign.push(row.resolution_image_url);
  }
  const [historyMap, signedMap] = await Promise.all([
    fetchStatusHistory(admin, rows.map((row) => row.id)),
    batchSignStorageKeys(admin, keysToSign),
  ]);
  return rows.map((row) => {
    const normalized = normalizeSupabaseReportRow(row, historyMap.get(row.id));
    const imageUrl = isStorageKey(normalized.image_url)
      ? signedMap.get(normalized.image_url) ?? ""
      : normalized.image_url;
    const rawProof = normalized.resolution_image_url ?? null;
    const proofUrl = !rawProof || rawProof.startsWith("rejected:")
      ? null
      : isStorageKey(rawProof)
        ? signedMap.get(rawProof) ?? null
        : rawProof;
    return { ...normalized, image_url: imageUrl, resolution_image_url: proofUrl };
  });
}

function isAdminEmailFromEnv(email: string | undefined): boolean {
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS;
  if (!raw?.trim()) return false;
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

export class SupabaseRepository implements DerasRepository {
  readonly mode = "supabase" as const;
  private readonly admin: SupabaseClient;

  constructor(adminClient?: SupabaseClient) {
    this.admin = adminClient ?? getSupabaseAdmin();
  }

  private async fetchVerifiedReportRows(): Promise<RawReportRow[]> {
    const [activeResult, resolvedResult] = await Promise.all([
      this.admin
        .from("reports")
        .select(reportColumns())
        .eq("verification_status", "verified")
        .in("status", ["aktif", "ditangani"])
        .order("created_at", { ascending: false })
        .limit(500),
      this.admin
        .from("reports")
        .select(reportColumns())
        .eq("verification_status", "verified")
        .eq("status", "selesai")
        .order("created_at", { ascending: false })
        .limit(150),
    ]);
    assertNoError(activeResult.error);
    assertNoError(resolvedResult.error);
    const merged = [
      ...((activeResult.data || []) as unknown as RawReportRow[]),
      ...((resolvedResult.data || []) as unknown as RawReportRow[]),
    ];
    merged.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return merged;
  }

  async snapshot(): Promise<DashboardSnapshot> {
    const [zonesResult, rawReports, alertsResult, settings] = await Promise.all([
      this.admin.from("zone_snapshots").select("id,name,district,city,adm4_code,lat,lng,radius_meters,observed_weather_condition,observed_rain_score,effective_weather_condition,effective_rain_score,report_weight,risk_score,status,weather_source,weather_observed_at,weather_expires_at,is_simulated,simulation_started_at,updated_at").order("risk_score", { ascending: false }),
      this.fetchVerifiedReportRows(),
      this.admin.from("alerts").select("id,zone_id,title,message,severity,risk_score,triggered_by,created_at").order("created_at", { ascending: false }).limit(100),
      this.getSettings(),
    ]);
    assertNoError(zonesResult.error);
    assertNoError(alertsResult.error);
    const zones = (zonesResult.data || []) as ZoneSnapshot[];
    const zoneNames = new Map(zones.map((zone) => [zone.id, zone.name]));
    const reports = await signAndNormalizeReports(this.admin, rawReports);
    const alerts = ((alertsResult.data || []) as Alert[]).map((alert) => ({ ...alert, zone_name: zoneNames.get(alert.zone_id) }));
    return {
      zones,
      reports,
      alerts,
      mode: "supabase",
      thresholds: { waspada: settings.waspada_threshold, siaga: settings.siaga_threshold },
      updated_at: new Date().toISOString(),
    };
  }

  async listZones(): Promise<ZoneSnapshot[]> {
    const { data, error } = await this.admin
      .from("zone_snapshots")
      .select("id,name,district,city,adm4_code,lat,lng,radius_meters,observed_weather_condition,observed_rain_score,effective_weather_condition,effective_rain_score,report_weight,risk_score,status,weather_source,weather_observed_at,weather_expires_at,is_simulated,simulation_started_at,updated_at")
      .order("risk_score", { ascending: false });
    assertNoError(error);
    return (data || []) as ZoneSnapshot[];
  }

  async listReports(): Promise<Report[]> {
    const rows = await this.fetchVerifiedReportRows();
    return signAndNormalizeReports(this.admin, rows);
  }

  async listReviewReports(): Promise<Report[]> {
    const { data, error } = await this.admin
      .from("reports")
      .select(reportColumns())
      .eq("verification_status", "review_required")
      .order("created_at", { ascending: false })
      .limit(100);
    assertNoError(error);
    return signAndNormalizeReports(this.admin, (data || []) as unknown as RawReportRow[]);
  }

  async listAlerts(): Promise<Alert[]> {
    const { data, error } = await this.admin
      .from("alerts")
      .select("id,zone_id,title,message,severity,risk_score,triggered_by,created_at,zones(name)")
      .order("created_at", { ascending: false })
      .limit(100);
    assertNoError(error);
    return ((data || []) as Array<Alert & { zones?: { name?: string } | null }>).map((row) => {
      const rest = { ...row } as Alert & { zones?: { name?: string } | null };
      const zoneName = rest.zones?.name;
      delete rest.zones;
      return { ...rest, zone_name: zoneName };
    });
  }

  async listZoneHistory(zoneId: string, range: "24h" | "7d"): Promise<ZoneRiskHistoryPoint[]> {
    const windowMs = range === "7d" ? 7 * 24 * 60 * 60_000 : 24 * 60 * 60_000;
    const since = new Date(Date.now() - windowMs).toISOString();
    try {
      const { data, error } = await this.admin
        .from("zone_risk_history")
        .select("id,zone_id,rain_score,report_weight,risk_score,status,source,recorded_at")
        .eq("zone_id", zoneId)
        .gte("recorded_at", since)
        .order("recorded_at", { ascending: false })
        .order("seq", { ascending: false })
        .limit(range === "7d" ? 672 : 200);
      if (error || !data) return [];
      return (data as ZoneRiskHistoryPoint[]).reverse();
    } catch {
      return [];
    }
  }

  async createReport(input: CreateReportInput): Promise<Report> {
    const { data: zonesData, error: zonesError } = await this.admin.from("zones").select("id,lat,lng");
    assertNoError(zonesError);
    const zoneId = nearestZone((zonesData || []) as Pick<ZoneSnapshot, "id" | "lat" | "lng">[], input);
    const id = randomUUID();
    const verificationStatus = input.verificationStatus;
    let storedImageKey = "rejected:omitted";
    if (verificationStatus !== "rejected") {
      storedImageKey = `${id}.${extensionForMime(input.mime)}`;
      const { error: uploadError } = await this.admin.storage.from("report-photos").upload(storedImageKey, input.bytes, {
        contentType: input.mime,
        cacheControl: "3600",
        upsert: false,
      });
      if (uploadError) throw new Error(`Supabase Storage: ${uploadError.message}`);
    }
    const now = new Date().toISOString();
    const { data, error } = await this.admin.from("reports").insert({
      id,
      zone_id: zoneId,
      reporter_name: input.reporterName,
      lat: input.lat,
      lng: input.lng,
      image_url: storedImageKey,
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
      if (!storedImageKey.startsWith("rejected:")) {
        await this.admin.storage.from("report-photos").remove([storedImageKey]);
      }
      throw new Error(`Supabase: ${error.message}`);
    }
    const [signed] = await signAndNormalizeReports(this.admin, [data as unknown as RawReportRow]);
    return signed;
  }

  async findNearbyDuplicate(
    lat: number,
    lng: number,
    issueType: IssueType,
    windowMinutes = 10,
    radiusMeters = 30,
  ): Promise<Report | null> {
    const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
    const latDelta = Math.max(0.0005, radiusMeters / 110_574);
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const lngDelta = Math.max(0.0005, radiusMeters / (111_320 * cosLat));
    const { data, error } = await this.admin
      .from("reports")
      .select(reportColumns())
      .in("verification_status", ["verified", "review_required"])
      .eq("issue_type", issueType)
      .in("status", ["aktif", "ditangani", "menunggu_verifikasi"])
      .gte("created_at", since)
      .gte("lat", lat - latDelta)
      .lte("lat", lat + latDelta)
      .gte("lng", lng - lngDelta)
      .lte("lng", lng + lngDelta)
      .order("created_at", { ascending: false })
      .limit(100);
    assertNoError(error);
    const match = ((data || []) as unknown as RawReportRow[]).find((report) => distanceMeters({ lat, lng }, report) <= radiusMeters);
    if (!match) return null;
    const [signed] = await signAndNormalizeReports(this.admin, [match]);
    return signed;
  }

  async updateReportStatus(
    id: string,
    status: ManagedReportStatus,
    note?: string,
    actor = "petugas",
    proofImage?: ProofImageInput,
  ): Promise<Report | null> {
    const now = new Date().toISOString();
    const cleanNote = note?.trim();
    let uploadedKey: string | null = null;
    let previousProofKey: string | null = null;

    if (proofImage) {
      const { data: existing, error: existingErr } = await this.admin
        .from("reports")
        .select("id,resolution_image_url")
        .eq("id", id)
        .eq("verification_status", "verified")
        .maybeSingle();
      assertNoError(existingErr);
      if (!existing) return null;
      previousProofKey = (existing as { resolution_image_url?: string | null }).resolution_image_url ?? null;
      uploadedKey = `${id}-proof-${randomUUID()}.${extensionForMime(proofImage.mime)}`;
      const { error: uploadError } = await this.admin.storage.from("report-photos").upload(uploadedKey, proofImage.bytes, {
        contentType: proofImage.mime,
        cacheControl: "3600",
        upsert: false,
      });
      if (uploadError) throw new Error(`Supabase Storage: ${uploadError.message}`);
    }

    const patch: Record<string, unknown> = {
      status,
      resolved_at: status === "selesai" ? now : null,
      updated_at: now,
      ...(cleanNote ? { resolution_note: cleanNote } : {}),
      ...(uploadedKey ? { resolution_image_url: uploadedKey } : {}),
    };

    const { data, error } = await this.admin
      .from("reports")
      .update(patch)
      .eq("id", id)
      .eq("verification_status", "verified")
      .select(reportColumns())
      .maybeSingle();
    if (error || !data) {
      if (uploadedKey) {
        const { error: rmErr } = await this.admin.storage.from("report-photos").remove([uploadedKey]);
        if (rmErr) console.warn("[DERAS storage] rollback remove failed:", uploadedKey, rmErr.message);
      }
      assertNoError(error);
      return null;
    }
    if (
      uploadedKey &&
      previousProofKey &&
      !previousProofKey.startsWith("/") &&
      !previousProofKey.startsWith("rejected:") &&
      !/^https?:\/\//.test(previousProofKey)
    ) {
      const { error: rmErr } = await this.admin.storage.from("report-photos").remove([previousProofKey]);
      if (rmErr) console.warn("[DERAS storage] old proof remove failed:", previousProofKey, rmErr.message);
    }
    const { error: histErr } = await this.admin.from("report_status_history").insert({
      report_id: id,
      new_status: status,
      actor,
      note: cleanNote || null,
    });
    if (histErr) console.warn("[DERAS audit] status history insert failed:", histErr.message);
    const [signed] = await signAndNormalizeReports(this.admin, [data as unknown as RawReportRow]);
    return signed;
  }

  async moderateReport(id: string, input: ModerateReportInput): Promise<Report | null> {
    const now = new Date().toISOString();
    const cleanNote = input.note?.trim();
    const { data: current } = await this.admin
      .from("reports")
      .select("issue_type,severity,image_url")
      .eq("id", id)
      .eq("verification_status", "review_required")
      .maybeSingle();
    if (!current) return null;
    const curRow = current as { issue_type?: IssueType | null; severity?: Report["severity"]; image_url?: string | null };
    const preservedIssue =
      input.issue_type ??
      (curRow.issue_type && curRow.issue_type !== "tidak_valid" ? curRow.issue_type : "drainase_tersumbat");
    const preservedSeverity = input.severity ?? curRow.severity ?? "ringan";
    const updatePayload =
      input.action === "approve"
        ? {
            verification_status: "verified",
            ai_verified: true,
            status: "aktif",
            issue_type: preservedIssue,
            severity: preservedSeverity,
            rejection_reason: null,
            ai_verified_at: now,
            updated_at: now,
          }
        : {
            verification_status: "rejected",
            ai_verified: false,
            status: "ditolak",
            severity: null,
            image_url: "rejected:omitted",
            rejection_reason: cleanNote || "Ditolak melalui tinjauan petugas.",
            updated_at: now,
          };
    const { data, error } = await this.admin
      .from("reports")
      .update(updatePayload)
      .eq("id", id)
      .eq("verification_status", "review_required")
      .select(reportColumns())
      .maybeSingle();
    assertNoError(error);
    if (!data) return null;
    if (
      input.action === "reject" &&
      curRow.image_url &&
      !curRow.image_url.startsWith("/") &&
      !curRow.image_url.startsWith("rejected:") &&
      !/^https?:\/\//.test(curRow.image_url)
    ) {
      const { error: rmErr } = await this.admin.storage.from("report-photos").remove([curRow.image_url]);
      if (rmErr) console.warn("[DERAS storage] rejected image remove failed:", curRow.image_url, rmErr.message);
    }
    const { error: histErr } = await this.admin.from("report_status_history").insert({
      report_id: id,
      new_status: input.action === "approve" ? "aktif" : "ditolak",
      actor: input.actor,
      note: cleanNote || (input.action === "approve" ? "Disetujui melalui tinjauan petugas." : "Ditolak melalui tinjauan petugas."),
    });
    if (histErr) console.warn("[DERAS audit] moderation history insert failed:", histErr.message);
    const [signed] = await signAndNormalizeReports(this.admin, [data as unknown as RawReportRow]);
    return signed;
  }

  async deleteReport(id: string): Promise<boolean> {
    const { data: existing, error: fetchError } = await this.admin
      .from("reports")
      .select("id,image_url,resolution_image_url")
      .eq("id", id)
      .maybeSingle();
    assertNoError(fetchError);
    if (!existing) return false;
    const { error } = await this.admin.from("reports").delete().eq("id", id);
    assertNoError(error);
    const row = existing as { image_url: string; resolution_image_url?: string | null };
    const toRemove = [row.image_url, row.resolution_image_url].filter(
      (k): k is string => Boolean(k && !k.startsWith("/") && !k.startsWith("rejected:") && !/^https?:\/\//.test(k)),
    );
    if (toRemove.length > 0) {
      const { error: rmErr } = await this.admin.storage.from("report-photos").remove(toRemove);
      if (rmErr) console.warn("[DERAS storage] deleteReport remove failed:", toRemove, rmErr.message);
    }
    return true;
  }

  async createZone(input: CreateZoneRequest): Promise<ZoneSnapshot> {
    const defaultRadius = input.radius_meters === undefined
      ? (await this.getSettings()).default_zone_radius_meters
      : input.radius_meters;
    const { data, error } = await this.admin
      .from("zones")
      .insert({
        name: input.name,
        district: input.district,
        city: input.city,
        adm4_code: input.adm4_code,
        lat: input.lat,
        lng: input.lng,
        radius_meters: effectiveZoneRadius({ radius_meters: defaultRadius }),
        weather_source: "manual",
      })
      .select("id")
      .single();
    if (error?.code === "23505") throw new Error(`DUPLICATE_ADM4:${input.adm4_code}`);
    assertNoError(error);
    const { data: created, error: readError } = await this.admin
      .from("zone_snapshots")
      .select("id,name,district,city,adm4_code,lat,lng,radius_meters,observed_weather_condition,observed_rain_score,effective_weather_condition,effective_rain_score,report_weight,risk_score,status,weather_source,weather_observed_at,weather_expires_at,is_simulated,simulation_started_at,updated_at")
      .eq("id", (data as { id: string }).id)
      .single();
    assertNoError(readError);
    return created as ZoneSnapshot;
  }

  async updateZone(id: string, input: UpdateZoneRequest): Promise<ZoneSnapshot | null> {
    const payload: Record<string, unknown> = {};
    if (input.name !== undefined) payload.name = input.name;
    if (input.district !== undefined) payload.district = input.district;
    if (input.city !== undefined) payload.city = input.city;
    if (input.adm4_code !== undefined) payload.adm4_code = input.adm4_code;
    if (input.lat !== undefined) payload.lat = input.lat;
    if (input.lng !== undefined) payload.lng = input.lng;
    if (input.radius_meters !== undefined) payload.radius_meters = effectiveZoneRadius({ radius_meters: input.radius_meters });
    if (Object.keys(payload).length === 0) {
      const { data, error } = await this.admin
        .from("zone_snapshots")
        .select("id,name,district,city,adm4_code,lat,lng,radius_meters,observed_weather_condition,observed_rain_score,effective_weather_condition,effective_rain_score,report_weight,risk_score,status,weather_source,weather_observed_at,weather_expires_at,is_simulated,simulation_started_at,updated_at")
        .eq("id", id)
        .maybeSingle();
      assertNoError(error);
      return (data as ZoneSnapshot | null) ?? null;
    }
    const { data, error } = await this.admin.from("zones").update(payload).eq("id", id).select("id").maybeSingle();
    if (error?.code === "23505") throw new Error(`DUPLICATE_ADM4:${input.adm4_code}`);
    assertNoError(error);
    if (!data) return null;
    const { data: updated, error: readError } = await this.admin
      .from("zone_snapshots")
      .select("id,name,district,city,adm4_code,lat,lng,radius_meters,observed_weather_condition,observed_rain_score,effective_weather_condition,effective_rain_score,report_weight,risk_score,status,weather_source,weather_observed_at,weather_expires_at,is_simulated,simulation_started_at,updated_at")
      .eq("id", id)
      .single();
    assertNoError(readError);
    return updated as ZoneSnapshot;
  }

  async deleteZone(id: string): Promise<boolean> {
    const { data, error } = await this.admin.from("zones").delete().eq("id", id).select("id").maybeSingle();
    assertNoError(error);
    return Boolean(data);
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
    const { data, error } = await this.admin
      .from("alerts")
      .select("id,zone_id,title,message,severity,risk_score,triggered_by,created_at,zones(name)")
      .eq("id", id)
      .maybeSingle();
    assertNoError(error);
    if (!data) return null;
    const row = data as Alert & { zones?: { name?: string } | null };
    return { ...row, zone_name: row.zones?.name };
  }

  private async delivery(alertId: string, target: string): Promise<(DeliveryRecord & { updated_at?: string }) | null> {
    const { data, error } = await this.admin
      .from("alert_deliveries")
      .select("id,alert_id,status,attempt_count,updated_at")
      .eq("alert_id", alertId)
      .eq("channel", "telegram")
      .eq("target", target)
      .maybeSingle();
    assertNoError(error);
    return data as (DeliveryRecord & { updated_at?: string }) | null;
  }

  async claimTelegramDelivery(alertId: string, target: string): Promise<{ claimed: boolean; delivery: DeliveryRecord }> {
    const existing = await this.delivery(alertId, target);
    if (existing) {
      const pendingTooLong =
        existing.status === "pending" &&
        Boolean(existing.updated_at) &&
        Date.now() - Date.parse(existing.updated_at as string) > STALE_PENDING_DELIVERY_MS;
      if (existing.status === "sent" || (existing.status === "pending" && !pendingTooLong) || existing.attempt_count >= 5) {
        return { claimed: false, delivery: existing };
      }
      const allowedFrom = pendingTooLong ? "pending" : "failed";
      let query = this.admin
        .from("alert_deliveries")
        .update({ status: "pending", attempt_count: existing.attempt_count + 1, last_error: null, sent_at: null })
        .eq("id", existing.id)
        .eq("status", allowedFrom)
        .eq("attempt_count", existing.attempt_count);
      if (pendingTooLong) {
        query = query.lt("updated_at", new Date(Date.now() - STALE_PENDING_DELIVERY_MS).toISOString());
      }
      const { data, error } = await query
        .select("id,alert_id,status,attempt_count")
        .maybeSingle();
      assertNoError(error);
      if (!data) {
        const raced = await this.delivery(alertId, target);
        if (!raced) throw new Error("Pengiriman Telegram menghilang saat sedang diproses.");
        return { claimed: false, delivery: raced };
      }
      return { claimed: true, delivery: data as DeliveryRecord };
    }
    const { data, error } = await this.admin
      .from("alert_deliveries")
      .insert({ alert_id: alertId, channel: "telegram", target, status: "pending", attempt_count: 1 })
      .select("id,alert_id,status,attempt_count")
      .single();
    if (error) {
      if (error.code === "23505") {
        const raced = await this.delivery(alertId, target);
        if (raced) return { claimed: false, delivery: raced };
      }
      throw new Error(`Supabase: ${error.message}`);
    }
    return { claimed: true, delivery: data as DeliveryRecord };
  }

  async finishTelegramDelivery(
    alertId: string,
    target: string,
    status: "sent" | "failed",
    error?: string,
    attemptCount?: number,
  ): Promise<void> {
    let query = this.admin.from("alert_deliveries").update({
      status,
      last_error: error ? error.slice(0, 500) : null,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    }).eq("alert_id", alertId).eq("channel", "telegram").eq("target", target).eq("status", "pending");
    if (attemptCount !== undefined) {
      query = query.eq("attempt_count", attemptCount);
    }
    const { error: updateError } = await query;
    assertNoError(updateError);
  }

  private mapSupabaseUser(user: {
    id: string;
    email?: string;
    created_at: string;
    updated_at?: string;
    last_sign_in_at?: string | null;
    banned_until?: string;
    app_metadata?: Record<string, unknown>;
    user_metadata?: Record<string, unknown>;
  }): OfficerAccount {
    const role: OfficerRole =
      user.app_metadata?.role === "admin" || isAdminEmailFromEnv(user.email) ? "admin" : "petugas";
    const name =
      (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()) ||
      "Petugas";
    const banned = Boolean(user.banned_until && Date.parse(user.banned_until) > Date.now());
    return {
      id: user.id,
      name,
      email: user.email || "",
      role,
      active: !banned,
      provider: "supabase",
      created_at: user.created_at,
      updated_at: user.updated_at || user.created_at,
      last_login_at: user.last_sign_in_at ?? null,
    };
  }

  async listOfficers(): Promise<OfficerAccount[]> {
    const collected: OfficerAccount[] = [];
    for (let page = 1; page <= 100; page += 1) {
      const { data, error } = await this.admin.auth.admin.listUsers({ page, perPage: 200 });
      assertNoError(error);
      const batch = data?.users ?? [];
      collected.push(...batch.map((u) => this.mapSupabaseUser(u)));
      if (batch.length < 200) break;
    }
    return collected;
  }

  async createOfficer(input: CreateOfficerInput): Promise<OfficerAccount> {
    const { data, error } = await this.admin.auth.admin.createUser({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      email_confirm: true,
      user_metadata: { name: input.name.trim() },
      app_metadata: { role: input.role === "admin" ? "admin" : "officer" },
      ...(input.active === false ? { ban_duration: "87600h" } : {}),
    });
    if (error?.message?.toLowerCase().includes("already")) {
      throw new Error(`DUPLICATE_EMAIL:${input.email.trim().toLowerCase()}`);
    }
    assertNoError(error);
    if (!data?.user) throw new Error("Gagal membuat akun petugas di Supabase Auth.");
    return this.mapSupabaseUser(data.user);
  }

  async updateOfficer(id: string, input: UpdateOfficerInput): Promise<OfficerAccount | null> {
    if (input.role === "petugas" || input.active === false) {
      const officers = await this.listOfficers();
      const target = officers.find((o) => o.id === id);
      if (target && input.role === "petugas" && isAdminEmailFromEnv(target.email)) {
        throw new Error("ADMIN_ENV_OVERRIDE:Akun ini ditetapkan sebagai admin lewat ADMIN_EMAILS dan tidak bisa diturunkan dari panel.");
      }
      const activeAdmins = officers.filter((o) => o.active && o.role === "admin");
      if (target?.active && target.role === "admin" && activeAdmins.length <= 1) {
        throw new Error("LAST_ADMIN:Tidak dapat menonaktifkan atau menurunkan admin aktif terakhir.");
      }
    }
    const update: Record<string, unknown> = {};
    if (input.email !== undefined) update.email = input.email.trim().toLowerCase();
    if (input.password) update.password = input.password;
    if (input.name !== undefined) update.user_metadata = { name: input.name.trim() };
    if (input.role !== undefined) update.app_metadata = { role: input.role === "admin" ? "admin" : "officer" };
    if (input.active !== undefined) update.ban_duration = input.active ? "none" : "87600h";
    const { data, error } = await this.admin.auth.admin.updateUserById(id, update);
    if (error?.message?.toLowerCase().includes("not found")) return null;
    assertNoError(error);
    return data?.user ? this.mapSupabaseUser(data.user) : null;
  }

  async deleteOfficer(id: string): Promise<boolean> {
    const officers = await this.listOfficers();
    const target = officers.find((o) => o.id === id);
    if (!target) return false;
    if (isAdminEmailFromEnv(target.email)) {
      throw new Error("ADMIN_ENV_OVERRIDE:Akun ini ditetapkan sebagai admin lewat ADMIN_EMAILS dan tidak bisa dihapus dari panel.");
    }
    const activeAdmins = officers.filter((o) => o.active && o.role === "admin");
    if (target.active && target.role === "admin" && activeAdmins.length <= 1) {
      throw new Error("LAST_ADMIN:Tidak dapat menghapus admin aktif terakhir.");
    }
    const { error } = await this.admin.auth.admin.deleteUser(id);
    if (error?.message?.toLowerCase().includes("not found")) return false;
    assertNoError(error);
    return true;
  }

  async verifyLocalOfficerCredentials(): Promise<OfficerAccount | null> {
    return null;
  }

  async listAuditLog(limit = 50): Promise<AdminAuditEntry[]> {
    try {
      const { data, error } = await this.admin
        .from("admin_audit_log")
        .select("id,actor_id,actor_name,action,target_type,target_id,summary,created_at")
        .order("created_at", { ascending: false })
        .limit(Math.min(200, Math.max(1, limit)));
      if (error || !data) return [];
      return data as AdminAuditEntry[];
    } catch {
      return [];
    }
  }

  async appendAuditLog(entry: AppendAuditInput): Promise<AdminAuditEntry> {
    const { data, error } = await this.admin
      .from("admin_audit_log")
      .insert(entry)
      .select("id,actor_id,actor_name,action,target_type,target_id,summary,created_at")
      .single();
    if (error || !data) {
      console.error("[DERAS CRITICAL] admin_audit_log insert failed", {
        action: entry.action,
        target_type: entry.target_type,
        error: error?.message ?? "no data returned",
      });
      return {
        id: "unpersisted",
        ...entry,
        created_at: new Date().toISOString(),
      };
    }
    return data as AdminAuditEntry;
  }

  async getSettings(): Promise<OperationalSettings> {
    try {
      const { data, error } = await this.admin
        .from("operational_settings")
        .select("default_zone_radius_meters,waspada_threshold,siaga_threshold,weather_cache_minutes,report_rate_limit_max,public_redact_reporter")
        .eq("id", 1)
        .maybeSingle();
      if (error || !data) return { ...DEFAULT_OPERATIONAL_SETTINGS };
      return { ...DEFAULT_OPERATIONAL_SETTINGS, ...(data as Partial<OperationalSettings>) };
    } catch {
      return { ...DEFAULT_OPERATIONAL_SETTINGS };
    }
  }

  async updateSettings(patch: Partial<OperationalSettings>): Promise<OperationalSettings> {
    const { data: existing, error: readError } = await this.admin
      .from("operational_settings")
      .select("default_zone_radius_meters,waspada_threshold,siaga_threshold,weather_cache_minutes,report_rate_limit_max,public_redact_reporter")
      .eq("id", 1)
      .maybeSingle();
    assertNoError(readError);
    const current: OperationalSettings = {
      ...DEFAULT_OPERATIONAL_SETTINGS,
      ...((existing as Partial<OperationalSettings> | null) ?? {}),
    };
    const next: OperationalSettings = { ...current, ...patch };
    if (next.siaga_threshold <= next.waspada_threshold) {
      throw new Error("INVALID_THRESHOLDS:Ambang SIAGA harus lebih besar dari WASPADA.");
    }
    const { data, error } = await this.admin
      .from("operational_settings")
      .upsert({ id: 1, ...next, updated_at: new Date().toISOString() })
      .select("default_zone_radius_meters,waspada_threshold,siaga_threshold,weather_cache_minutes,report_rate_limit_max,public_redact_reporter")
      .single();
    assertNoError(error);
    return data as OperationalSettings;
  }
}
