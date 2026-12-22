import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
  AdminAuditEntry,
  Alert,
  CreateZoneRequest,
  DashboardSnapshot,
  IssueType,
  ManagedReportStatus,
  OfficerAccount,
  OperationalSettings,
  Report,
  UpdateZoneRequest,
  WeatherReading,
  ZoneRiskHistoryPoint,
  ZoneSnapshot,
} from "@/types/deras";
import { createDemoState, DEFAULT_OPERATIONAL_SETTINGS, type LocalState, type StoredOfficerAccount } from "@/lib/demo-data";
import { createLocalMediaUrl, verifyLocalMediaSignature, type LocalMediaKind } from "@/lib/local-media";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { calculateZoneRisk, distanceMeters, effectiveZoneRadius, nearestZone } from "@/lib/risk";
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

const LOCK_DIRECTORY = "repository.lock";
const LOCK_TIMEOUT_MS = 15_000;
const STALE_LOCK_MS = 30_000;
const STALE_PENDING_DELIVERY_MS = 2 * 60_000;

function clone<T>(value: T): T {
  return structuredClone(value);
}

function publicReports(reports: Report[]): Report[] {
  return reports
    .filter((report) => report.verification_status === "verified")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function reviewReports(reports: Report[]): Report[] {
  return reports
    .filter((report) => report.verification_status === "review_required")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function toPublicOfficer(stored: StoredOfficerAccount): OfficerAccount {
  const copy = { ...stored } as Partial<StoredOfficerAccount>;
  delete copy.password_hash;
  return copy as OfficerAccount;
}

function extensionForMimeFromPath(filePath: string): string | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

export function defaultLocalDataDirectory(): string {
  if (process.env.DERAS_DATA_DIR?.trim()) return process.env.DERAS_DATA_DIR.trim();
  if (process.env.VERCEL === "1" || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), "deras-data");
  }
  return path.join(process.cwd(), ".data");
}

/** Atomic JSON writes and an inter-process lock keep concurrent demo instances safe. */
export class LocalRepository implements DerasRepository {
  readonly mode = "local" as const;

  constructor(public readonly dataDirectory = defaultLocalDataDirectory()) {}

  private get statePath() { return path.join(this.dataDirectory, "state.json"); }
  private get lockPath() { return path.join(this.dataDirectory, LOCK_DIRECTORY); }

  private async acquireLock(): Promise<() => Promise<void>> {
    await mkdir(this.dataDirectory, { recursive: true });
    const started = Date.now();
    while (true) {
      try {
        await mkdir(this.lockPath);
        try {
          await writeFile(path.join(this.lockPath, "owner"), `${process.pid}\n${Date.now()}`, "utf8").catch((error) => {
            console.error("[DERAS local] Cannot write lock owner", { pid: process.pid, code: (error as NodeJS.ErrnoException).code, lock: this.lockPath });
            throw error;
          });
        } catch (error) {
          await rm(this.lockPath, { recursive: true, force: true, maxRetries: 8, retryDelay: 25 });
          throw error;
        }
        return async () => {
          await rm(this.lockPath, { recursive: true, force: true, maxRetries: 8, retryDelay: 25 });
        };
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (code !== "EEXIST" && code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") throw error;
        try {
          const info = await stat(this.lockPath);
          if (Date.now() - info.mtimeMs > STALE_LOCK_MS) {
            await rm(this.lockPath, { recursive: true, force: true });
            continue;
          }
        } catch (statError) {
          const statCode = (statError as NodeJS.ErrnoException).code ?? "";
          if (statCode !== "ENOENT" && statCode !== "EPERM" && statCode !== "EBUSY" && statCode !== "EACCES") throw statError;
        }
        if (Date.now() - started >= LOCK_TIMEOUT_MS) {
          const owner = await readFile(path.join(this.lockPath, "owner"), "utf8").catch(() => "<unavailable>");
          console.error("[DERAS local] Lock timeout", { owner: owner.trim(), waiterPid: process.pid, lock: this.lockPath });
          throw new Error("Repository lokal sibuk melebihi batas waktu. Silakan coba kembali.");
        }
        await new Promise((resolve) => setTimeout(resolve, 20 + Math.floor(Math.random() * 30)));
      }
    }
  }

  private async readUnlocked(): Promise<LocalState> {
    try {
      const raw = await readFile(this.statePath, "utf8");
      const state = JSON.parse(raw) as LocalState;
      if (state.version !== 1 || !Array.isArray(state.zones) || !Array.isArray(state.reports) || !Array.isArray(state.alerts)) {
        throw new Error("Format state repository lokal tidak dikenali.");
      }
      if (!Array.isArray(state.deliveries)) state.deliveries = [];
      let dirty = false;
      if (typeof state.mediaSecret !== "string" || state.mediaSecret.length < 32) {
        state.mediaSecret = randomBytes(32).toString("hex");
        dirty = true;
      }
      if (typeof state.sessionSecret !== "string" || state.sessionSecret.length < 32) {
        state.sessionSecret = randomBytes(32).toString("hex");
        dirty = true;
      }
      if (dirty) await this.writeUnlocked(state);
      return state;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const state = createDemoState(new Date(), randomBytes(32).toString("hex"));
      state.sessionSecret = randomBytes(32).toString("hex");
      await this.writeUnlocked(state);
      return state;
    }
  }

  private async writeUnlocked(state: LocalState): Promise<void> {
    await mkdir(this.dataDirectory, { recursive: true });
    const temporary = path.join(this.dataDirectory, `state-${process.pid}-${randomUUID()}.tmp`);
    const handle = await open(temporary, "wx");
    try {
      await handle.writeFile(JSON.stringify(state, null, 2), "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await rename(temporary, this.statePath);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  private async read<T>(reader: (state: LocalState) => T | Promise<T>): Promise<T> {
    const release = await this.acquireLock();
    try {
      return await reader(await this.readUnlocked());
    } finally {
      await release();
    }
  }

  private async transaction<T>(mutator: (state: LocalState) => T | Promise<T>): Promise<T> {
    const release = await this.acquireLock();
    try {
      const state = await this.readUnlocked();
      const result = await mutator(state);
      await this.writeUnlocked(state);
      return result;
    } finally {
      await release();
    }
  }

  private withSignedUrls(state: LocalState, reports: Report[]): Report[] {
    return reports.map((report) => ({
      ...clone(report),
      image_url: report.image_url.startsWith("local:images/")
        ? createLocalMediaUrl(report.id, state.mediaSecret, Date.now(), "report")
        : report.image_url,
      resolution_image_url: report.resolution_image_url?.startsWith("local:images/")
        ? createLocalMediaUrl(report.id, state.mediaSecret, Date.now(), "proof")
        : report.resolution_image_url ?? null,
    }));
  }

  private thresholdsFromState(state: LocalState) {
    const settings = { ...DEFAULT_OPERATIONAL_SETTINGS, ...(state.settings ?? {}) };
    return { waspada: settings.waspada_threshold, siaga: settings.siaga_threshold };
  }

  private snapshotFromState(state: LocalState): DashboardSnapshot {
    const zones = clone(state.zones).sort((a, b) => b.risk_score - a.risk_score || a.name.localeCompare(b.name));
    const names = new Map(state.zones.map((zone) => [zone.id, zone.name]));
    return {
      zones,
      reports: this.withSignedUrls(state, publicReports(state.reports)),
      alerts: clone(state.alerts)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((alert) => ({ ...alert, zone_name: names.get(alert.zone_id) }))
        .slice(0, 100),
      mode: "local",
      thresholds: this.thresholdsFromState(state),
      updated_at: new Date().toISOString(),
    };
  }

  async getOrCreateSessionSecret(): Promise<string> {
    return this.read((state) => state.sessionSecret || state.mediaSecret);
  }

  async snapshot(): Promise<DashboardSnapshot> {
    return this.read((state) => this.snapshotFromState(state));
  }

  async listZones(): Promise<ZoneSnapshot[]> {
    return this.read((state) =>
      clone(state.zones).sort((a, b) => b.risk_score - a.risk_score || a.name.localeCompare(b.name)),
    );
  }

  async listReports(): Promise<Report[]> {
    return this.read((state) => this.withSignedUrls(state, publicReports(state.reports)));
  }

  async listReviewReports(): Promise<Report[]> {
    return this.read((state) => this.withSignedUrls(state, reviewReports(state.reports)));
  }

  async listAlerts(): Promise<Alert[]> {
    return this.read((state) => {
      const names = new Map(state.zones.map((zone) => [zone.id, zone.name]));
      return clone(state.alerts)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((alert) => ({ ...alert, zone_name: names.get(alert.zone_id) }))
        .slice(0, 100);
    });
  }

  async listZoneHistory(zoneId: string, range: "24h" | "7d"): Promise<ZoneRiskHistoryPoint[]> {
    return this.read((state) => {
      const windowMs = range === "7d" ? 7 * 24 * 60 * 60_000 : 24 * 60 * 60_000;
      const cutoff = Date.now() - windowMs;
      const limit = range === "7d" ? 672 : 200;
      return clone(state.zoneHistory ?? [])
        .filter((entry) => entry.zone_id === zoneId && Date.parse(entry.recorded_at) >= cutoff)
        .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
        .slice(-limit);
    });
  }

  private affectedZoneIdsForPoint(state: LocalState, point: { lat: number; lng: number }): string[] {
    return state.zones
      .filter((zone) => distanceMeters(zone, point) <= effectiveZoneRadius(zone))
      .map((zone) => zone.id);
  }

  private recalculate(state: LocalState, zoneIds: Iterable<string>): number {
    let alertsCreated = 0;
    const now = new Date().toISOString();
    const thresholds = this.thresholdsFromState(state);
    for (const zoneId of zoneIds) {
      const zone = state.zones.find((candidate) => candidate.id === zoneId);
      if (!zone) continue;
      const radius = effectiveZoneRadius(zone);
      zone.radius_meters = radius;
      const previousStatus = zone.status;
      const risk = calculateZoneRisk(zone, state.reports, radius, thresholds);
      zone.effective_rain_score = risk.rain_score;
      zone.effective_weather_condition = zone.is_simulated
        ? "Hujan Ekstrem (Simulasi)"
        : zone.observed_weather_condition;
      zone.report_weight = risk.report_weight;
      zone.risk_score = risk.risk_score;
      zone.status = risk.status;
      zone.updated_at = now;
      if (!Array.isArray(state.zoneHistory)) state.zoneHistory = [];
      const lastPoint = [...state.zoneHistory].reverse().find((entry) => entry.zone_id === zone.id);
      const changed =
        !lastPoint ||
        lastPoint.risk_score !== risk.risk_score ||
        lastPoint.rain_score !== risk.rain_score ||
        lastPoint.status !== risk.status;
      const elapsed = lastPoint ? Date.parse(now) - Date.parse(lastPoint.recorded_at) : Infinity;
      if (changed || elapsed >= 14 * 60_000) {
        state.zoneHistory.push({
          id: randomUUID(),
          zone_id: zone.id,
          rain_score: risk.rain_score,
          report_weight: risk.report_weight,
          risk_score: risk.risk_score,
          status: risk.status,
          source: zone.is_simulated ? "simulasi" : zone.weather_source,
          recorded_at: now,
        });
        if (state.zoneHistory.length > 3000) {
          state.zoneHistory = state.zoneHistory.slice(-3000);
        }
      }
      if (previousStatus === risk.status) continue;
      state.statusTransitions += 1;
      if (risk.status === "siaga") {
        const simulated = zone.is_simulated;
        state.alerts.push({
          id: randomUUID(),
          zone_id: zone.id,
          title: `${simulated ? "SIMULASI " : ""}SIAGA BANJIR - ${zone.name}`,
          message: `${simulated ? "SIMULASI DEMO, bukan keadaan darurat aktual. " : ""}Skor risiko ${risk.risk_score}: hujan ${risk.rain_score} + bobot drainase ${risk.report_weight}. Warga dalam radius ${radius} m diminta waspada dan petugas perlu memeriksa prioritas pembersihan.`,
          severity: "siaga",
          risk_score: risk.risk_score,
          triggered_by: simulated ? "simulasi" : "otomatis",
          created_at: now,
          zone_name: zone.name,
        });
        alertsCreated += 1;
      }
    }
    return alertsCreated;
  }

  async createReport(input: CreateReportInput): Promise<Report> {
    const id = randomUUID();
    const isRejected = input.verificationStatus === "rejected";
    const extension = extensionForMime(input.mime);
    const imagePath = isRejected ? "rejected:omitted" : `local:images/${id}.${extension}`;
    const status = input.verificationStatus === "verified"
      ? "aktif"
      : isRejected ? "ditolak" : "menunggu_verifikasi";
    const now = new Date().toISOString();
    await this.transaction(async (state) => {
      const report: Report = {
        id,
        zone_id: nearestZone(state.zones, input),
        reporter_name: input.reporterName,
        lat: input.lat,
        lng: input.lng,
        image_url: imagePath,
        description: input.description,
        verification_status: input.verificationStatus,
        ai_verified: input.verificationStatus === "verified",
        issue_type: input.verification.issue_type,
        severity: isRejected ? null : input.verification.severity,
        ai_confidence: input.verification.confidence,
        ai_summary: input.verification.summary,
        recommended_action: input.verification.recommended_action,
        rejection_reason: input.verification.rejection_reason ?? null,
        ai_model: input.aiModel,
        verification_mode: input.verificationMode,
        status,
        is_demo: false,
        resolved_at: null,
        created_at: now,
        updated_at: now,
      };
      if (isRejected) {
        state.reports.push(report);
        return;
      }
      const relative = imagePath.slice("local:".length);
      const destination = path.join(this.dataDirectory, relative);
      await mkdir(path.dirname(destination), { recursive: true });
      try {
        await writeFile(destination, input.bytes, { flag: "wx" });
        state.reports.push(report);
        if (input.verificationStatus === "verified") {
          this.recalculate(state, this.affectedZoneIdsForPoint(state, input));
        }
      } catch (error) {
        await rm(destination, { force: true });
        throw error;
      }
    });
    return this.read((state) => {
      const report = state.reports.find((candidate) => candidate.id === id);
      if (!report) throw new Error("Laporan tidak ditemukan setelah disimpan.");
      return this.withSignedUrls(state, [report])[0];
    });
  }

  async findNearbyDuplicate(
    lat: number,
    lng: number,
    issueType: IssueType,
    windowMinutes = 10,
    radiusMeters = 30,
  ): Promise<Report | null> {
    return this.read((state) => {
      const cutoff = Date.now() - windowMinutes * 60_000;
      const match = state.reports.find((report) => {
        if (report.verification_status !== "verified" && report.verification_status !== "review_required") return false;
        if (report.status !== "aktif" && report.status !== "ditangani" && report.status !== "menunggu_verifikasi") return false;
        if (report.issue_type !== issueType) return false;
        if (Date.parse(report.created_at) < cutoff) return false;
        return distanceMeters({ lat, lng }, report) <= radiusMeters;
      });
      return match ? this.withSignedUrls(state, [match])[0] : null;
    });
  }

  async updateReportStatus(
    id: string,
    status: ManagedReportStatus,
    note?: string,
    actor = "petugas-lokal",
    proofImage?: ProofImageInput,
  ): Promise<Report | null> {
    return this.transaction(async (state) => {
      const report = state.reports.find((candidate) => candidate.id === id);
      if (!report || report.verification_status !== "verified") return null;
      const now = new Date().toISOString();
      const previousProof = report.resolution_image_url;
      let createdProofDest: string | null = null;
      if (proofImage) {
        const ext = extensionForMime(proofImage.mime);
        const rel = `images/${id}-proof-${randomUUID()}.${ext}`;
        const dest = path.join(this.dataDirectory, rel);
        await mkdir(path.dirname(dest), { recursive: true });
        await writeFile(dest, proofImage.bytes, { flag: "wx" });
        createdProofDest = dest;
        report.resolution_image_url = `local:${rel}`;
      }
      try {
        report.status = status;
        report.resolved_at = status === "selesai" ? now : null;
        report.updated_at = now;
        const cleanNote = note?.trim();
        if (cleanNote) report.resolution_note = cleanNote;
        report.status_history = [
          ...(report.status_history ?? []),
          { status, at: now, actor, ...(cleanNote ? { note: cleanNote } : {}) },
        ].slice(-20);
        this.recalculate(state, this.affectedZoneIdsForPoint(state, report));
      } catch (error) {
        if (createdProofDest) await rm(createdProofDest, { force: true });
        report.resolution_image_url = previousProof;
        throw error;
      }
      if (proofImage && previousProof?.startsWith("local:images/")) {
        const oldResolved = path.resolve(this.dataDirectory, previousProof.slice("local:".length));
        if (oldResolved.startsWith(path.resolve(this.dataDirectory) + path.sep)) {
          await rm(oldResolved, { force: true });
        }
      }
      return this.withSignedUrls(state, [report])[0];
    });
  }

  async moderateReport(id: string, input: ModerateReportInput): Promise<Report | null> {
    return this.transaction(async (state) => {
      const report = state.reports.find((candidate) => candidate.id === id);
      if (!report || report.verification_status !== "review_required") return null;
      const now = new Date().toISOString();
      const cleanNote = input.note?.trim();
      if (input.action === "approve") {
        report.verification_status = "verified";
        report.ai_verified = true;
        report.status = "aktif";
        report.issue_type = input.issue_type ?? (report.issue_type === "tidak_valid" ? "drainase_tersumbat" : report.issue_type);
        report.severity = input.severity ?? report.severity ?? "ringan";
        report.rejection_reason = null;
        report.updated_at = now;
        report.status_history = [
          ...(report.status_history ?? []),
          { status: "aktif" as const, at: now, actor: input.actor, note: cleanNote || "Disetujui melalui tinjauan petugas." },
        ].slice(-20);
      } else {
        const previousImage = report.image_url;
        report.verification_status = "rejected";
        report.ai_verified = false;
        report.status = "ditolak";
        report.severity = null;
        report.image_url = "rejected:omitted";
        report.rejection_reason = cleanNote || "Ditolak melalui tinjauan petugas.";
        report.updated_at = now;
        report.status_history = [
          ...(report.status_history ?? []),
          { status: "ditolak" as const, at: now, actor: input.actor, note: report.rejection_reason },
        ].slice(-20);
        if (previousImage.startsWith("local:images/")) {
          const resolved = path.resolve(this.dataDirectory, previousImage.slice("local:".length));
          if (resolved.startsWith(path.resolve(this.dataDirectory) + path.sep)) {
            await rm(resolved, { force: true });
          }
        }
      }
      this.recalculate(state, this.affectedZoneIdsForPoint(state, report));
      return this.withSignedUrls(state, [report])[0];
    });
  }

  async deleteReport(id: string): Promise<boolean> {
    return this.transaction(async (state) => {
      const index = state.reports.findIndex((candidate) => candidate.id === id);
      if (index < 0) return false;
      const [removed] = state.reports.splice(index, 1);
      if (removed.image_url.startsWith("local:images/")) {
        const relative = removed.image_url.slice("local:".length);
        const resolved = path.resolve(this.dataDirectory, relative);
        if (resolved.startsWith(path.resolve(this.dataDirectory) + path.sep)) {
          await rm(resolved, { force: true });
        }
      }
      if (removed.resolution_image_url?.startsWith("local:images/")) {
        const relProof = removed.resolution_image_url.slice("local:".length);
        const resolvedProof = path.resolve(this.dataDirectory, relProof);
        if (resolvedProof.startsWith(path.resolve(this.dataDirectory) + path.sep)) {
          await rm(resolvedProof, { force: true });
        }
      }
      this.recalculate(state, this.affectedZoneIdsForPoint(state, removed));
      return true;
    });
  }

  async createZone(input: CreateZoneRequest): Promise<ZoneSnapshot> {
    return this.transaction((state) => {
      if (state.zones.some((zone) => zone.adm4_code === input.adm4_code)) {
        throw new Error(`DUPLICATE_ADM4:${input.adm4_code}`);
      }
      const now = new Date().toISOString();
      const defaultRadius = state.settings?.default_zone_radius_meters ?? DEFAULT_OPERATIONAL_SETTINGS.default_zone_radius_meters;
      const radius = effectiveZoneRadius({ radius_meters: input.radius_meters ?? defaultRadius });
      const zone: ZoneSnapshot = {
        id: randomUUID(),
        name: input.name,
        district: input.district,
        city: input.city,
        adm4_code: input.adm4_code,
        lat: input.lat,
        lng: input.lng,
        radius_meters: radius,
        observed_weather_condition: "Belum diperbarui",
        observed_rain_score: 1,
        effective_weather_condition: "Belum diperbarui",
        effective_rain_score: 1,
        report_weight: 0,
        risk_score: 1,
        status: "aman",
        weather_source: "seed_manual",
        weather_observed_at: now,
        weather_expires_at: new Date(Date.now() + 3 * 3_600_000).toISOString(),
        is_simulated: false,
        simulation_started_at: null,
        updated_at: now,
      };
      state.zones.push(zone);
      this.recalculate(state, [zone.id]);
      return clone(zone);
    });
  }

  async updateZone(id: string, input: UpdateZoneRequest): Promise<ZoneSnapshot | null> {
    return this.transaction((state) => {
      const zone = state.zones.find((candidate) => candidate.id === id);
      if (!zone) return null;
      if (
        input.adm4_code &&
        input.adm4_code !== zone.adm4_code &&
        state.zones.some((candidate) => candidate.id !== id && candidate.adm4_code === input.adm4_code)
      ) {
        throw new Error(`DUPLICATE_ADM4:${input.adm4_code}`);
      }
      if (input.name !== undefined) zone.name = input.name;
      if (input.district !== undefined) zone.district = input.district;
      if (input.city !== undefined) zone.city = input.city;
      if (input.adm4_code !== undefined) zone.adm4_code = input.adm4_code;
      if (input.lat !== undefined) zone.lat = input.lat;
      if (input.lng !== undefined) zone.lng = input.lng;
      if (input.radius_meters !== undefined) zone.radius_meters = effectiveZoneRadius({ radius_meters: input.radius_meters });
      this.recalculate(state, [zone.id]);
      return clone(zone);
    });
  }

  async deleteZone(id: string): Promise<boolean> {
    return this.transaction((state) => {
      const index = state.zones.findIndex((candidate) => candidate.id === id);
      if (index < 0) return false;
      state.zones.splice(index, 1);
      for (const report of state.reports) {
        if (report.zone_id === id) {
          report.zone_id = nearestZone(state.zones, report);
        }
      }
      state.alerts = state.alerts.filter((alert) => alert.zone_id !== id);
      if (Array.isArray(state.zoneHistory)) {
        state.zoneHistory = state.zoneHistory.filter((entry) => entry.zone_id !== id);
      }
      return true;
    });
  }

  async setSimulation(enabled: boolean, zoneIds?: string[]): Promise<SimulationResult> {
    return this.transaction((state) => {
      const selected = new Set(zoneIds ?? state.zones.map((zone) => zone.id));
      const affected: string[] = [];
      const now = new Date().toISOString();
      for (const zone of state.zones) {
        if (!selected.has(zone.id)) continue;
        const radius = effectiveZoneRadius(zone);
        if (
          enabled &&
          !state.reports.some((report) =>
            report.verification_status === "verified" &&
            (report.status === "aktif" || report.status === "ditangani") &&
            distanceMeters(zone, report) <= radius,
          )
        ) continue;
        zone.is_simulated = enabled;
        zone.simulation_started_at = enabled ? now : null;
        affected.push(zone.id);
      }
      const alertsTriggered = this.recalculate(state, affected);
      return { alertsTriggered, affectedZones: affected.length };
    });
  }

  async applyWeather(reading: WeatherReading): Promise<number> {
    return this.transaction((state) => {
      const zones = state.zones.filter((zone) => zone.adm4_code === reading.adm4);
      for (const zone of zones) {
        zone.observed_weather_condition = reading.condition;
        zone.observed_rain_score = reading.rain_score;
        zone.weather_source = reading.source;
        zone.weather_observed_at = reading.observed_at;
        zone.weather_expires_at = reading.expires_at;
      }
      this.recalculate(state, zones.map((zone) => zone.id));
      return zones.length;
    });
  }

  async getAlert(id: string): Promise<Alert | null> {
    return this.read((state) => {
      const alert = state.alerts.find((candidate) => candidate.id === id);
      return alert ? { ...clone(alert), zone_name: state.zones.find((zone) => zone.id === alert.zone_id)?.name } : null;
    });
  }

  async claimTelegramDelivery(alertId: string, target: string): Promise<{ claimed: boolean; delivery: DeliveryRecord }> {
    return this.transaction((state) => {
      let record = state.deliveries.find((delivery) => delivery.alert_id === alertId && delivery.channel === "telegram" && delivery.target === target);
      if (record) {
        const pendingTooLong =
          record.status === "pending" &&
          Date.now() - Date.parse(record.updated_at) > STALE_PENDING_DELIVERY_MS;
        if (record.status === "sent" || (record.status === "pending" && !pendingTooLong)) {
          return { claimed: false, delivery: clone(record) };
        }
      }
      const now = new Date().toISOString();
      if (!record) {
        record = {
          id: randomUUID(),
          alert_id: alertId,
          channel: "telegram",
          target,
          status: "pending",
          attempt_count: 0,
          last_error: null,
          sent_at: null,
          updated_at: now,
        };
        state.deliveries.push(record);
      }
      record.status = "pending";
      record.attempt_count += 1;
      record.last_error = null;
      record.sent_at = null;
      record.updated_at = now;
      return { claimed: true, delivery: clone(record) };
    });
  }

  async finishTelegramDelivery(
    alertId: string,
    target: string,
    status: "sent" | "failed",
    error?: string,
    attemptCount?: number,
  ): Promise<void> {
    await this.transaction((state) => {
      const record = state.deliveries.find((delivery) => delivery.alert_id === alertId && delivery.channel === "telegram" && delivery.target === target);
      if (!record || record.status !== "pending") return;
      if (attemptCount !== undefined && record.attempt_count !== attemptCount) return;
      record.status = status;
      record.last_error = error ? error.slice(0, 500) : null;
      record.sent_at = status === "sent" ? new Date().toISOString() : null;
      record.updated_at = new Date().toISOString();
    });
  }

  async getMedia(
    id: string,
    expires: string | null,
    providedSignature: string | null,
    kind: LocalMediaKind = "report",
  ): Promise<{ bytes: Buffer; mime: string } | null> {
    return this.read(async (state) => {
      if (!verifyLocalMediaSignature(id, expires, providedSignature, state.mediaSecret, Date.now(), kind)) return null;
      const report = state.reports.find((candidate) => candidate.id === id);
      const targetUrl = kind === "proof" ? report?.resolution_image_url : report?.image_url;
      if (!targetUrl || !targetUrl.startsWith("local:images/")) return null;
      const relative = targetUrl.slice("local:".length);
      const resolved = path.resolve(this.dataDirectory, relative);
      if (!resolved.startsWith(path.resolve(this.dataDirectory) + path.sep)) return null;
      try {
        const bytes = await readFile(resolved);
        const mime = extensionForMimeFromPath(resolved);
        return mime ? { bytes, mime } : null;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    });
  }

  async listOfficers(): Promise<OfficerAccount[]> {
    return this.read((state) =>
      (state.officers ?? [])
        .map(toPublicOfficer)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  }

  async createOfficer(input: CreateOfficerInput): Promise<OfficerAccount> {
    return this.transaction((state) => {
      const normalizedEmail = input.email.trim().toLowerCase();
      if (!Array.isArray(state.officers)) state.officers = [];
      if (state.officers.some((o) => o.email.toLowerCase() === normalizedEmail)) {
        throw new Error(`DUPLICATE_EMAIL:${normalizedEmail}`);
      }
      const now = new Date().toISOString();
      const stored: StoredOfficerAccount = {
        id: randomUUID(),
        name: input.name.trim(),
        email: normalizedEmail,
        role: input.role,
        active: input.active ?? true,
        provider: "local",
        password_hash: hashPassword(input.password),
        created_at: now,
        updated_at: now,
        last_login_at: null,
      };
      state.officers.push(stored);
      return toPublicOfficer(stored);
    });
  }

  async updateOfficer(id: string, input: UpdateOfficerInput): Promise<OfficerAccount | null> {
    return this.transaction((state) => {
      const list = state.officers ?? [];
      const target = list.find((o) => o.id === id);
      if (!target) return null;
      if ((input.active === false || input.role === "petugas") && target.active && target.role === "admin") {
        const activeAdmins = list.filter((o) => o.active && o.role === "admin");
        if (activeAdmins.length <= 1) {
          throw new Error("LAST_ADMIN:Tidak dapat menonaktifkan atau menurunkan admin aktif terakhir.");
        }
      }
      if (input.email !== undefined) {
        const nextEmail = input.email.trim().toLowerCase();
        if (list.some((o) => o.id !== id && o.email.toLowerCase() === nextEmail)) {
          throw new Error(`DUPLICATE_EMAIL:${nextEmail}`);
        }
        target.email = nextEmail;
      }
      if (input.name !== undefined) target.name = input.name.trim();
      if (input.role !== undefined) target.role = input.role;
      if (input.active !== undefined) target.active = input.active;
      if (input.password) target.password_hash = hashPassword(input.password);
      target.updated_at = new Date().toISOString();
      return toPublicOfficer(target);
    });
  }

  async deleteOfficer(id: string): Promise<boolean> {
    return this.transaction((state) => {
      if (!Array.isArray(state.officers)) return false;
      const index = state.officers.findIndex((o) => o.id === id);
      if (index < 0) return false;
      const target = state.officers[index];
      if (target.active && target.role === "admin") {
        const activeAdmins = state.officers.filter((o) => o.active && o.role === "admin");
        if (activeAdmins.length <= 1) {
          throw new Error("LAST_ADMIN:Tidak dapat menghapus admin aktif terakhir.");
        }
      }
      state.officers.splice(index, 1);
      return true;
    });
  }

  async verifyLocalOfficerCredentials(email: string, password: string): Promise<OfficerAccount | null> {
    return this.transaction((state) => {
      const normalized = email.trim().toLowerCase();
      const target = (state.officers ?? []).find((o) => o.email.toLowerCase() === normalized);
      if (!target || !target.active) return null;
      if (!verifyPassword(password, target.password_hash)) return null;
      target.last_login_at = new Date().toISOString();
      return toPublicOfficer(target);
    });
  }

  async listAuditLog(limit = 50): Promise<AdminAuditEntry[]> {
    return this.read((state) =>
      clone(state.auditLog ?? [])
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, Math.min(200, Math.max(1, limit))),
    );
  }

  async appendAuditLog(entry: AppendAuditInput): Promise<AdminAuditEntry> {
    return this.transaction((state) => {
      const full: AdminAuditEntry = {
        id: randomUUID(),
        ...entry,
        created_at: new Date().toISOString(),
      };
      state.auditLog = [...(state.auditLog ?? []), full].slice(-200);
      return clone(full);
    });
  }

  async getSettings(): Promise<OperationalSettings> {
    return this.read((state) => ({
      ...DEFAULT_OPERATIONAL_SETTINGS,
      ...(state.settings ?? {}),
    }));
  }

  async updateSettings(patch: Partial<OperationalSettings>): Promise<OperationalSettings> {
    return this.transaction((state) => {
      const next: OperationalSettings = {
        ...DEFAULT_OPERATIONAL_SETTINGS,
        ...(state.settings ?? {}),
        ...patch,
      };
      if (next.siaga_threshold <= next.waspada_threshold) {
        throw new Error("INVALID_THRESHOLDS:Ambang SIAGA harus lebih besar dari WASPADA.");
      }
      state.settings = next;
      if (patch.waspada_threshold !== undefined || patch.siaga_threshold !== undefined) {
        this.recalculate(state, state.zones.map((zone) => zone.id));
      }
      return clone(next);
    });
  }
}
