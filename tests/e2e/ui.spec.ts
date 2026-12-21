import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeAll(() => mkdirSync("validation-screenshots", { recursive: true }));

test("desktop Radar loads live map and executes extreme-rain simulation", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "Desktop-only visual flow");
  const scriptErrors: string[] = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Peta Risiko Hiper-Lokal" })).toBeVisible();
  await expect(page.getByText("Dinoyo", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Polling 4 detik")).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await page.screenshot({ path: "validation-screenshots/deras-radar-desktop.png", fullPage: true });

  await page.getByRole("button", { name: "Buka kontrol simulasi hujan lebat" }).click();
  await page.getByRole("button", { name: "Simulasi Hujan Lebat", exact: true }).click();
  await expect(page.getByText("Simulasi aktif", { exact: true })).toBeVisible();
  await page.screenshot({ path: "validation-screenshots/deras-radar-simulasi.png", fullPage: true });

  await page.getByRole("button", { name: "Reset Simulasi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Buka kontrol simulasi hujan lebat" })).toHaveAttribute("aria-expanded", "false");
  expect(scriptErrors).toEqual([]);
});

test("mobile Lapor submits camera/GPS report and shows verification history", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "Mobile-only visual flow");
  const scriptErrors: string[] = [];
  page.on("pageerror", (error) => {
    console.log("UI_PAGE_ERROR", error.message);
    scriptErrors.push(error.message);
  });

  await page.addInitScript(() => {
    const position = { coords: { latitude: -7.9534, longitude: 112.615, accuracy: 12 }, timestamp: Date.now() };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition(success: PositionCallback) {
          queueMicrotask(() => success(position as GeolocationPosition));
        },
      },
    });
  });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lapor");
  await expect(page.getByRole("heading", { name: "Kenali risiko sebelum hujan." })).toBeVisible();
  await expect(page.getByText("Data demo lokal", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: /Lapor saluran atau genangan/ }).click();

  await expect(page.getByText("Titik GPS ditemukan")).toBeVisible();
  await page.getByLabel("Pilih foto dari galeri").setInputFiles("public/seed/reports/drainase-tersumbat.jpg");
  await expect(page.getByRole("img", { name: "Pratinjau foto laporan yang akan dikirim" })).toBeVisible();
  await page.getByLabel("Deskripsi kejadian").fill("Selokan tersumbat sampah plastik dan sedimen parah pada pengujian UI mobile.");
  await page.getByLabel("Nama pelapor").fill("Pengujian UI Mobile");
  await page.getByRole("button", { name: "Kirim untuk verifikasi AI" }).click();

  await expect(page.getByRole("heading", { name: "Laporan berhasil dikirim" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/penapisan memakai deskripsi, bukan analisis visual AI/i)).toBeVisible();
  await page.screenshot({ path: "validation-screenshots/deras-capture.png", fullPage: true });

  await page.getByRole("button", { name: /Lihat riwayat/ }).click();
  await expect(page.getByText("Selokan tersumbat sampah plastik dan sedimen parah pada pengujian UI mobile.")).toBeVisible();
  await page.screenshot({ path: "validation-screenshots/deras-history.png", fullPage: true });
  expect(scriptErrors).toEqual([]);
});

test("invalid GPS falls back to a safe manual pin without crashing Leaflet", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "Mobile manual fallback flow");
  const scriptErrors: string[] = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition(success: PositionCallback) {
          queueMicrotask(() => success({ coords: { latitude: NaN, longitude: NaN, accuracy: 12 }, timestamp: Date.now() } as GeolocationPosition));
        },
      },
    });
  });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lapor");
  await page.getByRole("button", { name: /Lapor saluran atau genangan/ }).click();
  await expect(page.getByText("Koordinat GPS tidak valid. Ketuk peta untuk memilih titik laporan secara manual.")).toBeVisible();
  await page.locator(".leaflet-container").click({ position: { x: 160, y: 100 } });
  await expect(page.getByText("Titik dipilih manual")).toBeVisible();
  expect(scriptErrors).toEqual([]);
});

test("desktop Lapor renders responsive two-column layout and /app redirects to /lapor", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "Desktop responsive Lapor review");
  const scriptErrors: string[] = [];
  page.on("pageerror", (error) => scriptErrors.push(error.message));

  await page.goto("/app");
  await expect(page).toHaveURL(/\/lapor$/);
  await expect(page.getByRole("heading", { name: "Kenali risiko sebelum hujan." })).toBeVisible();
  await expect(page.locator(".lapor-desktop-tabs")).toBeVisible();
  await expect(page.locator(".lapor-bottom-nav")).toBeHidden();
  await page.screenshot({ path: "validation-screenshots/deras-lapor-desktop-home.png", fullPage: true });

  await page.locator(".lapor-desktop-tabs").getByRole("button", { name: "Buat Laporan" }).click();
  await expect(page.getByRole("heading", { name: "Foto kondisi saat ini" })).toBeVisible();
  await page.screenshot({ path: "validation-screenshots/deras-lapor-desktop-form.png", fullPage: true });
  expect(scriptErrors).toEqual([]);
});
