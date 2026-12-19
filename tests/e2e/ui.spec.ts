import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeAll(() => mkdirSync("test-results", { recursive: true }));

test("desktop Radar loads live map and executes extreme-rain simulation", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Desktop-only visual flow");
  const scriptErrors: string[] = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Peta Risiko Hiper-Lokal" })).toBeVisible();
  await expect(page.getByText("Kota Malang, Jawa Timur")).toBeVisible();
  await expect(page.getByText("Polling 4 detik")).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await page.screenshot({ path: "test-results/deras-radar-desktop.png", fullPage: true });

  await page.getByRole("button", { name: "Buka kontrol simulasi hujan lebat" }).click();
  await page.getByRole("button", { name: "Simulasi Hujan Lebat", exact: true }).click();
  await expect(page.getByText("Simulasi aktif", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/deras-radar-simulasi.png", fullPage: true });

  await page.getByRole("button", { name: "Reset Simulasi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tutup kontrol simulasi" }).locator("span")).toHaveText("Simulasi");
  expect(scriptErrors).toEqual([]);
});

test("mobile Lapor submits camera/GPS report and shows verification history", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "Mobile-only visual flow");
  const scriptErrors: string[] = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));
  await context.grantPermissions(["geolocation"], { origin: "http://127.0.0.1:3000" });
  await context.setGeolocation({ latitude: -7.9534, longitude: 112.615, accuracy: 12 });

  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Kenali risiko sebelum hujan." })).toBeVisible();
  await expect(page.getByText("Data demo lokal", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /Lapor saluran atau genangan/ }).click();

  await expect(page.getByText("Titik GPS ditemukan")).toBeVisible();
  await page.getByLabel("Pilih foto dari galeri").setInputFiles("public/seed/reports/drainase-tersumbat.jpg");
  await expect(page.getByRole("img", { name: "Pratinjau foto laporan yang akan dikirim" })).toBeVisible();
  await page.getByLabel("Deskripsi kejadian").fill("Selokan tersumbat sampah plastik dan sedimen parah pada pengujian UI mobile.");
  await page.getByLabel("Nama pelapor").fill("Pengujian UI Mobile");
  await page.getByRole("button", { name: "Kirim untuk verifikasi AI" }).click();

  await expect(page.getByRole("heading", { name: "Laporan berhasil dikirim" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/penapisan memakai deskripsi, bukan analisis visual AI/i)).toBeVisible();
  await page.screenshot({ path: "test-results/deras-lapor-verifikasi.png", fullPage: true });

  await page.getByRole("button", { name: /Lihat riwayat/ }).click();
  await expect(page.getByText("Selokan tersumbat sampah plastik dan sedimen parah pada pengujian UI mobile.")).toBeVisible();
  await page.screenshot({ path: "test-results/deras-lapor-riwayat.png", fullPage: true });
  expect(scriptErrors).toEqual([]);
});
