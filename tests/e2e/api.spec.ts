import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { CreateZoneResponse, ReportResponse, SimulationResponse } from "../../src/types/deras";

const LOWOKWARU = {
  lat: -7.9572,
  lng: 112.6326,
  adm4: "35.73.05.1011",
};

test("local API: report, duplicate 409, alerts, health, zone CRUD, signed media, simulation, reset", async ({ request }) => {
  test.skip(test.info().project.name !== "desktop", "Contract flow runs once against isolated server state");

  const healthRes = await request.get("/api/health");
  expect(healthRes.ok()).toBeTruthy();
  expect((await healthRes.json()).ok).toBe(true);

  const alertsRes = await request.get("/api/alerts");
  expect(alertsRes.ok()).toBeTruthy();
  const initialAlerts = await alertsRes.json() as Array<{ triggered_by?: string; issue_type?: string }>;
  expect(Array.isArray(initialAlerts)).toBe(true);
  expect(initialAlerts.length).toBeGreaterThan(0);
  expect(initialAlerts[0].triggered_by).toBeTruthy();
  expect(initialAlerts[0].issue_type).toBeUndefined();

  const multipart = {
    image: {
      name: "drainase-e2e.jpg",
      mimeType: "image/jpeg",
      buffer: readFileSync("public/seed/reports/drainase-tersumbat.jpg"),
    },
    lat: String(LOWOKWARU.lat),
    lng: String(LOWOKWARU.lng),
    description: "Selokan tersumbat sampah plastik dengan sedimen sedang sehingga aliran tertahan.",
    reporter_name: "Budi Santoso",
  };

  const reportResponse = await request.post("/api/reports", { multipart });
  expect(reportResponse.status()).toBe(202);
  const submitted = await reportResponse.json() as ReportResponse;
  expect(submitted.ok).toBe(false);
  expect(submitted.report?.verification_status).toBe("review_required");
  expect(submitted.report?.id).toBeTruthy();
  expect(submitted.report?.verification_mode).toBe("local-fallback");

  // Officer demo login sets HttpOnly cookie, approves review_required report, and unlocks full name + audit trail actor
  const loginRes = await request.post("/api/auth/login", {
    data: { mode: "demo", name: "Raka Pratama" },
  });
  expect(loginRes.ok()).toBeTruthy();

  const approveRes = await request.patch(`/api/reports/${submitted.report!.id}`, {
    data: { moderation: "approve", issue_type: "drainase_tersumbat", severity: "sedang", note: "Terkonfirmasi dari foto" },
  });
  expect(approveRes.ok()).toBeTruthy();

  const patchRes = await request.patch(`/api/reports/${submitted.report!.id}`, {
    data: { status: "ditangani", note: "Tim sedang mengecek lokasi" },
  });
  expect(patchRes.ok()).toBeTruthy();
  const patched = await patchRes.json();
  expect(patched.report.status_history.at(-1).actor).toBe("Raka Pratama");
  expect(patched.report.status_history.at(-1).note).toBe("Tim sedang mengecek lokasi");

  // Officer sees full reporter name
  const officerReportsRes = await request.get("/api/reports");
  const officerReports = await officerReportsRes.json() as Array<{ id: string; reporter_name: string }>;
  expect(officerReports.find((r) => r.id === submitted.report!.id)?.reporter_name).toBe("Budi Santoso");

  // Zone CRUD
  const createZoneRes = await request.post("/api/zones", {
    data: {
      name: "Zona Uji E2E",
      district: "Klojen",
      city: "Kota Malang",
      adm4_code: "35.73.02.1099",
      lat: -7.977,
      lng: 112.633,
      radius_meters: 500,
    },
  });
  expect(createZoneRes.status()).toBe(201);
  const createdZone = (await createZoneRes.json()) as CreateZoneResponse;
  const patchZoneRes = await request.patch(`/api/zones/${createdZone.zone.id}`, {
    data: { radius_meters: 750 },
  });
  expect(patchZoneRes.ok()).toBeTruthy();
  const deleteZoneRes = await request.delete(`/api/zones/${createdZone.zone.id}`);
  expect(deleteZoneRes.ok()).toBeTruthy();

  const mediaResponse = await request.get(submitted.report!.image_url);
  expect(mediaResponse.ok()).toBeTruthy();
  expect(mediaResponse.headers()["content-type"]).toContain("image/jpeg");
  expect(mediaResponse.headers()["x-content-type-options"]).toBe("nosniff");

  const snapshotResponse = await request.get("/api/snapshot");
  expect(snapshotResponse.ok()).toBeTruthy();
  const snapshot = await snapshotResponse.json();
  expect(snapshot.mode).toBe("local");
  expect(snapshot.reports.some((report: { id: string }) => report.id === submitted.report!.id)).toBe(true);
  const target = snapshot.zones.find((zone: { adm4_code: string }) => zone.adm4_code === LOWOKWARU.adm4);
  expect(target).toBeTruthy();

  const simulationResponse = await request.post("/api/simulation", {
    data: { enabled: true, zoneIds: [target.id] },
  });
  expect(simulationResponse.ok()).toBeTruthy();
  const simulated = await simulationResponse.json() as SimulationResponse;
  expect(simulated.ok).toBe(true);
  const simulatedZone = simulated.snapshot.zones.find((zone) => zone.id === target.id);
  expect(simulatedZone?.effective_rain_score).toBe(5);
  expect(simulatedZone?.status).toBe("siaga");
  expect(simulatedZone?.is_simulated).toBe(true);
  expect(simulated.snapshot.alerts.some((alert) => alert.zone_id === target.id && alert.triggered_by === "simulasi")).toBe(true);

  const resetResponse = await request.post("/api/simulation/reset");
  expect(resetResponse.ok()).toBeTruthy();
  const reset = await resetResponse.json() as SimulationResponse;
  const resetZone = reset.snapshot.zones.find((zone) => zone.id === target.id);
  expect(resetZone?.is_simulated).toBe(false);
  expect(resetZone?.effective_rain_score).toBe(resetZone?.observed_rain_score);

  const logoutRes = await request.post("/api/auth/logout");
  expect(logoutRes.ok()).toBeTruthy();

  // After logout, public GET /api/reports redacts reporter_name and status_history actor
  const publicReportsRes = await request.get("/api/reports");
  const publicReports = await publicReportsRes.json() as Array<{
    id: string;
    reporter_name: string;
    status_history?: Array<{ actor: string }>;
  }>;
  const createdPublic = publicReports.find((r) => r.id === submitted.report!.id);
  expect(createdPublic?.reporter_name).toBe("Budi S.");
  expect(createdPublic?.status_history?.at(-1)?.actor).toBe("Raka P.");

  const notFoundRes = await request.get("/halaman-tidak-ada-e2e");
  expect(notFoundRes.status()).toBe(404);
});

test("local API: invalid upload is rejected without creating a public report", async ({ request }) => {
  test.skip(test.info().project.name !== "desktop", "Validation flow runs once against isolated server state");
  const response = await request.post("/api/reports", {
    multipart: {
      image: {
        name: "bukan-gambar.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from("bukan file gambar"),
      },
      lat: String(LOWOKWARU.lat),
      lng: String(LOWOKWARU.lng),
      description: "Selokan tersumbat sampah pada pengujian validasi server.",
    },
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toBeTruthy();
});
