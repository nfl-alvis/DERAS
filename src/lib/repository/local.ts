import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";

import path from "node:path";
import type { Alert, DashboardSnapshot, Report, WeatherReading } from "@/types/deras";
import { createDemoState, type LocalState } from "@/lib/demo-data";
import { createLocalMediaUrl, verifyLocalMediaSignature } from "@/lib/local-media";
import { calculateZoneRisk, distanceMeters, nearestZone } from "@/lib/risk";
import { extensionForMime } from "@/lib/validation";
import type { CreateReportInput, DeliveryRecord, DerasRepository, SimulationResult } from "@/lib/repository/types";

const LOCK_DIRECTORY = "repository.lock";
const LOCK_TIMEOUT_MS = 15_000;
const STALE_LOCK_MS = 30_000;

function clone<T>(value: T): T {
  return structuredClone(value);
}

function publicReports(reports: Report[]): Report[] {
  return reports
    .filter((report) => report.verification_status === "verified")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Atomic JSON writes and an inter-process lock keep concurrent demo instances safe. */
export class LocalRepository implements DerasRepository {
  readonly mode = "local" as const;

  constructor(public readonly dataDirectory = process.env.DERAS_DATA_DIR || path.join(process.cwd(), ".data")) {}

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
        if (code !== "EEXIST" && code !== "EPERM" && code !== "EBUSY") throw error;
        try {
          const info = await stat(this.lockPath);
          if (Date.now() - info.mtimeMs > STALE_LOCK_MS) {
            await rm(this.lockPath, { recursive: true, force: true });
            continue;
          }
        } catch (statError) {
          // A competing release may be deleting the directory on Windows.
          // Retry that bounded race, but never swallow unrelated filesystem or permission errors.
          const code = (statError as NodeJS.ErrnoException).code ?? "";
          if (code !== "ENOENT" && code !== "EPERM" && code !== "EBUSY") throw statError;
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
      if (typeof state.mediaSecret !== "string" || state.mediaSecret.length < 32) {
        state.mediaSecret = randomBytes(32).toString("hex");
        await this.writeUnlocked(state);
      }
      return state;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const state = createDemoState(new Date(), randomBytes(32).toString("hex"));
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
        ? createLocalMediaUrl(report.id, state.mediaSecret)
        : report.image_url,
    }));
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
      updated_at: new Date().toISOString(),
    };
  }

  async snapshot(): Promise<DashboardSnapshot> {
    return this.read((state) => this.snapshotFromState(state));
  }

  async listReports(): Promise<Report[]> {
    return this.read((state) => this.withSignedUrls(state, publicReports(state.reports)));
  }

  async listAlerts(): Promise<Alert[]> {
    return (await this.snapshot()).alerts;
  }

  private recalculate(state: LocalState, zoneIds: Iterable<string>): number {
    let alertsCreated = 0;
    const now = new Date().toISOString();
    for (const zoneId of zoneIds) {
      const zone = state.zones.find((candidate) => candidate.id === zoneId);
      if (!zone) continue;
      const previousStatus = zone.status;
      const risk = calculateZoneRisk(zone, state.reports);
      zone.effective_rain_score = risk.rain_score;
      zone.effective_weather_condition = zone.is_simulated
        ? "Hujan Ekstrem (Simulasi)"
        : zone.observed_weather_condition;
      zone.report_weight = risk.report_weight;
      zone.risk_score = risk.risk_score;
      zone.status = risk.status;
      zone.updated_at = now;
      if (previousStatus === risk.status) continue;
      state.statusTransitions += 1;
      if (risk.status === "siaga") {
        const simulated = zone.is_simulated;
        state.alerts.push({
          id: randomUUID(), zone_id: zone.id,
          title: `${simulated ? "SIMULASI " : ""}SIAGA BANJIR - ${zone.name}`,
          message: `${simulated ? "SIMULASI DEMO, bukan keadaan darurat aktual. " : ""}Skor risiko ${risk.risk_score}: hujan ${risk.rain_score} + bobot drainase ${risk.report_weight}. Warga dalam radius 1 km diminta waspada dan petugas perlu memeriksa prioritas pembersihan.`,
          severity: "siaga", risk_score: risk.risk_score,
          triggered_by: simulated ? "simulasi" : "otomatis", created_at: now, zone_name: zone.name,
        });
        alertsCreated += 1;
      }
    }
    return alertsCreated;
  }

  async createReport(input: CreateReportInput): Promise<Report> {
    const id = randomUUID();
    const extension = extensionForMime(input.mime);
    const imagePath = `local:images/${id}.${extension}`;
    const status = input.verificationStatus === "verified"
      ? "aktif"
      : input.verificationStatus === "rejected" ? "ditolak" : "menunggu_verifikasi";
    const now = new Date().toISOString();
    await this.transaction(async (state) => {
      const report: Report = {
        id, zone_id: nearestZone(state.zones, input), reporter_name: input.reporterName,
        lat: input.lat, lng: input.lng, image_url: imagePath, description: input.description,
        verification_status: input.verificationStatus,
        ai_verified: input.verificationStatus === "verified",
        issue_type: input.verification.issue_type,
        severity: input.verificationStatus === "rejected" ? null : input.verification.severity,
        ai_confidence: input.verification.confidence,
        ai_summary: input.verification.summary,
        recommended_action: input.verification.recommended_action,
        rejection_reason: input.verification.rejection_reason ?? null,
        ai_model: input.aiModel, verification_mode: input.verificationMode,
        status, is_demo: false, resolved_at: null, created_at: now, updated_at: now,
      };
      const relative = imagePath.slice("local:".length);
      const destination = path.join(this.dataDirectory, relative);
      await mkdir(path.dirname(destination), { recursive: true });
      try {
        await writeFile(destination, input.bytes, { flag: "wx" });
        state.reports.push(report);
        if (input.verificationStatus === "verified") {
          this.recalculate(state, state.zones.filter((zone) => distanceMeters(zone, input) <= 1000).map((zone) => zone.id));
        }
      } catch (error) {
        await rm(destination, { force: true });
        throw error;
      }
    });
    const signed = await this.read((state) => {
      const report = state.reports.find((candidate) => candidate.id === id);
      if (!report) throw new Error("Laporan tidak ditemukan setelah disimpan.");
      return this.withSignedUrls(state, [report])[0];
    });
    return signed;
  }

  async setSimulation(enabled: boolean, zoneIds?: string[]): Promise<SimulationResult> {
    return this.transaction((state) => {
      const selected = new Set(zoneIds ?? state.zones.map((zone) => zone.id));
      const affected: string[] = [];
      const now = new Date().toISOString();
      for (const zone of state.zones) {
        if (!selected.has(zone.id)) continue;
        if (enabled && !state.reports.some((report) =>
          report.verification_status === "verified" &&
          (report.status === "aktif" || report.status === "ditangani") &&
          distanceMeters(zone, report) <= 1000
        )) continue;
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
      if (record && (record.status === "sent" || record.status === "pending")) {
        return { claimed: false, delivery: clone(record) };
      }
      const now = new Date().toISOString();
      if (!record) {
        record = { id: randomUUID(), alert_id: alertId, channel: "telegram", target, status: "pending", attempt_count: 0, last_error: null, sent_at: null, updated_at: now };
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

  async finishTelegramDelivery(alertId: string, target: string, status: "sent" | "failed", error?: string): Promise<void> {
    await this.transaction((state) => {
      const record = state.deliveries.find((delivery) => delivery.alert_id === alertId && delivery.channel === "telegram" && delivery.target === target);
      if (!record) return;
      record.status = status;
      record.last_error = error ?? null;
      record.sent_at = status === "sent" ? new Date().toISOString() : null;
      record.updated_at = new Date().toISOString();
    });
  }

  async getMedia(id: string, expires: string | null, providedSignature: string | null): Promise<{ bytes: Buffer; mime: string } | null> {
    return this.read(async (state) => {
      if (!verifyLocalMediaSignature(id, expires, providedSignature, state.mediaSecret)) return null;
      const report = state.reports.find((candidate) => candidate.id === id);
      if (!report || !report.image_url.startsWith("local:images/")) return null;
      const relative = report.image_url.slice("local:".length);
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
}

function extensionForMimeFromPath(filePath: string): string | null {
  const ext = path.extname(filePath);
  if (ext === ".jpg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return null;
}

export function localMediaRepository(repository: DerasRepository): LocalRepository | null {
  return repository instanceof LocalRepository ? repository : null;
}
