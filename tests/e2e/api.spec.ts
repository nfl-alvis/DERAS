import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { ReportResponse, SimulationResponse } from "../../src/types/deras";

const LOWOKWARU = {
  lat: -7.9534,
  lng: 112.615,
  adm4: "35.73.05.1011",
};

test("local API: report → signed media → simulation → alert → reset", async ({ request }) => {
  test.skip(test.info().project.name !== "desktop", "Contract flow runs once against isolated server state");
  const reportResponse = await request.post("/api/reports", {
    multipart: {
      image: {
        name: "drainase-e2e.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync("public/seed/reports/drainase-tersumbat.jpg"),
      },
      lat: String(LOWOKWARU.lat),
      lng: String(LOWOKWARU.lng),
      description: "Selokan tersumbat sampah plastik dengan sedimen sedang sehingga aliran tertahan.",
      reporter_name: "Pengujian E2E DERAS",
    },
  });
  expect(reportResponse.status()).toBe(201);
  const submitted = await reportResponse.json() as ReportResponse;
  expect(submitted.ok).toBe(true);
  expect(submitted.report?.id).toBeTruthy();
  expect(submitted.report?.verification_mode).toBe("local-fallback");

  const mediaResponse = await request.get(submitted.report!.image_url);
  expect(mediaResponse.ok()).toBeTruthy();
  expect(mediaResponse.headers()["content-type"]).toContain("image/jpeg");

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
