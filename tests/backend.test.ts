import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { GeminiVerification, Report, ZoneSnapshot } from "../src/types/deras";
import { calculateZoneRisk, reportRiskWeight, statusForRisk } from "../src/lib/risk";
import { localFallbackVerification, parseGeminiVerification } from "../src/lib/verification";
import { MAX_REPORT_IMAGE_BYTES, validateImage } from "../src/lib/validation";
import { selectNextThreeHourForecast } from "../src/lib/weather";
import { LocalRepository } from "../src/lib/repository/local";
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

function createInput(lat = -7.9532, lng = 112.6147): CreateReportInput {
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
  assert.equal(fallback.verificationStatus, "verified");
  assert.match(fallback.verification.summary, /visual/i);
  assert.equal(localFallbackVerification("Foto kegiatan warga di balai RW.").verificationStatus, "rejected");
  assert.equal(localFallbackVerification("Selokan di depan rumah.").verificationStatus, "review_required");
});

test("validation: MIME mengikuti signature dan ukuran maksimum 5 MB", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(validateImage(png, "image/png"), "image/png");
  assert.throws(() => validateImage(png, "image/jpeg"), /tidak sesuai/);
  assert.throws(() => validateImage(new TextEncoder().encode("bukan gambar"), "image/png"), /Isi file/);
  assert.throws(() => validateImage(new Uint8Array(MAX_REPORT_IMAGE_BYTES + 1), "image/png"), /5 MB/);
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
  assert.equal(result?.slots, 2);
  assert.equal(selectNextThreeHourForecast({ data: [] }, now), null);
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
  assert.match(payload.text, /SIMULASI DEMO — BUKAN KEADAAN DARURAT AKTUAL/);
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
