import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { GeminiVerification, Report, ZoneSnapshot } from "../src/types/deras";
import { calculateZoneRisk, reportRiskWeight, statusForRisk } from "../src/lib/risk";
import { localFallbackVerification, parseGeminiVerification } from "../src/lib/verification";
import { MAX_REPORT_IMAGE_BYTES, validateImage, validateReportForm } from "../src/lib/validation";
import { clearWeatherCacheForTest, getBmkgWeather, selectNextThreeHourForecast } from "../src/lib/weather";
import { defaultLocalDataDirectory, LocalRepository } from "../src/lib/repository/local";
import { findKelurahanContainingPoint, matchZoneForFeature, type GeoFeatureCollection, type KecamatanProperties, type KelurahanProperties } from "../src/lib/malang-boundaries";
import { getWibHour, getWibLightingPreset, getWibPeriod } from "../src/features/landing/wib-lighting";
import { createDemoState } from "../src/lib/demo-data";
import { normalizeSupabaseReportRow } from "../src/lib/repository/supabase";
import { checkRateLimit, checkRateLimitAsync, checkReportRateLimit, clientKeyFromRequest, resetRateLimitsForTest } from "../src/lib/rate-limit";
import { PayloadTooLargeError, readBoundedFormData } from "../src/lib/api";
import { GET as getAdminAuditRoute } from "../src/app/api/admin/audit/route";
import { PATCH as patchAdminSettingsRoute } from "../src/app/api/admin/settings/route";
import { DELETE as deleteReportRoute } from "../src/app/api/reports/[id]/route";
import { DELETE as deleteZoneRoute } from "../src/app/api/zones/[id]/route";
import { createOfficerSessionToken, isAllowedOfficerEmail, isSameOriginRequest, lookupOfficerSession, requireAdmin, requireOfficer, OFFICER_COOKIE_NAME, verifyOfficerSessionToken } from "../src/lib/auth";
import { hashPassword, verifyPassword } from "../src/lib/passwords";
import { isAdminHost, resolveAdminSubdomainOrigin } from "../src/lib/admin-host";
import { redactReporterName, projectReportForViewer } from "../src/lib/privacy";
import { reportsToCsv, reportsToGeoJson } from "../src/features/radar/export-data";
import { GET as getAlertsRoute } from "../src/app/api/alerts/route";
import { GET as getHealthRoute } from "../src/app/api/health/route";
import { GET as getCronWeatherRoute } from "../src/app/api/cron/weather/route";
import { GET as getSnapshotRoute } from "../src/app/api/snapshot/route";
import { POST as retryTelegramRoute } from "../src/app/api/alerts/[id]/deliveries/telegram/route";
import { GET as getZoneHistoryRoute } from "../src/app/api/zones/[id]/history/route";
import { POST as createZoneRoute } from "../src/app/api/zones/route";
import { invalidateOperationalSettingsCache } from "../src/lib/settings-cache";
import { resetRepositoryForTest } from "../src/lib/repository";
import { GET as getZonesRoute } from "../src/app/api/zones/route";
import { rainScoreForCondition } from "../src/lib/weather";
import type { CreateReportInput } from "../src/lib/repository/types";
import { createLocalMediaUrl, verifyLocalMediaSignature } from "../src/lib/local-media";
import { autoDeliverNewSiagaAlerts } from "../src/lib/telegram";
import { isValidCoordinates } from "../src/features/lapor/use-geolocation";

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: crypto.randomUUID(), zone_id: "wrong-zone-is-irrelevant", reporter_name: "Warga Uji",
    lat: -7.95, lng: 112.61, image_url: "/seed/reports/drainase-tersumbat.jpg",
    description: "Saluran drainase tersumbat sampah pada pengujian rumus risiko.",
    verification_status: "verified", ai_verified: true, issue_type: "drainase_tersumbat",
    severity: "ringan", ai_confidence: 0.9, ai_summary: "Sumbatan ringan.", recommended_action: "Bersihkan.",
    status: "aktif", is_demo: true, created_at: new Date().toISOString(), ...overrides,
  };
}

function verification(overrides: Partial<GeminiVerification> = {}): GeminiVerification {
  return {
    is_valid: true, issue_type: "drainase_tersumbat", severity: "parah", confidence: 0.95,
    summary: "Sampah dan sedimen menutup saluran.", recommended_action: "Bersihkan saluran.", ...overrides,
  };
}

function createInput(lat = -7.9570, lng = 112.6324): CreateReportInput {
  return {
    bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
    mime: "image/png", lat, lng, description: "Selokan tersumbat sampah dan sedimentasi cukup parah.",
    reporterName: "Relawan Uji", verification: verification(), verificationStatus: "verified",
    verificationMode: "local-fallback", aiModel: "unit-test",
  };
}

async function temporaryDirectory(t: { after: (callback: () => void | Promise<void>) => void }): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "deras-backend-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

const zone: ZoneSnapshot = {
  id: "zone-a", name: "Lowokwaru", district: "Lowokwaru", city: "Kota Malang", adm4_code: "35.73.05.1011",
  lat: -7.95, lng: 112.61, radius_meters: 1000, observed_weather_condition: "Hujan Ringan",
  observed_rain_score: 1, effective_weather_condition: "Hujan Ringan", effective_rain_score: 1,
  report_weight: 0, risk_score: 1, status: "aman", weather_source: "test", weather_observed_at: null,
  weather_expires_at: null, is_simulated: false, simulation_started_at: null, updated_at: new Date().toISOString(),
};

test("risk: bobot +1/+2/+3, genangan +3, dan hanya verified aktif/ditangani", () => {
  assert.equal(reportRiskWeight(report({ severity: "ringan" })), 1);
  assert.equal(reportRiskWeight(report({ severity: "sedang", status: "ditangani" })), 2);
  assert.equal(reportRiskWeight(report({ severity: "parah" })), 3);
  assert.equal(reportRiskWeight(report({ issue_type: "genangan", severity: "ringan" })), 3);
  for (const inactive of [
    report({ severity: "parah", status: "selesai" }),
    report({ severity: "parah", status: "ditolak" }),
    report({ severity: "parah", verification_status: "review_required", ai_verified: false }),
  ]) assert.equal(reportRiskWeight(inactive), 0);
  const result = calculateZoneRisk(zone, [
    report({ severity: "ringan" }), report({ severity: "sedang" }), report({ severity: "parah" }),
    report({ issue_type: "genangan", severity: "ringan" }), ...inactiveReports(),
  ]);
  assert.deepEqual(result, { rain_score: 1, report_weight: 9, risk_score: 10, status: "siaga" });
});

function inactiveReports(): Report[] {
  return [
    report({ severity: "parah", status: "selesai" }),
    report({ severity: "parah", verification_status: "rejected", ai_verified: false, status: "ditolak" }),
    report({ severity: "parah", verification_status: "review_required", ai_verified: false, status: "menunggu_verifikasi" }),
  ];
}

test("risk: radius geografis 1 km, bukan zone_id, serta ambang status", () => {
  const outside = report({ severity: "parah", lat: -7.939, lng: 112.61 });
  assert.equal(calculateZoneRisk(zone, [outside]).report_weight, 0);
  const wrongZone = report({ zone_id: "kelurahan-lain", severity: "parah" });
  assert.equal(calculateZoneRisk(zone, [wrongZone]).risk_score, 4);
  assert.equal(calculateZoneRisk({ ...zone, is_simulated: true }, [wrongZone]).risk_score, 8);
  assert.equal(statusForRisk(1), "aman");
  assert.equal(statusForRisk(3), "aman");
  assert.equal(statusForRisk(4), "waspada");
  assert.equal(statusForRisk(5), "waspada");
  assert.equal(statusForRisk(6), "siaga");
});

test("verification: strict JSON divalidasi dan fallback diberi label eksplisit", () => {
  const valid = verification();
  assert.deepEqual(parseGeminiVerification(`\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``), valid);
  assert.throws(() => parseGeminiVerification({ ...valid, confidence: 2 }), /confidence/);
  assert.throws(() => parseGeminiVerification({ ...valid, issue_type: "spam" }), /issue_type/);
  assert.throws(() => parseGeminiVerification({ ...valid, issue_type: "tidak_valid" }), /kontradiktif/);
  const fallback = localFallbackVerification("Selokan tersumbat sampah dan aliran tertahan.");
  assert.equal(fallback.verificationMode, "local-fallback");
  assert.equal(fallback.verificationStatus, "review_required");
  assert.match(fallback.verification.summary, /visual/i);
  assert.equal(localFallbackVerification("Foto kegiatan warga di balai RW.").verificationStatus, "rejected");
  assert.equal(localFallbackVerification("Selokan di depan rumah.").verificationStatus, "review_required");
});

test("validation: MIME mengikuti signature dan ukuran maksimum 4 MB", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(validateImage(png, "image/png"), "image/png");
  assert.throws(() => validateImage(png, "image/jpeg"), /tidak sesuai/);
  assert.throws(() => validateImage(new TextEncoder().encode("bukan gambar"), "image/png"), /Isi file/);
  assert.throws(() => validateImage(new Uint8Array(MAX_REPORT_IMAGE_BYTES + 1), "image/png"), /4 MB/);
});

test("BMKG parser: kondisi terburuk sampai +3 jam digunakan, +4 jam diabaikan", () => {
  const now = new Date("2026-12-19T10:00:00.000Z");
  const payload = { data: [{ cuaca: [[
    { utc_datetime: "2026-12-19T10:00:00Z", weather_desc: "Cerah Berawan", t: 27, hu: 80 },
    { utc_datetime: "2026-12-19T13:00:00Z", weather_desc: "Hujan Lebat", t: 25, hu: 90 },
    { utc_datetime: "2026-12-19T14:00:00Z", weather_desc: "Hujan Petir", t: 24, hu: 95 },
  ]] }] };
  const result = selectNextThreeHourForecast(payload, now);
  assert.equal(result?.condition, "Hujan Lebat");
  assert.equal(result?.rain_score, 4);
  assert.equal(result?.temperature_c, 25);
  assert.equal(result?.humidity_percent, 90);
  assert.equal(result?.slots, 2);
  assert.equal(selectNextThreeHourForecast({ data: [] }, now), null);
});

test("BMKG weather: reads BMKG_CACHE_MINUTES and uses safe rain_score=1 on outage fallback", async (t) => {
  clearWeatherCacheForTest();
  const prevMinutes = process.env.BMKG_CACHE_MINUTES;
  process.env.BMKG_CACHE_MINUTES = "30";
  t.after(() => {
    clearWeatherCacheForTest();
    if (prevMinutes === undefined) delete process.env.BMKG_CACHE_MINUTES;
    else process.env.BMKG_CACHE_MINUTES = prevMinutes;
  });
  const now = new Date("2026-12-21T00:00:00.000Z");
  const fallback = await getBmkgWeather("35.73.05.1011", {
    now,
    force: true,
    fetchImplementation: async () => {
      throw new Error("timeout");
    },
  });
  assert.equal(fallback.source, "fallback");
  assert.equal(fallback.rain_score, 1);
  assert.equal(Date.parse(fallback.expires_at) - now.getTime(), 30 * 60_000);
});

test("local repository: dua instance konkuren persisten, snapshot langsung, alert transisi sekali", async (t) => {
  const directory = await temporaryDirectory(t);
  const first = new LocalRepository(directory);
  const second = new LocalRepository(directory);
  const initial = await first.snapshot();
  assert.equal(initial.zones.length, 6);
  assert.equal(initial.alerts.length, 2);
  await Promise.all([first.createReport(createInput()), second.createReport(createInput())]);
  const updated = await second.snapshot();
  const lowokwaru = updated.zones.find((item) => item.name === "Lowokwaru");
  assert.equal(lowokwaru?.observed_rain_score, 2);
  assert.equal(lowokwaru?.report_weight, 7);
  assert.equal(lowokwaru?.risk_score, 9);
  assert.equal(updated.reports.length, 9);
  assert.equal(updated.alerts.filter((alert) => alert.zone_id === lowokwaru?.id).length, 1);
  const persisted = JSON.parse(await readFile(path.join(directory, "state.json"), "utf8")) as { reports: Report[] };
  assert.equal(persisted.reports.length, 9);
});

test("local repository: simulasi menjaga observasi, reset lossless, pengulangan tidak menduplikasi alert", async (t) => {
  const directory = await temporaryDirectory(t);
  const repository = new LocalRepository(directory);
  const before = await repository.snapshot();
  const original = before.zones.find((item) => item.name === "Lowokwaru");
  assert.ok(original);
  assert.deepEqual(await repository.setSimulation(true, []), { alertsTriggered: 0, affectedZones: 0 });
  const enabled = await repository.setSimulation(true, [original.id]);
  assert.equal(enabled.alertsTriggered, 1);
  const repeated = await repository.setSimulation(true, [original.id]);
  assert.equal(repeated.alertsTriggered, 0);
  const simulated = (await repository.snapshot()).zones.find((item) => item.id === original.id);
  assert.equal(simulated?.status, "siaga");
  assert.equal(simulated?.observed_weather_condition, original.observed_weather_condition);
  assert.equal(simulated?.observed_rain_score, original.observed_rain_score);
  assert.equal(simulated?.effective_rain_score, 5);
  await repository.setSimulation(false, [original.id]);
  const restored = (await repository.snapshot()).zones.find((item) => item.id === original.id);
  assert.equal(restored?.risk_score, original.risk_score);
  assert.equal(restored?.status, original.status);
  assert.equal(restored?.effective_weather_condition, original.effective_weather_condition);
  const latest = (await repository.listAlerts()).find((alert) => alert.zone_id === original.id);
  assert.equal(latest?.triggered_by, "simulasi");
  assert.match(latest?.message || "", /SIMULASI/);
});

test("local repository: refresh cuaca langsung menghitung ulang snapshot dan alert", async (t) => {
  const directory = await temporaryDirectory(t);
  const repository = new LocalRepository(directory);
  const before = await repository.snapshot();
  const original = before.zones.find((zone) => zone.adm4_code === "35.73.05.1011");
  const now = new Date().toISOString();
  const updated = await repository.applyWeather({
    adm4: "35.73.05.1011", condition: "Hujan Petir (Fallback)", rain_score: 5,
    temperature_c: 24, humidity_percent: 94, observed_at: now,
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), source: "fallback", forecast_hours: 3,
  });
  assert.equal(updated, 1);
  const after = await repository.snapshot();
  const zone = after.zones.find((item) => item.id === original?.id);
  assert.equal(zone?.risk_score, 6);
  assert.equal(zone?.status, "siaga");
  assert.equal(zone?.weather_source, "fallback");
  assert.equal(after.alerts.length, before.alerts.length + 1);
  assert.equal(after.alerts[0].triggered_by, "otomatis");
});

test("local repository: rejected tidak publik/tidak berisiko dan media memerlukan signed URL", async (t) => {
  const directory = await temporaryDirectory(t);
  const repository = new LocalRepository(directory);
  const before = await repository.snapshot();
  const input = createInput();
  const rejected = await repository.createReport({
    ...input,
    verification: verification({ is_valid: false, issue_type: "tidak_valid", rejection_reason: "Bukan drainase." }),
    verificationStatus: "rejected",
  });
  const after = await repository.snapshot();
  assert.equal(after.reports.length, before.reports.length);
  assert.equal(after.zones.find((zone) => zone.name === "Lowokwaru")?.risk_score, before.zones.find((zone) => zone.name === "Lowokwaru")?.risk_score);
  assert.equal(after.reports.some((item) => item.id === rejected.id), false);
  assert.equal(verifyLocalMediaSignature(rejected.id, "123", "wrong", "secret"), false);
  const signed = createLocalMediaUrl(rejected.id, "a-secure-local-test-secret");
  const url = new URL(signed, "http://localhost");
  assert.equal(verifyLocalMediaSignature(rejected.id, url.searchParams.get("expires"), url.searchParams.get("signature"), "a-secure-local-test-secret"), true);
});

test("local repository: respects custom zone.radius_meters on risk recalc, updateZone, and deleteZone", async (t) => {
  const directory = await temporaryDirectory(t);
  const repository = new LocalRepository(directory);
  const created = await repository.createZone({
    name: "Zona Kecil",
    district: "Sukun",
    city: "Kota Malang",
    adm4_code: "35.73.04.1099",
    lat: -8.02,
    lng: 112.61,
    radius_meters: 300,
  });
  // Place a report ~500m north (outside 300m, inside 1000m)
  await repository.createReport(createInput(-8.0155, 112.61));
  const afterNarrow = (await repository.snapshot()).zones.find((z) => z.id === created.id);
  assert.equal(afterNarrow?.report_weight, 0);

  const widened = await repository.updateZone(created.id, { radius_meters: 800 });
  assert.equal(widened?.radius_meters, 800);
  assert.equal(widened?.report_weight, 3);

  const deleted = await repository.deleteZone(created.id);
  assert.equal(deleted, true);
  assert.equal((await repository.snapshot()).zones.some((z) => z.id === created.id), false);
});

test("local repository: moderation queue approves/rejects review_required and deleteReport removes report", async (t) => {
  const directory = await temporaryDirectory(t);
  const repository = new LocalRepository(directory);
  const pending = await repository.createReport({
    ...createInput(-7.965, 112.625),
    verificationStatus: "review_required",
    verification: verification({ is_valid: true, confidence: 0.45 }),
  });
  assert.equal((await repository.listReviewReports()).some((r) => r.id === pending.id), true);
  assert.equal((await repository.listReports()).some((r) => r.id === pending.id), false);

  const approved = await repository.moderateReport(pending.id, {
    action: "approve",
    actor: "Petugas Uji",
    issue_type: "genangan",
    severity: "sedang",
    note: "Valid setelah dicek",
  });
  assert.equal(approved?.verification_status, "verified");
  assert.equal(approved?.status, "aktif");
  assert.equal(approved?.issue_type, "genangan");
  assert.equal(approved?.status_history?.[0]?.actor, "Petugas Uji");
  assert.equal((await repository.listReports()).some((r) => r.id === pending.id), true);

  assert.equal(await repository.deleteReport(pending.id), true);
  assert.equal((await repository.listReports()).some((r) => r.id === pending.id), false);
});

test("supabase row normalization extracts verification_mode and strips ai_raw_response", () => {
  const raw = {
    ...report(),
    ai_model: "gemini-2.5-flash",
    ai_raw_response: { verification_mode: "gemini" },
  };
  const normalized = normalizeSupabaseReportRow(raw as never, [
    { status: "ditangani", at: new Date().toISOString(), actor: "Raka", note: "Cek lokasi" },
  ]);
  assert.equal(normalized.verification_mode, "gemini");
  assert.equal("ai_raw_response" in normalized, false);
  assert.equal(normalized.status_history?.length, 1);
});

test("API routes: GET /api/alerts returns alerts (not reports) and /api/health responds ok", async (t) => {
  const dir = await temporaryDirectory(t);
  const prevDir = process.env.DERAS_DATA_DIR;
  process.env.DERAS_DATA_DIR = dir;
  t.after(() => {
    if (prevDir === undefined) delete process.env.DERAS_DATA_DIR;
    else process.env.DERAS_DATA_DIR = prevDir;
  });

  const alertsRes = await getAlertsRoute();
  assert.equal(alertsRes.status, 200);
  const alertsBody = await alertsRes.json() as Array<{ triggered_by?: string; issue_type?: string }>;
  assert.ok(Array.isArray(alertsBody));
  assert.ok(alertsBody.length >= 1);
  assert.ok("triggered_by" in alertsBody[0]);
  assert.equal("issue_type" in alertsBody[0], false);

  const healthRes = await getHealthRoute();
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json() as { ok: boolean; mode: string; authMode?: string; uptimeSeconds?: number };
  assert.equal(health.ok, true);
  assert.equal(health.mode, "local");
  assert.equal("authMode" in health, false);
  assert.equal("uptimeSeconds" in health, false);
});

test("auth & security: fail-closed in production, signed cookie session, CSRF, privacy, CSV escaping", async (t) => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevKey = process.env.OFFICER_API_KEY;
  const prevAllow = process.env.ALLOW_UNAUTHENTICATED_DEMO;
  t.after(() => {
    Object.assign(process.env, { NODE_ENV: prevNodeEnv });
    if (prevKey === undefined) delete process.env.OFFICER_API_KEY;
    else process.env.OFFICER_API_KEY = prevKey;
    if (prevAllow === undefined) delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
    else process.env.ALLOW_UNAUTHENTICATED_DEMO = prevAllow;
  });

  delete process.env.OFFICER_API_KEY;
  delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
  Object.assign(process.env, { NODE_ENV: "production" });
  const missing = await requireOfficer(new Request("https://example.com/api/zones"), "mengelola zona");
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.response.status, 503);

  process.env.OFFICER_API_KEY = "super-secret-officer-key-123";
  const denied = await requireOfficer(new Request("https://example.com/api/zones"), "mengelola zona");
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.response.status, 401);
  const allowed = await requireOfficer(
    new Request("https://example.com/api/zones", { headers: { "x-officer-key": "super-secret-officer-key-123" } }),
    "mengelola zona",
  );
  assert.equal(allowed.ok, true);

  const created = await createOfficerSessionToken({ sub: "u1", name: "Raka", role: "petugas", provider: "officer-key" });
  assert.ok(created);
  const verified = await verifyOfficerSessionToken(created.token);
  assert.equal(verified?.name, "Raka");
  assert.equal(await verifyOfficerSessionToken(`${created.token}tamper`), null);

  const crossSite = new Request("https://deras.local/api/zones", {
    method: "POST",
    headers: { origin: "https://evil.example", host: "deras.local" },
  });
  assert.equal(isSameOriginRequest(crossSite), false);

  assert.equal(redactReporterName("Budi Santoso"), "Budi S.");
  assert.equal(redactReporterName("Relawan Dinoyo"), "Relawan Dinoyo");
  assert.equal(projectReportForViewer(report({ reporter_name: "Ani Wijaya" }), false).reporter_name, "Ani W.");
  assert.equal(projectReportForViewer(report({ reporter_name: "Ani Wijaya" }), true).reporter_name, "Ani Wijaya");

  const csv = reportsToCsv([report({ description: "=CMD|' /C calc'!A0" })], [zone]);
  assert.match(csv, /"'=CMD/);
  const geo = JSON.parse(reportsToGeoJson([report()], [zone])) as { type: string; features: unknown[] };
  assert.equal(geo.type, "FeatureCollection");
  assert.equal(geo.features.length, 1);
});

test("automatic Telegram: SIAGA simulasi baru terkirim berlabel, idempoten, dan reset tidak mengirim", async (t) => {
  const directory = await temporaryDirectory(t);
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousChat = process.env.TELEGRAM_CHAT_ID;
  process.env.TELEGRAM_BOT_TOKEN = "mock-bot-token";
  process.env.TELEGRAM_CHAT_ID = "-100-malang-demo";
  t.after(() => {
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
    if (previousChat === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = previousChat;
  });
  const repository = new LocalRepository(directory);
  const before = await repository.listAlerts();
  const lowokwaru = (await repository.snapshot()).zones.find((item) => item.name === "Lowokwaru");
  assert.ok(lowokwaru);
  await repository.setSimulation(true, [lowokwaru.id]);
  const after = (await repository.snapshot()).alerts;
  const calls: Array<{ url: string; body: string }> = [];
  const mockedFetch: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), body: String(init?.body) });
    return Response.json({ ok: true });
  };
  const outcomes = await autoDeliverNewSiagaAlerts(repository, before, after, mockedFetch);
  assert.deepEqual(outcomes, [{ status: "sent" }]);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /mock-bot-token/);
  const payload = JSON.parse(calls[0].body) as { chat_id: string; text: string };
  assert.equal(payload.chat_id, "-100-malang-demo");
  assert.match(payload.text, /SIMULASI DEMO: BUKAN KEADAAN DARURAT AKTUAL/);
  const duplicate = await autoDeliverNewSiagaAlerts(repository, before, after, mockedFetch);
  assert.equal(duplicate[0].duplicate, true);
  assert.equal(calls.length, 1);
  const beforeReset = await repository.listAlerts();
  await repository.setSimulation(false, [lowokwaru.id]);
  const afterReset = (await repository.snapshot()).alerts;
  assert.deepEqual(await autoDeliverNewSiagaAlerts(repository, beforeReset, afterReset, mockedFetch), []);
  assert.equal(calls.length, 1);
});

test("automatic Telegram: konfigurasi kosong melewati pengiriman tanpa fetch atau delivery claim", async (t) => {
  const directory = await temporaryDirectory(t);
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousChat = process.env.TELEGRAM_CHAT_ID;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  t.after(() => {
    if (previousToken !== undefined) process.env.TELEGRAM_BOT_TOKEN = previousToken;
    if (previousChat !== undefined) process.env.TELEGRAM_CHAT_ID = previousChat;
  });
  const repository = new LocalRepository(directory);
  let calls = 0;
  const mockedFetch: typeof fetch = async () => {
    calls += 1;
    throw new Error("Tidak boleh ada network saat konfigurasi kosong");
  };
  const outcomes = await autoDeliverNewSiagaAlerts(repository, [], await repository.listAlerts(), mockedFetch);
  assert.deepEqual(outcomes, []);
  assert.equal(calls, 0);
  const state = JSON.parse(await readFile(path.join(directory, "state.json"), "utf8")) as { deliveries: unknown[] };
  assert.equal(state.deliveries.length, 0);
});

test("geolocation: non-finite GPS values are rejected before reaching Leaflet", () => {
  assert.equal(isValidCoordinates({ lat: NaN, lng: 112.61 }), false);
  assert.equal(isValidCoordinates({ lat: -7.95, lng: Infinity }), false);
  assert.equal(isValidCoordinates({ lat: -7.95, lng: 181 }), false);
  assert.equal(isValidCoordinates(null), false);
  assert.equal(isValidCoordinates({ lat: -7.95, lng: 112.61 }), true);
  assert.equal(isValidCoordinates({ lat: 0, lng: 0 }), true);
});

test("local repository: repeated concurrent lock churn preserves all reads", async (t) => {
  const directory = await temporaryDirectory(t);
  const repositories = Array.from({ length: 4 }, () => new LocalRepository(directory));
  const snapshots = await Promise.all(
    Array.from({ length: 24 }, (_, index) => repositories[index % repositories.length].snapshot()),
  );
  assert.equal(snapshots.length, 24);
  for (const snapshot of snapshots) {
    assert.equal(snapshot.zones.length, 6);
    assert.equal(snapshot.mode, "local");
  }
});

test("local repository: updateReportStatus recalculates zone risk and handles invalid ids", async (t) => {
  const dir = await temporaryDirectory(t);
  const repository = new LocalRepository(dir);
  const before = await repository.snapshot();
  const dinoyo = before.zones.find((zone) => zone.name === "Dinoyo");
  assert.ok(dinoyo);
  const activeInDinoyo = before.reports.find((item) => item.zone_id === dinoyo.id && item.status === "aktif");
  assert.ok(activeInDinoyo);
  const weightBefore = dinoyo.report_weight;
  assert.ok(weightBefore > 0);

  const missing = await repository.updateReportStatus("00000000-0000-4000-8000-000000000099", "selesai");
  assert.equal(missing, null);

  const resolved = await repository.updateReportStatus(activeInDinoyo.id, "selesai");
  assert.ok(resolved);
  assert.equal(resolved.status, "selesai");
  assert.ok(resolved.resolved_at);

  const afterResolved = await repository.snapshot();
  const dinoyoAfter = afterResolved.zones.find((zone) => zone.id === dinoyo.id);
  assert.ok(dinoyoAfter);
  assert.ok(dinoyoAfter.report_weight < weightBefore);

  const reopened = await repository.updateReportStatus(activeInDinoyo.id, "ditangani");
  assert.ok(reopened);
  assert.equal(reopened.status, "ditangani");
  assert.equal(reopened.resolved_at, null);
  const afterReopen = await repository.snapshot();
  const dinoyoReopen = afterReopen.zones.find((zone) => zone.id === dinoyo.id);
  assert.ok(dinoyoReopen);
  assert.equal(dinoyoReopen.report_weight, weightBefore);
});

test("automatic Telegram: timeout tercatat failed tanpa melempar error ke respons utama", async (t) => {
  const directory = await temporaryDirectory(t);
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousChat = process.env.TELEGRAM_CHAT_ID;
  process.env.TELEGRAM_BOT_TOKEN = "mock-timeout-token";
  process.env.TELEGRAM_CHAT_ID = "rt-rw-timeout";
  t.after(() => {
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
    if (previousChat === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = previousChat;
  });
  const repository = new LocalRepository(directory);
  const alert = (await repository.listAlerts()).find((item) => item.severity === "siaga");
  assert.ok(alert);
  const mockedFetch: typeof fetch = async () => {
    throw Object.assign(new Error("mock abort"), { name: "AbortError" });
  };
  await assert.doesNotReject(async () => {
    const outcomes = await autoDeliverNewSiagaAlerts(repository, [], [alert], mockedFetch);
    assert.deepEqual(outcomes, [{ status: "failed", error: "Batas waktu Telegram terlampaui." }]);
  });
  const state = JSON.parse(await readFile(path.join(directory, "state.json"), "utf8")) as {
    deliveries: Array<{ alert_id: string; status: string; last_error: string | null; attempt_count: number }>;
  };
  assert.equal(state.deliveries.length, 1);
  assert.equal(state.deliveries[0].alert_id, alert.id);
  assert.equal(state.deliveries[0].status, "failed");
  assert.equal(state.deliveries[0].last_error, "Batas waktu Telegram terlampaui.");
  assert.equal(state.deliveries[0].attempt_count, 1);
});

test("rate-limit: allows up to max, isolates namespaces, blocks with retryAfterSeconds, and recovers", () => {
  resetRateLimitsForTest();
  const base = 1_000_000;
  assert.equal(checkReportRateLimit("ip-1", { max: 2, windowMs: 1000, now: base }).allowed, true);
  assert.equal(checkReportRateLimit("ip-1", { max: 2, windowMs: 1000, now: base + 100 }).allowed, true);
  const blocked = checkReportRateLimit("ip-1", { max: 2, windowMs: 1000, now: base + 200 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);
  assert.equal(checkRateLimit("weather-refresh", "ip-1", { max: 1, windowMs: 1000, now: base + 200 }).allowed, true);
  assert.equal(checkReportRateLimit("ip-2", { max: 2, windowMs: 1000, now: base + 200 }).allowed, true);
  const recovered = checkReportRateLimit("ip-1", { max: 2, windowMs: 1000, now: base + 1001 });
  assert.equal(recovered.allowed, true);
  resetRateLimitsForTest();
});

test("local repository: findNearbyDuplicate matches same issue within 30m and ignores distant/resolved/other", async (t) => {
  const dir = await temporaryDirectory(t);
  const repository = new LocalRepository(dir);
  const created = await repository.createReport(createInput(-7.96, 112.62));

  const exactMatch = await repository.findNearbyDuplicate(-7.9601, 112.62005, "drainase_tersumbat", 10, 30);
  assert.equal(exactMatch?.id, created.id);

  const differentIssue = await repository.findNearbyDuplicate(-7.9601, 112.62005, "genangan", 10, 30);
  assert.equal(differentIssue, null);

  const farAway = await repository.findNearbyDuplicate(-7.965, 112.62, "drainase_tersumbat", 10, 30);
  assert.equal(farAway, null);

  await repository.updateReportStatus(created.id, "selesai", "sudah dibersihkan", "petugas-uji");
  const afterResolve = await repository.findNearbyDuplicate(-7.9601, 112.62005, "drainase_tersumbat", 10, 30);
  assert.equal(afterResolve, null);
});

test("local repository: updateReportStatus records status_history with note and actor", async (t) => {
  const dir = await temporaryDirectory(t);
  const repository = new LocalRepository(dir);
  const created = await repository.createReport(createInput(-7.961, 112.621));

  const first = await repository.updateReportStatus(created.id, "ditangani", "Tim menuju lokasi", "petugas-a");
  assert.ok(first?.status_history);
  assert.equal(first.status_history.length, 1);
  assert.equal(first.status_history[0].status, "ditangani");
  assert.equal(first.status_history[0].actor, "petugas-a");
  assert.equal(first.status_history[0].note, "Tim menuju lokasi");

  const second = await repository.updateReportStatus(created.id, "selesai", "Sumbatan terangkat", "petugas-b");
  assert.ok(second?.status_history);
  assert.equal(second.status_history.length, 2);
  assert.equal(second.status_history[1].status, "selesai");
  assert.equal(second.status_history[1].actor, "petugas-b");
  assert.equal(second.status_history[1].note, "Sumbatan terangkat");
});

test("local repository: createZone persists zone, computes initial risk, and rejects duplicate adm4", async (t) => {
  const dir = await temporaryDirectory(t);
  const repository = new LocalRepository(dir);
  const created = await repository.createZone({
    name: "Tlogomas",
    district: "Lowokwaru",
    city: "Kota Malang",
    adm4_code: "35.73.05.1099",
    lat: -7.934,
    lng: 112.603,
    radius_meters: 1000,
  });
  assert.equal(created.name, "Tlogomas");
  assert.equal(created.adm4_code, "35.73.05.1099");
  assert.equal(created.status, "aman");
  assert.equal(created.risk_score, 1);

  const snapshot = await repository.snapshot();
  assert.equal(snapshot.zones.length, 7);
  assert.ok(snapshot.zones.some((zone) => zone.id === created.id));

  await assert.rejects(
    () =>
      repository.createZone({
        name: "Duplikat",
        district: "Lowokwaru",
        city: "Kota Malang",
        adm4_code: "35.73.05.1099",
        lat: -7.935,
        lng: 112.604,
      }),
    /DUPLICATE_ADM4/,
  );
});

test("admin host routing & password hashing", () => {
  assert.equal(isAdminHost("admin.localhost:3000"), true);
  assert.equal(isAdminHost("admin.deras.id"), true);
  assert.equal(isAdminHost("localhost:3000"), false);
  assert.equal(isAdminHost("deras.id"), false);
  assert.equal(resolveAdminSubdomainOrigin("localhost:3000", "http:"), "http://admin.localhost:3000");
  assert.equal(resolveAdminSubdomainOrigin("deras.id", "https:"), "https://admin.deras.id");

  const hashed = hashPassword("SecretPass123!");
  assert.ok(hashed.startsWith("scrypt$"));
  assert.equal(verifyPassword("SecretPass123!", hashed), true);
  assert.equal(verifyPassword("WrongPass!", hashed), false);
});

test("admin repository: officer CRUD, scrypt login, disabled rejection, audit log, and settings validation", async (t) => {
  const dir = await temporaryDirectory(t);
  const repository = new LocalRepository(dir);

  const created = await repository.createOfficer({
    name: "Raka Pratama",
    email: "Raka@DERAS.local",
    password: "StrongPassword99!",
    role: "petugas",
  });
  assert.equal(created.email, "raka@deras.local");
  assert.equal("password_hash" in created, false);

  await assert.rejects(
    () => repository.createOfficer({ name: "Dup", email: "raka@deras.local", password: "StrongPassword99!", role: "petugas" }),
    /DUPLICATE_EMAIL/,
  );

  const loginOk = await repository.verifyLocalOfficerCredentials("raka@deras.local", "StrongPassword99!");
  assert.equal(loginOk?.id, created.id);
  assert.ok(loginOk?.last_login_at);
  assert.equal(await repository.verifyLocalOfficerCredentials("raka@deras.local", "WrongPassword"), null);

  await repository.updateOfficer(created.id, { active: false, role: "admin" });
  assert.equal(await repository.verifyLocalOfficerCredentials("raka@deras.local", "StrongPassword99!"), null);

  await repository.appendAuditLog({
    actor_id: "admin-1",
    actor_name: "Admin Utama",
    action: "officer.update",
    target_type: "officer",
    target_id: created.id,
    summary: "Nonaktifkan akun Raka.",
  });
  assert.equal((await repository.listAuditLog(10)).length, 1);

  await assert.rejects(
    () => repository.updateSettings({ waspada_threshold: 6, siaga_threshold: 5 }),
    /INVALID_THRESHOLDS/,
  );
  const updatedSettings = await repository.updateSettings({ default_zone_radius_meters: 1500 });
  assert.equal(updatedSettings.default_zone_radius_meters, 1500);

  assert.equal(await repository.deleteOfficer(created.id), true);
  assert.equal((await repository.listOfficers()).length, 0);
});

test("admin auth boundary: rejects petugas-only session with 403 and fails closed in production", async (t) => {
  const prevEnv = process.env.NODE_ENV;
  const prevAdminKey = process.env.ADMIN_API_KEY;
  const prevOfficerKey = process.env.OFFICER_API_KEY;
  const prevAllow = process.env.ALLOW_UNAUTHENTICATED_DEMO;
  t.after(() => {
    Object.assign(process.env, { NODE_ENV: prevEnv });
    if (prevAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = prevAdminKey;
    if (prevOfficerKey === undefined) delete process.env.OFFICER_API_KEY;
    else process.env.OFFICER_API_KEY = prevOfficerKey;
    if (prevAllow === undefined) delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
    else process.env.ALLOW_UNAUTHENTICATED_DEMO = prevAllow;
  });

  process.env.OFFICER_API_KEY = "officer-key-for-test-123";
  process.env.ADMIN_API_KEY = "admin-key-for-test-456";
  delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
  Object.assign(process.env, { NODE_ENV: "production" });

  const petugasToken = await createOfficerSessionToken({
    sub: "p1",
    name: "Petugas Biasa",
    role: "petugas",
    provider: "officer-key",
  });
  assert.ok(petugasToken);
  const res403 = await requireAdmin(
    new Request("https://admin.deras.local/api/admin/officers", {
      headers: { cookie: `${OFFICER_COOKIE_NAME}=${encodeURIComponent(petugasToken.token)}` },
    }),
    "mengelola akun petugas",
  );
  assert.equal(res403.ok, false);
  if (!res403.ok) assert.equal(res403.response.status, 403);

  delete process.env.ADMIN_API_KEY;
  const res503 = await requireAdmin(
    new Request("https://admin.deras.local/api/admin/officers"),
    "mengelola akun petugas",
  );
  assert.equal(res503.ok, false);
  if (!res503.ok) assert.equal(res503.response.status, 503);
});

test("RBAC fail-closed: isAllowedOfficerEmail rejects unlisted emails when OFFICER_EMAILS is empty in production", () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_UNAUTHENTICATED_DEMO;
  const prevOfficerEmails = process.env.OFFICER_EMAILS;
  const prevAdminEmails = process.env.ADMIN_EMAILS;
  try {
    Object.assign(process.env, { NODE_ENV: "production" });
    delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
    delete process.env.OFFICER_EMAILS;
    process.env.ADMIN_EMAILS = "admin@deras.id";

    assert.equal(isAllowedOfficerEmail("random@gmail.com"), false);
    assert.equal(isAllowedOfficerEmail(undefined), false);
    assert.equal(isAllowedOfficerEmail("admin@deras.id"), true);

    process.env.OFFICER_EMAILS = "petugas@deras.id";
    assert.equal(isAllowedOfficerEmail("petugas@deras.id"), true);
    assert.equal(isAllowedOfficerEmail("other@deras.id"), false);

    Object.assign(process.env, { NODE_ENV: "development" });
    delete process.env.OFFICER_EMAILS;
    assert.equal(isAllowedOfficerEmail("dev@deras.local"), true);
    assert.equal(isAllowedOfficerEmail(undefined), false);
  } finally {
    Object.assign(process.env, { NODE_ENV: prevEnv });
    if (prevAllow === undefined) delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
    else process.env.ALLOW_UNAUTHENTICATED_DEMO = prevAllow;
    if (prevOfficerEmails === undefined) delete process.env.OFFICER_EMAILS;
    else process.env.OFFICER_EMAILS = prevOfficerEmails;
    if (prevAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAdminEmails;
  }
});

test("rate-limit async: falls back to in-memory without Upstash and uses Upstash REST pipeline when configured", async () => {
  resetRateLimitsForTest();
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    assert.equal((await checkRateLimitAsync("async-test", "ip-a", { max: 1, windowMs: 1000, now: 100 })).allowed, true);
    assert.equal((await checkRateLimitAsync("async-test", "ip-a", { max: 1, windowMs: 1000, now: 200 })).allowed, false);

    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test/";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token-test";
    const calls: Array<{ url: string; body: unknown }> = [];
    const okFetch: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "null")) });
      return Response.json({ result: [1, 60_000] });
    };
    const first = await checkRateLimitAsync("reports", "1.2.3.4", { max: 2, windowMs: 60_000, fetchImplementation: okFetch });
    assert.deepEqual(first, { allowed: true, remaining: 1, retryAfterSeconds: 0 });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://redis.example.test");
    assert.ok(Array.isArray(calls[0].body) && calls[0].body[0] === "EVAL");

    const blockedFetch: typeof fetch = async () => Response.json({ result: [3, 45_000] });
    const second = await checkRateLimitAsync("reports", "1.2.3.4", { max: 2, windowMs: 60_000, fetchImplementation: blockedFetch });
    assert.deepEqual(second, { allowed: false, remaining: 0, retryAfterSeconds: 45 });

    const errorFetch: typeof fetch = async () => { throw new Error("network down"); };
    const fallback = await checkRateLimitAsync("async-fallback", "ip-b", { max: 1, windowMs: 1000, now: 500, fetchImplementation: errorFetch });
    assert.equal(fallback.allowed, true);
  } finally {
    resetRateLimitsForTest();
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
  }
});

test("admin host origin ignores bare labels without dots", () => {
  const prevHosts = process.env.ADMIN_SUBDOMAIN_HOSTS;
  try {
    process.env.ADMIN_SUBDOMAIN_HOSTS = "admin";
    assert.equal(resolveAdminSubdomainOrigin("deras.id", "https:"), "https://admin.deras.id");
    process.env.ADMIN_SUBDOMAIN_HOSTS = "ops.deras.id";
    assert.equal(resolveAdminSubdomainOrigin("deras.id", "https:"), "https://ops.deras.id");
  } finally {
    if (prevHosts === undefined) delete process.env.ADMIN_SUBDOMAIN_HOSTS;
    else process.env.ADMIN_SUBDOMAIN_HOSTS = prevHosts;
  }
});

test("defaultLocalDataDirectory uses os.tmpdir on Vercel serverless when DERAS_DATA_DIR is unset", () => {
  const prevDir = process.env.DERAS_DATA_DIR;
  const prevVercel = process.env.VERCEL;
  try {
    delete process.env.DERAS_DATA_DIR;
    process.env.VERCEL = "1";
    assert.equal(defaultLocalDataDirectory(), path.join(os.tmpdir(), "deras-data"));
    delete process.env.VERCEL;
    assert.equal(defaultLocalDataDirectory(), path.join(process.cwd(), ".data"));
  } finally {
    if (prevDir === undefined) delete process.env.DERAS_DATA_DIR;
    else process.env.DERAS_DATA_DIR = prevDir;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test("malang boundary GeoJSON contains all 57 kelurahan, 5 kecamatan, and matches all 6 DERAS zones", async () => {
  const kel = JSON.parse(
    await readFile(path.join(process.cwd(), "public/geo/malang-kelurahan.geojson"), "utf8"),
  ) as GeoFeatureCollection<KelurahanProperties>;
  const kec = JSON.parse(
    await readFile(path.join(process.cwd(), "public/geo/malang-kecamatan.geojson"), "utf8"),
  ) as GeoFeatureCollection<KecamatanProperties>;

  assert.equal(kel.features.length, 57);
  assert.equal(kec.features.length, 5);

  const demoSnapshots = createDemoState().zones;

  const matchedIds = new Set(
    kel.features
      .map((f) => matchZoneForFeature(f.properties, demoSnapshots)?.id)
      .filter((id): id is string => Boolean(id)),
  );
  assert.equal(matchedIds.size, 6);
});

test("wib-lighting: classifies Pagi, Siang, Senja, and Malam accurately in Asia/Jakarta (UTC+7)", () => {
  assert.equal(getWibPeriod(7), "pagi");
  assert.equal(getWibPeriod(12.5), "siang");
  assert.equal(getWibPeriod(17), "sore");
  assert.equal(getWibPeriod(20.87), "malam");
  assert.equal(getWibPeriod(2), "malam");
  assert.equal(getWibPeriod(24), "malam");

  // 2026-12-21T13:52Z == 20:52 WIB (Malam)
  const nightWib = new Date("2026-12-21T13:52:00.000Z");
  assert.ok(Math.abs(getWibHour(nightWib) - (20 + 52 / 60)) < 0.01);
  const nightPreset = getWibLightingPreset(nightWib);
  assert.equal(nightPreset.period, "malam");
  assert.equal(nightPreset.showHdriBackground, false);
  assert.ok(nightPreset.lampGlowOpacity > 0);
  assert.ok(nightPreset.waterDepthScale < 0.2);

  // 2026-12-21T05:30Z == 12:30 WIB (Siang)
  const noonPreset = getWibLightingPreset(new Date("2026-12-21T05:30:00.000Z"));
  assert.equal(noonPreset.period, "siang");
  assert.equal(noonPreset.showHdriBackground, true);
  assert.equal(noonPreset.lampGlowOpacity, 0);
  assert.equal(noonPreset.waterDepthScale, 1);
});

test("malang point-in-polygon resolves all 6 DERAS zones and 7 seeded reports inside their exact ADM4 polygons", async () => {
  const kel = JSON.parse(
    await readFile(path.join(process.cwd(), "public/geo/malang-kelurahan.geojson"), "utf8"),
  ) as GeoFeatureCollection<KelurahanProperties>;
  const demo = createDemoState();

  for (const z of demo.zones) {
    const found = findKelurahanContainingPoint(z.lat, z.lng, kel.features);
    assert.ok(found, `Expected polygon match for zone ${z.name} (${z.lat}, ${z.lng})`);
    assert.equal(found?.adm4_code, z.adm4_code, `Zone ${z.name} should lie inside ${z.adm4_code}`);
  }

  for (const r of demo.reports) {
    const zone = demo.zones.find((z) => z.id === r.zone_id);
    assert.ok(zone);
    const found = findKelurahanContainingPoint(r.lat, r.lng, kel.features);
    assert.equal(found?.adm4_code, zone.adm4_code, `Seed report ${r.id} should lie inside ${zone.name}`);
  }

  // Jakarta coordinate must not match any Malang kelurahan.
  assert.equal(findKelurahanContainingPoint(-6.2, 106.8, kel.features), null);
});

test("GET /api/cron/weather fails closed with 503/401 in production mode", async (t) => {
  const prevEnv = process.env.NODE_ENV;
  const prevCron = process.env.CRON_SECRET;
  const prevAdmin = process.env.ADMIN_API_KEY;
  const prevOfficer = process.env.OFFICER_API_KEY;
  const prevAllow = process.env.ALLOW_UNAUTHENTICATED_DEMO;
  t.after(() => {
    Object.assign(process.env, { NODE_ENV: prevEnv });
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
    if (prevAdmin === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = prevAdmin;
    if (prevOfficer === undefined) delete process.env.OFFICER_API_KEY;
    else process.env.OFFICER_API_KEY = prevOfficer;
    if (prevAllow === undefined) delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
    else process.env.ALLOW_UNAUTHENTICATED_DEMO = prevAllow;
  });

  Object.assign(process.env, { NODE_ENV: "production" });
  delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
  delete process.env.CRON_SECRET;
  delete process.env.ADMIN_API_KEY;
  delete process.env.OFFICER_API_KEY;

  const missingRes = await getCronWeatherRoute(new Request("https://www.derasinfo.xyz/api/cron/weather"));
  assert.equal(missingRes.status, 503);

  process.env.CRON_SECRET = "cron-secret-test-value-99";
  const badRes = await getCronWeatherRoute(
    new Request("https://www.derasinfo.xyz/api/cron/weather", {
      headers: { authorization: "Bearer wrong-secret" },
    }),
  );
  assert.equal(badRes.status, 401);
});

test("operational settings: custom thresholds recalculate zones live, cacheMinutes overrides BMKG TTL, and snapshot honors public_redact_reporter", async (t) => {
  const dir = await temporaryDirectory(t);
  const prevDir = process.env.DERAS_DATA_DIR;
  process.env.DERAS_DATA_DIR = dir;
  resetRepositoryForTest();
  invalidateOperationalSettingsCache();
  clearWeatherCacheForTest();
  t.after(() => {
    resetRepositoryForTest();
    invalidateOperationalSettingsCache();
    clearWeatherCacheForTest();
    if (prevDir === undefined) delete process.env.DERAS_DATA_DIR;
    else process.env.DERAS_DATA_DIR = prevDir;
  });

  // Custom thresholds directly govern statusForRisk and calculateZoneRisk.
  assert.equal(statusForRisk(6, { waspada: 5, siaga: 8 }), "waspada");
  assert.equal(statusForRisk(8, { waspada: 5, siaga: 8 }), "siaga");
  assert.equal(calculateZoneRisk({ ...zone, is_simulated: true }, [report({ severity: "ringan" })], undefined, { waspada: 5, siaga: 8 }).status, "waspada");

  // LocalRepository recalculates zones immediately on updateSettings and exposes thresholds in snapshot.
  const repo = new LocalRepository(dir);
  const before = await repo.snapshot();
  const dinoyoBefore = before.zones.find((z) => z.name === "Dinoyo");
  assert.equal(dinoyoBefore?.status, "siaga");

  await repo.updateSettings({ waspada_threshold: 5, siaga_threshold: 9, public_redact_reporter: false });
  invalidateOperationalSettingsCache();
  const after = await repo.snapshot();
  const dinoyoAfter = after.zones.find((z) => z.name === "Dinoyo");
  assert.equal(dinoyoAfter?.status, "waspada");
  assert.deepEqual(after.thresholds, { waspada: 5, siaga: 9 });

  // Snapshot honors public_redact_reporter = false when set by admin.
  await repo.createReport({ ...createInput(-7.96, 112.62), reporterName: "Budi Santoso" });
  const snapRes = await getSnapshotRoute(new Request("http://localhost/api/snapshot"));
  assert.equal(snapRes.status, 200);
  const snapBody = (await snapRes.json()) as { reports: Report[]; thresholds?: { waspada: number; siaga: number } };
  assert.deepEqual(snapBody.thresholds, { waspada: 5, siaga: 9 });
  assert.equal(snapBody.reports.find((r) => r.reporter_name === "Budi Santoso")?.reporter_name, "Budi Santoso");

  // cacheMinutes override governs BMKG TTL.
  const now = new Date("2026-12-21T00:00:00.000Z");
  const reading = await getBmkgWeather("35.73.05.1011", {
    now,
    force: true,
    cacheMinutes: 45,
    fetchImplementation: async () => {
      throw new Error("offline");
    },
  });
  assert.equal(Date.parse(reading.expires_at) - now.getTime(), 45 * 60_000);
});

test("POST /api/alerts/[id]/deliveries/telegram rejects non-UUID id with 400", async () => {
  const res = await retryTelegramRoute(
    new Request("http://localhost/api/alerts/not-a-uuid/deliveries/telegram", { method: "POST" }),
    { params: Promise.resolve({ id: "not-a-uuid" }) },
  );
  assert.equal(res.status, 400);
});

test("resolution proof photo: signed kind=proof URL isolation, retrieval, and cleanup on delete", async (t) => {
  const dir = await temporaryDirectory(t);
  const repo = new LocalRepository(dir);
  const created = await repo.createReport(createInput(-7.96, 112.62));
  const proofBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7]);

  const updated = await repo.updateReportStatus(
    created.id,
    "selesai",
    "Sudah dibersihkan tuntas",
    "Petugas Uji",
    { bytes: proofBytes, mime: "image/png" },
  );
  assert.ok(updated?.resolution_image_url);
  assert.equal(updated.resolution_note, "Sudah dibersihkan tuntas");

  const proofUrl = new URL(updated.resolution_image_url, "http://localhost");
  assert.equal(proofUrl.searchParams.get("kind"), "proof");
  const expires = proofUrl.searchParams.get("expires");
  const sig = proofUrl.searchParams.get("signature");

  // Signature for proof must NOT work as report kind and vice versa.
  const wrongKind = await repo.getMedia(created.id, expires, sig, "report");
  assert.equal(wrongKind, null);
  const rightKind = await repo.getMedia(created.id, expires, sig, "proof");
  assert.ok(rightKind);
  assert.equal(rightKind.mime, "image/png");
  assert.deepEqual(Array.from(rightKind.bytes), Array.from(proofBytes));

  assert.equal(await repo.deleteReport(created.id), true);
  assert.equal(await repo.getMedia(created.id, expires, sig, "proof"), null);
});

test("zone risk history: seeds 24h points, logs updates, validates UUID, and cleans on deleteZone", async (t) => {
  const dir = await temporaryDirectory(t);
  const prevDir = process.env.DERAS_DATA_DIR;
  process.env.DERAS_DATA_DIR = dir;
  resetRepositoryForTest();
  t.after(() => {
    resetRepositoryForTest();
    if (prevDir === undefined) delete process.env.DERAS_DATA_DIR;
    else process.env.DERAS_DATA_DIR = prevDir;
  });

  const badRes = await getZoneHistoryRoute(
    new Request("http://localhost/api/zones/bad-id/history"),
    { params: Promise.resolve({ id: "bad-id" }) },
  );
  assert.equal(badRes.status, 400);

  const repo = new LocalRepository(dir);
  const before = await repo.snapshot();
  const dinoyo = before.zones.find((z) => z.name === "Dinoyo");
  assert.ok(dinoyo);
  const initialPoints = await repo.listZoneHistory(dinoyo.id, "24h");
  assert.ok(initialPoints.length >= 2);

  await repo.applyWeather({
    adm4: dinoyo.adm4_code,
    condition: "Hujan Petir",
    rain_score: 5,
    observed_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    source: "bmkg",
    forecast_hours: 3,
  });

  const okRes = await getZoneHistoryRoute(
    new Request(`http://localhost/api/zones/${dinoyo.id}/history?range=7d`),
    { params: Promise.resolve({ id: dinoyo.id }) },
  );
  assert.equal(okRes.status, 200);
  const body = (await okRes.json()) as { ok: boolean; range: string; points: Array<{ rain_score: number }> };
  assert.equal(body.ok, true);
  assert.equal(body.range, "7d");
  assert.ok(body.points.length > initialPoints.length);
  assert.equal(body.points[body.points.length - 1].rain_score, 5);

  await repo.deleteZone(dinoyo.id);
  assert.equal((await repo.listZoneHistory(dinoyo.id, "7d")).length, 0);
});

test("security hardening: revokes deactivated local-account cookies, splits forwarded hosts, handles IPv6, and isolates rate-limit windows", async (t) => {
  const dir = await temporaryDirectory(t);
  const prevDir = process.env.DERAS_DATA_DIR;
  process.env.DERAS_DATA_DIR = dir;
  resetRepositoryForTest();
  resetRateLimitsForTest();
  t.after(() => {
    resetRepositoryForTest();
    resetRateLimitsForTest();
    if (prevDir === undefined) delete process.env.DERAS_DATA_DIR;
    else process.env.DERAS_DATA_DIR = prevDir;
  });

  // 1. Live cookie revocation for deactivated local account.
  const repo = new LocalRepository(dir);
  const officer = await repo.createOfficer({
    name: "Siti Rahma",
    email: "siti@deras.local",
    password: "StrongPassword123!",
    role: "petugas",
    active: true,
  });
  const token = await createOfficerSessionToken({
    sub: officer.id,
    email: officer.email,
    name: officer.name,
    role: "petugas",
    provider: "local-account",
  });
  assert.ok(token);
  const req = () => new Request("http://localhost/api/zones", {
    headers: { cookie: `${OFFICER_COOKIE_NAME}=${encodeURIComponent(token.token)}` },
  });
  assert.ok((await lookupOfficerSession(req())).session);
  await repo.updateOfficer(officer.id, { active: false });
  assert.equal((await lookupOfficerSession(req())).session, null);

  // 2. Comma-separated x-forwarded-host in CSRF check + IPv6 host origin.
  const sameOrigin = new Request("https://www.derasinfo.xyz/api/zones", {
    method: "POST",
    headers: {
      origin: "https://www.derasinfo.xyz",
      "x-forwarded-host": "www.derasinfo.xyz, proxy.internal",
    },
  });
  assert.equal(isSameOriginRequest(sameOrigin), true);
  assert.equal(resolveAdminSubdomainOrigin("[::1]:3000", "http:"), "http://admin.localhost:3000");

  // 3. Cross-namespace rate-limit pruning must preserve longer windows.
  const base = 10_000_000;
  assert.equal(checkRateLimit("reports", "ip-x", { max: 1, windowMs: 600_000, now: base }).allowed, true);
  assert.equal(checkRateLimit("fast", "ip-y", { max: 1, windowMs: 100, now: base + 500 }).allowed, true);
  assert.equal(checkRateLimit("reports", "ip-x", { max: 1, windowMs: 600_000, now: base + 600 }).allowed, false);
});

test("round-2 hardening: session scope isolation, status_history actor redaction, WIB boundaries, rejected image omission, and zone.create audit", async (t) => {
  const dir = await temporaryDirectory(t);
  const prevDir = process.env.DERAS_DATA_DIR;
  const prevEnv = process.env.NODE_ENV;
  const prevAdminKey = process.env.ADMIN_API_KEY;
  process.env.DERAS_DATA_DIR = dir;
  resetRepositoryForTest();
  t.after(() => {
    resetRepositoryForTest();
    Object.assign(process.env, { NODE_ENV: prevEnv });
    if (prevDir === undefined) delete process.env.DERAS_DATA_DIR;
    else process.env.DERAS_DATA_DIR = prevDir;
    if (prevAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = prevAdminKey;
  });

  // 1. Officer vs admin token scope isolation.
  const officerTok = await createOfficerSessionToken({ sub: "o1", name: "Petugas A", role: "petugas", provider: "officer-key" }, "officer");
  const adminTok = await createOfficerSessionToken({ sub: "a1", name: "Admin A", role: "admin", provider: "admin-key" }, "admin");
  assert.ok(officerTok && adminTok);
  assert.equal(await verifyOfficerSessionToken(officerTok.token, "admin"), null);
  assert.equal(await verifyOfficerSessionToken(adminTok.token, "officer"), null);
  assert.ok(await verifyOfficerSessionToken(adminTok.token, "admin"));

  // 2. Public projection redacts status_history[].actor too.
  const projected = projectReportForViewer(
    report({
      reporter_name: "Ani Wijaya",
      status_history: [{ status: "ditangani", at: new Date().toISOString(), actor: "Budi Santoso" }],
    }),
    false,
  );
  assert.equal(projected.reporter_name, "Ani W.");
  assert.equal(projected.status_history?.[0]?.actor, "Budi S.");

  // 3. Exact WIB period boundaries.
  assert.equal(getWibPeriod(4.99), "malam");
  assert.equal(getWibPeriod(5), "pagi");
  assert.equal(getWibPeriod(10.49), "pagi");
  assert.equal(getWibPeriod(10.5), "siang");
  assert.equal(getWibPeriod(15.49), "siang");
  assert.equal(getWibPeriod(15.5), "sore");
  assert.equal(getWibPeriod(18.49), "sore");
  assert.equal(getWibPeriod(18.5), "malam");

  // 4. LocalRepository omits image storage for rejected reports & removes file on moderate reject.
  const repo = new LocalRepository(dir);
  const rejected = await repo.createReport({
    ...createInput(),
    verification: verification({ is_valid: false, issue_type: "tidak_valid", rejection_reason: "Bukan saluran." }),
    verificationStatus: "rejected",
  });
  assert.equal(rejected.image_url, "rejected:omitted");

  const pending = await repo.createReport({ ...createInput(), verificationStatus: "review_required" });
  const pendingUrl = new URL(pending.image_url, "http://localhost");
  const modRejected = await repo.moderateReport(pending.id, { action: "reject", actor: "Admin" });
  assert.equal(modRejected?.image_url, "rejected:omitted");
  assert.equal(await repo.getMedia(pending.id, pendingUrl.searchParams.get("expires"), pendingUrl.searchParams.get("signature"), "report"), null);

  // 5. requireAdmin returns 403 for active petugas cookie and 401 when revoked.
  process.env.ADMIN_API_KEY = "admin-key-test-value-99";
  const petugas = await repo.createOfficer({
    name: "Rina Sari",
    email: "rina@deras.local",
    password: "StrongPassword123!",
    role: "petugas",
    active: true,
  });
  const petugasCookie = await createOfficerSessionToken({
    sub: petugas.id,
    email: petugas.email,
    name: petugas.name,
    role: "petugas",
    provider: "local-account",
  }, "officer");
  assert.ok(petugasCookie);
  const adminReq = () => new Request("http://localhost/api/admin/overview", {
    headers: { cookie: `${OFFICER_COOKIE_NAME}=${encodeURIComponent(petugasCookie.token)}` },
  });
  const activeCheck = await requireAdmin(adminReq(), "test");
  assert.equal(activeCheck.ok, false);
  if (!activeCheck.ok) assert.equal(activeCheck.response.status, 403);
  await repo.updateOfficer(petugas.id, { active: false });
  const revokedCheck = await requireAdmin(adminReq(), "test");
  assert.equal(revokedCheck.ok, false);
  if (!revokedCheck.ok) assert.equal(revokedCheck.response.status, 401);

  // 6. POST /api/zones appends zone.create audit log (authorized with ADMIN_API_KEY).
  const zoneRes = await createZoneRoute(new Request("http://localhost/api/zones", {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-key": process.env.ADMIN_API_KEY || "" },
    body: JSON.stringify({
      name: "Klojen",
      district: "Klojen",
      adm4_code: "35.73.02.1001",
      lat: -7.977,
      lng: 112.633,
      radius_meters: 800,
    }),
  }));
  assert.equal(zoneRes.status, 201);
  const audits = await repo.listAuditLog(10);
  assert.ok(audits.some((entry) => entry.action === "zone.create"));

  // 7. validateReportForm rejects invalid coords and short description.
  const badForm = new FormData();
  badForm.append("image", new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "ok.png", { type: "image/png" }));
  badForm.append("lat", "40.0");
  badForm.append("lng", "112.6");
  badForm.append("description", "Selokan tersumbat sampah di luar Indonesia.");
  await assert.rejects(() => validateReportForm(badForm), /Indonesia/);
  badForm.set("lat", "-7.95");
  badForm.set("description", "Pendek");
  await assert.rejects(() => validateReportForm(badForm), /10 karakter/);
});

test("round-3 hardening: officer key cannot mint admin cookie, malformed cookie safe, privacy bypass closed, English BMKG descriptors, atomic last-admin, GET /api/zones", async (t) => {
  const dir = await temporaryDirectory(t);
  const prevDir = process.env.DERAS_DATA_DIR;
  const prevEnv = process.env.NODE_ENV;
  const prevAdminKey = process.env.ADMIN_API_KEY;
  const prevOfficerKey = process.env.OFFICER_API_KEY;
  const prevSessionSecret = process.env.OFFICER_SESSION_SECRET;
  const prevAdminSecret = process.env.ADMIN_SESSION_SECRET;
  const prevSupaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupaAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevSupaSrv = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.DERAS_DATA_DIR = dir;
  resetRepositoryForTest();
  t.after(() => {
    resetRepositoryForTest();
    Object.assign(process.env, { NODE_ENV: prevEnv });
    const restore = (k: string, v: string | undefined) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    };
    restore("DERAS_DATA_DIR", prevDir);
    restore("ADMIN_API_KEY", prevAdminKey);
    restore("OFFICER_API_KEY", prevOfficerKey);
    restore("OFFICER_SESSION_SECRET", prevSessionSecret);
    restore("ADMIN_SESSION_SECRET", prevAdminSecret);
    restore("NEXT_PUBLIC_SUPABASE_URL", prevSupaUrl);
    restore("NEXT_PUBLIC_SUPABASE_ANON_KEY", prevSupaAnon);
    restore("SUPABASE_SERVICE_ROLE_KEY", prevSupaSrv);
  });

  // 1. OFFICER_API_KEY alone must NOT sign admin-scope cookies in production.
  Object.assign(process.env, { NODE_ENV: "production" });
  delete process.env.ADMIN_API_KEY;
  delete process.env.OFFICER_SESSION_SECRET;
  delete process.env.ADMIN_SESSION_SECRET;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.OFFICER_API_KEY = "officer-only-secret-key-value-123";
  assert.equal(await createOfficerSessionToken({ sub: "evil", name: "X", role: "admin", provider: "admin-key" }, "admin"), null);

  // 2. Malformed percent-encoded cookie must NOT throw URIError.
  Object.assign(process.env, { NODE_ENV: "test" });
  const badCookieLookup = await lookupOfficerSession(
    new Request("http://localhost/api/zones", { headers: { cookie: `${OFFICER_COOKIE_NAME}=%E0%A4%A` } }),
  );
  assert.equal(badCookieLookup.session, null);

  // 3. Tightened privacy redaction closes email/personal-prefix bypasses.
  assert.equal(redactReporterName("admin@malang.go.id"), "A***");
  assert.equal(redactReporterName("Petugas Budi Santoso"), "Petugas B.");
  assert.equal(redactReporterName("Raka (RW 04)"), "Raka R.");
  assert.equal(redactReporterName("Relawan Dinoyo"), "Relawan Dinoyo");
  assert.equal(redactReporterName("Warga DERAS"), "Warga DERAS");

  // 4. English BMKG weather descriptors + space-separated UTC datetime.
  assert.equal(rainScoreForCondition("Thunderstorm"), 5);
  assert.equal(rainScoreForCondition("Heavy Rain"), 4);
  assert.equal(rainScoreForCondition("Moderate Rain"), 3);
  assert.equal(rainScoreForCondition("Light Drizzle"), 2);
  const utcSpace = selectNextThreeHourForecast(
    { data: [{ cuaca: [[{ utc_datetime: "2026-12-22 10:00:00", weather_desc_en: "Heavy Rain", t: 24, hu: 92 }]] }] },
    new Date("2026-12-22T09:30:00.000Z"),
  );
  assert.equal(utcSpace?.rain_score, 4);

  // 5. Atomic last-admin guard inside LocalRepository.
  const repo = new LocalRepository(dir);
  const soleAdmin = await repo.createOfficer({
    name: "Admin Tunggal",
    email: "sole@deras.local",
    password: "StrongPassword123!",
    role: "admin",
    active: true,
  });
  await assert.rejects(() => repo.deleteOfficer(soleAdmin.id), /LAST_ADMIN:/);
  await assert.rejects(() => repo.updateOfficer(soleAdmin.id, { role: "petugas" }), /LAST_ADMIN:/);

  // 6. GET /api/zones returns 6 zones cleanly using listZones().
  const zonesRes = await getZonesRoute();
  assert.equal(zonesRes.status, 200);
  const zonesBody = (await zonesRes.json()) as ZoneSnapshot[];
  assert.equal(zonesBody.length, 6);
});

test("round-4 hardening: weather regex/empty metrics, chunked body cap, IP spoofing header, admin-only DELETE, audit limit validation", async (t) => {
  const prevEnv = { ...process.env };
  const dir = await mkdtemp(path.join(os.tmpdir(), "deras-r4-"));
  process.env.DERAS_DATA_DIR = dir;
  resetRepositoryForTest();
  resetRateLimitsForTest();

  t.after(async () => {
    for (const k of Object.keys(process.env)) {
      if (!(k in prevEnv)) delete process.env[k];
    }
    Object.assign(process.env, prevEnv);
    resetRepositoryForTest();
    resetRateLimitsForTest();
    await rm(dir, { recursive: true, force: true });
  });

  // 1. Weather condition regex ignores bare "Sedang" and empty metric strings yield undefined.
  assert.equal(rainScoreForCondition("Angin Sedang"), 1);
  assert.equal(rainScoreForCondition("Hujan Sedang"), 3);
  const emptyMetrics = selectNextThreeHourForecast(
    { data: [{ cuaca: [[{ utc_datetime: "2026-12-22 10:00:00", weather_desc: "Berawan", t: "", hu: "" }]] }] },
    new Date("2026-12-22T09:30:00.000Z"),
  );
  assert.equal(emptyMetrics?.temperature_c, undefined);
  assert.equal(emptyMetrics?.humidity_percent, undefined);

  // 2. Streaming multipart guard rejects chunked body > limit even without Content-Length.
  const hugeStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(64));
      controller.enqueue(new Uint8Array(64));
      controller.close();
    },
  });
  const chunkedReq = new Request("http://localhost/api/reports", {
    method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=test" },
    body: hugeStream,
    duplex: "half",
  } as RequestInit);
  await assert.rejects(() => readBoundedFormData(chunkedReq, 100), PayloadTooLargeError);

  // 3. Vercel forwarded header wins over forged x-real-ip / x-forwarded-for.
  const ipReq = new Request("http://localhost/api/reports", {
    headers: {
      "x-vercel-forwarded-for": "203.0.113.10",
      "x-real-ip": "1.2.3.4",
      "x-forwarded-for": "5.6.7.8, 9.10.11.12",
    },
  });
  assert.equal(clientKeyFromRequest(ipReq), "203.0.113.10");

  // 4. DELETE report/zone require admin role (officer key alone is rejected with 401).
  Object.assign(process.env, { NODE_ENV: "production" });
  delete process.env.ALLOW_UNAUTHENTICATED_DEMO;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.OFFICER_API_KEY = "officer-secret-key-round-4-1234";
  process.env.ADMIN_API_KEY = "admin-secret-key-round-4-567890";

  const fakeId = "00000000-0000-4000-8000-000000000001";
  const delRep = await deleteReportRoute(
    new Request(`http://localhost/api/reports/${fakeId}`, {
      method: "DELETE",
      headers: { "x-officer-key": process.env.OFFICER_API_KEY },
    }),
    { params: Promise.resolve({ id: fakeId }) },
  );
  assert.equal(delRep.status, 401);

  const delZone = await deleteZoneRoute(
    new Request(`http://localhost/api/zones/${fakeId}`, {
      method: "DELETE",
      headers: { "x-officer-key": process.env.OFFICER_API_KEY },
    }),
    { params: Promise.resolve({ id: fakeId }) },
  );
  assert.equal(delZone.status, 401);

  // 5. Fractional audit limit returns 400 (never 500 PostgREST error).
  const badAudit = await getAdminAuditRoute(
    new Request("http://localhost/api/admin/audit?limit=1.5", {
      headers: { "x-admin-key": process.env.ADMIN_API_KEY },
    }),
  );
  assert.equal(badAudit.status, 400);

  // 6. Empty PATCH and inverted thresholds rejected by admin settings route.
  const emptySettings = await patchAdminSettingsRoute(
    new Request("http://localhost/api/admin/settings", {
      method: "PATCH",
      headers: { "x-admin-key": process.env.ADMIN_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({}),
    }),
  );
  assert.equal(emptySettings.status, 400);

  const badThresholds = await patchAdminSettingsRoute(
    new Request("http://localhost/api/admin/settings", {
      method: "PATCH",
      headers: { "x-admin-key": process.env.ADMIN_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ waspada_threshold: 5, siaga_threshold: 4 }),
    }),
  );
  assert.equal(badThresholds.status, 400);
});
